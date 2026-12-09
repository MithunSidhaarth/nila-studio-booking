/* Pointer colour trail.
   Soft blooms in the page's own accent colours follow the pointer and fade out.
   Decoration only: it paints on a canvas behind the content, starts after load,
   reads its colours from the CSS tokens so it follows light and dark themes,
   and does nothing at all on phones, touch-only devices, reduced-motion
   settings or low-end hardware. */

(function () {
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var fine = window.matchMedia('(hover: hover) and (pointer: fine)');

  if (reduce.matches || !fine.matches || window.innerWidth < 820) return;

  var MAX_SPLASHES = 20;
  var canvas, ctx, w = 0, h = 0, dpr = 1;
  var splashes = [];
  var raf = 0, last = 0, lastSpawn = 0, lastX = 0, lastY = 0;
  var palette = null;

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
      r0: 6 + strength * 10,
      r1: 80 + strength * 90,
      a: 0.13 + strength * 0.09,
      life: 820 + Math.random() * 420,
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
    if (dist < 10 || now - lastSpawn < 70) return;
    lastSpawn = now;
    spawn(e.clientX, e.clientY, Math.min(1, dist / 70));
    kick();
  }

  function retire() {
    stop();
    if (canvas && canvas.parentNode) canvas.remove();
    window.removeEventListener('pointermove', onMove);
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
    window.addEventListener('pointermove', onMove, { passive: true });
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
        if (reduce.matches) { stop(); canvas.remove(); }
      });
    }
  }

  if (document.readyState === 'complete') {
    window.setTimeout(start, 300);
  } else {
    window.addEventListener('load', function () { window.setTimeout(start, 300); }, { once: true });
  }
})();
