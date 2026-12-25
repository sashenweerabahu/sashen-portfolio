/* =========================================================================
   SW Studio: admin panel for the GitHub Pages portfolio.

   How it works:
   - You sign in with a fine-grained GitHub access key that can only change
     this one repository. The key stays in this browser (session storage, or
     local storage if you tick "Keep me signed in"). It is never written into
     the website's files.
   - Projects live in projects.json. Images and videos go into assets/work/.
   - "Save & publish" uploads new files, removes files you deleted and updates
     projects.json in ONE commit. GitHub Pages then rebuilds the site (~1–2 min).
   ========================================================================= */
(function () {
  "use strict";

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var DATA_PATH = "projects.json";
  var CONTENT_PATH = "content.json";
  var WORK_DIR = "assets/work/";
  var FILE_RE = /^assets\/work\/[a-z0-9][a-z0-9._-]*$/;
  var MAX_VIDEO = 50 * 1024 * 1024;   // GitHub warns above 50 MB and refuses above 100 MB
  var MAX_GIF = 15 * 1024 * 1024;
  var MAX_IMAGE_IN = 40 * 1024 * 1024;
  var IMG_MAX_SIDE = 2400;
  var BRANDS = ["Super Neat Technology", "ESOURCE Global", "Agacia Ceylon", "Ranbima Agro", "Golden Arrow Systems", "SLAM", "Aksourcing Lanka", "Maths with Amil"];
  var CATEGORIES = ["Social Media", "Posters & Flyers", "Banners & Ads", "Branding & Identity", "Corporate", "Motion & Video", "Photography", "Web & Digital"];
  var CFG_KEY = "sw-admin-repo", TOKEN_KEY = "sw-admin-key";

  /* ---------------- small helpers ---------------- */
  function h(tag, attrs) {
    var el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v == null || v === false) return;
      if (k === "text") el.textContent = v;
      else if (k === "class") el.className = v;
      else if (k.slice(0, 2) === "on") el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? "" : v);
    });
    for (var i = 2; i < arguments.length; i++) {
      var c = arguments[i];
      if (c == null || c === false) continue;
      el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return el;
  }
  function mb(bytes) { return (bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0) + " MB"; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function slug(s) { return String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40); }
  function rand(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return (x % 36).toString(36); }).join(""); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function store(kind) { try { return window[kind]; } catch (e) { return null; } }
  function sget(kind, k) { var s = store(kind); try { return s ? s.getItem(k) : null; } catch (e) { return null; } }
  function sset(kind, k, v) { var s = store(kind); try { if (s) { if (v == null) s.removeItem(k); else s.setItem(k, v); } } catch (e) {} }

  function blobToB64(blob) {
    return new Promise(function (res, rej) {
      var r = new FileReader();
      r.onload = function () { var s = String(r.result); res(s.slice(s.indexOf(",") + 1)); };
      r.onerror = function () { rej(r.error); };
      r.readAsDataURL(blob);
    });
  }
  function b64ToText(b64) {
    var bin = atob(String(b64).replace(/\s/g, "")), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(u);
  }

  var toastTimer;
  function toast(msg, ms) {
    var t = $("#toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, ms || 3200);
  }
  function friendly(e) {
    var m = (e && e.message) || "";
    if (e && e.status === 401) return "GitHub didn’t accept the access key. It may be mistyped, expired or deleted.";
    if (e && e.status === 403 && /rate limit/i.test(m)) return "GitHub’s limit for requests was reached. Wait a few minutes and try again.";
    if (e && e.status === 403) return "The access key isn’t allowed to change this repository. Give it Contents: Read and write for this repository.";
    if (e && e.status === 404) return "Repository not found, or the key can’t see it. Check the username, the repository name and the key’s repository access.";
    if (e && e.status === 409) return "This repository is empty. Upload the website files first.";
    if (e && e.status === 413) return "A file is too big for GitHub. Keep videos under 50 MB, or use a YouTube/Vimeo link.";
    if (e && e.status === 422 && /fast forward|fast-forward/i.test(m)) return "The site was changed somewhere else while you were editing. Reload this page and make your changes again.";
    if (e && e.conflict) return m;
    if (e instanceof TypeError) return "Couldn’t reach GitHub. Check your internet connection and try again.";
    return m || "Something went wrong. Please try again.";
  }

  /* ---------------- GitHub API (Git Data API, one commit per save) ---------------- */
  function GitHub(owner, repo, token) {
    var base = "https://api.github.com/repos/" + encodeURIComponent(owner) + "/" + encodeURIComponent(repo);
    function refPath(b) { return b.split("/").map(encodeURIComponent).join("/"); }
    function req(method, path, body) {
      var headers = { Accept: "application/vnd.github+json", Authorization: "Bearer " + token, "X-GitHub-Api-Version": "2022-11-28" };
      if (body) headers["Content-Type"] = "application/json";
      return fetch(base + path, { method: method, headers: headers, body: body ? JSON.stringify(body) : undefined, cache: "no-store", referrerPolicy: "no-referrer" })
        .then(function (r) {
          if (r.ok) return r.status === 204 ? null : r.json();
          return r.json().catch(function () { return {}; }).then(function (j) {
            var e = new Error(j.message || r.statusText || ("HTTP " + r.status)); e.status = r.status; throw e;
          });
        });
    }
    return {
      demo: false,
      repo: function () { return req("GET", ""); },
      ref: function (b) { return req("GET", "/git/ref/heads/" + refPath(b)); },
      commit: function (sha) { return req("GET", "/git/commits/" + sha); },
      tree: function (sha) { return req("GET", "/git/trees/" + sha + "?recursive=1"); },
      blob: function (sha) { return req("GET", "/git/blobs/" + sha); },
      createBlob: function (b64) { return req("POST", "/git/blobs", { content: b64, encoding: "base64" }); },
      createTree: function (baseTree, entries) { return req("POST", "/git/trees", { base_tree: baseTree, tree: entries }); },
      createCommit: function (msg, tree, parent) { return req("POST", "/git/commits", { message: msg, tree: tree, parents: [parent] }); },
      updateRef: function (b, sha) { return req("PATCH", "/git/refs/heads/" + refPath(b), { sha: sha, force: false }); }
    };
  }

  /* In-browser stand-in for GitHub, used by "Try the demo". Nothing leaves the page. */
  function DemoGitHub() {
    var blobs = {}, trees = {}, commits = {}, head, n = 0;
    function id() { n++; return (n.toString(16) + rand(30)).slice(0, 40); }
    function addBlob(b64) { var s = id(); blobs[s] = { content: b64, size: Math.floor(b64.length * 3 / 4) - (b64.match(/=+$/) || [""])[0].length }; return s; }
    var t0 = id();
    trees[t0] = {};
    trees[t0][DATA_PATH] = addBlob(btoa(JSON.stringify({ version: 1, projects: [] }, null, 2) + "\n"));
    trees[t0]["index.html"] = addBlob(btoa("<!-- site -->"));
    var c0 = id(); commits[c0] = { tree: t0 }; head = c0;
    function later(v) { return sleep(120).then(function () { return v; }); }
    return {
      demo: true,
      repo: function () { return later({ default_branch: "main" }); },
      ref: function () { return later({ object: { sha: head } }); },
      commit: function (sha) { return later({ sha: sha, tree: { sha: commits[sha].tree } }); },
      tree: function (sha) {
        var t = trees[sha];
        return later({ sha: sha, truncated: false, tree: Object.keys(t).map(function (p) { return { path: p, type: "blob", mode: "100644", sha: t[p], size: blobs[t[p]].size }; }) });
      },
      blob: function (sha) { return later({ sha: sha, content: blobs[sha].content, encoding: "base64" }); },
      createBlob: function (b64) { return later({ sha: addBlob(b64) }); },
      createTree: function (baseTree, entries) {
        var t = Object.assign({}, trees[baseTree]);
        entries.forEach(function (e) { if (e.sha === null) delete t[e.path]; else t[e.path] = e.sha; });
        var s = id(); trees[s] = t; return later({ sha: s });
      },
      createCommit: function (msg, tree, parent) { var s = id(); commits[s] = { tree: tree, parent: parent, message: msg }; return later({ sha: s }); },
      updateRef: function (b, sha) {
        if (commits[sha].parent !== head) { var e = new Error("Update is not a fast forward"); e.status = 422; return Promise.reject(e); }
        head = sha; return later({ object: { sha: sha } });
      }
    };
  }

  /* ---------------- state ---------------- */
  var api = null, cfg = { owner: "", repo: "", branch: "main" };
  var base = { commit: null, tree: null, files: new Map() };   // what is on GitHub
  var data = { version: 1, projects: [] };                     // what you are editing
  var saved = { version: 1, projects: [] };                    // last saved copy
  var content = null, savedContent = null, contentMissing = false; // website text (content.json)
  var pending = new Map();   // path -> Blob waiting to be uploaded
  var previews = new Map();  // path -> object URL for files not on the live site yet

  function normalize(d) {
    var list = d && Array.isArray(d.projects) ? d.projects : [];
    return {
      version: 1,
      projects: list.filter(function (p) { return p && typeof p === "object"; }).map(function (p) {
        var media = Array.isArray(p.media) ? p.media : (Array.isArray(p.images) ? p.images.map(function (s) { return { type: /\.(mp4|webm)$/i.test(s) ? "video" : "image", src: s }; }) : []);
        return {
          id: String(p.id || ("p" + Date.now().toString(36) + rand(4))),
          title: String(p.title || ""), category: String(p.category || ""), brand: String(p.brand || ""),
          year: String(p.year || ""), tools: String(p.tools || ""), description: String(p.description || ""),
          link: String(p.link || ""), status: p.status === "draft" ? "draft" : "published",
          media: media.filter(function (m) { return m && m.type; })
        };
      })
    };
  }
  function usedPaths(d, c) {
    var s = new Set();
    d.projects.forEach(function (p) { p.media.forEach(function (m) { if (m.src) s.add(m.src); if (m.poster) s.add(m.poster); }); });
    var pp = c && c.person && c.person.portrait;
    if (pp && FILE_RE.test(pp)) s.add(pp);
    return s;
  }
  function changes() {
    var now = usedPaths(data, content), before = usedPaths(saved, savedContent), up = [], del = [], bytes = 0;
    now.forEach(function (p) { if (pending.has(p)) { up.push(p); bytes += pending.get(p).size; } });
    before.forEach(function (p) { if (!now.has(p) && base.files.has(p)) del.push(p); });
    var jsonChanged = JSON.stringify(data) !== JSON.stringify(saved);
    var contentChanged = !!content && (contentMissing || JSON.stringify(content) !== JSON.stringify(savedContent));
    return { up: up, del: del, bytes: bytes, projects: jsonChanged, content: contentChanged, dirty: jsonChanged || contentChanged || up.length > 0 || del.length > 0 };
  }
  function srcFor(path) { return previews.get(path) || path; }
  // Files saved from another session may not be on the live site for a minute or two.
  document.addEventListener("error", function (e) {
    var t = e.target;
    if (!t || (t.tagName !== "IMG" && t.tagName !== "VIDEO") || !t.closest(".pcard__cover, .mitem__thumb") || t.dataset.failed) return;
    t.dataset.failed = "1";
    t.replaceWith(h("span", { class: "noimg pending-live", text: t.closest(".mitem__thumb") ? "…" : "LIVE IN ~2 MIN" }));
  }, true);
  function sizeOf(path) { return pending.has(path) ? pending.get(path).size : (base.files.has(path) ? base.files.get(path).size : 0); }

  /* ---------------- sign in ---------------- */
  function prefill() {
    var c = null; try { c = JSON.parse(sget("localStorage", CFG_KEY) || "null"); } catch (e) {}
    var host = location.hostname, seg = location.pathname.split("/").filter(Boolean);
    var guessOwner = /\.github\.io$/i.test(host) ? host.replace(/\.github\.io$/i, "") : "";
    var guessRepo = guessOwner ? (seg.length > 1 ? seg[0] : guessOwner + ".github.io") : "sashen-portfolio";
    $("#c-owner").value = (c && c.owner) || guessOwner;
    $("#c-repo").value = (c && c.repo) || guessRepo;
  }

  function showError(el, msg) { el.textContent = msg; el.hidden = !msg; }

  async function connect(newApi, owner, repo) {
    api = newApi; cfg.owner = owner; cfg.repo = repo;
    var info = await api.repo();
    cfg.branch = info.default_branch || "main";
    await load();
  }

  async function load() {
    var ref = await api.ref(cfg.branch);
    var commit = await api.commit(ref.object.sha);
    var tree = await api.tree(commit.tree.sha);
    base.commit = ref.object.sha; base.tree = commit.tree.sha;
    base.files = new Map();
    tree.tree.forEach(function (e) { if (e.type === "blob") base.files.set(e.path, { sha: e.sha, size: e.size || 0 }); });
    var d = { version: 1, projects: [] };
    if (base.files.has(DATA_PATH)) {
      var b = await api.blob(base.files.get(DATA_PATH).sha);
      try { d = JSON.parse(b64ToText(b.content)); } catch (e) { throw new Error("projects.json on GitHub isn’t valid. Fix or delete it on GitHub, then sign in again."); }
    }
    saved = normalize(d); data = clone(saved);
    content = null; savedContent = null; contentMissing = false;
    if (base.files.has(CONTENT_PATH)) {
      var cb = await api.blob(base.files.get(CONTENT_PATH).sha);
      try { content = JSON.parse(b64ToText(cb.content)); } catch (e) { throw new Error("content.json on GitHub isn’t valid. Fix it on GitHub, then sign in again."); }
      savedContent = clone(content);
    } else {
      // Not in the repository yet: start from the copy that ships with this page, and create it on the next save.
      try { var r = await fetch(CONTENT_PATH, { cache: "no-store" }); if (r.ok) { content = await r.json(); savedContent = clone(content); contentMissing = !api.demo; } } catch (e) {}
    }
    if (!api.demo && !base.files.has("index.html")) toast("This repository has no index.html. Is it the right one?", 6000);
  }

  $("#connect-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var owner = $("#c-owner").value.trim(), repo = $("#c-repo").value.trim(), token = $("#c-token").value.trim();
    var err = $("#c-err");
    if (!/^[A-Za-z0-9-]{1,39}$/.test(owner)) return showError(err, "Enter your GitHub username.");
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(repo)) return showError(err, "Enter the repository name, e.g. sashen-portfolio.");
    if (token.length < 20) return showError(err, "Paste your access key.");
    showError(err, "");
    var btn = $("#c-submit"); btn.disabled = true; btn.textContent = "Signing in…";
    try {
      await connect(GitHub(owner, repo, token), owner, repo);
      var remember = $("#c-remember").checked;
      sset("localStorage", CFG_KEY, JSON.stringify({ owner: owner, repo: repo }));
      sset(remember ? "localStorage" : "sessionStorage", TOKEN_KEY, token);
      sset(remember ? "sessionStorage" : "localStorage", TOKEN_KEY, null);
      $("#c-token").value = "";
      openApp();
    } catch (ex) { showError(err, friendly(ex)); api = null; }
    finally { btn.disabled = false; btn.textContent = "Sign in →"; }
  });

  $("#demo-btn").addEventListener("click", async function () {
    await connect(DemoGitHub(), "demo", "sashen-portfolio");
    openApp();
  });

  function openApp() {
    $("#connect-view").hidden = true; $("#app-view").hidden = false;
    $("#demo-banner").hidden = !api.demo;
    $("#view-site").hidden = api.demo;
    openState = {}; $("#cform").textContent = ""; if (!$("#tab-content").hidden) renderContentForm();
    $("#repo-label").textContent = api.demo ? "Demo repository" : cfg.owner + "/" + cfg.repo + " · " + cfg.branch;
    render();
  }

  $("#signout").addEventListener("click", function () {
    if (changes().dirty && !confirm("You have unsaved changes. Sign out and lose them?")) return;
    sset("localStorage", TOKEN_KEY, null); sset("sessionStorage", TOKEN_KEY, null);
    api = null; pending.clear(); previews.forEach(function (u) { URL.revokeObjectURL(u); }); previews.clear();
    data = { version: 1, projects: [] }; saved = clone(data); content = savedContent = null; contentMissing = false;
    $("#app-view").hidden = true; $("#connect-view").hidden = false; prefill();
  });

  /* ---------------- dashboard ---------------- */
  function coverEl(p) {
    var m = p.media[0];
    if (!m) return h("span", { class: "noimg", text: "NO MEDIA" });
    if (m.type === "image") return h("img", { src: srcFor(m.src), alt: "", loading: "lazy" });
    if (m.type === "video") return m.poster ? h("img", { src: srcFor(m.poster), alt: "", loading: "lazy" }) : h("video", { src: srcFor(m.src), muted: true, preload: "metadata", playsinline: true });
    if (m.type === "youtube") return h("img", { src: "https://img.youtube.com/vi/" + m.id + "/hqdefault.jpg", alt: "", loading: "lazy" });
    return h("span", { class: "noimg", text: "▶ VIMEO" });
  }

  function render() {
    var list = $("#project-list"); list.textContent = "";
    var n = data.projects.length;
    data.projects.forEach(function (p, i) {
      var vids = p.media.filter(function (m) { return m.type !== "image"; }).length;
      list.appendChild(h("article", { class: "pcard" },
        h("div", { class: "pcard__cover" }, coverEl(p),
          h("span", { class: "chip" + (p.status === "draft" ? " chip--draft" : ""), text: p.status === "draft" ? "Draft" : "Published" }),
          h("span", { class: "chip chip--count", text: p.media.length + " item" + (p.media.length === 1 ? "" : "s") + (vids ? " · ▶" : "") })),
        h("div", { class: "pcard__body" },
          h("div", { class: "pcard__title", text: p.title || "Untitled" }),
          h("div", { class: "pcard__meta mono", text: [p.category, p.brand, p.year].filter(Boolean).join(" · ") || "No details yet" }),
          h("div", { class: "pcard__actions" },
            h("button", { class: "btn btn--ink", type: "button", onclick: function () { openEditor(i); } }, "Edit"),
            h("button", { class: "icon-btn", type: "button", title: "Move earlier", "aria-label": "Move " + p.title + " earlier", disabled: i === 0, onclick: function () { move(data.projects, i, -1); render(); } }, "←"),
            h("button", { class: "icon-btn", type: "button", title: "Move later", "aria-label": "Move " + p.title + " later", disabled: i === n - 1, onclick: function () { move(data.projects, i, 1); render(); } }, "→"),
            h("button", { class: "icon-btn danger", type: "button", title: "Delete", "aria-label": "Delete " + p.title, onclick: function () {
              if (!confirm("Delete “" + (p.title || "Untitled") + "”? Its images and videos will be removed from GitHub when you save.")) return;
              data.projects.splice(i, 1); render();
            } }, "✕")))));
    });
    $("#list-empty").hidden = n > 0;
    var pub = data.projects.filter(function (p) { return p.status !== "draft"; }).length;
    $("#stat-pub").textContent = pub; $("#stat-draft").textContent = n - pub;
    var total = 0; usedPaths(data, content).forEach(function (p) { total += sizeOf(p); });
    $("#stat-size").textContent = mb(total);
    updateBar();
  }
  function updateBar() {
    var c = changes();
    $("#savebar").hidden = !c.dirty;
    var bits = [];
    if (c.up.length) bits.push(c.up.length + " new file" + (c.up.length > 1 ? "s" : "") + " (" + mb(c.bytes) + ")");
    if (c.del.length) bits.push(c.del.length + " file" + (c.del.length > 1 ? "s" : "") + " to remove");
    if (c.content) bits.push("website text");
    $("#savebar-detail").textContent = bits.join(" · ");
  }
  function move(arr, i, d) { var j = i + d; if (j < 0 || j >= arr.length) return; var t = arr[i]; arr[i] = arr[j]; arr[j] = t; }

  $("#new-project").addEventListener("click", function () { openEditor(-1); });
  $("#discard").addEventListener("click", function () {
    if (!confirm("Discard all unsaved changes?")) return;
    data = clone(saved); if (savedContent) content = clone(savedContent); renderContentForm(); render(); toast("Changes discarded.");
  });
  window.addEventListener("beforeunload", function (e) { if (api && changes().dirty) { e.preventDefault(); e.returnValue = ""; } });

  /* ---------------- editor ---------------- */
  var editing = -1, draft = null, busy = 0;

  function fillLists() {
    var cats = CATEGORIES.slice(), brands = BRANDS.slice();
    data.projects.forEach(function (p) {
      if (p.category && cats.indexOf(p.category) < 0) cats.push(p.category);
      if (p.brand && brands.indexOf(p.brand) < 0) brands.push(p.brand);
    });
    var cl = $("#cat-list"), bl = $("#brand-list"); cl.textContent = ""; bl.textContent = "";
    cats.forEach(function (c) { cl.appendChild(h("option", { value: c })); });
    brands.forEach(function (b) { bl.appendChild(h("option", { value: b })); });
  }

  function openEditor(i) {
    editing = i;
    draft = i >= 0 ? clone(data.projects[i]) : { id: "p" + Date.now().toString(36) + rand(4), title: "", category: "", brand: "", year: String(new Date().getFullYear()), tools: "", description: "", link: "", status: "published", media: [] };
    $("#ed-heading").textContent = i >= 0 ? "Edit project" : "New project";
    $("#ed-title").value = draft.title; $("#ed-category").value = draft.category; $("#ed-brand").value = draft.brand;
    $("#ed-year").value = draft.year; $("#ed-tools").value = draft.tools; $("#ed-desc").value = draft.description; $("#ed-link").value = draft.link;
    $$("input[name=status]").forEach(function (r) { r.checked = r.value === draft.status; });
    $("#ed-embed").value = ""; showError($("#ed-err"), ""); showError($("#media-err"), "");
    fillLists(); renderMedia();
    $("#editor").hidden = false; document.body.style.overflow = "hidden";
    setTimeout(function () { $("#ed-title").focus(); }, 60);
  }
  function closeEditor() { $("#editor").hidden = true; document.body.style.overflow = ""; draft = null; }
  $("#ed-close").addEventListener("click", closeEditor);
  $("#ed-cancel").addEventListener("click", closeEditor);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !$("#editor").hidden && !busy) closeEditor(); });

  function mediaLabel(m) {
    if (m.type === "youtube") return "YouTube video";
    if (m.type === "vimeo") return "Vimeo video";
    return m.src.replace(WORK_DIR, "");
  }
  function renderMedia() {
    var ul = $("#ed-media"); ul.textContent = "";
    draft.media.forEach(function (m, i) {
      var thumb;
      if (m.type === "image") thumb = h("img", { src: srcFor(m.src), alt: "" });
      else if (m.type === "video") thumb = m.poster ? h("img", { src: srcFor(m.poster), alt: "" }) : h("video", { src: srcFor(m.src), muted: true, preload: "metadata" });
      else if (m.type === "youtube") thumb = h("img", { src: "https://img.youtube.com/vi/" + m.id + "/default.jpg", alt: "" });
      var size = m.src ? sizeOf(m.src) + (m.poster ? sizeOf(m.poster) : 0) : 0;
      var kind = m.type === "image" ? "Image" : m.type === "video" ? "Video" : "Link";
      ul.appendChild(h("li", { class: "mitem" },
        h("div", { class: "mitem__thumb" }, thumb, m.type !== "image" ? h("span", { class: "play", text: "▶" }) : null),
        h("div", null,
          h("div", { class: "mitem__name" }, mediaLabel(m), i === 0 ? h("span", { class: "mitem__cover", text: "Cover" }) : null),
          h("div", { class: "mitem__sub", text: kind + (size ? " · " + mb(size) : "") + (m.src && pending.has(m.src) ? " · not uploaded yet" : "") })),
        h("div", { class: "mitem__btns" },
          h("button", { type: "button", class: "icon-btn", "aria-label": "Move up", disabled: i === 0, onclick: function () { move(draft.media, i, -1); renderMedia(); } }, "↑"),
          h("button", { type: "button", class: "icon-btn", "aria-label": "Move down", disabled: i === draft.media.length - 1, onclick: function () { move(draft.media, i, 1); renderMedia(); } }, "↓"),
          h("button", { type: "button", class: "icon-btn danger", "aria-label": "Remove " + mediaLabel(m), onclick: function () { draft.media.splice(i, 1); renderMedia(); } }, "✕"))));
    });
    if (busy) ul.appendChild(h("li", { class: "mitem is-busy" }, h("div", { class: "mitem__thumb" }, h("span", { class: "play", text: "…" })), h("div", { class: "mitem__name", text: "Preparing " + busy + " file" + (busy > 1 ? "s" : "") + "…" })));
  }

  function newPath(name, ext) {
    var stem = slug(name.replace(/\.[^.]+$/, "")) || "media", p;
    do { p = WORK_DIR + stem + "-" + rand(6) + "." + ext; } while (base.files.has(p) || pending.has(p));
    return p;
  }
  function addPending(path, blob) { pending.set(path, blob); previews.set(path, URL.createObjectURL(blob)); }

  function loadImage(file) {
    if (window.createImageBitmap) return createImageBitmap(file);
    return new Promise(function (res, rej) {
      var u = URL.createObjectURL(file), img = new Image();
      img.onload = function () { res(img); }; img.onerror = function () { URL.revokeObjectURL(u); rej(new Error("bad image")); }; img.src = u;
    });
  }
  function canvasBlob(c, type, q) { return new Promise(function (r) { c.toBlob(r, type, q); }); }

  async function processImage(file) {
    if (file.type === "image/gif") {
      if (file.size > MAX_GIF) throw new Error(file.name + " is over 15 MB. Export a smaller GIF or use an MP4 video.");
      return { blob: file, ext: "gif" };
    }
    if (file.size > MAX_IMAGE_IN) throw new Error(file.name + " is over 40 MB. Export a smaller version first.");
    var img = await loadImage(file).catch(function () { throw new Error(file.name + " couldn’t be opened as an image."); });
    var w = img.width, hgt = img.height, scale = Math.min(1, IMG_MAX_SIDE / Math.max(w, hgt));
    var extOf = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };
    if (scale === 1 && file.size <= 600 * 1024 && extOf[file.type]) return { blob: file, ext: extOf[file.type] };
    var c = document.createElement("canvas");
    c.width = Math.round(w * scale); c.height = Math.round(hgt * scale);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    if (img.close) img.close();
    var out = await canvasBlob(c, "image/webp", 0.86);
    if (out && out.type === "image/webp") return { blob: out, ext: "webp" };
    out = await canvasBlob(c, "image/jpeg", 0.88);
    return { blob: out, ext: "jpg" };
  }

  function videoPoster(file) {
    return new Promise(function (res) {
      var v = document.createElement("video"), url = URL.createObjectURL(file), done = false;
      function fin(b) { if (done) return; done = true; URL.revokeObjectURL(url); v.removeAttribute("src"); v.load(); res(b); }
      setTimeout(function () { fin(null); }, 10000);
      v.muted = true; v.playsInline = true; v.preload = "auto";
      v.onloadeddata = function () { try { v.currentTime = Math.min(0.5, (v.duration || 1) / 4); } catch (e) { fin(null); } };
      v.onseeked = function () {
        var s = Math.min(1, 1600 / Math.max(v.videoWidth || 1, v.videoHeight || 1)), c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(v.videoWidth * s)); c.height = Math.max(1, Math.round(v.videoHeight * s));
        try { c.getContext("2d").drawImage(v, 0, 0, c.width, c.height); } catch (e) { return fin(null); }
        canvasBlob(c, "image/webp", 0.82).then(function (b) { fin(b && b.size ? b : null); });
      };
      v.onerror = function () { fin(null); };
      v.src = url;
    });
  }

  async function addFiles(files) {
    var errs = [];
    var list = Array.prototype.slice.call(files || []);
    busy += list.length; renderMedia();
    for (var i = 0; i < list.length; i++) {
      var f = list[i], target = draft;
      try {
        if (/^video\/(mp4|webm)$/.test(f.type)) {
          if (f.size > MAX_VIDEO) throw new Error(f.name + " is " + mb(f.size) + ". Videos must be under 50 MB: compress it, or upload it to YouTube/Vimeo and paste the link.");
          var vp = newPath(f.name, f.type === "video/webm" ? "webm" : "mp4");
          var poster = await videoPoster(f);
          addPending(vp, f);
          var item = { type: "video", src: vp };
          if (poster) { var pp = newPath(f.name + "-poster", "webp"); addPending(pp, poster); item.poster = pp; }
          if (target) target.media.push(item);
        } else if (/^video\//.test(f.type) || /\.(mov|avi|mkv)$/i.test(f.name)) {
          throw new Error(f.name + ": browsers can’t play this format. Export it as MP4 (H.264).");
        } else if (/^image\/(jpeg|png|webp|gif|avif)$/.test(f.type)) {
          var r = await processImage(f), ip = newPath(f.name, r.ext);
          addPending(ip, r.blob);
          if (target) target.media.push({ type: "image", src: ip });
        } else {
          throw new Error(f.name + " isn’t a supported file. Use JPG, PNG, WebP, GIF, MP4 or WebM.");
        }
      } catch (e) { errs.push(e.message); }
      busy--; if (draft) renderMedia();
    }
    showError($("#media-err"), errs.join(" "));
  }

  $("#ed-files").addEventListener("change", function (e) { addFiles(e.target.files); e.target.value = ""; });
  var drop = $("#drop");
  ["dragenter", "dragover"].forEach(function (t) { drop.addEventListener(t, function (e) { e.preventDefault(); drop.classList.add("is-over"); }); });
  ["dragleave", "drop"].forEach(function (t) { drop.addEventListener(t, function () { drop.classList.remove("is-over"); }); });
  drop.addEventListener("drop", function (e) { e.preventDefault(); addFiles(e.dataTransfer.files); });

  function parseEmbed(u) {
    var m = String(u).match(/(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
    if (m) return { type: "youtube", id: m[1] };
    m = String(u).match(/vimeo\.com\/(?:video\/|channels\/[^/]+\/|groups\/[^/]+\/videos\/)?(\d{6,12})/);
    if (m) return { type: "vimeo", id: m[1] };
    return null;
  }
  $("#ed-embed-add").addEventListener("click", function () {
    var v = $("#ed-embed").value.trim(), m = parseEmbed(v);
    if (!m) return showError($("#media-err"), "That doesn’t look like a YouTube or Vimeo video link.");
    showError($("#media-err"), ""); draft.media.push(m); $("#ed-embed").value = ""; renderMedia();
  });

  $("#ed-form").addEventListener("submit", function (e) {
    e.preventDefault();
    if (busy) return showError($("#ed-err"), "Wait for your files to finish preparing.");
    draft.title = $("#ed-title").value.trim(); draft.category = $("#ed-category").value.trim();
    draft.brand = $("#ed-brand").value.trim(); draft.year = $("#ed-year").value.trim();
    draft.tools = $("#ed-tools").value.trim(); draft.description = $("#ed-desc").value.trim();
    draft.link = $("#ed-link").value.trim();
    draft.status = ($("input[name=status]:checked") || {}).value === "draft" ? "draft" : "published";
    var problems = [];
    if (!draft.title) problems.push("a title");
    if (draft.year && !/^(19|20)\d\d$/.test(draft.year)) problems.push("a 4-digit year (or leave it empty)");
    if (draft.link && !/^https:\/\/[^\s]+\.[^\s]+$/.test(draft.link)) problems.push("a link starting with https:// (or leave it empty)");
    if (draft.status === "published") {
      if (!draft.category) problems.push("a category");
      if (!draft.media.length) problems.push("at least one image or video");
    }
    if (problems.length) return showError($("#ed-err"), "Please add " + problems.join(", ") + "." + (draft.status === "published" ? " Or save it as a Draft for now." : ""));
    if (editing >= 0) data.projects[editing] = draft; else data.projects.unshift(draft);
    closeEditor(); render();
    toast("Done. Press “Save & publish” to put it online.");
  });

  /* ---------------- website text & details (content.json) ---------------- */
  var STYLE_OPTS = [["paper", "Light card"], ["ink", "Black card"], ["lime", "Lime card"]];
  var SCHEMA = [
    { title: "Page title & Google", hint: "What shows in the browser tab and in Google results", fields: [
      { p: "seo.title", l: "Browser tab & Google title" },
      { p: "seo.description", l: "Google description", t: "textarea", h: "One or two sentences, about 150 characters." }] },
    { title: "Your details", hint: "Name, photo and contact details used across the site", fields: [
      { p: "person.name", l: "Full name" },
      { row: [{ p: "person.first", l: "Big name — line 1" }, { p: "person.last", l: "Big name — line 2 (outlined)" }] },
      { p: "person.portrait", l: "Portrait photo", t: "image", h: "Use a photo with the background removed (PNG or WebP), at least 900px tall." },
      { p: "person.photoCaption", l: "Photo caption (About section)" },
      { row: [{ p: "person.email", l: "Email" }, { p: "person.phone", l: "Phone (as shown)" }] },
      { row: [{ p: "person.whatsapp", l: "WhatsApp number", h: "Digits with country code, e.g. 94711598887" }, { p: "person.location", l: "Based in" }] },
      { row: [{ p: "person.linkedin", l: "LinkedIn link", h: "Starts with https://" }, { p: "person.linkedinLabel", l: "LinkedIn text shown" }] }] },
    { title: "Hero", hint: "The top of the page", fields: [
      { row: [{ p: "hero.label", l: "Small label" }, { p: "hero.status", l: "Status line" }] },
      { p: "hero.available", l: "Show the pulsing “available” dot", t: "toggle" },
      { p: "hero.lead", l: "Intro sentence", t: "textarea" },
      { row: [{ p: "hero.rolesLabel", l: "Label before rotating roles" }, { p: "hero.cta", l: "Round button text" }] },
      { p: "hero.roles", l: "Rotating roles", t: "lines", h: "One per line." },
      { p: "hero.stickers", l: "Stickers on the photo", t: "lines", h: "Up to 3, one per line." }] },
    { title: "Scrolling strip", hint: "The lime strip under the hero", fields: [
      { p: "marquee", l: "Words in the strip", t: "lines", h: "One per line. They're joined with ✦." }] },
    { title: "About", hint: "Statement, story, numbers and interests", fields: [
      { p: "about.label", l: "Section name" },
      { p: "about.statement", l: "Big statement (lights up word by word)", t: "textarea" },
      { p: "about.big", l: "Headline paragraph", t: "textarea" },
      { p: "about.paragraphs", l: "Paragraphs", t: "strings", item: "Paragraph", h: "" },
      { p: "about.stats", l: "Numbers", t: "repeat", item: "Number", title: function (x) { return (x.value || "") + (x.suffix || "") + " — " + (x.label || ""); },
        blank: { value: "", suffix: "", label: "" }, fields: [{ row: [{ k: "value", l: "Number", h: "e.g. 3 or 3.30 (it counts up)" }, { k: "suffix", l: "After the number", h: "e.g. yrs, +, %" }] }, { k: "label", l: "Label" }] },
      { p: "about.interests", l: "Interests (chips)", t: "lines", h: "One per line." }] },
    { title: "Experience", hint: "Your jobs and roles", fields: [
      { row: [{ p: "experience.label", l: "Section name" }, { p: "experience.title1", l: "Heading — line 1" }] },
      { p: "experience.title2", l: "Heading — line 2 (outlined)" },
      { p: "experience.items", l: "Roles", t: "repeat", item: "Role", title: function (x) { return (x.company || "New role") + (x.role ? " — " + x.role : ""); },
        blank: { company: "", role: "", meta: "", tag: "", style: "paper", points: [] }, fields: [
          { row: [{ k: "company", l: "Company" }, { k: "role", l: "Job title" }] },
          { row: [{ k: "meta", l: "Time & place", h: "e.g. 2 years — Present · Remote" }, { k: "tag", l: "Badge", h: "e.g. Current (leave empty for none)" }] },
          { k: "style", l: "Card colour", t: "select", o: STYLE_OPTS },
          { k: "points", l: "What you did", t: "lines", h: "One point per line." }] }] },
    { title: "Work section", hint: "Headings around your projects", fields: [
      { row: [{ p: "work.label", l: "Section name" }, { p: "work.title1", l: "Heading — line 1" }] },
      { p: "work.title2", l: "Heading — line 2 (outlined)" },
      { row: [{ p: "work.emptyTitle", l: "Text when there are no projects" }, { p: "work.emptyText", l: "Small text under it" }] }] },
    { title: "Brands", hint: "Brands you've worked with (click one to filter work)", fields: [
      { p: "brands.label", l: "Section name" },
      { p: "brands.items", l: "Brands", t: "repeat", item: "Brand", title: function (x) { return x.name || "New brand"; }, blank: { name: "", tag: "" },
        fields: [{ row: [{ k: "name", l: "Brand name", h: "Use the same name as in your projects' Brand field" }, { k: "tag", l: "Small tag" }] }] }] },
    { title: "Skills", hint: "Skill tiles", fields: [
      { row: [{ p: "skills.label", l: "Section name" }, { p: "skills.title1", l: "Heading — line 1" }] },
      { p: "skills.title2", l: "Heading — line 2 (outlined)" },
      { p: "skills.groups", l: "Skill tiles", t: "repeat", item: "Tile", title: function (x) { return x.title || "New tile"; },
        blank: { icon: "✦ New", title: "", style: "paper", size: "normal", items: [] }, fields: [
          { row: [{ k: "icon", l: "Small label", h: "e.g. ◐ Creative" }, { k: "title", l: "Title" }] },
          { row: [{ k: "style", l: "Colour", t: "select", o: STYLE_OPTS }, { k: "size", l: "Size", t: "select", o: [["normal", "Normal"], ["tall", "Tall"], ["wide", "Wide"]] }] },
          { k: "items", l: "Skills", t: "lines", h: "One per line. Add a level after a bar: Photoshop | Intermediate" }] }] },
    { title: "Education", hint: "Studies, training and certificates", fields: [
      { p: "education.label", l: "Section name" },
      { p: "education.items", l: "Education", t: "repeat", item: "Entry", title: function (x) { return x.title || "New entry"; },
        blank: { year: "", title: "", detail: "", tag: "" }, fields: [
          { row: [{ k: "year", l: "Year / when" }, { k: "tag", l: "Badge", h: "e.g. Completed" }] },
          { k: "title", l: "Qualification" }, { k: "detail", l: "Details", t: "textarea" }] },
      { p: "education.certs", l: "Training & certificates", t: "repeat", item: "Certificate", title: function (x) { return x.title || "New certificate"; },
        blank: { kind: "Course", title: "", detail: "" }, fields: [{ row: [{ k: "kind", l: "Type", h: "e.g. Course, Training" }, { k: "title", l: "Title" }] }, { k: "detail", l: "Details" }] }] },
    { title: "Contact", hint: "The big closing call to action", fields: [
      { p: "contact.label", l: "Section name" },
      { row: [{ p: "contact.line1", l: "Big text — line 1" }, { p: "contact.line2", l: "Line 2 (outlined)" }] },
      { row: [{ p: "contact.line3", l: "Line 3" }, { p: "contact.button", l: "Send button text" }] },
      { p: "contact.formNote", l: "Note under the form" }] },
    { title: "Footer", hint: "Bottom of the page", fields: [
      { p: "footer.marquee", l: "Big scrolling words", t: "lines", h: "One per line." },
      { p: "footer.credit", l: "Credit line" }] }
  ];

  function getAt(obj, path) { return path.split(".").reduce(function (o, k) { return o == null ? undefined : o[k]; }, obj); }
  function setAt(obj, path, val) {
    var ks = path.split("."), o = obj;
    for (var i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null || typeof o[ks[i]] !== "object") o[ks[i]] = {}; o = o[ks[i]]; }
    o[ks[ks.length - 1]] = val;
  }
  function linesOf(v) { return String(v).split("\n").map(function (x) { return x.trim(); }).filter(Boolean); }
  var openState = {};

  // One input bound to get/set functions.
  function input(f, get, set, key) {
    var t = f.t || "text", v = get();
    if (t === "toggle") {
      var cb = h("input", { type: "checkbox" }); cb.checked = v !== false;
      cb.addEventListener("change", function () { set(cb.checked); updateBar(); });
      return h("label", { class: "cf cf--toggle" }, cb, f.l);
    }
    var el;
    if (t === "textarea") { el = h("textarea", { rows: "3", maxlength: "2000" }); el.value = v || ""; el.addEventListener("input", function () { set(el.value); updateBar(); }); }
    else if (t === "lines") {
      var arr = Array.isArray(v) ? v : [];
      el = h("textarea", { class: "lines", rows: String(Math.min(12, Math.max(3, arr.length + 1))) }); el.value = arr.join("\n");
      el.addEventListener("input", function () { set(linesOf(el.value)); updateBar(); });
    } else if (t === "select") {
      el = h("select"); f.o.forEach(function (o) { var op = h("option", { value: o[0], text: o[1] }); if ((v || f.o[0][0]) === o[0]) op.selected = true; el.appendChild(op); });
      el.addEventListener("change", function () { set(el.value); updateBar(); });
    } else if (t === "image") {
      return imageField(f, get, set);
    } else { el = h("input", { maxlength: "300", spellcheck: "true" }); el.value = v == null ? "" : v; el.addEventListener("input", function () { set(el.value); updateBar(); }); }
    return h("label", { class: "cf" }, h("span", { text: f.l }), el, f.h ? h("em", { text: f.h }) : null);
  }

  function imageField(f, get, set) {
    var v = get(), thumb = h("div", { class: "imgfield__thumb" }, h("img", { src: srcFor(v || "portrait.webp"), alt: "" }));
    var file = h("input", { type: "file", accept: "image/png,image/webp,image/jpeg" });
    var msg = h("em", { text: f.h || "" });
    file.addEventListener("change", async function () {
      var fl = file.files && file.files[0]; file.value = ""; if (!fl) return;
      msg.textContent = "Preparing…";
      try {
        var r = await processImage(fl), path = newPath("portrait", r.ext);
        addPending(path, r.blob); set(path); updateBar();
        thumb.firstChild.src = srcFor(path); msg.textContent = "New photo ready. Press Save & publish to put it online.";
      } catch (e) { msg.textContent = e.message; }
    });
    return h("div", { class: "cf" }, h("span", { text: f.l }),
      h("div", { class: "imgfield" }, thumb, h("div", { class: "cf" }, h("label", { class: "btn btn--ink" }, "Upload new photo", file), msg)));
  }

  function fieldsInto(box, fields, get, set) {
    fields.forEach(function (f) {
      if (f.row) { var g = h("div", { class: "cgrid" }); fieldsInto(g, f.row, get, set); box.appendChild(g); return; }
      var key = f.p || f.k;
      if (f.t === "repeat" || f.t === "strings") { box.appendChild(repeater(f, function () { return get(key); }, function (v) { set(key, v); }, key)); return; }
      box.appendChild(input(f, function () { return get(key); }, function (v) { set(key, v); }));
    });
  }

  function repeater(f, getList, setList, key) {
    var wrap = h("div", { class: "rep" });
    function draw() {
      wrap.textContent = "";
      var list = Array.isArray(getList()) ? getList() : [];
      wrap.appendChild(h("div", { class: "rep__label", text: f.l + " (" + list.length + ")" }));
      list.forEach(function (it, i) {
        var id = key + ":" + i;
        var title = f.t === "strings" ? (String(it).slice(0, 70) || "Empty") : f.title(it);
        var sum = h("summary", null, h("span", { class: "rn", text: String(i + 1).padStart(2, "0") }), h("b", { text: title }),
          h("button", { type: "button", class: "icon-btn", "aria-label": "Move up", disabled: i === 0, onclick: function (e) { e.preventDefault(); move(list, i, -1); setList(list); draw(); updateBar(); } }, "↑"),
          h("button", { type: "button", class: "icon-btn", "aria-label": "Move down", disabled: i === list.length - 1, onclick: function (e) { e.preventDefault(); move(list, i, 1); setList(list); draw(); updateBar(); } }, "↓"),
          h("button", { type: "button", class: "icon-btn danger", "aria-label": "Remove " + f.item, onclick: function (e) { e.preventDefault(); if (!confirm("Remove this " + f.item.toLowerCase() + "?")) return; list.splice(i, 1); setList(list); draw(); updateBar(); } }, "✕"));
        var body = h("div", { class: "ritem__body" });
        if (f.t === "strings") {
          body.appendChild(input({ l: f.item, t: "textarea" }, function () { return list[i]; }, function (v) { list[i] = v; setList(list); sum.querySelector("b").textContent = v.slice(0, 70) || "Empty"; }));
        } else {
          fieldsInto(body, f.fields, function (k) { return list[i][k]; }, function (k, v) { list[i][k] = v; setList(list); sum.querySelector("b").textContent = f.title(list[i]); });
        }
        var d = h("details", { class: "ritem" }, sum, body);
        if (openState[id]) d.open = true;
        d.addEventListener("toggle", function () { openState[id] = d.open; });
        wrap.appendChild(d);
      });
      wrap.appendChild(h("button", { type: "button", class: "btn rep__add", onclick: function () {
        var l = Array.isArray(getList()) ? getList() : []; l.push(f.t === "strings" ? "" : clone(f.blank)); setList(l); openState[key + ":" + (l.length - 1)] = true; draw(); updateBar();
      } }, "+ Add " + f.item.toLowerCase()));
    }
    draw();
    return wrap;
  }

  function renderContentForm() {
    var box = $("#cform"); box.textContent = "";
    $("#content-missing").hidden = !!content;
    if (!content) return;
    SCHEMA.forEach(function (sec, i) {
      var body = h("div", { class: "csec__body" });
      fieldsInto(body, sec.fields, function (p) { return getAt(content, p); }, function (p, v) { setAt(content, p, v); });
      var d = h("details", { class: "csec" }, h("summary", null, h("span", { class: "n", text: String(i + 1).padStart(2, "0") }), h("b", { text: sec.title }), h("small", { text: sec.hint })), body);
      if (openState["sec" + i]) d.open = true;
      d.addEventListener("toggle", function () { openState["sec" + i] = d.open; });
      box.appendChild(d);
    });
  }

  function contentProblems() {
    if (!content) return null;
    var P = content.person || {};
    if (!String(P.name || "").trim()) return "Add your full name under Website text → Your details.";
    if (P.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(P.email)) return "The email under Your details doesn’t look right.";
    if (P.linkedin && !/^https:\/\/[^\s]+$/.test(P.linkedin)) return "The LinkedIn link must start with https://";
    if (P.whatsapp && !/^\+?[\d\s-]{8,18}$/.test(P.whatsapp)) return "The WhatsApp number should be digits with the country code, like 94711598887.";
    return null;
  }

  $$(".tab").forEach(function (t) {
    t.addEventListener("click", function () {
      var which = t.getAttribute("data-tab");
      $$(".tab").forEach(function (x) { x.setAttribute("aria-selected", String(x === t)); });
      $("#tab-projects").hidden = which !== "projects";
      $("#tab-content").hidden = which !== "content";
      if (which === "content" && !$("#cform").children.length) renderContentForm();
    });
  });

  /* ---------------- save & publish ---------------- */
  function step(text, pct, detail) {
    $("#saving-step").textContent = text;
    if (pct != null) $("#saving-bar").style.width = Math.round(pct) + "%";
    $("#saving-detail").textContent = detail || "";
  }

  $("#save").addEventListener("click", async function () {
    var bad = data.projects.filter(function (p) { return p.status !== "draft" && (!p.title || !p.category || !p.media.length); });
    if (bad.length) { toast("“" + (bad[0].title || "Untitled") + "” needs a title, category and at least one image or video.", 5000); return; }
    var cp = contentProblems(); if (cp) { toast(cp, 6000); return; }
    $("#toast").hidden = true;
    var ov = $("#saving"), ok = $("#saving-ok");
    ov.hidden = false; ok.hidden = true;
    try {
      step("Checking GitHub for other changes…", 3);
      var ref = await api.ref(cfg.branch);
      if (ref.object.sha !== base.commit) {
        // Someone (or another device) saved since we loaded. Only continue if projects.json is untouched.
        var c = await api.commit(ref.object.sha), t = await api.tree(c.tree.sha), files = new Map();
        t.tree.forEach(function (e) { if (e.type === "blob") files.set(e.path, { sha: e.sha, size: e.size || 0 }); });
        var was = base.files.get(DATA_PATH), now = files.get(DATA_PATH), wasC = base.files.get(CONTENT_PATH), nowC = files.get(CONTENT_PATH);
        if ((was && was.sha) !== (now && now.sha) || (!contentMissing && (wasC && wasC.sha) !== (nowC && nowC.sha))) { var ce = new Error("Your projects or website text were changed from another device or on GitHub since you opened this page. Copy any text you need, reload the page and make your changes again."); ce.conflict = true; throw ce; }
        base.commit = ref.object.sha; base.tree = c.tree.sha; base.files = files;
      }
      var ch = changes(), entries = [], doneBytes = 0, total = ch.bytes || 1;
      for (var i = 0; i < ch.up.length; i++) {
        var path = ch.up[i], blob = pending.get(path);
        step("Uploading " + (i + 1) + " of " + ch.up.length + "…", 5 + 80 * doneBytes / total, path.replace(WORK_DIR, "") + " · " + mb(blob.size));
        var b64 = await blobToB64(blob);
        var res = await api.createBlob(b64);
        entries.push({ path: path, mode: "100644", type: "blob", sha: res.sha });
        doneBytes += blob.size;
      }
      ch.del.forEach(function (p) { entries.push({ path: p, mode: "100644", type: "blob", sha: null }); });
      step("Saving project list…", 88);
      var jsonText = JSON.stringify(data, null, 2) + "\n";
      var jb = await api.createBlob(await blobToB64(new Blob([jsonText], { type: "application/json" })));
      entries.push({ path: DATA_PATH, mode: "100644", type: "blob", sha: jb.sha });
      var cText = null, cbRes = null;
      if (ch.content) {
        step("Saving website text…", 91);
        cText = JSON.stringify(content, null, 2) + "\n";
        cbRes = await api.createBlob(await blobToB64(new Blob([cText], { type: "application/json" })));
        entries.push({ path: CONTENT_PATH, mode: "100644", type: "blob", sha: cbRes.sha });
      }
      step("Publishing…", 94);
      var tree = await api.createTree(base.tree, entries);
      var msg = "Portfolio update from admin" + (ch.up.length ? " · " + ch.up.length + " file(s) added" : "") + (ch.del.length ? " · " + ch.del.length + " removed" : "");
      var commit = await api.createCommit(msg, tree.sha, base.commit);
      await api.updateRef(cfg.branch, commit.sha);

      base.commit = commit.sha; base.tree = tree.sha;
      ch.up.forEach(function (p) { base.files.set(p, { sha: "", size: pending.get(p).size }); pending.delete(p); });
      ch.del.forEach(function (p) { base.files.delete(p); });
      base.files.set(DATA_PATH, { sha: jb.sha, size: jsonText.length });
      if (cbRes) { base.files.set(CONTENT_PATH, { sha: cbRes.sha, size: cText.length }); savedContent = clone(content); contentMissing = false; }
      pending.forEach(function (_, p) { URL.revokeObjectURL(previews.get(p)); previews.delete(p); });
      pending.clear();
      saved = clone(data);
      step("Saved ✓", 100, api.demo ? "Demo only: nothing was uploaded." : "Your website will show the changes in about 1–2 minutes. If you don’t see them, refresh the page.");
    } catch (e) {
      step("Couldn’t save", null, friendly(e));
      $("#saving-bar").style.width = "0";
    }
    ok.hidden = false; ok.focus();
    render();
  });
  $("#saving-ok").addEventListener("click", function () { $("#saving").hidden = true; });

  /* ---------------- start ---------------- */
  prefill();
  (async function resume() {
    var token = sget("sessionStorage", TOKEN_KEY) || sget("localStorage", TOKEN_KEY);
    var owner = $("#c-owner").value.trim(), repo = $("#c-repo").value.trim();
    if (!token || !owner || !repo) return;
    try { await connect(GitHub(owner, repo, token), owner, repo); openApp(); }
    catch (e) { showError($("#c-err"), friendly(e)); }
  })();
})();
