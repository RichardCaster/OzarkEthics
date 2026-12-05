/* Ozark Ethics — "Our Founder" exhibit effects.
   Progressive enhancement: without this script the CSS straight rail
   remains, and every milestone is already visible. When the script runs
   it draws a zig-zag SVG rail that winds around exhibits. Reduced motion
   shows that path fully drawn, with no scroll reveal. */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

  function bindVideoFacades() {
    document.querySelectorAll(".video-facade[data-youtube]").forEach(function (link) {
      link.addEventListener("click", function (e) {
        var id = link.getAttribute("data-youtube");
        if (!id) return;
        e.preventDefault();
        var frame = document.createElement("div");
        frame.className = "video-frame";
        var iframe = document.createElement("iframe");
        iframe.src = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(id) + "?autoplay=1";
        iframe.setAttribute("title", "“Freedom and Liberty” — Richard Caster");
        iframe.setAttribute("allow", "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share");
        iframe.setAttribute("allowfullscreen", "");
        iframe.setAttribute("width", "1280");
        iframe.setAttribute("height", "720");
        frame.appendChild(iframe);
        link.replaceWith(frame);
      });
    });
  }

  function init() {
    bindVideoFacades();

    var root = document.documentElement;
    var motion = !reduceMotion.matches;
    if (motion && "IntersectionObserver" in window) root.classList.add("fx");

    var wrap = document.querySelector(".timeline-wrap");
    var cssLine = document.querySelector(".timeline-line");
    var gallery = document.querySelector(".gallery");
    var milestones = Array.prototype.slice.call(document.querySelectorAll(".milestone"));
    var endItem = document.querySelector(".timeline-end");
    var indicator = document.querySelector(".year-indicator");
    if (!wrap || !milestones.length) return;

    var yiYear = indicator && indicator.querySelector(".yi-year");
    var yiNow = indicator && indicator.querySelector(".yi-now");
    var yiTotal = indicator && indicator.querySelector(".yi-total");
    var padNum = function (n) { return (n < 10 ? "0" : "") + n; };
    if (yiTotal) yiTotal.textContent = padNum(milestones.length);

    if (motion && "IntersectionObserver" in window) {
      var revealer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-revealed");
            revealer.unobserve(entry.target);
          }
        });
      }, { rootMargin: "0px 0px -18% 0px", threshold: 0.12 });

      milestones.forEach(function (m) {
        if (!m.classList.contains("is-chapter")) revealer.observe(m);
      });
      if (endItem) revealer.observe(endItem);
      var early = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-revealed");
            early.unobserve(entry.target);
          }
        });
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.06 });
      document.querySelectorAll(".milestone.is-chapter, .timeline-preamble, .hall-close").forEach(function (el) {
        early.observe(el);
      });
    }

    var nodes = milestones.map(function (m) { return m.querySelector(".node"); });
    var active = -1;
    var ticking = false;
    var rail = null;
    var drawPath = null;
    var trackPath = null;
    var head = null;
    var pathLen = 0;

    function box(el, wrapRect) {
      var r = el.getBoundingClientRect();
      return {
        left: r.left - wrapRect.left,
        top: r.top - wrapRect.top,
        right: r.right - wrapRect.left,
        bottom: r.bottom - wrapRect.top
      };
    }

    function centerOf(el, wrapRect) {
      var b = box(el, wrapRect);
      return { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 };
    }

    function union(a, b) {
      return {
        left: Math.min(a.left, b.left),
        top: Math.min(a.top, b.top),
        right: Math.max(a.right, b.right),
        bottom: Math.max(a.bottom, b.bottom)
      };
    }

    function inflate(b, p) {
      return { left: b.left - p, top: b.top - p, right: b.right + p, bottom: b.bottom + p };
    }

    function crossesRail(b, railX, clearance) {
      return b.left - clearance < railX && b.right + clearance > railX;
    }

    var OBSTACLE_SEL = [
      ".plate", ".story", ".stat-callout", ".result-title", ".date-lockup",
      ".chapter-title", ".chapter-sub", ".chapter-date", ".chapter-kicker", ".wall-text",
      ".rack-diptych", ".exhibit-screen", ".video-frame", ".quote-plaque",
      ".quote-clipping", ".campaign-badge", ".wave-stat-row", ".chapter-stat",
      ".result-stat", ".travel-bridge", ".vote-flip", ".service-lede", ".plate-map", ".tax-win", ".portrait-wall", ".title-card", ".homecoming-copy", ".wedding-text", ".preamble-line", ".epigraph", ".welcome-title", ".welcome-photo"
    ].join(", ");

    function tightBox(el, wrapRect) {
      var r = box(el, wrapRect);
      var typo = el.matches && el.matches(".result-title, .date-lockup, .chapter-title, .chapter-sub, .chapter-date, .chapter-kicker, .year-big, .year-month, h3, .preamble-line, .welcome-title, .epigraph p, .epigraph cite");
      if (typo) {
        try {
          var range = document.createRange();
          range.selectNodeContents(el);
          var tr = range.getBoundingClientRect();
          if (tr.width > 8 && tr.height > 8) {
            return {
              left: tr.left - wrapRect.left,
              top: tr.top - wrapRect.top,
              right: tr.right - wrapRect.left,
              bottom: tr.bottom - wrapRect.top
            };
          }
        } catch (err) {}
      }
      return r;
    }

    function collectRects(m, wrapRect) {
      var list = m.querySelectorAll(OBSTACLE_SEL + ", .exhibit, .milestone-year .year-big, h3");
      var rects = [];
      for (var i = 0; i < list.length; i++) {
        var el = list[i];
        if (el.closest(".node")) continue;
        var r = tightBox(el, wrapRect);
        if (r.bottom - r.top < 6 || r.right - r.left < 6) continue;
        rects.push(r);
      }
      return rects;
    }

    function collectObstacles(m, wrapRect, railX, isMobile) {
      var rects = collectRects(m, wrapRect);
      if (!rects.length) return [];
      var centered = m.classList.contains("is-chapter") || m.classList.contains("is-result") || m.classList.contains("is-gallery") || m.classList.contains("timeline-preamble") || m.classList.contains("timeline-welcome");
      if (centered || isMobile) {
        var u = rects[0];
        for (var j = 1; j < rects.length; j++) u = union(u, rects[j]);
        return [u];
      }
      return rects;
    }

    function polylineToPath(pts, radius) {
      if (pts.length < 2) return "";
      var d = "M " + pts[0].x.toFixed(1) + " " + pts[0].y.toFixed(1);
      for (var i = 1; i < pts.length; i++) {
        var prev = pts[i - 1];
        var curr = pts[i];
        var next = pts[i + 1];
        if (!next) {
          d += " L " + curr.x.toFixed(1) + " " + curr.y.toFixed(1);
          break;
        }
        var v1x = curr.x - prev.x, v1y = curr.y - prev.y;
        var v2x = next.x - curr.x, v2y = next.y - curr.y;
        var l1 = Math.hypot(v1x, v1y) || 1;
        var l2 = Math.hypot(v2x, v2y) || 1;
        var r = Math.min(radius, l1 / 2, l2 / 2);
        if (r < 2) {
          d += " L " + curr.x.toFixed(1) + " " + curr.y.toFixed(1);
          continue;
        }
        var ax = curr.x - (v1x / l1) * r;
        var ay = curr.y - (v1y / l1) * r;
        var bx = curr.x + (v2x / l2) * r;
        var by = curr.y + (v2y / l2) * r;
        d += " L " + ax.toFixed(1) + " " + ay.toFixed(1);
        d += " Q " + curr.x.toFixed(1) + " " + curr.y.toFixed(1) + " " + bx.toFixed(1) + " " + by.toFixed(1);
      }
      return d;
    }

    function ensureSvg() {
      rail = wrap.querySelector("svg.timeline-rail");
      if (!rail) {
        rail = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        rail.setAttribute("class", "timeline-rail");
        rail.setAttribute("aria-hidden", "true");
        trackPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
        trackPath.setAttribute("class", "rail-track");
        drawPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
        drawPath.setAttribute("class", "rail-draw");
        head = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        head.setAttribute("class", "rail-head");
        head.setAttribute("r", "5.5");
        rail.appendChild(trackPath);
        rail.appendChild(drawPath);
        rail.appendChild(head);
        wrap.insertBefore(rail, wrap.firstChild);
      } else {
        trackPath = rail.querySelector(".rail-track");
        drawPath = rail.querySelector(".rail-draw");
        head = rail.querySelector(".rail-head");
      }
    }

    var sideSign = 1;

    function buildPath() {
      ensureSvg();
      wrap.classList.add("rail-measuring");
      void wrap.offsetHeight;
      var wrapRect = wrap.getBoundingClientRect();
      var w = wrap.offsetWidth;
      var h = wrap.offsetHeight;
      rail.setAttribute("viewBox", "0 0 " + w + " " + h);
      rail.setAttribute("width", String(w));
      rail.setAttribute("height", String(h));

      var originEl = wrap.querySelector(".timeline-origin");
      var endEl = wrap.querySelector(".node-end") || (endItem && endItem.querySelector(".node"));
      var origin = originEl ? centerOf(originEl, wrapRect) : { x: w / 2, y: 16 };
      var railX = origin.x;
      var isMobile = window.innerWidth <= 900;
      var minX = isMobile ? 10 : 28;
      var maxX = isMobile ? Math.max(minX + 8, railX + 22) : w - 28;
      if (!isMobile) {
        minX = 28;
        maxX = w - 28;
      }
      var gap = isMobile ? 16 : 24;
      var corner = isMobile ? 18 : 36;
      var points = [];

      function push(x, y) {
        x = Math.max(minX, Math.min(maxX, x));
        var last = points[points.length - 1];
        if (last && Math.abs(last.x - x) < 0.75 && Math.abs(last.y - y) < 0.75) return;
        if (last && Math.abs(last.x - x) > 0.75 && Math.abs(last.y - y) > 0.75) {
          points.push({ x: last.x, y: y });
        }
        points.push({ x: x, y: y });
      }

      function pickSide(obs) {
        var leftX = Math.max(minX, obs.left - gap);
        var rightX = Math.min(maxX, obs.right + gap);
        var leftOk = leftX >= minX + 2;
        var rightOk = rightX <= maxX - 2;
        if (isMobile) {
          /* Gentle meander in the left margin; stay clear of stacked content. */
          if (leftOk) return Math.max(minX, Math.min(railX, leftX));
          return minX;
        }
        /* Prefer the outer side of the exhibit so the path uses the full width. */
        var mid = (obs.left + obs.right) / 2;
        if (mid >= railX && rightOk) return rightX;
        if (mid < railX && leftOk) return leftX;
        if (leftOk && !rightOk) return leftX;
        if (rightOk && !leftOk) return rightX;
        sideSign *= -1;
        if (sideSign < 0 && leftOk) return leftX;
        if (sideSign > 0 && rightOk) return rightX;
        return (leftX - minX) >= (maxX - rightX) ? leftX : rightX;
      }

      push(origin.x, origin.y);
      sideSign = 1;

      function hitsAny(x, y, rects, pad) {
        for (var i = 0; i < rects.length; i++) {
          var r = rects[i];
          if (x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad) return true;
        }
        return false;
      }

      var routeItems = Array.prototype.slice.call(wrap.querySelectorAll(".timeline-preamble, .milestone"));
      routeItems.forEach(function (m, mi) {
        var mBox = box(m, wrapRect);
        var rects = collectRects(m, wrapRect);
        var node = m.querySelector(".node:not(.node-resume)");
        var last = points[points.length - 1];
        var nodeOk = false;
        var n = null;
        if (node) {
          n = centerOf(node, wrapRect);
          nodeOk = !hitsAny(n.x, n.y, rects, gap * 0.6);
          if (nodeOk) {
            /* The run from the crossover down to the dot must also be clear. */
            var y0 = Math.min(mBox.top, n.y), steps = Math.max(2, Math.ceil(Math.abs(n.y - y0) / 12));
            for (var si = 0; si <= steps && nodeOk; si++) {
              if (hitsAny(n.x, y0 + (n.y - y0) * si / steps, rects, gap * 0.5)) nodeOk = false;
            }
          }
          node.classList.toggle("node-off", !nodeOk);
        }
        var topY = Math.min(mBox.top, rects.length ? Math.min.apply(null, rects.map(function (r) { return r.top; })) : mBox.top) - gap * 0.6;
        var targetX = isMobile ? railX + ((mi % 2 === 0) ? -6 : 8) : (nodeOk ? n.x : railX);
        /* Cross over between beats, in the gap above this milestone. */
        if (last && Math.abs(last.x - targetX) > 1 && topY > last.y + 2) {
          push(last.x, topY);
          push(targetX, topY);
        }
        if (nodeOk && !isMobile) push(n.x, n.y);
        else if (nodeOk && isMobile) push(targetX, n.y);

        var obstacles = collectObstacles(m, wrapRect, railX, isMobile).slice().sort(function (a, b) { return a.top - b.top; });
        /* Process top to bottom against the CURRENT x; merge vertically overlapping blockers. */
        var i = 0;
        while (i < obstacles.length) {
          last = points[points.length - 1];
          var cur = obstacles[i];
          if (cur.bottom + gap <= last.y) { i++; continue; }
          if (!crossesRail(cur, last.x, gap - 2)) { i++; continue; }
          var grp = cur;
          var k = i + 1;
          for (; k < obstacles.length; k++) {
            var o = obstacles[k];
            if (o.top <= grp.bottom + gap * 1.5 && crossesRail(union(grp, o), last.x, gap - 2)) grp = union(grp, o);
            else if (o.top <= grp.bottom + gap * 1.5) grp = union(grp, o);
            else break;
          }
          var sx = pickSide(grp);
          var yEnter = Math.max(last.y + 1, grp.top - gap);
          push(last.x, yEnter);
          push(sx, yEnter);
          push(sx, grp.bottom + gap);
          i = k;
        }
        /* Stay clear of everything in this milestone before the next crossover. */
        last = points[points.length - 1];
        var bottomAll = rects.length ? Math.max.apply(null, rects.map(function (r) { return r.bottom; })) : mBox.bottom;
        if (crossesRail({ left: last.x, right: last.x, top: 0, bottom: 0 }, last.x, 0) && last.y < bottomAll + gap && !hitsAny(last.x, bottomAll + gap, rects, 2)) {
          push(last.x, bottomAll + gap);
        }
      });

      if (endEl) {
        var en = centerOf(endEl, wrapRect);
        push(isMobile ? railX : en.x, en.y);
      }

      var d = polylineToPath(points, corner);
      trackPath.setAttribute("d", d);
      drawPath.setAttribute("d", d);
      try {
        pathLen = drawPath.getTotalLength();
      } catch (err) {
        pathLen = 0;
      }
      if (pathLen > 1) {
        drawPath.style.strokeDasharray = String(pathLen);
        if (!motion) {
          drawPath.style.strokeDashoffset = "0";
          if (head) head.setAttribute("opacity", "0");
        }
      }
      wrap.classList.add("has-zigzag");
      wrap.classList.remove("rail-measuring");
    }

    function lengthAtY(targetY) {
      if (!drawPath || pathLen < 1) return 0;
      var lo = 0, hi = pathLen;
      for (var i = 0; i < 28; i++) {
        var mid = (lo + hi) / 2;
        if (drawPath.getPointAtLength(mid).y < targetY) lo = mid;
        else hi = mid;
      }
      return hi;
    }

    function paintProgress(progress, wrapRect, focus) {
      if (!drawPath || pathLen < 1) return;
      if (!motion) {
        drawPath.style.strokeDashoffset = "0";
        if (head) head.setAttribute("opacity", "0");
        return;
      }
      var at;
      if (wrapRect && typeof focus === "number") {
        at = Math.max(0, Math.min(pathLen, lengthAtY(focus - wrapRect.top)));
      } else {
        at = Math.max(0, Math.min(pathLen, pathLen * progress));
      }
      drawPath.style.strokeDashoffset = String(Math.max(0, pathLen - at));
      if (head) {
        var pt = drawPath.getPointAtLength(at);
        head.setAttribute("cx", pt.x);
        head.setAttribute("cy", pt.y);
        var t = pathLen ? at / pathLen : 0;
        head.setAttribute("opacity", t > 0.01 && t < 0.995 ? "1" : "0");
      }
    }

    function update() {
      ticking = false;
      var vh = window.innerHeight;
      var focus = vh * 0.55;
      var wrapRect = wrap.getBoundingClientRect();
      var originEl = wrap.querySelector(".timeline-origin");
      var endEl = wrap.querySelector(".node-end") || (endItem && endItem.querySelector(".node"));
      var top = originEl ? originEl.getBoundingClientRect().top : wrapRect.top;
      var bottom = endEl ? endEl.getBoundingClientRect().top : wrapRect.bottom;
      var progress = (focus - top) / Math.max(bottom - top, 1);
      progress = Math.min(1, Math.max(0, progress));
      paintProgress(progress, wrapRect, focus);

      var current = -1;
      var readLine = vh * 0.68;
      nodes.forEach(function (node, i) {
        var r = node.getBoundingClientRect();
        var mbox = milestones[i].getBoundingClientRect();
        var reached = r.top + r.height / 2 <= focus;
        milestones[i].classList.toggle("is-reached", reached);
        if (mbox.top <= readLine) current = i;
      });

      if (current !== active) {
        if (active > -1) milestones[active].classList.remove("is-active");
        if (current > -1) milestones[current].classList.add("is-active");
        active = current;
        if (indicator && current > -1) {
          var year = milestones[current].getAttribute("data-year") || "";
          yiYear.textContent = year;
          yiYear.classList.toggle("is-tbd", !/\d{4}/.test(year) || /^year\b/i.test(year));
          yiYear.classList.toggle("is-long", year.length > 7);
          yiNow.textContent = padNum(current + 1);
        }
      }

      if (indicator && motion) {
        var g = gallery ? gallery.getBoundingClientRect() : wrapRect;
        var visible = current > -1 && g.bottom > vh * 0.6 && bottom > focus - vh * 0.1;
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

    var buildTick = 0;
    function scheduleBuild() {
      if (buildTick) cancelAnimationFrame(buildTick);
      buildTick = requestAnimationFrame(function () {
        buildTick = 0;
        buildPath();
        update();
      });
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", scheduleBuild);
    window.addEventListener("load", scheduleBuild);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleBuild);
    wrap.querySelectorAll("img").forEach(function (img) {
      if (!img.complete) img.addEventListener("load", scheduleBuild);
    });

    function bindCountUps() {
      var els = document.querySelectorAll("[data-count]");
      if (!els.length) return;
      els.forEach(function (el) {
        var target = parseInt(el.getAttribute("data-count"), 10);
        var suffix = el.getAttribute("data-suffix") || "";
        if (isNaN(target)) return;
        if (!motion) {
          el.textContent = String(target) + suffix;
          return;
        }
        el.textContent = "0" + suffix;
        var ran = false;
        function run() {
          if (ran) return;
          ran = true;
          var start = performance.now();
          var dur = 1500;
          function tick(now) {
            var t = Math.min(1, (now - start) / dur);
            var eased = 1 - Math.pow(1 - t, 3);
            el.textContent = String(Math.round(target * eased)) + suffix;
            if (t < 1) requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        }
        if ("IntersectionObserver" in window) {
          var io = new IntersectionObserver(function (entries) {
            entries.forEach(function (entry) {
              if (entry.isIntersecting) {
                run();
                io.disconnect();
              }
            });
          }, { threshold: 0.35, rootMargin: "0px 0px -10% 0px" });
          io.observe(el);
        } else {
          run();
        }
      });
    }

    var welcome = document.querySelector(".timeline-welcome");
    if (welcome) {
      if (motion) {
        requestAnimationFrame(function () {
          requestAnimationFrame(function () { welcome.classList.add("is-lit"); });
        });
      } else {
        welcome.classList.add("is-lit");
      }
    }

    bindCountUps();
    buildPath();
    update();

    var onChange = function (e) {
      if (e.matches) {
        root.classList.remove("fx");
        paintProgress(1);
      }
    };
    if (reduceMotion.addEventListener) reduceMotion.addEventListener("change", onChange);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
