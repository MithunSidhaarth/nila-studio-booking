/* Dawn trail.
   Deep colour behind the page, in AkiBrowser's dawn ramp: coral, pink, purple
   and a cyan spark, mixed into the paper rather than washed over it. On a mouse
   it follows the pointer; on a phone it answers taps and scroll with fewer,
   smaller marks. Decoration only: it never takes a click, and it does nothing
   under reduced motion, or on hardware too slow to hold about 20fps. */

(function () {
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var fine = window.matchMedia('(hover: hover) and (pointer: fine)');

  if (reduce.matches) return;

  var touchMode = !fine.matches || window.innerWidth < 820;
  var MAX_SPLASHES = touchMode ? 20 : 46;
  var MAX_SPARKS = touchMode ? 26 : 80;
  var AMB_COUNT = touchMode ? 14 : 30;

  // AkiBrowser's launch gradient (#FF9688 -> #EE7FC0 -> #AA7DE6) plus its cyan
  // accent, deepened for a warm paper page and kept bright for dark mode.
  var DAWN_LIGHT = ['#ef5f4b', '#e0499b', '#7d4fd1', '#1f9fd8'];
  var DAWN_DARK = ['#ff9688', '#ee7fc0', '#aa7de6', '#59d0ff'];

  var canvas, ctx, w = 0, h = 0, dpr = 1;
  var splashes = [], sparks = [], ambient = [], veils = [];
  var bandH = 0, ambTick = 0;
  var raf = 0, last = 0, lastSpawn = 0, lastX = 0, lastY = 0;
  var palette = DAWN_LIGHT, blend = 'multiply';
  var lastScrollBand = -1;

  function readTheme() {
    var t = (document.documentElement.getAttribute('data-theme') || '').toLowerCase();
    var dark = t ? t === 'dark'
      : !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
    palette = dark ? DAWN_DARK : DAWN_LIGHT;
    // On paper the colours are mixed in like ink; on dark they glow.
    blend = dark ? 'lighter' : 'multiply';
  }

  function pick() {
    return palette[(Math.random() * palette.length) | 0];
  }

  // Weighted toward coral and pink, with purple behind and only a trace of cyan:
  // on warm paper the cyan reads as a glint, not as a grey cloud.
  function pickBloom() {
    var r = Math.random();
    return palette[r < 0.35 ? 0 : r < 0.65 ? 1 : r < 0.92 ? 2 : 3];
  }

  function size() {
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    bandH = Math.min(h * 0.55, 520);
    if (palette) { seedVeils(); seedAmbient(); }
  }

  // Two soft dawn veils behind the flecks, so the top band has colour even
  // before a single particle drifts past.
  function seedVeils() {
    veils.length = 0;
    var n = touchMode ? 1 : 2;
    for (var i = 0; i < n; i++) {
      veils.push({
        x: w * (i ? 0.22 : 0.74),
        y: bandH * (i ? 0.62 : 0.34),
        r: (touchMode ? 210 : 320) + Math.random() * 90,
        a: 0.1 + Math.random() * 0.05,
        c: palette[i ? 1 : 2],
        ph: Math.random() * Math.PI * 2
      });
    }
  }

  // A slow field of flecks across the top band, so the hero is never empty.
  function seedAmbient() {
    ambient.length = 0;
    for (var i = 0; i < AMB_COUNT; i++) {
      ambient.push({
        x: Math.random() * w,
        y: Math.random() * bandH,
        vx: (Math.random() - 0.5) * 0.03,
        vy: -0.005 - Math.random() * 0.018,
        r: 1.1 + Math.random() * 2.6,
        a: 0.2 + Math.random() * 0.45,
        ph: Math.random() * Math.PI * 2,
        c: pick()
      });
    }
  }

  var frameCount = 0, slowTotal = 0, slowRuns = 0;

  function tooSlow(dt) {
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
    // With nothing but the ambient field alive, paint every other frame.
    if (!splashes.length && !sparks.length) {
      ambTick = 1 - ambTick;
      if (ambTick) { raf = requestAnimationFrame(frame); return; }
    }
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = blend;

    var i, s, k, r, a;

    for (i = splashes.length - 1; i >= 0; i--) {
      s = splashes[i];
      s.age += dt;
      k = s.age / s.life;
      if (k >= 1) { splashes.splice(i, 1); continue; }
      r = s.r0 + (s.r1 - s.r0) * Math.sqrt(k);
      a = s.a * (1 - k) * (1 - k);
      var g = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, r);
      g.addColorStop(0, hexA(s.c, a));
      g.addColorStop(0.4, hexA(s.c, a * 0.45));
      g.addColorStop(1, hexA(s.c, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (i = sparks.length - 1; i >= 0; i--) {
      s = sparks[i];
      s.age += dt;
      k = s.age / s.life;
      if (k >= 1) { sparks.splice(i, 1); continue; }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      ctx.fillStyle = hexA(s.c, s.a * (1 - k) * (1 - k));
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * (1 - k * 0.4), 0, Math.PI * 2);
      ctx.fill();
    }

    for (i = 0; i < veils.length; i++) {
      var vv = veils[i];
      var vx = vv.x + Math.sin(t * 0.00013 + vv.ph) * 40;
      var vy = vv.y + Math.cos(t * 0.00011 + vv.ph) * 22;
      var vg = ctx.createRadialGradient(vx, vy, 0, vx, vy, vv.r);
      vg.addColorStop(0, hexA(vv.c, vv.a));
      vg.addColorStop(1, hexA(vv.c, 0));
      ctx.fillStyle = vg;
      ctx.beginPath();
      ctx.arc(vx, vy, vv.r, 0, Math.PI * 2);
      ctx.fill();
    }

    for (i = 0; i < ambient.length; i++) {
      var p = ambient[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.x < -24) p.x = w + 24;
      if (p.x > w + 24) p.x = -24;
      if (p.y < -24) { p.y = bandH + 10; p.x = Math.random() * w; }
      var tw = 0.55 + 0.45 * Math.sin(t * 0.0009 + p.ph);
      ctx.fillStyle = hexA(p.c, p.a * tw);
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = 'source-over';

    if (splashes.length || sparks.length || ambient.length || veils.length) {
      raf = requestAnimationFrame(frame);
    } else {
      raf = 0;
      last = 0;
      ctx.clearRect(0, 0, w, h);
    }
  }

  function hexA(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + (a < 0 ? 0 : a).toFixed(3) + ')';
  }

  function kick() {
    if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
  }

  function spawn(x, y, strength) {
    if (splashes.length >= MAX_SPLASHES) splashes.shift();
    splashes.push({
      x: x, y: y,
      r0: touchMode ? 9 + strength * 12 : 12 + strength * 18,
      r1: touchMode ? 100 + strength * 100 : 130 + strength * 150,
      a: Math.min(0.72, (touchMode ? 0.5 : 0.45) + strength * (touchMode ? 0.3 : 0.35)),
      life: (touchMode ? 1000 : 1400) + Math.random() * (touchMode ? 400 : 700),
      age: 0,
      c: pickBloom()
    });
  }

  function spark(x, y, strength) {
    if (sparks.length >= MAX_SPARKS) sparks.shift();
    sparks.push({
      x: x + (Math.random() - 0.5) * 26,
      y: y + (Math.random() - 0.5) * 26,
      vx: (Math.random() - 0.5) * 0.45,
      vy: (Math.random() - 0.5) * 0.45 - 0.08,
      r: 0.9 + Math.random() * 1.9 * (0.6 + strength * 0.6),
      a: 0.55 + Math.random() * 0.35,
      life: 380 + Math.random() * 460,
      age: 0,
      c: pick()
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
    if (dist < 4 || now - lastSpawn < 24) return;
    lastSpawn = now;
    var strength = Math.min(1, dist / 45);
    spawn(e.clientX, e.clientY, strength);
    spark(e.clientX, e.clientY, strength);
    if (Math.random() < 0.5) spark(e.clientX, e.clientY, strength * 0.8);
    kick();
  }

  function onTap(e) {
    var t = (e.touches && e.touches[0]) || e;
    if (typeof t.clientX !== 'number') return;
    var now = performance.now();
    if (now - lastSpawn < 110) return;
    lastSpawn = now;
    spawn(t.clientX, t.clientY, 1);
    spawn(t.clientX + (Math.random() - 0.5) * 50, t.clientY + (Math.random() - 0.5) * 50, 0.6);
    spark(t.clientX, t.clientY, 1);
    spark(t.clientX, t.clientY, 0.7);
    spark(t.clientX, t.clientY, 0.5);
    kick();
  }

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
    var x = w * (0.15 + 0.7 * r1);
    var yy = h * (0.2 + 0.6 * r2);
    spawn(x, yy, 0.7);
    spark(x, yy, 0.8);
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
    sparks.length = 0;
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
    readTheme();
    seedVeils();
    seedAmbient();
    kick();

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
      else kick();
    });

    if (window.MutationObserver) {
      new MutationObserver(readTheme).observe(document.documentElement, {
        attributes: true, attributeFilter: ['data-theme']
      });
    }
    if (window.matchMedia) {
      var scheme = window.matchMedia('(prefers-color-scheme: dark)');
      if (scheme.addEventListener) scheme.addEventListener('change', readTheme);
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
