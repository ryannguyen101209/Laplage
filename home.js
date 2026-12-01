/* LA PLAGE · home page (test redesign).
   Renders the shop grid and the product page from data/products.json, and runs the header, mega menu,
   announcement bar, search, filters and the mailing-list form. Pre-orders open through portal/site.js
   (window.laPlagePreorder). A product deep-links as #product/<handle>. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const T = (s) => (window.LaPlageT ? window.LaPlageT(s) : s);
  const cfg = window.LAPLAGE_CONFIG || {};
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');

  // the lookbook photo of each piece, where there is one
  const LOOK = { 'lagon-short': 'assets/img/lookbook/look-01.webp', 'corail-patch-short': 'assets/img/lookbook/look-02.webp', 'palmier-short': 'assets/img/lookbook/look-03.webp' };

  let data = null, products = [], lines = {}, guide = [], filter = 'all', sort = 'featured', query = '';

  /* ---------------- announcement bar ---------------- */
  const msgs = $$('.bar__msg');
  if (msgs.length > 1) {
    let i = 0;
    setInterval(() => {
      if (document.hidden) return;
      msgs[i].classList.remove('is-on'); i = (i + 1) % msgs.length; msgs[i].classList.add('is-on');
    }, 4500);
  }

  /* ---------------- header and mega menu ---------------- */
  const hdr = $('[data-hdr]'), mega = $('[data-mega]'), scrim = $('[data-scrim]');
  const openBtn = $('[data-mega-open]'), burger = $('[data-burger]');
  const solid = () => hdr.classList.toggle('is-solid', scrollY > 8);
  addEventListener('scroll', solid, { passive: true }); solid();

  let megaOpen = false, closeTimer = 0;
  const setMega = (on) => {
    clearTimeout(closeTimer);
    if (on === megaOpen) return;
    megaOpen = on;
    hdr.classList.toggle('is-open', on);
    [openBtn, burger].forEach((b) => b && b.setAttribute('aria-expanded', String(on)));
    if (on) {
      mega.hidden = false; scrim.hidden = false;
      requestAnimationFrame(() => { mega.classList.add('is-open'); scrim.classList.add('is-on'); });
      if (!finePointer.matches) document.documentElement.classList.add('pdp-lock');
    } else {
      mega.classList.remove('is-open'); scrim.classList.remove('is-on');
      document.documentElement.classList.remove('pdp-lock');
      setTimeout(() => { if (!megaOpen) { mega.hidden = true; scrim.hidden = true; } }, 160);
    }
  };
  openBtn.addEventListener('click', () => setMega(!megaOpen));
  burger.addEventListener('click', () => setMega(!megaOpen));
  // on a desktop the menu also opens on hover, and waits a moment before closing so the pointer can travel into it
  openBtn.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') setMega(true); });
  hdr.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && megaOpen) closeTimer = setTimeout(() => setMega(false), 180); });
  hdr.addEventListener('pointerenter', () => clearTimeout(closeTimer));
  $$('.hdr__nav .hdr__link:not([data-mega-open])').forEach((a) => a.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') setMega(false); }));
  scrim.addEventListener('click', () => setMega(false));
  mega.addEventListener('click', (e) => { if (e.target.closest('a,button')) setMega(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && megaOpen) { setMega(false); openBtn.focus(); } });

  /* ---------------- filters, sort and search ---------------- */
  const grid = $('[data-grid]');
  const setFilter = (f) => {
    filter = f;
    $$('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === f)));
    render(true);
  };
  $$('[data-filter]').forEach((b) => b.addEventListener('click', () => setFilter(b.dataset.filter)));
  // tiles, hero pills and menu links that point at a line
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-filter-link]'); if (!a) return;
    const search = $('[data-search]'); if (search && search.value) { search.value = ''; query = ''; }
    setFilter(a.dataset.filterLink);
  });
  $('[data-sort]').addEventListener('change', (e) => { sort = e.target.value; render(true); });
  const search = $('[data-search]');
  let scrolledForSearch = false;
  search.addEventListener('input', () => {
    query = search.value.trim().toLowerCase();
    if (query && filter !== 'all') setFilter('all'); else render(true);
    if (query && !scrolledForSearch) { scrolledForSearch = true; $('#shop').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); }
    if (!query) scrolledForSearch = false;
  });
  search.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('#shop').scrollIntoView({ behavior: reduce ? 'auto' : 'smooth' }); } });

  const eligible = (p) => !!(data && data.bundle && (data.bundle.eligible || []).includes(p.id));
  const lineName = (p) => (lines[p.category] || {}).name || '';
  const visible = () => {
    let list = products.filter((p) => {
      if (filter === 'bundle') return eligible(p);
      if (filter !== 'all') return p.category === filter;
      return true;
    });
    if (query) {
      list = list.filter((p) => [p.title, lineName(p), p.description, (p.color || {}).name, (lines[p.category] || {}).kind]
        .join(' ').toLowerCase().includes(query));
    }
    if (sort === 'low') list = [...list].sort((a, b) => a.price - b.price);
    if (sort === 'high') list = [...list].sort((a, b) => b.price - a.price);
    return list;
  };

  /* ---------------- shop grid ---------------- */
  const card = (p, i) => {
    const look = LOOK[p.id];
    const second = look
      ? `<img class="pcard__b" src="${esc(look)}" alt="" width="1200" height="1500" loading="lazy" decoding="async">`
      : `<img class="pcard__b pcard__b--cut" src="${esc(p.cutout)}" alt="" width="1200" height="1500" loading="lazy" decoding="async">`;
    return `
      <li class="pcard${reduce ? '' : ' is-in'}" style="animation-delay:${Math.min(i, 8) * 45}ms">
        <div class="pcard__frame">
        <a class="pcard__media" href="#product/${esc(p.handle)}" aria-label="${esc(p.title)}, ${esc((p.color || {}).name || '')}, ${esc(vnd.format(p.price))}">
          ${eligible(p) ? `<span class="pcard__badge">${esc(T('Two for 925.000 ₫'))}</span>` : ''}
          <img class="pcard__a" src="${esc(p.image.src)}" alt="${esc(p.image.alt || p.title)}" width="1200" height="1500" loading="lazy" decoding="async">
          ${second}
        </a>
        <div class="pcard__sizes" aria-label="${esc(T('Quick pre-order'))}: ${esc(p.title)}">
          ${(p.sizes || []).map((s) => `<button type="button" data-quick="${esc(p.id)}" data-size="${esc(s)}" aria-label="${esc(T('Pre-order'))} ${esc(p.title)}, ${esc(s)}">${esc(s)}</button>`).join('')}
          <small>${esc(T('Quick pre-order'))}</small>
        </div>
        </div>
        <a class="pcard__meta" href="#product/${esc(p.handle)}" tabindex="-1" aria-hidden="true">
          <span class="pcard__name">${esc(p.title)} <span class="pcard__line">· ${esc((p.color || {}).name || lineName(p))}</span></span>
          <span class="pcard__price">${esc(vnd.format(p.price))}</span>
        </a>
      </li>`;
  };
  const NAMES = { all: 'View all', lagon: 'Shoreline', maree: 'Marée', bundle: 'Two for 925.000 ₫' };
  function render(animate) {
    if (!data) return;
    const list = visible();
    grid.innerHTML = list.length
      ? list.map((p, i) => card(p, animate ? i : 99)).join('')
      : `<li class="grid__state">${esc(T('No pieces match your search.'))}</li>`;
    if (!animate) $$('.pcard', grid).forEach((c) => c.classList.remove('is-in'));
    $('[data-shop-name]').textContent = T(NAMES[filter] || 'View all');
    $('[data-shop-count]').textContent = String(list.length);
    const note = $('[data-bundle-note]');
    note.hidden = filter !== 'bundle' || !data.bundle;
    if (!note.hidden) note.textContent = data.bundle.label;
  }
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('[data-quick]'); if (!b) return;
    const p = products.find((x) => x.id === b.dataset.quick);
    preorder(p, b.dataset.size, (p.color || {}).name || '');
  });
  const preorder = (p, size, color) => {
    if (window.laPlagePreorder) window.laPlagePreorder(p, size, color);
    else { closePdp(true); location.hash = 'access'; }
  };
  $('[data-bag]').addEventListener('click', () => preorder());

  /* ---------------- product page ---------------- */
  const pdp = $('[data-pdp]'), sheet = $('[data-pdp-sheet]');
  let current = -1, size = '', lastFocus = null, viaNav = false;

  const acc = (title, body, open = false, key = '') => `
    <div class="acc__item">
      <button type="button" class="acc__btn" aria-expanded="${open}" ${key ? `data-acc="${key}"` : ''}>${esc(T(title))}<i aria-hidden="true"></i></button>
      <div class="acc__panel"><div><div class="acc__body">${body}</div></div></div>
    </div>`;
  const sizeTable = () => {
    const g = data.sizeGuide; if (!g) return `<p>${esc(T('Sizes'))}: S, M, L, XL.</p>`;
    return `<table><thead><tr><th>cm</th>${g.sizes.map((s) => `<th>${esc(s)}</th>`).join('')}</tr></thead>
      <tbody>${g.rows.map((r) => `<tr><td>${esc(T(r.name))}</td>${r.values.map((v) => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table>
      <p><a href="help.html#sizes">${esc(T('How to measure'))}</a></p>`;
  };
  const fee = () => vnd.format(Number(cfg.SHIPPING_FEE_OTHER) || 50000);

  function openPdp(index, fromNav) {
    const p = products[index]; if (!p) return;
    const wasOpen = !pdp.hidden;
    current = index; size = '';
    if (!wasOpen) { lastFocus = document.activeElement; viaNav = !!fromNav; }
    const line = lines[p.category] || {};
    const print = guide.find((g) => g.product === p.id && !g.color);
    const shots = [
      { src: p.image.src, alt: p.image.alt || p.title, cls: 'pdp__shot--white' },
      LOOK[p.id] && { src: LOOK[p.id], alt: `${p.title}, ${T('styled by the sea')}` },
      print && print.pattern && { src: print.pattern, alt: `${p.title}: ${T('the print, up close')}`, cls: 'pdp__shot--pattern' },
      print && print.patch && { src: print.patch, alt: `${p.title}: ${T('the embroidered patch')}` },
    ].filter(Boolean);

    $('[data-pdp-crumbs]').innerHTML = `<button type="button" data-crumb="all">Drop 001</button><span aria-hidden="true">/</span><button type="button" data-crumb="${esc(p.category)}">${esc(line.name || '')}</button><span aria-hidden="true">/</span><span>${esc(p.title)}</span>`;
    $('[data-pdp-title]').textContent = p.title;
    $('[data-pdp-price]').textContent = vnd.format(p.price);
    $('[data-pdp-desc]').textContent = p.description;
    $('[data-pdp-color]').textContent = (p.color || {}).name || '';
    $('[data-pdp-swatches]').innerHTML = p.color && p.color.hex ? `<span style="background:${esc(p.color.hex)}" title="${esc(p.color.name)}"></span>` : '';
    $('[data-pdp-sizes]').innerHTML = (p.sizes || []).map((s) => `<button type="button" role="radio" aria-checked="false" data-size="${esc(s)}">${esc(s)}</button>`).join('');
    $('[data-pdp-hint]').textContent = '';
    const offer = $('[data-pdp-offer]');
    offer.hidden = !eligible(p);
    if (eligible(p)) offer.textContent = data.bundle.label;
    $('[data-pdp-thumbs]').innerHTML = shots.map((s, i) => `<button type="button" data-shot="${i}" aria-label="${esc(T('Photo'))} ${i + 1}"${i === 0 ? ' aria-current="true"' : ''}><img src="${esc(s.src)}" alt="" loading="lazy"></button>`).join('');
    $('[data-pdp-gallery]').innerHTML = shots.map((s, i) => `<figure class="pdp__shot ${s.cls || ''}" data-shot-at="${i}"><img src="${esc(s.src)}" alt="${esc(s.alt)}" width="1200" height="1500" ${i ? 'loading="lazy"' : ''} decoding="async"></figure>`).join('');
    $('[data-pdp-acc]').innerHTML = [
      acc('Details', `<p>${esc(p.description)}</p><p>${esc(line.name || '')} · ${esc(T(line.kind || ''))}. ${esc(T(line.note || ''))}</p><p>${esc(T('Made in Vietnam in a limited run.'))}</p>`, true),
      acc('Size & fit', sizeTable(), false, 'size'),
      print ? acc('Pattern & colours', `<p>${esc(print.name)} · ${esc(print.kind)}</p><div class="acc__dots">${(print.patternColours || []).map((c) => `<span style="background:${esc(c.hex)}" title="${esc(c.role)} ${esc(c.hex)}"></span>`).join('')}</div><p><a href="colour-guide.html">${esc(T('Open the colour guide'))}</a></p>`) : '',
      acc('Shipping & returns', `<p>${esc(T('Ho Chi Minh City: free shipping.'))}</p><p>${esc(T('Hanoi and Huế'))}: ${esc(fee())}.</p><p>${esc(T('Pre-orders join the next production batch. We confirm each one personally and arrange payment with you directly.'))}</p><p><a href="help.html#returns">${esc(T('Returns'))}</a> · <a href="help.html#shipping">${esc(T('Shipping'))}</a></p>`),
    ].join('');

    if (!wasOpen) {
      pdp.hidden = false;
      document.documentElement.classList.add('pdp-lock');
      requestAnimationFrame(() => pdp.classList.add('is-open'));
      sheet.focus({ preventScroll: true });
    }
    sheet.scrollTop = 0;
    document.title = `${p.title} · LA PLAGE`;
  }
  function closePdp(silent) {
    if (pdp.hidden) return;
    pdp.classList.remove('is-open');
    document.documentElement.classList.remove('pdp-lock');
    setTimeout(() => { if (!pdp.classList.contains('is-open')) pdp.hidden = true; }, 220);
    document.title = 'LA PLAGE · Dressed for golden hour.';
    if (!silent && /^#product\//.test(location.hash)) {
      if (viaNav) history.back();
      else history.replaceState(null, '', location.pathname + location.search);
    }
    current = -1;
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }
  $('[data-pdp-close]').addEventListener('click', () => closePdp());
  pdp.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); closePdp(); return; }
    if (e.key === 'Tab') {   // keep focus inside the product page
      const f = $$('button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])', sheet).filter((el) => el.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  pdp.addEventListener('click', (e) => {
    const sz = e.target.closest('[data-pdp-sizes] [data-size]');
    if (sz) {
      size = sz.dataset.size;
      $$('[data-pdp-sizes] [data-size]').forEach((b) => b.setAttribute('aria-checked', String(b === sz)));
      $('[data-pdp-hint]').textContent = '';
      return;
    }
    const th = e.target.closest('[data-shot]');
    if (th) {
      $$('[data-shot]').forEach((b) => b.toggleAttribute('aria-current', b === th));
      const shot = $(`[data-shot-at="${th.dataset.shot}"]`);
      if (shot) shot.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      return;
    }
    const ab = e.target.closest('.acc__btn');
    if (ab) { ab.setAttribute('aria-expanded', String(ab.getAttribute('aria-expanded') !== 'true')); return; }
    const crumb = e.target.closest('[data-crumb]');
    if (crumb) { closePdp(); setFilter(crumb.dataset.crumb === 'lagon' || crumb.dataset.crumb === 'maree' ? crumb.dataset.crumb : 'all'); setTimeout(() => $('#shop').scrollIntoView(), 240); }
  });
  $('[data-pdp-sizeguide]').addEventListener('click', () => {
    const b = $('[data-acc="size"]'); if (!b) return;
    b.setAttribute('aria-expanded', 'true');
    b.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
  });
  $('[data-pdp-cta]').addEventListener('click', () => {
    const p = products[current]; if (!p) return;
    if (!size) { $('[data-pdp-hint]').textContent = T('Please choose a size.'); $('[data-pdp-sizes] button')?.focus(); return; }
    preorder(p, size, (p.color || {}).name || '');
  });
  const step = (d) => { if (current < 0) return; const n = (current + d + products.length) % products.length; history.replaceState(null, '', `#product/${products[n].handle}`); openPdp(n); };
  $('[data-pdp-prev]').addEventListener('click', () => step(-1));
  $('[data-pdp-next]').addEventListener('click', () => step(1));
  // keep the thumbnail in step with the photo in view
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((ents) => ents.forEach((en) => {
      if (en.isIntersecting) $$('[data-shot]').forEach((b) => b.toggleAttribute('aria-current', b.dataset.shot === en.target.dataset.shotAt));
    }), { root: sheet, threshold: 0.55 });
    new MutationObserver(() => $$('[data-shot-at]').forEach((el) => io.observe(el))).observe($('[data-pdp-gallery]'), { childList: true });
  }

  // #product/<handle> (also what colour-guide.html links to)
  const route = (fromNav) => {
    const m = /^#product\/([\w-]+)/.exec(location.hash);
    if (!m) { if (!pdp.hidden) closePdp(true); return; }
    const i = products.findIndex((p) => p.handle === m[1] || p.id === m[1]);
    if (i >= 0) openPdp(i, fromNav);
  };
  addEventListener('hashchange', () => route(true));
  // other scripts can still open a piece the old way
  document.addEventListener('laplage:view', (e) => { const i = e.detail && e.detail.index; if (products[i]) location.hash = `product/${products[i].handle}`; });

  /* ---------------- data ---------------- */
  Promise.all([
    fetch('data/products.json?v=6').then((r) => r.json()),
    fetch('data/colour-guide.json').then((r) => r.json()).catch(() => ({ prints: [] })),
  ]).then(([d, g]) => {
    data = d; guide = g.prints || [];
    products = (d.products || []).filter((p) => !p.hidden);
    (d.categories || []).forEach((c) => { lines[c.key] = c; });
    render(false);
    $('[data-mega-pieces]').innerHTML = products.map((p) => `<li><a href="#product/${esc(p.handle)}">${esc(p.title)}</a></li>`).join('');
    route(false);
  }).catch(() => { grid.innerHTML = `<li class="grid__state">${esc(T('The pieces could not be loaded. Please refresh and try again.'))}</li>`; });

  /* ---------------- shipping fee from the config ---------------- */
  $$('[data-fee-other]').forEach((el) => { el.textContent = `${fee()} ${T('shipping')}`; });

  /* ---------------- mailing list (saved by portal/mailing.js through portal/site.js) ---------------- */
  const news = $('[data-news]');
  if (news) {
    const input = news.querySelector('input[type="email"]'), status = $('[data-news-status]'), btn = news.querySelector('button');
    const fail = (msg, el) => { status.classList.add('is-error'); status.textContent = T(msg); if (el) el.focus(); };
    news.addEventListener('submit', async (e) => {
      e.preventDefault();
      const ok = input.value.trim() && input.checkValidity();
      input.setAttribute('aria-invalid', String(!ok));
      if (!ok) { fail('Please enter a valid email address.', input); return; }
      if (!news.elements.consent.checked) { fail('Please tick the box so we know you want our emails.', news.elements.consent); return; }
      if (news.elements.company.value) { news.reset(); return; }   // a bot filled the hidden field
      if (!window.laPlageSubscribe) { fail('Sign-up is unavailable right now. Please try again in a moment.'); return; }
      btn.disabled = true; status.classList.remove('is-error'); status.textContent = T('One moment…');
      try {
        await window.laPlageSubscribe(input.value, 'home');
        status.textContent = T('Thank you. You are on the list. Every email has an unsubscribe link.');
        news.reset();
      } catch (err) {
        fail('We could not save your sign-up. Please check your connection and try again.');
      }
      btn.disabled = false;
    });
    input.addEventListener('input', () => { input.removeAttribute('aria-invalid'); status.classList.remove('is-error'); status.textContent = ''; });
  }
  const y = $('[data-year]'); if (y) y.textContent = new Date().getFullYear();
})();
