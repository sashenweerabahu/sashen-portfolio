/* SASHEN WEERABAHU — Portfolio v2 interactions. Plain JavaScript, no libraries. */
(function () {
  "use strict";
  var doc = document.documentElement;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var finePointer = window.matchMedia("(pointer: fine)").matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };

  /* ---------- Loader: counts to 100 once per visit ---------- */
  var loader = $("#loader");
  function ready() { doc.classList.add("ready"); }
  var seen = false;
  try { seen = sessionStorage.getItem("sw2-intro") === "1"; sessionStorage.setItem("sw2-intro", "1"); } catch (e) {}
  if (!loader || reduce || seen) {
    if (loader) loader.remove();
    requestAnimationFrame(ready);
  } else {
    var num = $("#loader-num"), start = performance.now(), dur = 1400;
    (function tick(now) {
      var t = Math.min(1, (now - start) / dur), eased = 1 - Math.pow(1 - t, 3);
      num.textContent = String(Math.round(eased * 100)).padStart(3, "0");
      if (t < 1) return requestAnimationFrame(tick);
      loader.classList.add("done");
      setTimeout(ready, 250);
      setTimeout(function () { loader.remove(); }, 1200);
    })(start);
  }

  /* ---------- Year + Sri Lanka clock ---------- */
  var y = $("#year"); if (y) y.textContent = new Date().getFullYear();
  var clock = $("#clock");
  function tickClock() {
    try { clock.textContent = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Colombo" }).format(new Date()); } catch (e) {}
  }
  if (clock) { tickClock(); setInterval(tickClock, 15000); }

  /* ---------- Header + mobile menu ---------- */
  var header = $("#header"), lastY = 0;
  window.addEventListener("scroll", function () {
    var sy = window.scrollY;
    header.classList.toggle("scrolled", sy > 40);
    header.classList.toggle("hide", sy > 600 && sy > lastY && !doc.classList.contains("menu-open"));
    lastY = sy;
  }, { passive: true });

  var burger = $("#burger"), menu = $("#menu");
  function setMenu(open) {
    doc.classList.toggle("menu-open", open);
    burger.setAttribute("aria-expanded", String(open));
    burger.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    menu.setAttribute("aria-hidden", String(!open));
    document.body.style.overflow = open ? "hidden" : "";
  }
  burger.addEventListener("click", function () { setMenu(!doc.classList.contains("menu-open")); });
  $$("#menu a").forEach(function (a) { a.addEventListener("click", function () { setMenu(false); }); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { setMenu(false); closeViewer(); } });

  /* ---------- Custom cursor ---------- */
  var cursor = $("#cursor"), cursorLabel = $("#cursor-label");
  if (cursor && finePointer && !reduce) {
    var mx = -100, my = -100, cx = -100, cy = -100;
    window.addEventListener("pointermove", function (e) {
      mx = e.clientX; my = e.clientY;
      var t = e.target.closest ? e.target.closest("[data-hover], a, button, .card") : null;
      var label = t ? (t.getAttribute("data-hover") || (t.classList.contains("card") ? "View" : "")) : "";
      cursor.classList.toggle("is-hover", !!t && !label);
      cursor.classList.toggle("is-label", !!label);
      cursorLabel.textContent = label;
    }, { passive: true });
    (function loop() {
      cx += (mx - cx) * 0.2; cy += (my - cy) * 0.2;
      cursor.style.transform = "translate(" + cx + "px," + cy + "px)";
      requestAnimationFrame(loop);
    })();
  } else if (cursor) { cursor.remove(); }

  /* ---------- Magnetic buttons ---------- */
  if (finePointer && !reduce) $$(".magnetic").forEach(function (el) {
    el.addEventListener("pointermove", function (e) {
      var r = el.getBoundingClientRect();
      el.style.transform = "translate(" + ((e.clientX - r.left - r.width / 2) * 0.3) + "px," + ((e.clientY - r.top - r.height / 2) * 0.35) + "px)";
    });
    el.addEventListener("pointerleave", function () { el.style.transition = "transform .6s cubic-bezier(.16,1,.3,1)"; el.style.transform = ""; setTimeout(function () { el.style.transition = ""; }, 600); });
  });

  /* ---------- Hero: mouse parallax layers + colour on touch ---------- */
  var stage = $("#hero-stage"), layers = $$("[data-depth]", stage || document);
  if (stage && !reduce) {
    var px = 0, py = 0, tx = 0, ty = 0;
    if (finePointer) window.addEventListener("pointermove", function (e) {
      tx = (e.clientX / window.innerWidth - 0.5) * 2; ty = (e.clientY / window.innerHeight - 0.5) * 2;
    }, { passive: true });
    (function loop() {
      px += (tx - px) * 0.06; py += (ty - py) * 0.06;
      var scroll = Math.min(window.scrollY, window.innerHeight);
      layers.forEach(function (l) {
        var d = parseFloat(l.getAttribute("data-depth"));
        l.style.translate = (px * d * 28) + "px " + (py * d * 18 - scroll * d * 0.25) + "px";
      });
      requestAnimationFrame(loop);
    })();
  }
  var portrait = $(".hero__portrait");
  if (portrait && !finePointer) setTimeout(function () { portrait.classList.add("color"); }, 2400);

  /* ---------- Rotating roles ---------- */
  var roles = $("#roles");
  if (roles && !reduce) {
    var count = roles.children.length, i = 0;
    setInterval(function () {
      i++;
      roles.style.transition = "";
      roles.style.transform = "translateY(" + (-i * 1.1) + "em)";
      if (i === count - 1) setTimeout(function () { roles.style.transition = "none"; roles.style.transform = "translateY(0)"; i = 0; }, 750);
    }, 2400);
  }

  /* ---------- Statement: words light up as you scroll ---------- */
  var scrub = $(".scrub-words");
  if (scrub) {
    scrub.innerHTML = scrub.textContent.trim().split(/\s+/).map(function (w) { return '<span class="w">' + esc(w) + "</span>"; }).join(" ");
    var words = $$(".w", scrub);
    var updateWords = function () {
      var r = scrub.getBoundingClientRect(), vh = window.innerHeight;
      var p = reduce ? 1 : Math.min(1, Math.max(0, (vh * 0.85 - r.top) / (r.height + vh * 0.35)));
      var n = Math.round(p * words.length);
      words.forEach(function (w, k) { w.classList.toggle("on", k < n); });
    };
    window.addEventListener("scroll", updateWords, { passive: true }); updateWords();
  }

  /* ---------- Reveal on scroll ---------- */
  $$(".contact__line").forEach(function (l) { l.innerHTML = "<span>" + l.innerHTML + "</span>"; });
  var revealEls = $$(".reveal-up, .reveal-clip, .contact__big, .about__photo");
  if ("IntersectionObserver" in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add("in"); io.unobserve(en.target); } });
    }, { rootMargin: "0px 0px -8% 0px" });
    revealEls.forEach(function (el) { io.observe(el); });
  } else revealEls.forEach(function (el) { el.classList.add("in"); });

  /* ---------- Number counters ---------- */
  var counters = $$(".count");
  function runCount(el) {
    var to = parseFloat(el.getAttribute("data-to")), dec = parseInt(el.getAttribute("data-dec") || "0", 10), s = performance.now();
    if (reduce) { el.textContent = to.toFixed(dec); return; }
    (function step(now) {
      var t = Math.min(1, (now - s) / 1600), v = (1 - Math.pow(1 - t, 4)) * to;
      el.textContent = v.toFixed(dec);
      if (t < 1) requestAnimationFrame(step);
    })(s);
  }
  if ("IntersectionObserver" in window) {
    var co = new IntersectionObserver(function (en) { en.forEach(function (e) { if (e.isIntersecting) { runCount(e.target); co.unobserve(e.target); } }); }, { threshold: 0.6 });
    counters.forEach(function (c) { co.observe(c); });
  } else counters.forEach(runCount);

  /* ---------- Experience: vertical scroll drives a horizontal track ---------- */
  var xp = $("#experience"), track = $("#xp-track"), pin = $(".xp__pin");
  var wide = window.matchMedia("(min-width: 901px)");
  function sizeXp() {
    if (!xp || reduce || !wide.matches) { if (xp) { xp.style.height = ""; track.style.transform = ""; } return; }
    var distance = track.scrollWidth - (pin.clientWidth - track.offsetLeft) + 64;
    xp.style.height = (window.innerHeight + Math.max(0, distance)) + "px";
    xp.dataset.distance = Math.max(0, distance);
    moveXp();
  }
  function moveXp() {
    if (!xp || reduce || !wide.matches) return;
    var r = xp.getBoundingClientRect(), d = parseFloat(xp.dataset.distance || 0);
    var p = Math.min(1, Math.max(0, -r.top / (xp.offsetHeight - window.innerHeight || 1)));
    track.style.transform = "translate3d(" + (-p * d) + "px,0,0)";
  }
  window.addEventListener("scroll", moveXp, { passive: true });
  window.addEventListener("resize", sizeXp);
  window.addEventListener("load", sizeXp);
  sizeXp();

  /* ---------- Work: loaded from data/projects.json (written by admin.html) ---------- */
  var grid = $("#work-grid"), filters = $("#filters"), empty = $("#work-empty");
  var projects = [], state = { cat: "All", brand: null };
  var FILE = /^assets\/work\/[a-z0-9][a-z0-9._-]*$/, YT = /^[A-Za-z0-9_-]{11}$/, VIMEO = /^\d{6,12}$/;

  // Only accept media the admin page could have produced, so a bad entry can never inject anything.
  function cleanMedia(list) {
    return (Array.isArray(list) ? list : []).filter(function (m) {
      if (!m) return false;
      if (m.type === "image") return FILE.test(m.src || "");
      if (m.type === "video") return FILE.test(m.src || "") && (!m.poster || FILE.test(m.poster));
      if (m.type === "youtube") return YT.test(m.id || "");
      if (m.type === "vimeo") return VIMEO.test(m.id || "");
      return false;
    });
  }
  function coverHTML(m) {
    if (!m) return "";
    if (m.type === "image") return '<img src="' + esc(m.src) + '" alt="" loading="lazy">';
    if (m.type === "video") return '<video class="card__video" src="' + esc(m.src) + '"' + (m.poster ? ' poster="' + esc(m.poster) + '"' : "") + ' muted loop playsinline preload="metadata"></video>';
    if (m.type === "youtube") return '<img src="https://img.youtube.com/vi/' + esc(m.id) + '/hqdefault.jpg" alt="" loading="lazy">';
    return '<span class="card__play">▶</span>';
  }
  function isMotion(p) { return p.media.some(function (m) { return m.type !== "image"; }); }

  function renderFilters() {
    var cats = ["All"];
    projects.forEach(function (p) { if (p.category && cats.indexOf(p.category) < 0) cats.push(p.category); });
    var html = projects.length ? cats.map(function (c) {
      return '<button role="tab" data-cat="' + esc(c) + '" aria-selected="' + (c === state.cat && !state.brand) + '" data-hover>' + esc(c) + "</button>";
    }).join("") : "";
    if (state.brand) html += '<button role="tab" data-clear aria-selected="true" data-hover>' + esc(state.brand) + " ✕</button>";
    filters.innerHTML = html;
  }
  function renderGrid() {
    grid.innerHTML = projects.map(function (p, idx) {
      return '<button class="card" data-idx="' + idx + '" data-cat="' + esc(p.category || "") + '" data-brand="' + esc(p.brand || "") + '" aria-label="Open project: ' + esc(p.title) + '">' +
        '<div class="card__img">' + coverHTML(p.media[0]) + (isMotion(p) ? '<span class="card__tag mono">▶ Motion</span>' : "") + "</div>" +
        '<div class="card__row"><span class="card__title">' + esc(p.title) + '</span><span class="mono">' + esc([p.brand, p.year].filter(Boolean).join(" · ")) + "</span></div></button>";
    }).join("");
    // Video covers play only while on screen.
    if ("IntersectionObserver" in window && !reduce) {
      var vo = new IntersectionObserver(function (en) { en.forEach(function (e) { if (e.isIntersecting) { var pr = e.target.play(); if (pr && pr.catch) pr.catch(function () {}); } else e.target.pause(); }); }, { threshold: 0.3 });
      $$(".card__video", grid).forEach(function (v) { vo.observe(v); });
    }
    applyFilter();
  }
  function applyFilter() {
    var shown = 0;
    $$(".card", grid).forEach(function (c) {
      var ok = (state.cat === "All" || c.getAttribute("data-cat") === state.cat) && (!state.brand || c.getAttribute("data-brand") === state.brand);
      c.classList.toggle("hidden", !ok); if (ok) shown++;
    });
    empty.hidden = shown > 0;
    if (!shown && state.brand) empty.querySelector(".h3").textContent = state.brand + " — work coming soon.";
    else empty.querySelector(".h3").textContent = "New work is on its way.";
  }
  filters.addEventListener("click", function (e) {
    var b = e.target.closest("button"); if (!b) return;
    if (b.hasAttribute("data-clear")) state.brand = null; else { state.cat = b.getAttribute("data-cat"); state.brand = null; }
    renderFilters(); applyFilter();
  });
  $$("[data-brand]", $("#brands-list")).forEach(function (a) {
    a.addEventListener("click", function () { state.brand = a.getAttribute("data-brand"); state.cat = "All"; renderFilters(); applyFilter(); });
  });
  function setProjects(list) {
    projects = (Array.isArray(list) ? list : []).filter(function (p) { return p && p.title && p.status !== "draft"; })
      .map(function (p) { var q = Object.assign({}, p); q.media = cleanMedia(p.media); return q; });
    renderFilters(); renderGrid();
  }
  setProjects([]);
  fetch("data/projects.json", { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (d) { setProjects(d && d.projects); })
    .catch(function () { /* no data yet: the empty state stays */ });

  /* ---------- Project viewer ---------- */
  var viewer = $("#viewer"), lastFocus = null;
  function mediaHTML(m, title, k) {
    if (m.type === "image") return '<img src="' + esc(m.src) + '" alt="' + esc(title + " — image " + (k + 1)) + '" loading="lazy">';
    if (m.type === "video") return '<video src="' + esc(m.src) + '"' + (m.poster ? ' poster="' + esc(m.poster) + '"' : "") + ' controls playsinline preload="metadata"></video>';
    var src = m.type === "youtube" ? "https://www.youtube-nocookie.com/embed/" + m.id : "https://player.vimeo.com/video/" + m.id;
    return '<div class="embed"><iframe src="' + esc(src) + '" title="' + esc(title + " — video") + '" loading="lazy" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div>';
  }
  function openViewer(p) {
    lastFocus = document.activeElement;
    $("#viewer-title").textContent = p.title;
    $("#viewer-meta").textContent = [p.category, p.brand, p.year].filter(Boolean).join(" · ");
    $("#viewer-desc").textContent = p.description || "";
    $("#viewer-tools").textContent = p.tools ? "Tools — " + p.tools : "";
    var link = $("#viewer-link");
    if (p.link && /^https?:\/\//.test(p.link)) { link.href = p.link; link.hidden = false; } else link.hidden = true;
    $("#viewer-gallery").innerHTML = p.media.map(function (m, k) { return mediaHTML(m, p.title, k); }).join("");
    viewer.hidden = false; viewer.scrollTop = 0;
    document.body.style.overflow = "hidden";
    $("#viewer-close").focus();
  }
  function closeViewer() {
    if (!viewer || viewer.hidden) return;
    $$("video", viewer).forEach(function (v) { v.pause(); });
    $("#viewer-gallery").innerHTML = "";   // stops embedded players too
    viewer.hidden = true; document.body.style.overflow = "";
    if (lastFocus) lastFocus.focus();
  }
  grid.addEventListener("click", function (e) { var c = e.target.closest(".card"); if (c) openViewer(projects[+c.getAttribute("data-idx")]); });
  $("#viewer-close").addEventListener("click", closeViewer);

  /* ---------- Contact form → opens the visitor's email app ---------- */
  var form = $("#contact-form"), err = $("#form-err");
  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var v = function (n) { return (form.elements[n].value || "").trim(); };
    var problems = [];
    if (v("name").length < 2) problems.push("your name");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v("email"))) problems.push("a valid email");
    if (v("message").length < 10) problems.push("a message (10+ characters)");
    if (problems.length) { err.textContent = "Please add " + problems.join(", ") + "."; err.hidden = false; return; }
    err.hidden = true;
    var body = v("message") + "\n\n— " + v("name") + " (" + v("email") + ")";
    window.location.href = "mailto:sashenweerabahu92@gmail.com?subject=" + encodeURIComponent(v("subject") || "Website enquiry") + "&body=" + encodeURIComponent(body);
  });
})();
