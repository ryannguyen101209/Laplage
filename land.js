/* LA PLAGE · the ocean landing at the top of the home page: the palm and wordmark in 3D
   (built from stacked slices, sways on its own, can be dragged round) and the slogan that turns
   to a new line every few seconds. The ocean itself is ocean.js, drawn only inside this section.
   Same behaviour as the live site's hero (main.js), without the rest of that page. */
(() => {
  'use strict';
  const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------- 3D logo ---------------- */
  const root = document.querySelector('[data-logo3d]');
  const obj = root && root.querySelector('[data-logo3d-obj]');
  if (obj) {
    const SLICES = 26, WORD = 14;
    let html = '<div class="logo3d__mark">';
    for (let i = SLICES - 1; i >= 0; i--) {
      const cls = i === 0 ? 'is-front' : (i === SLICES - 1 ? 'is-back' : 'is-side');
      html += `<span class="logo3d__slice ${cls}" style="--z:${i}"></span>`;
    }
    html += '</div><div class="logo3d__word">';
    for (let i = WORD - 1; i >= 0; i--) {
      const cls = i === 0 ? 'is-front' : (i === WORD - 1 ? 'is-back' : 'is-side');
      html += `<span class="logo3d__text ${cls}" style="--z:${i}">LA PLAGE</span>`;
    }
    obj.innerHTML = html + '</div>';

    let ry = 0, rx = 6, vy = 0, dragging = false, lastX = 0, lastY = 0, idle = 0, raf = 0;
    const t0 = performance.now();
    const render = () => {
      obj.style.transform = `rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg)`;
      const a = ((ry % 360) + 360) % 360;
      obj.style.setProperty('--sheen', `${(50 + Math.sin(a * Math.PI / 180) * 60).toFixed(1)}%`);
      obj.style.setProperty('--side-light', (0.55 + 0.45 * Math.abs(Math.cos(a * Math.PI / 180))).toFixed(3));
    };
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (dragging) return render();
      // sways around facing forward, never edge-on (the stacked slices would read as a dark bar)
      const t = (now - t0) / 1000;
      const swayY = Math.sin(t * 0.55) * 24, swayX = 6 + Math.sin(t * 0.37) * 4;
      if (Math.abs(vy) > 0.02) { ry = clamp(ry + vy, -55, 55); vy *= 0.9; idle = now; }
      const ease = now - idle > 600 ? 0.035 : 0.012;
      ry += (swayY - ry) * ease; rx += (swayX - rx) * ease;
      render();
    };
    root.addEventListener('pointerdown', (e) => {
      dragging = true; lastX = e.clientX; lastY = e.clientY; vy = 0;
      root.setPointerCapture(e.pointerId); root.classList.add('is-grabbing');
    });
    root.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      ry = clamp(ry + dx * 0.45, -55, 55); rx = clamp(rx - dy * 0.3, -25, 25);
      vy = vy * 0.5 + dx * 0.45 * 0.5;
      lastX = e.clientX; lastY = e.clientY;
    });
    const up = (e) => {
      if (!dragging) return;
      dragging = false; idle = performance.now(); root.classList.remove('is-grabbing');
      if (root.hasPointerCapture(e.pointerId)) root.releasePointerCapture(e.pointerId);
    };
    root.addEventListener('pointerup', up);
    root.addEventListener('pointercancel', up);
    if (reduce) render();
    else {
      // only animate while the landing is on screen
      new IntersectionObserver(([en]) => {
        if (en.isIntersecting && !raf) raf = requestAnimationFrame(loop);
        if (!en.isIntersecting && raf) { cancelAnimationFrame(raf); raf = 0; }
      }).observe(root);
    }
  }

  /* ---------------- slogan: "Dressed for …" turns to the next line ---------------- */
  const box = document.querySelector('[data-slogan]');
  if (box && !reduce) {
    const lines = ['golden hour.', 'salt & sun.', 'the shoreline.', 'barefoot days.', 'the open sea.', 'long weekends.'];
    let i = 0;
    const turn = () => {
      const out = box.querySelector('.slogan__line.is-on');
      i = (i + 1) % lines.length;
      const next = document.createElement('em');
      next.className = 'slogan__line'; next.textContent = lines[i];
      box.appendChild(next);
      void next.offsetWidth;
      out.classList.remove('is-on'); out.classList.add('is-off');
      next.classList.add('is-on');
      setTimeout(() => out.remove(), 1200);
    };
    setTimeout(() => setInterval(() => { if (!document.hidden) turn(); }, 3800), 1600);
  }
})();
