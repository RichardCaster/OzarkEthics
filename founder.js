/* Ozark Ethics — "Our Founder" exhibit effects.
   Progressive enhancement: without this script (or with reduced motion
   turned on) every milestone is already visible and the line is fully drawn. */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  if (reduceMotion.matches || !("IntersectionObserver" in window)) return;

  var root = document.documentElement;
  root.classList.add("fx");

  function init() {
    var wrap = document.querySelector(".timeline-wrap");
    var line = document.querySelector(".timeline-line");
    var gallery = document.querySelector(".gallery");
    var milestones = Array.prototype.slice.call(document.querySelectorAll(".milestone"));
    var endItem = document.querySelector(".timeline-end");
    var indicator = document.querySelector(".year-indicator");
    if (!wrap || !line || !milestones.length) return;

    var yiYear = indicator && indicator.querySelector(".yi-year");
    var yiNow = indicator && indicator.querySelector(".yi-now");
    var yiTotal = indicator && indicator.querySelector(".yi-total");
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    if (yiTotal) yiTotal.textContent = pad(milestones.length);

    /* 1. Reveal exhibits as they enter the view (once). */
    var revealer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-revealed");
          revealer.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px -18% 0px", threshold: 0.12 });

    milestones.forEach(function (m) { revealer.observe(m); });
    if (endItem) revealer.observe(endItem);

    /* 2. Draw the line, light the nodes, track the active exhibit. */
    var nodes = milestones.map(function (m) { return m.querySelector(".node"); });
    var active = -1;
    var ticking = false;

    function update() {
      ticking = false;
      var vh = window.innerHeight;
      var focus = vh * 0.55;                      // the "reading line" of the gallery
      var rect = line.getBoundingClientRect();
      var progress = (focus - rect.top) / Math.max(rect.height, 1);
      progress = Math.min(1, Math.max(0, progress));
      line.style.setProperty("--progress", progress.toFixed(4));

      var current = -1;
      nodes.forEach(function (node, i) {
        var r = node.getBoundingClientRect();
        var reached = r.top + r.height / 2 <= focus;
        milestones[i].classList.toggle("is-reached", reached);
        if (reached) current = i;
      });

      if (current !== active) {
        if (active > -1) milestones[active].classList.remove("is-active");
        if (current > -1) milestones[current].classList.add("is-active");
        active = current;
        if (indicator && current > -1) {
          var year = milestones[current].getAttribute("data-year") || "";
          yiYear.textContent = year;
          yiYear.classList.toggle("is-tbd", !/^\d{3,4}$/.test(year));
          yiNow.textContent = pad(current + 1);
        }
      }

      if (indicator) {
        var g = gallery.getBoundingClientRect();
        var visible = current > -1 && g.bottom > vh * 0.6 && rect.bottom > focus - vh * 0.1;
        indicator.classList.toggle("is-visible", visible);
        indicator.style.setProperty("--progress", progress.toFixed(4));
      }
    }

    function onScroll() {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(update);
      }
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    window.addEventListener("load", onScroll);
    update();

    /* If the visitor turns on reduced motion mid-visit, show everything. */
    var onChange = function (e) {
      if (!e.matches) return;
      root.classList.remove("fx");
      window.removeEventListener("scroll", onScroll);
      line.style.removeProperty("--progress");
    };
    if (reduceMotion.addEventListener) reduceMotion.addEventListener("change", onChange);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
