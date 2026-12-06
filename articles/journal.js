/* Ozark Ethics journal: reading progress bar for essays, and on phones a header
   that slides away while reading down and returns on any scroll up. */
(function () {
  var header = document.querySelector(".site-header");
  var essay = document.querySelector(".essay");
  var bar = null;
  if (essay) {
    bar = document.createElement("div");
    bar.className = "read-progress";
    bar.setAttribute("aria-hidden", "true");
    document.body.appendChild(bar);
  }

  var lastY = window.scrollY || window.pageYOffset || 0;
  var tucked = false;
  var ticking = false;
  var shown = -1;

  function updateHeader(y) {
    if (!header) return;
    var want;
    var dy = y - lastY;
    if (window.innerWidth > 900 || y < header.offsetHeight + 40) want = false;
    else if (dy > 8) want = !header.contains(document.activeElement);
    else if (dy < -8) want = false;
    else return;
    lastY = y;
    if (want !== tucked) {
      tucked = want;
      header.classList.toggle("is-tucked", want);
    }
  }

  function updateProgress(y) {
    if (!bar) return;
    var r = essay.getBoundingClientRect();
    var span = Math.max(1, r.height - window.innerHeight);
    var p = Math.min(1, Math.max(0, -r.top / span));
    p = Math.round(p * 1000) / 1000;
    if (p !== shown) {
      shown = p;
      bar.style.transform = "scaleX(" + p + ")";
    }
  }

  function update() {
    ticking = false;
    var y = window.scrollY || window.pageYOffset || 0;
    updateProgress(y);
    updateHeader(y);
  }

  function schedule() {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(update);
    }
  }

  window.addEventListener("scroll", schedule, { passive: true });
  window.addEventListener("resize", schedule);
  window.addEventListener("load", schedule);
  update();
})();
