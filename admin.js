/* =========================================================================
   SW Studio: admin panel for the GitHub Pages portfolio.

   How it works:
   - You sign in with a fine-grained GitHub access key that can only change
     this one repository. The key stays in this browser (session storage, or
     local storage if you tick "Keep me signed in"). It is never written into
     the website's files.
   - Projects live in data/projects.json. Images and videos go into assets/work/.
   - "Save & publish" uploads new files, removes files you deleted and updates
     projects.json in ONE commit. GitHub Pages then rebuilds the site (~1–2 min).
   ========================================================================= */
(function () {
  "use strict";

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  var DATA_PATH = "data/projects.json";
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
  function usedPaths(d) {
    var s = new Set();
    d.projects.forEach(function (p) { p.media.forEach(function (m) { if (m.src) s.add(m.src); if (m.poster) s.add(m.poster); }); });
    return s;
  }
  function changes() {
    var now = usedPaths(data), before = usedPaths(saved), up = [], del = [], bytes = 0;
    now.forEach(function (p) { if (pending.has(p)) { up.push(p); bytes += pending.get(p).size; } });
    before.forEach(function (p) { if (!now.has(p) && base.files.has(p)) del.push(p); });
    var jsonChanged = JSON.stringify(data) !== JSON.stringify(saved);
    return { up: up, del: del, bytes: bytes, dirty: jsonChanged || up.length > 0 || del.length > 0 };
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
      try { d = JSON.parse(b64ToText(b.content)); } catch (e) { throw new Error("data/projects.json on GitHub isn’t valid. Fix or delete it on GitHub, then sign in again."); }
    }
    saved = normalize(d); data = clone(saved);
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
    $("#repo-label").textContent = api.demo ? "Demo repository" : cfg.owner + "/" + cfg.repo + " · " + cfg.branch;
    render();
  }

  $("#signout").addEventListener("click", function () {
    if (changes().dirty && !confirm("You have unsaved changes. Sign out and lose them?")) return;
    sset("localStorage", TOKEN_KEY, null); sset("sessionStorage", TOKEN_KEY, null);
    api = null; pending.clear(); previews.forEach(function (u) { URL.revokeObjectURL(u); }); previews.clear();
    data = { version: 1, projects: [] }; saved = clone(data);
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
    var total = 0; usedPaths(data).forEach(function (p) { total += sizeOf(p); });
    $("#stat-size").textContent = mb(total);
    var c = changes();
    $("#savebar").hidden = !c.dirty;
    var bits = [];
    if (c.up.length) bits.push(c.up.length + " new file" + (c.up.length > 1 ? "s" : "") + " (" + mb(c.bytes) + ")");
    if (c.del.length) bits.push(c.del.length + " file" + (c.del.length > 1 ? "s" : "") + " to remove");
    $("#savebar-detail").textContent = bits.join(" · ");
  }
  function move(arr, i, d) { var j = i + d; if (j < 0 || j >= arr.length) return; var t = arr[i]; arr[i] = arr[j]; arr[j] = t; }

  $("#new-project").addEventListener("click", function () { openEditor(-1); });
  $("#discard").addEventListener("click", function () {
    if (!confirm("Discard all unsaved changes?")) return;
    data = clone(saved); render(); toast("Changes discarded.");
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

  /* ---------------- save & publish ---------------- */
  function step(text, pct, detail) {
    $("#saving-step").textContent = text;
    if (pct != null) $("#saving-bar").style.width = Math.round(pct) + "%";
    $("#saving-detail").textContent = detail || "";
  }

  $("#save").addEventListener("click", async function () {
    var bad = data.projects.filter(function (p) { return p.status !== "draft" && (!p.title || !p.category || !p.media.length); });
    if (bad.length) { toast("“" + (bad[0].title || "Untitled") + "” needs a title, category and at least one image or video.", 5000); return; }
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
        var was = base.files.get(DATA_PATH), now = files.get(DATA_PATH);
        if ((was && was.sha) !== (now && now.sha)) { var ce = new Error("Your projects were changed from another device or on GitHub since you opened this page. Copy any text you need, reload the page and make your changes again."); ce.conflict = true; throw ce; }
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
      step("Publishing…", 94);
      var tree = await api.createTree(base.tree, entries);
      var msg = "Portfolio update from admin" + (ch.up.length ? " · " + ch.up.length + " file(s) added" : "") + (ch.del.length ? " · " + ch.del.length + " removed" : "");
      var commit = await api.createCommit(msg, tree.sha, base.commit);
      await api.updateRef(cfg.branch, commit.sha);

      base.commit = commit.sha; base.tree = tree.sha;
      ch.up.forEach(function (p) { base.files.set(p, { sha: "", size: pending.get(p).size }); pending.delete(p); });
      ch.del.forEach(function (p) { base.files.delete(p); });
      base.files.set(DATA_PATH, { sha: jb.sha, size: jsonText.length });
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
