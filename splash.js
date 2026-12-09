/* Colour trail and touch splash.
   Soft blooms in the page's own accent colours, painted on a canvas behind the
   content. On a mouse it follows the pointer; on a phone it answers taps and
   scroll position with far fewer, smaller blooms. Colours are read from the CSS
   tokens so it follows the light and dark themes. Decoration only: it never
   takes a click, and it does nothing at all under reduced motion, or on
   hardware too slow to hold about 20fps. */

(function () {
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var fine = window.matchMedia('(hover: hover) and (pointer: fine)');

  if (reduce.matches) return;

  // A mouse gets the pointer trail; everything else gets the lighter touch version.
  var touchMode = !fine.matches || window.innerWidth < 820;
  var MAX_SPLASHES = touchMode ? 12 : 32;

  var canvas, ctx, w = 0, h = 0, dpr = 1;
  var splashes = [];
  var raf = 0, last = 0, lastSpawn = 0, lastX = 0, lastY = 0;
  var palette = null;
  var lastScrollBand = -1;

  function toRGB(value) {
    var v = (value || '').trim();
    var m = v.match(/^#([0-9a-f]{6})$/i);
    if (m) {
      var n = parseInt(m[1], 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
    m = v.match(/^rgba?\(([^)]+)\)$/i);
    if (m) {
      var parts = m[1].split(',').map(function (x) { return parseFloat(x); });
      return [parts[0] | 0, parts[1] | 0, parts[2] | 0];
    }
    return null;
  }

  function mix(a, b, t) {
    return [
      Math.round(a[0] + (b[0] - a[0]) * t),
      Math.round(a[1] + (b[1] - a[1]) * t),
      Math.round(a[2] + (b[2] - a[2]) * t)
    ];
  }

  function readPalette() {
    var cs = getComputedStyle(document.documentElement);
    var accent = toRGB(cs.getPropertyValue('--accent'));
    var signal = toRGB(cs.getPropertyValue('--signal'));
    var paper = toRGB(cs.getPropertyValue('--paper')) || [251, 248, 242];
    if (!accent) accent = [31, 82, 65];
    if (!signal) signal = [178, 58, 30];
    palette = [accent, signal, mix(accent, paper, 0.45)];
  }

  function size() {
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  var frameCount = 0, slowTotal = 0, slowRuns = 0;

  function tooSlow(dt) {
    // Measured, not guessed: if the machine cannot hold ~20fps, switch off for good.
    frameCount++;
    slowTotal += dt;
    if (dt > 250) slowRuns++;
    if (slowRuns >= 2) return true;
    if (frameCount >= 40) {
      var avg = slowTotal / frameCount;
      if (avg > 80) return true;
      frameCount = 0;
      slowTotal = 0;
    }
    return false;
  }

  function frame(t) {
    var raw = t - (last || t);
    var dt = Math.min(32, raw);
    last = t;
    if (raw > 0 && tooSlow(raw)) { retire(); return; }
    ctx.clearRect(0, 0, w, h);

    for (var i = splashes.length - 1; i >= 0; i--) {
      var s = splashes[i];
      s.age += dt;
      var k = s.age / s.life;
      if (k >= 1) { splashes.splice(i, 1); continue; }

      var r = s.r0 + (s.r1 - s.r0) * Math.sqrt(k);
      var a = s.a * (1 - k) * (1 - k);
      var g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
      g.addColorStop(0, 'rgba(' + s.c[0] + ',' + s.c[1] + ',' + s.c[2] + ',' + a.toFixed(3) + ')');
      g.addColorStop(1, 'rgba(' + s.c[0] + ',' + s.c[1] + ',' + s.c[2] + ',0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (splashes.length) {
      raf = requestAnimationFrame(frame);
    } else {
      raf = 0;
      last = 0;
      ctx.clearRect(0, 0, w, h);
    }
  }

  function kick() {
    if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
  }

  function spawn(x, y, strength) {
    if (!palette) readPalette();
    if (splashes.length >= MAX_SPLASHES) splashes.shift();
    splashes.push({
      x: x, y: y,
      r0: touchMode ? 7 + strength * 10 : 9 + strength * 14,
      r1: touchMode ? 74 + strength * 84 : 120 + strength * 150,
      a: (touchMode ? 0.18 : 0.2) + strength * (touchMode ? 0.12 : 0.14),
      life: (touchMode ? 800 : 1000) + Math.random() * (touchMode ? 340 : 500),
      age: 0,
      c: palette[(Math.random() * palette.length) | 0]
    });
  }

  function onMove(e) {
    if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
    var dx = e.clientX - lastX;
    var dy = e.clientY - lastY;
    var dist = Math.sqrt(dx * dx + dy * dy);
    lastX = e.clientX;
    lastY = e.clientY;

    var now = performance.now();
    if (dist < 6 || now - lastSpawn < 40) return;
    lastSpawn = now;
    spawn(e.clientX, e.clientY, Math.min(1, dist / 45));
    kick();
  }

  // Touch: one bloom under the finger on a tap, never on every move.
  function onTap(e) {
    var t = (e.touches && e.touches[0]) || e;
    if (typeof t.clientX !== 'number') return;
    var now = performance.now();
    if (now - lastSpawn < 120) return;
    lastSpawn = now;
    spawn(t.clientX, t.clientY, 1);
    spawn(t.clientX + (Math.random() - 0.5) * 46, t.clientY + (Math.random() - 0.5) * 46, 0.65);
    kick();
  }

  // Touch: one bloom per 90px of scroll, placed off-centre so it reads as the
  // page breathing rather than a streak under the finger.
  function onScroll() {
    var y = window.pageYOffset || document.documentElement.scrollTop || 0;
    var band = Math.floor(y / 90);
    if (band === lastScrollBand) return;
    lastScrollBand = band;

    var now = performance.now();
    if (now - lastSpawn < 150) return;
    lastSpawn = now;

    var s1 = Math.sin(band * 12.9898) * 43758.5453;
    var s2 = Math.sin((band + 7) * 78.233) * 43758.5453;
    var r1 = s1 - Math.floor(s1);
    var r2 = s2 - Math.floor(s2);
    spawn(w * (0.15 + 0.7 * r1), h * (0.2 + 0.6 * r2), 0.75);
    kick();
  }

  function retire() {
    stop();
    if (canvas && canvas.parentNode) canvas.remove();
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerdown', onTap);
    window.removeEventListener('touchstart', onTap);
    window.removeEventListener('scroll', onScroll);
  }

  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    splashes.length = 0;
    if (ctx) ctx.clearRect(0, 0, w, h);
  }

  function start() {
    canvas = document.createElement('canvas');
    canvas.className = 'splash-layer';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);

    ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) { canvas.remove(); return; }

    dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    size();
    readPalette();

    window.addEventListener('resize', size, { passive: true });
    if (touchMode) {
      if (window.PointerEvent) {
        window.addEventListener('pointerdown', onTap, { passive: true });
      } else {
        window.addEventListener('touchstart', onTap, { passive: true });
      }
      window.addEventListener('scroll', onScroll, { passive: true });
    } else {
      window.addEventListener('pointermove', onMove, { passive: true });
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stop();
    });

    // follow theme changes: the toggle rewrites data-theme on <html>
    if (window.MutationObserver) {
      new MutationObserver(readPalette).observe(document.documentElement, {
        attributes: true, attributeFilter: ['data-theme']
      });
    }
    if (window.matchMedia) {
      var scheme = window.matchMedia('(prefers-color-scheme: dark)');
      if (scheme.addEventListener) scheme.addEventListener('change', readPalette);
    }
    if (reduce.addEventListener) {
      reduce.addEventListener('change', function () {
        if (reduce.matches) { retire(); }
      });
    }
  }

  if (document.readyState === 'complete') {
    window.setTimeout(start, 300);
  } else {
    window.addEventListener('load', function () { window.setTimeout(start, 300); }, { once: true });
  }
})();
