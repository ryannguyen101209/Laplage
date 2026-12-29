/* Home page: Drop 002 countdown, and the Drop 001 pieces that can still be pre-ordered */
(() => {
  const open = new Date('2027-02-16T00:00:00+07:00');
  const count = document.querySelector('[data-nd-count]');
  const tick = () => {
    const ms = open - Date.now();
    count.hidden = ms <= 0;
    if (ms <= 0) return;
    const v = { d: Math.floor(ms / 864e5), h: Math.floor(ms / 36e5) % 24, m: Math.floor(ms / 6e4) % 60 };
    for (const k in v) count.querySelector(`[data-nd="${k}"]`).textContent = String(v[k]).padStart(2, '0');
  };
  tick(); setInterval(tick, 30000);

  const price = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
  fetch('data/products.json', { cache: 'no-cache' }).then((r) => r.json()).then(({ products }) => {
    const list = products.filter((p) => !p.hidden && p.stock > 0);
    if (!list.length) return;
    const grid = document.querySelector('[data-nd-grid]');
    for (const p of list) {
      const a = document.createElement('a');
      a.href = `shop.html#product/${p.handle}`;
      const look = { 'lagon-short': 'assets/img/lookbook/look-01.webp', 'corail-patch-short': 'assets/img/lookbook/look-02.webp', 'palmier-short': 'assets/img/lookbook/look-03.webp' }[p.handle];
      const img = Object.assign(new Image(), { src: look || p.image.src, alt: p.image.alt, loading: 'lazy' });
      const line = (text, cls) => Object.assign(document.createElement('span'), { textContent: text, className: cls || '' });
      a.append(img, line(`${p.stock} left`, 'nd-left__n'), line(p.title), line(price.format(p.price)));
      grid.append(a);
    }
    document.querySelector('[data-nd-left]').hidden = false;
    reveal([...grid.children], 'unveil', 0.2);
  }).catch(() => {});

// scroll animations: things ease in as they arrive; without JS, or with reduced motion, everything is simply shown
const motion = !matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window;
const io = motion && new IntersectionObserver((entries) => entries.forEach((e) => {
  if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); }
}), { threshold: 0.2 });
const reveal = (els, kind, step = 0) => motion && els.forEach((el, i) => {
  el.classList.add('rv', 'rv--' + kind);
  el.style.setProperty('--d', i * step + 's');
  io.observe(el);
});
const all = (s) => [...document.querySelectorAll(s)];
reveal(all('.nd__eyebrow, .nd__title'), 'up', 0.12);
reveal(all('.nd__stage figure'), 'rise', 0.18);
reveal(all('.nd__info'), 'line');
reveal(all('.nd__sub, .nd__count > div, .nd__btn, .nd__price'), 'up', 0.09);
reveal(all('.nd-left__eyebrow, .nd-left__title'), 'up', 0.12);

// while scrolling, the page warms towards dusk and the middle hoodie drifts a little ahead of the others
const nd = document.querySelector('.nd');
if (motion && nd) {
  const figs = all('.nd__stage figure');
  let queued = false;
  const drift = () => {
    queued = false;
    const r = nd.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight + r.height)));
    nd.style.setProperty('--dusk', p.toFixed(3));
    figs.forEach((f, i) => f.style.setProperty('--y', ((0.5 - p) * (i === 1 ? 70 : 28)).toFixed(1) + 'px'));
  };
  addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(drift); } }, { passive: true });
  drift();
}
})();
