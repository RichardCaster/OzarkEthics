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

  /* Entry gate hand-off: callbacks queued here run once the visitor has entered
     (immediately when there is no gate). */
  var gateOpen = false;
  var enterQueue = [];
  function whenEntered(fn) {
    if (gateOpen) fn(); else enterQueue.push(fn);
  }
  function openGate() {
    if (gateOpen) return;
    gateOpen = true;
    var q = enterQueue.splice(0);
    q.forEach(function (fn) { try { fn(); } catch (e) {} });
  }

  function init() {
    setupFounderAudio();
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
            if (entry.target.classList.contains("is-thunderclap")) entry.target.classList.add("is-entering");
            entry.target.classList.add("is-revealed");
            revealer.unobserve(entry.target);
          }
        });
      /* Reveal as soon as a milestone's top edge is well inside the viewport. A
         visible-fraction threshold made tall milestones wait until a large share
         was on screen, leaving half the phone screen blank while scrolling. */
      }, { rootMargin: "0px 0px -10% 0px", threshold: 0 });

      milestones.forEach(function (m) {
        if (!m.classList.contains("is-chapter")) revealer.observe(m);
      });
      if (endItem) revealer.observe(endItem);
      var early = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            if (entry.target.classList.contains("is-thunderclap")) entry.target.classList.add("is-entering");
            entry.target.classList.add("is-revealed");
            early.unobserve(entry.target);
          }
        });
      }, { rootMargin: "0px 0px -8% 0px", threshold: 0.06 });
      document.querySelectorAll(".milestone.is-chapter, .timeline-preamble, .preamble-entry, .hall-close").forEach(function (el) {
        if (el.id === "year-2008") return;
        early.observe(el);
      });
      var year2008 = document.getElementById("year-2008");
      if (year2008) {
        var earlyOpen = new IntersectionObserver(function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              entry.target.classList.add("is-revealed");
              earlyOpen.unobserve(entry.target);
            }
          });
        }, { rootMargin: "0px", threshold: 0 });
        earlyOpen.observe(year2008);
      }
    }

    var nodes = milestones.map(function (m) { return m.querySelector(".node"); });
    var active = -1;
    var ticking = false;
    var rail = null;
    var drawGroup = null;
    var drawChunks = [];
    var trackPath = null;
    var head = null;
    var pathLen = 0;
    var headTarget = 0;
    var headShown = -1;
    var headRaf = 0;
    var headLastT = 0;
    var lastW = window.innerWidth;
    var vh = window.innerHeight;
    var coarsePointer = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    var metrics = { wrapTop: 0, originY: 0, endY: 0, galleryTop: 0, galleryBottom: 0, nodes: [], milestoneTops: [], lut: [] };
    var waveMap = null;
    var wavePin = null;
    var mapInView = false;
    var mapTarget = 0;
    var mapShown = 0;
    var mapLerpRaf = 0;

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
      ".result-stat", ".travel-bridge", ".vote-flip", ".service-lede", ".plate-map", ".tax-win", ".portrait-wall", ".title-card", ".homecoming-copy", ".wedding-text", ".preamble-line", ".epigraph", ".welcome-title", ".welcome-photo", ".ab20-lockup", ".ab20-plaque"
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
      var list = m.querySelectorAll(OBSTACLE_SEL + ", .exhibit, .milestone-year .year-big, .preamble-entry .year-big, h3");
      var rects = [];
      if (m.querySelector(".map-pin")) {
        list = m.querySelectorAll(OBSTACLE_SEL + ", .story, .milestone-year .year-big, h3");
      }
      for (var i = 0; i < list.length; i++) {
        var el = list[i];
        if (el.closest(".node")) continue;
        if (el.classList.contains("exhibit") && el.querySelector(".map-pin")) continue;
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
        var main = [];
        var rest = [];
        var j;
        for (j = 0; j < rects.length; j++) {
          if (crossesRail(rects[j], railX, (isMobile ? 16 : 24) - 2)) main.push(rects[j]);
          else rest.push(rects[j]);
        }
        if (!main.length) return rects;
        var u = main[0];
        for (j = 1; j < main.length; j++) u = union(u, main[j]);
        return rest.concat([u]);
      }
      return rects;
    }

    function fmt(x, y) { return x.toFixed(1) + " " + y.toFixed(1); }

    /* Rounded polyline as a list of drawing commands, each knowing where it ends,
       so the path can be cut into pieces without losing any corner. */
    function polylineToSegments(pts, radius) {
      var segs = [];
      if (pts.length < 2) return segs;
      for (var i = 1; i < pts.length; i++) {
        var prev = pts[i - 1];
        var curr = pts[i];
        var next = pts[i + 1];
        if (!next) {
          segs.push({ d: " L " + fmt(curr.x, curr.y), x: curr.x, y: curr.y });
          break;
        }
        var v1x = curr.x - prev.x, v1y = curr.y - prev.y;
        var v2x = next.x - curr.x, v2y = next.y - curr.y;
        var l1 = Math.hypot(v1x, v1y) || 1;
        var l2 = Math.hypot(v2x, v2y) || 1;
        var r = Math.min(radius, l1 / 2, l2 / 2);
        if (r < 2) {
          segs.push({ d: " L " + fmt(curr.x, curr.y), x: curr.x, y: curr.y });
          continue;
        }
        var ax = curr.x - (v1x / l1) * r;
        var ay = curr.y - (v1y / l1) * r;
        var bx = curr.x + (v2x / l2) * r;
        var by = curr.y + (v2y / l2) * r;
        segs.push({ d: " L " + fmt(ax, ay), x: ax, y: ay });
        segs.push({ d: " Q " + fmt(curr.x, curr.y) + " " + fmt(bx, by), x: bx, y: by });
      }
      return segs;
    }

    function segmentsToPath(start, segs) {
      var d = "M " + fmt(start.x, start.y);
      for (var i = 0; i < segs.length; i++) d += segs[i].d;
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
        drawGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
        drawGroup.setAttribute("class", "rail-draw-group");
        head = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        head.setAttribute("class", "rail-head");
        head.setAttribute("r", "5.5");
        rail.appendChild(trackPath);
        rail.appendChild(drawGroup);
        rail.appendChild(head);
        wrap.insertBefore(rail, wrap.firstChild);
      } else {
        trackPath = rail.querySelector(".rail-track");
        drawGroup = rail.querySelector(".rail-draw-group");
        head = rail.querySelector(".rail-head");
      }
    }

    /* The gold line is split into short pieces. Scrolling then only repaints the
       piece under the head instead of the whole page-tall path, which is what
       made the head stutter on phones. */
    var CHUNK_SPAN = 600;
    function buildChunks(points, corner) {
      var segs = polylineToSegments(points, corner);
      var groups = [];
      var cur = null;
      var at = points[0];
      for (var i = 0; i < segs.length; i++) {
        if (!cur || segs[i].y - cur.top > CHUNK_SPAN) {
          cur = { start: { x: at.x, y: at.y }, top: at.y, segs: [] };
          groups.push(cur);
        }
        cur.segs.push(segs[i]);
        at = segs[i];
      }
      while (drawGroup.firstChild) drawGroup.removeChild(drawGroup.firstChild);
      drawChunks = [];
      var offset = 0;
      groups.forEach(function (g) {
        var el = document.createElementNS("http://www.w3.org/2000/svg", "path");
        el.setAttribute("class", "rail-draw");
        el.setAttribute("d", segmentsToPath(g.start, g.segs));
        drawGroup.appendChild(el);
        var len = 0;
        try { len = el.getTotalLength(); } catch (err) {}
        el.style.strokeDasharray = len + " " + (len + 8);
        el.style.strokeDashoffset = String(len);
        el.style.visibility = "hidden";
        drawChunks.push({ el: el, start: offset, len: len, shown: -1 });
        offset += len;
      });
      return segmentsToPath(points[0], segs);
    }

    var sideSign = 1;
    var lastSig = "";
    /* offset* ignores transforms, so this only changes when the layout really moves. */
    function layoutSig() {
      var s = wrap.offsetWidth + "x" + wrap.offsetHeight;
      for (var i = 0; i < milestones.length; i++) s += "," + milestones[i].offsetTop + ":" + milestones[i].offsetHeight;
      return s;
    }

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

      var routeItems = Array.prototype.slice.call(wrap.querySelectorAll(".preamble-entry, .milestone"));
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

      if (points.length < 2) return;
      var d = buildChunks(points, corner);
      trackPath.setAttribute("d", d);
      pathLen = 0;
      drawChunks.forEach(function (c) { pathLen += c.len; });
      headShown = -1;
      wrap.classList.add("has-zigzag");
      /* Put transforms back with transitions suspended; otherwise every visible
         dot, tilt and year label re-animates from flat after each rebuild. */
      wrap.classList.add("rail-restoring");
      wrap.classList.remove("rail-measuring");
      void wrap.offsetHeight;
      wrap.classList.remove("rail-restoring");
      lastSig = layoutSig();
      cacheMetrics();
    }

    function cacheMetrics() {
      var scrollY = window.scrollY || window.pageYOffset;
      var wrapRect = wrap.getBoundingClientRect();
      metrics.wrapTop = wrapRect.top + scrollY;
      var originEl = wrap.querySelector(".timeline-origin");
      var endEl = wrap.querySelector(".node-end") || (endItem && endItem.querySelector(".node"));
      metrics.originY = (originEl ? originEl.getBoundingClientRect().top : wrapRect.top) + scrollY;
      metrics.endY = (endEl ? endEl.getBoundingClientRect().top : wrapRect.bottom) + scrollY;
      if (gallery) {
        var g = gallery.getBoundingClientRect();
        metrics.galleryTop = g.top + scrollY;
        metrics.galleryBottom = g.bottom + scrollY;
      } else {
        metrics.galleryTop = metrics.wrapTop;
        metrics.galleryBottom = metrics.endY;
      }
      metrics.nodes = nodes.map(function (node) {
        if (!node) return 0;
        var r = node.getBoundingClientRect();
        return r.top + r.height / 2 + scrollY;
      });
      metrics.milestoneTops = milestones.map(function (m) {
        return m.getBoundingClientRect().top + scrollY;
      });
      if (drawChunks.length && pathLen > 1) {
        /* Dense samples (every few px) so the head follows corners exactly
           instead of cutting across them at an uneven speed. */
        var lut = [];
        drawChunks.forEach(function (c) {
          var n = Math.max(2, Math.ceil(c.len / 6));
          for (var k = lut.length ? 1 : 0; k <= n; k++) {
            var local = (c.len * k) / n;
            var pt = c.el.getPointAtLength(local);
            lut.push({ len: c.start + local, y: pt.y, x: pt.x });
          }
        });
        metrics.lut = lut;
      } else {
        metrics.lut = [];
      }
    }

    function lengthAtY(targetY) {
      var lut = metrics.lut;
      if (!lut || lut.length < 2) return 0;
      var lo = 0, hi = lut.length - 1;
      if (targetY <= lut[0].y) return lut[0].len;
      if (targetY >= lut[hi].y) return lut[hi].len;
      while (hi - lo > 1) {
        var mid = (lo + hi) >> 1;
        if (lut[mid].y < targetY) lo = mid;
        else hi = mid;
      }
      var a = lut[lo], b = lut[hi];
      var span = b.y - a.y;
      var t = span ? (targetY - a.y) / span : 0;
      return a.len + (b.len - a.len) * t;
    }

    function pointAtLengthCached(at) {
      var lut = metrics.lut;
      if (!lut || lut.length < 2) return { x: 0, y: 0 };
      var lo = 0, hi = lut.length - 1;
      if (at <= lut[0].len) return lut[0];
      if (at >= lut[hi].len) return lut[hi];
      while (hi - lo > 1) {
        var mid = (lo + hi) >> 1;
        if (lut[mid].len < at) lo = mid;
        else hi = mid;
      }
      var a = lut[lo], b = lut[hi];
      var span = b.len - a.len;
      var t = span ? (at - a.len) / span : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }

    function renderAt(at) {
      for (var i = 0; i < drawChunks.length; i++) {
        var c = drawChunks[i];
        var shown = Math.max(0, Math.min(c.len, at - c.start));
        shown = Math.round(shown * 4) / 4;
        if (shown === c.shown) continue;
        if (shown <= 0) c.el.style.visibility = "hidden";
        else if (c.shown <= 0) c.el.style.visibility = "";
        c.el.style.strokeDashoffset = String(c.len - shown);
        c.shown = shown;
      }
      if (head) {
        var pt = pointAtLengthCached(at);
        head.setAttribute("cx", pt.x.toFixed(2));
        head.setAttribute("cy", pt.y.toFixed(2));
        var t = pathLen ? at / pathLen : 0;
        var op = t > 0.01 && t < 0.995 ? "1" : "0";
        if (head.getAttribute("opacity") !== op) head.setAttribute("opacity", op);
      }
    }

    /* Ease the head toward the scroll position. Phones deliver scroll in uneven
       steps (momentum, toolbar resizes), so painting the raw value looks jumpy. */
    var HEAD_TAU = 55;
    function tickHead(now) {
      headRaf = 0;
      var dt = now - headLastT;
      if (!(dt > 0) || dt > 100) dt = 16;
      headLastT = now;
      var diff = headTarget - headShown;
      headShown = Math.abs(diff) < 0.3 ? headTarget : headShown + diff * (1 - Math.exp(-dt / HEAD_TAU));
      renderAt(headShown);
      if (headShown !== headTarget) headRaf = requestAnimationFrame(tickHead);
    }

    function moveHead(at, snap) {
      headTarget = at;
      if (snap || headShown < 0 || Math.abs(at - headShown) > vh * 3) {
        if (headRaf) cancelAnimationFrame(headRaf);
        headRaf = 0;
        headShown = at;
        renderAt(at);
        return;
      }
      if (!headRaf && headShown !== at) {
        headLastT = performance.now();
        headRaf = requestAnimationFrame(tickHead);
      }
    }

    function paintProgress(progress, focusDoc) {
      if (!drawChunks.length || pathLen < 1) return;
      if (!motion) {
        moveHead(pathLen, true);
        if (head) head.setAttribute("opacity", "0");
        return;
      }
      if (typeof focusDoc === "number") {
        moveHead(Math.max(0, Math.min(pathLen, lengthAtY(focusDoc - metrics.wrapTop))), false);
      } else {
        moveHead(Math.max(0, Math.min(pathLen, pathLen * progress)), true);
      }
    }

    function easeSmoothstep(t) {
      t = Math.min(1, Math.max(0, t));
      return t * t * (3 - 2 * t);
    }

    function mapRawProgress(vh) {
      if (!waveMap) return 0;
      var mapR = waveMap.getBoundingClientRect();
      var startTop = vh * 0.85;
      var endTop = vh * 0.28 - mapR.height / 2;
      var travel = startTop - endTop;
      var p = (startTop - mapR.top) / Math.max(travel, 1);
      return Math.min(1, Math.max(0, p));
    }

    function tickMapLerp() {
      mapLerpRaf = 0;
      if (!waveMap) return;
      var next = mapShown + (mapTarget - mapShown) * 0.08;
      if (Math.abs(mapTarget - next) < 0.002) next = mapTarget;
      mapShown = next;
      waveMap.style.setProperty("--map-progress", mapShown.toFixed(4));
      if (next !== mapTarget) mapLerpRaf = requestAnimationFrame(tickMapLerp);
    }

    function updateMapProgress(vh) {
      if (!waveMap) return;
      if (!motion) {
        mapTarget = 1;
        mapShown = 1;
        waveMap.style.setProperty("--map-progress", "1");
        return;
      }
      var raw = mapRawProgress(vh);
      mapTarget = easeSmoothstep(raw);
      if (!mapLerpRaf) mapLerpRaf = requestAnimationFrame(tickMapLerp);
    }

    var MONTHS = { January: "Jan", February: "Feb", March: "Mar", April: "Apr", May: "May", June: "June", July: "July", August: "Aug", September: "Sept", October: "Oct", November: "Nov", December: "Dec" };
    /* The phone pill sits on one line, so long dates use short month names. */
    function shortYear(year) {
      return year.replace(/^([A-Z][a-z]+)\b/, function (m) { return MONTHS[m] || m; });
    }

    var shownYearKey = "";
    function paintIndicatorYear() {
      if (!indicator || !yiYear || active < 0) return;
      var year = milestones[active].getAttribute("data-year") || "";
      var compact = lastW <= 900;
      var key = active + (compact ? "c" : "w");
      if (key === shownYearKey) return;
      shownYearKey = key;
      var label = compact ? shortYear(year) : year;
      yiYear.textContent = label;
      yiYear.classList.toggle("is-tbd", !/\d{4}/.test(year) || /^year\b/i.test(year));
      yiYear.classList.toggle("is-long", label.length > 7);
      yiNow.textContent = padNum(active + 1);
      indicator.setAttribute("aria-label", "Jump to a year. Now showing " + year + ", milestone " + (active + 1) + " of " + milestones.length + ".");
    }

    /* Phones: tuck the two-row header away while reading down, bring it back on any scroll up. */
    var header = document.querySelector(".site-header");
    var headerLastY = window.scrollY || window.pageYOffset || 0;
    var headerTucked = false;
    function updateHeader(scrollY) {
      if (!header) return;
      var want;
      var dy = scrollY - headerLastY;
      if (lastW > 900 || scrollY < header.offsetHeight + 40) want = false;
      else if (dy > 8) want = !header.contains(document.activeElement);
      else if (dy < -8) want = false;
      else return;
      headerLastY = scrollY;
      if (want !== headerTucked) {
        headerTucked = want;
        header.classList.toggle("is-tucked", want);
      }
    }

    function update() {
      ticking = false;
      var scrollY = window.scrollY || window.pageYOffset;
      var focus = scrollY + vh * 0.55;
      var progress = (focus - metrics.originY) / Math.max(metrics.endY - metrics.originY, 1);
      progress = Math.min(1, Math.max(0, progress));
      paintProgress(progress, focus);

      var current = -1;
      var readLine = scrollY + vh * 0.68;
      var i;
      for (i = 0; i < milestones.length; i++) {
        var reached = metrics.nodes[i] <= focus;
        if (milestones[i].classList.contains("is-reached") !== reached) {
          milestones[i].classList.toggle("is-reached", reached);
        }
        if (metrics.milestoneTops[i] <= readLine) current = i;
      }

      if (current !== active) {
        if (active > -1) milestones[active].classList.remove("is-active");
        if (current > -1) milestones[current].classList.add("is-active");
        active = current;
      }
      paintIndicatorYear();

      if (indicator && motion) {
        var visible = current > -1 && metrics.galleryBottom > scrollY + vh * 0.6 && metrics.endY > focus - vh * 0.1;
        if (indicator.classList.contains("is-visible") !== visible) {
          indicator.classList.toggle("is-visible", visible);
          indicator.tabIndex = visible ? 0 : -1;
          if (!visible && document.activeElement === indicator) indicator.blur();
        }
        indicator.style.setProperty("--progress", progress.toFixed(4));
      }

      updateHeader(scrollY);

      if (waveMap) updateMapProgress(vh);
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

    /* Mobile browsers fire resize whenever the address bar slides in or out
       mid-scroll. Rebuilding the rail (and moving the focus line with
       innerHeight) on each of those is what made the head jump, so only a width
       change rebuilds right away; height-only changes rebuild just if layout moved. */
    function onResize() {
      var w = window.innerWidth;
      if (w !== lastW) {
        lastW = w;
        vh = window.innerHeight;
        scheduleBuild();
        return;
      }
      if (!coarsePointer) {
        vh = window.innerHeight;
        onScroll();
      }
      scheduleBuildLazy();
    }

    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    window.addEventListener("load", scheduleBuild);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleBuild);
    var lazyBuildTimer = 0;
    function scheduleBuildLazy() {
      if (lazyBuildTimer) clearTimeout(lazyBuildTimer);
      lazyBuildTimer = setTimeout(function () {
        lazyBuildTimer = 0;
        if (layoutSig() === lastSig) return;
        scheduleBuild();
      }, 150);
    }
    wrap.querySelectorAll("img").forEach(function (img) {
      if (!img.complete) img.addEventListener("load", scheduleBuildLazy);
    });

    function bindCountUps() {
      var els = document.querySelectorAll("[data-count]");
      if (!els.length) return;
      els.forEach(function (el) {
        var target = parseInt(el.getAttribute("data-count"), 10);
        var suffix = el.getAttribute("data-suffix") || "";
        var dur = parseInt(el.getAttribute("data-duration"), 10) || 1500;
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
      /* Held until the visitor passes the entry gate, so the opening plays in front of them. */
      whenEntered(function () {
        if (motion) {
          requestAnimationFrame(function () {
            requestAnimationFrame(function () { welcome.classList.add("is-lit"); });
          });
        } else {
          welcome.classList.add("is-lit");
        }
      });
    }

    function setupWaveMap() {
      var map = document.querySelector("#tea-party-wave-november .ark-map");
      var base = map && map.querySelector(".ark-counties");
      if (!map || !base || !motion) return;
      var red = base.cloneNode(true);
      red.classList.add("ark-counties-red");
      red.removeAttribute("filter");
      base.classList.add("ark-counties-base");
      base.after(red);
      map.classList.add("is-map-scroll");
      red.querySelectorAll(".county").forEach(function (el) {
        var sec = parseFloat(el.style.getPropertyValue("--delay") || "0");
        if (isNaN(sec)) sec = 0;
        el.style.setProperty("--stagger", String(sec / 1.35));
      });
      var supportsView = false;
      try {
        supportsView = window.CSS && CSS.supports("animation-timeline", "view()");
      } catch (err) {}
      if (supportsView) map.classList.add("is-view-timeline");
      map.style.setProperty("--map-progress", "0");
      waveMap = map;
      wavePin = map.closest(".map-pin") || map;
      if (wavePin && wavePin.style) wavePin.style.minHeight = "";
      mapTarget = 0;
      mapShown = 0;
      var io = new IntersectionObserver(function (entries) {
        mapInView = entries[0] && entries[0].isIntersecting;
        if (mapInView) onScroll();
        else if (waveMap && wavePin) {
          var rr = wavePin.getBoundingClientRect();
          mapTarget = rr.top >= 0 ? 0 : 1;
          if (!motion) {
            mapShown = mapTarget;
            waveMap.style.setProperty("--map-progress", String(mapTarget));
          } else if (!mapLerpRaf) {
            mapLerpRaf = requestAnimationFrame(tickMapLerp);
          }
        }
      }, { threshold: 0, rootMargin: "0px" });
      io.observe(wavePin || map);
    }

    document.querySelectorAll(".milestone.is-thunderclap").forEach(function (el) {
      el.addEventListener("animationend", function () {
        el.classList.remove("is-entering");
      });
    });

    function milestoneTitle(m) {
      var h = m.querySelector(".chapter-title, .result-title, .story h3, h3");
      var t = h ? h.textContent : "";
      if (!t.trim()) {
        var c = m.querySelector("figcaption, .story p");
        t = c ? c.textContent : "";
      }
      t = t.replace(/\s+/g, " ").trim();
      if (t.length > 72) t = t.slice(0, 70).replace(/\s+\S*$/, "") + "…";
      return t;
    }

    function setupYearJump() {
      var dialog = document.getElementById("year-jump");
      if (!indicator || !dialog || typeof dialog.showModal !== "function") return;
      var list = dialog.querySelector(".year-jump-list");
      var items = milestones.map(function (m, i) {
        var li = document.createElement("li");
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "year-jump-item";
        var date = document.createElement("span");
        date.className = "yj-date";
        date.textContent = m.getAttribute("data-year") || "";
        var title = document.createElement("span");
        title.className = "yj-title";
        title.textContent = milestoneTitle(m);
        btn.appendChild(date);
        btn.appendChild(title);
        btn.addEventListener("click", function () {
          dialog.close();
          m.setAttribute("tabindex", "-1");
          m.scrollIntoView({ behavior: "instant", block: "start" });
          try { m.focus({ preventScroll: true }); } catch (err) {}
        });
        li.appendChild(btn);
        list.appendChild(li);
        return btn;
      });

      indicator.addEventListener("click", function () {
        items.forEach(function (b, i) {
          var cur = i === active;
          b.classList.toggle("is-current", cur);
          if (cur) b.setAttribute("aria-current", "step");
          else b.removeAttribute("aria-current");
        });
        root.classList.add("jump-open");
        dialog.showModal();
        var target = items[Math.max(0, active)];
        if (target) {
          target.scrollIntoView({ block: "center" });
          try { target.focus({ preventScroll: true }); } catch (err) {}
        }
      });
      dialog.querySelector(".year-jump-close").addEventListener("click", function () { dialog.close(); });
      /* The dialog box has no padding, so a click whose target is the dialog itself landed on the backdrop. */
      dialog.addEventListener("click", function (e) { if (e.target === dialog) dialog.close(); });
      dialog.addEventListener("close", function () { root.classList.remove("jump-open"); });
    }

    bindCountUps();
    setupWaveMap();
    setupYearJump();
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


  function setupFounderAudio() {
    var audio = document.getElementById("founder-audio");
    var btn = document.getElementById("audio-toggle");
    var gate = document.getElementById("entry-gate");
    var enterBtn = document.getElementById("entry-gate-enter");
    var muteBtn = document.getElementById("entry-gate-mute");
    var root = document.documentElement;
    var KEY = "ozark-ethics-founder-audio-muted";
    window.__founderGate = true;
    var gated = !!(gate && enterBtn && root.classList.contains("gate-locked"));
    if (!gated) {
      /* No gate (or the failsafe already opened the page): behave as before. */
      if (gate && gate.parentNode) gate.parentNode.removeChild(gate);
      root.classList.remove("gate-locked");
      openGate();
    }
    if (!audio || !btn) {
      if (gated) {
        /* Nothing to play: still let the visitor in. */
        var plainEnter = function () {
          root.classList.remove("gate-locked");
          if (gate.parentNode) gate.parentNode.removeChild(gate);
          openGate();
        };
        enterBtn.addEventListener("click", plainEnter);
        if (muteBtn) muteBtn.addEventListener("click", plainEnter);
      }
      return;
    }
    var started = false;
    var entered = false;
    /* The mix is ~3:04 of Richard's speech quotes, then Americana alone. It plays once
       through; when it ends only the Americana section loops, so the speeches never replay. */
    var MUSIC_FROM = 184.9;     /* seconds: where full Americana begins (after a 2s pause) */
    var SPEECH_VOL = 0.6;      /* speech needs to be heard */
    var MUSIC_VOL = 0.25;      /* the original background level */
    var fadeMul = 1;           /* 0 → 1 while the music swells in after the gate click */
    function applyVolume() {
      var v = (audio.currentTime >= MUSIC_FROM - 1.5 ? MUSIC_VOL : SPEECH_VOL) * fadeMul;
      if (audio.volume !== v) audio.volume = v;
    }
    function fadeIn(ms) {
      if (reduceMotion.matches) { fadeMul = 1; applyVolume(); return; }
      var t0 = performance.now();
      (function step(now) {
        var k = Math.min(1, Math.max(0, (now - t0) / ms));
        fadeMul = k * k * (3 - 2 * k);
        applyVolume();
        if (k < 1) requestAnimationFrame(step);
      }(t0));
    }
    audio.loop = false;
    applyVolume();
    audio.addEventListener("timeupdate", applyVolume);
    audio.addEventListener("ended", function () {
      audio.currentTime = MUSIC_FROM;
      tryPlay();
    });
    function storedMuted() {
      try { return localStorage.getItem(KEY) === "1"; } catch (e) { return false; }
    }
    function setMuted(on, temporary) {
      audio.muted = !!on;
      if (!temporary) {
        try {
          if (on) localStorage.setItem(KEY, "1");
          else localStorage.removeItem(KEY);
        } catch (e) {}
      }
      btn.classList.toggle("is-muted", !!on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.setAttribute("aria-label", on ? "Unmute background music" : "Mute background music");
    }
    function tryPlay() {
      var p = audio.play();
      if (p && p.catch) p.catch(function () {});
    }
    function startFromGesture(e) {
      if (started) return;
      if (e && (e.target === btn || (btn.contains && btn.contains(e.target)))) return;
      started = true;
      if (storedMuted()) { setMuted(true); return; }
      setMuted(false);
      tryPlay();
    }
    setMuted(storedMuted());

    /* ── Entry gate ── */
    var lockables = [];
    function setInert(on) {
      if (on) {
        lockables = Array.prototype.slice.call(document.querySelectorAll(".skip-link, .site-header, #main, footer, .audio-toggle"));
        lockables.forEach(function (el) { el.setAttribute("inert", ""); });
      } else {
        lockables.forEach(function (el) { el.removeAttribute("inert"); });
        lockables = [];
      }
    }
    function scrollToHash() {
      var id = "";
      try { id = decodeURIComponent((location.hash || "").slice(1)); } catch (e) {}
      var target = id && document.getElementById(id);
      if (target && target.scrollIntoView) target.scrollIntoView({ behavior: "instant", block: "start" });
    }
    function enterTimeline(withSound) {
      if (!gated || entered) return;
      entered = true;
      started = true;
      /* Inside the click: audio.play() must be called here to count as a user gesture.
         "Enter the Timeline" is an explicit request for sound: clear any saved mute and play.
         Only "Enter without sound" (and later the mute toggle) leaves the visitor muted. */
      if (withSound) {
        setMuted(false);
        if (!reduceMotion.matches) { fadeMul = 0; audio.volume = 0; }
        tryPlay();
        fadeIn(2600);   /* the music swells in as the gate dissolves */
      } else {
        setMuted(true, true);   /* this visit only; the toggle is what persists mute */
      }
      document.removeEventListener("keydown", onGateKey, true);
      setInert(false);
      root.classList.remove("gate-locked");
      root.classList.add("gate-leaving");
      var main = document.getElementById("main");
      if (main) { main.setAttribute("tabindex", "-1"); try { main.focus({ preventScroll: true }); } catch (e) {} }
      scrollToHash();
      openGate();
      var finish = function () {
        root.classList.remove("gate-leaving");
        if (gate.parentNode) gate.parentNode.removeChild(gate);
      };
      if (reduceMotion.matches) finish();
      else window.setTimeout(finish, 2000);
    }
    function onGateKey(e) {
      if (e.key === "Escape" || e.key === "Esc") {
        e.preventDefault();
        enterTimeline(false);
      } else if (e.key === "Tab" && muteBtn) {
        /* Keep focus inside the gate: Tab cycles between its two buttons. */
        var a = document.activeElement;
        var other = a === enterBtn ? muteBtn : a === muteBtn ? enterBtn : (e.shiftKey ? muteBtn : enterBtn);
        e.preventDefault();
        other.focus();
      }
    }
    if (gated) {
      setInert(true);
      document.addEventListener("keydown", onGateKey, true);
      enterBtn.addEventListener("click", function () { enterTimeline(true); });
      if (muteBtn) muteBtn.addEventListener("click", function () { enterTimeline(false); });
      try { enterBtn.focus({ preventScroll: true }); } catch (e) {}
    } else {
      ["pointerdown", "click", "keydown", "scroll", "touchstart"].forEach(function (ev) {
        window.addEventListener(ev, startFromGesture, { once: true, passive: true });
      });
    }
    btn.addEventListener("click", function (e) {
      e.stopPropagation();
      if (!started) {
        started = true;
        setMuted(false);
        tryPlay();
        return;
      }
      setMuted(!audio.muted);
      if (!audio.muted) tryPlay();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
