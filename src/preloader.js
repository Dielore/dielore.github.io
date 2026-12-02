// Chapter 0 · the slit. Classic inline script (copied into <head> at build): runs before any module loads.
// LOADING 000 → 100 counts real bytes of the first-frame bundle: each listed file adds its size when the browser
// reports it finished (Resource Timing). Then a 1px line draws at the logo's debug-path height and two ink shutters part.
// Any key, click, wheel or touch skips. Once the first-frame files and the page's startup chunks (__BYTES.startup)
// are in, it requests the 3D's files (__BYTES.world), so they never compete with the text. Second visit in a session: a 400 ms version. ?rec: stepped via window.__slit0(ms).
(function () {
  var d = document.documentElement;
  var path = location.pathname;
  if (path !== "/" && path !== "/index.html") return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var B = window.__BYTES;
  if (!B) return;
  var rec = /[?&]rec(&|=|$)/.test(location.search);
  var fast = false;
  try { fast = sessionStorage.getItem("dl-seen") === "1"; sessionStorage.setItem("dl-seen", "1"); } catch (e) {}
  d.classList.add("preload");
  var phone = matchMedia("(max-width: 860px)").matches;
  var files = B.files.filter(function (f) { return !f.media || (f.media === "phone") === phone; });
  var total = files.reduce(function (a, f) { return a + f.size; }, 0);
  var done = {}; // path -> responseEnd (ms since time origin)
  var doneAt = -1;
  var LINE = fast ? 150 : 600, OPEN = fast ? 250 : 700;
  var skipAt = -1, openAt = -1;

  var startup = {}, startupLeft = (B.startup || []).length;
  function scan(list) {
    list.forEach(function (e) {
      var u = new URL(e.name, location.href).pathname;
      if ((B.startup || []).indexOf(u) >= 0 && !startup[u]) { startup[u] = 1; startupLeft--; }
      files.forEach(function (f) { if (f.path === u && done[u] === undefined) done[u] = e.responseEnd || performance.now(); });
    });
    if (doneAt < 0 && files.every(function (f) { return done[f.path] !== undefined; })) {
      doneAt = Math.max.apply(null, files.map(function (f) { return done[f.path]; }));
    }
    if (doneAt >= 0 && startupLeft <= 0 && !rec && typeof hint === "function") hint();
  }
  try {
    new PerformanceObserver(function (l) { scan(l.getEntries()); }).observe({ type: "resource", buffered: true });
  } catch (e) { doneAt = 0; }
  // Safety: if a listed file is never requested, stop waiting once the page has loaded (shown value stays honest).
  window.addEventListener("load", function () { setTimeout(function () { if (doneAt < 0) doneAt = performance.now(); }, 1500); });

  // the first-frame files are in: now request the 3D's code and lighting data (low priority, download only)
  var hinted = false;
  function hint() {
    if (hinted) return;
    hinted = true;
    (B.world || []).forEach(function (f) {
      var l = document.createElement("link");
      l.rel = "preload"; l.as = f.as; l.href = f.href; l.crossOrigin = "anonymous";
      l.setAttribute("fetchpriority", "low");
      document.head.appendChild(l);
    });
  }

  function bytesAt(ms) {
    var n = 0;
    files.forEach(function (f) { if (done[f.path] !== undefined && done[f.path] <= ms) n += f.size; });
    return n;
  }
  var ease = function (x) { return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  var easeOut = function (x) { return 1 - Math.pow(1 - x, 3); };
  var clamp = function (x) { return Math.max(0, Math.min(1, x)); };
  var el, cnt, line, top, bot, opened = false, openingSent = false;

  function render(ms) {
    if (!el) {
      el = document.getElementById("slit0");
      if (!el) return false;
      cnt = el.querySelector(".slit0__n"); line = el.querySelector(".slit0__line");
      top = el.querySelector(".slit0__top"); bot = el.querySelector(".slit0__bottom");
    }
    if (doneAt >= 0 && startupLeft <= 0 && !rec) hint();
    // the shutters part only once the 3D chip is live (or the still has taken over), so both appear together; any input
    // still skips, and after 12 s the page opens regardless
    if (openAt < 0 && doneAt >= 0 && (rec || d.dataset.world || ms > 12000)) openAt = rec ? doneAt : Math.max(ms, doneAt);
    var start = skipAt >= 0 ? skipAt : openAt;
    var lineDur = skipAt >= 0 ? 80 : LINE, openDur = skipAt >= 0 ? 200 : OPEN;
    var pct = doneAt >= 0 && ms >= doneAt ? 100 : Math.floor((100 * bytesAt(ms)) / total);
    cnt.textContent = ("00" + pct).slice(-3);
    if (start < 0 || ms < start) return false;
    var a = easeOut(clamp((ms - start) / lineDur));
    var b = ease(clamp((ms - start - lineDur) / openDur));
    if (b > 0 && !openingSent) {
      openingSent = true;
      window.__slit0Opening = true;
      window.dispatchEvent(new Event("slit0:opening"));
    }
    line.style.transform = "scaleX(" + a + ")";
    line.style.opacity = String(1 - b);
    top.style.transform = "translateY(" + -b * 100 + "%)";
    bot.style.transform = "translateY(" + b * 100 + "%)";
    el.querySelector(".slit0__count").style.opacity = String(1 - a);
    if (b >= 1 && !opened) {
      opened = true;
      d.classList.remove("preload");
      window.__slit0Open = true;
      window.dispatchEvent(new Event("slit0:open"));
    }
    return opened;
  }
  window.__slit0 = function (ms) { return render(ms); };
  window.__slit0Info = function () { return { doneAt: doneAt, total: total, files: files.length }; };
  if (rec) return;

  function skip() { if (skipAt < 0 && !opened) skipAt = Math.max(performance.now(), doneAt < 0 ? 0 : doneAt); }
  ["keydown", "pointerdown", "wheel", "touchstart"].forEach(function (t) { window.addEventListener(t, skip, { passive: true, once: true }); });
  (function loop() { if (!render(performance.now())) requestAnimationFrame(loop); })();
})();
