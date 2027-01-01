/* LA PLAGE · home page and shop page (store-front redesign), shared by index.html and shop.html.
   On shop.html it renders the grid and the product page from data/products.json; on both it runs the header, mega menu,
   announcement bar, search, filters, the mailing-list form and the scroll motion (reveals, parallax,
   the pinned lookbook, the statement that lights up). Pre-orders open through portal/site.js
   (window.laPlagePreorder). A product deep-links as #product/<handle>.
   Motion only moves transform and opacity, and stops entirely under prefers-reduced-motion. */
(() => {
  'use strict';
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const vnd = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const T = (s) => (window.LaPlageT ? window.LaPlageT(s) : s);
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const cfg = window.LAPLAGE_CONFIG || {};
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const wide = matchMedia('(min-width: 861px)');

  // the lookbook photo of each piece, where there is one
  const LOOK = { 'lagon-short': 'assets/img/lookbook/look-01.webp', 'corail-patch-short': 'assets/img/lookbook/look-02.webp', 'palmier-short': 'assets/img/lookbook/look-03.webp' };

  let data = null, products = [], lines = {}, guide = [], filter = 'all', sort = 'featured', query = '';

  /* ================= motion: reveals ================= */
  // headings rise word by word; i18n.js has already translated them by the time this runs
  const splitWords = (el, cls, wrap) => {
    let n = 0;
    const walk = (node) => {
      [...node.childNodes].forEach((c) => {
        if (c.nodeType === 1) { walk(c); return; }
        if (c.nodeType !== 3 || !c.data.trim()) return;
        const frag = document.createDocumentFragment();
        c.data.split(/( +)/).forEach((part) => {
          if (!part) return;
          if (/^ +$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
          const outer = document.createElement('span');
          outer.className = cls; outer.style.setProperty('--wi', n++);
          if (wrap) { const inner = document.createElement('span'); inner.textContent = part; outer.appendChild(inner); }
          else outer.textContent = part;
          frag.appendChild(outer);
        });
        c.replaceWith(frag);
      });
    };
    walk(el);
    el.setAttribute('data-i18n-skip', '');   // already translated; keep i18n.js from touching the pieces
    return n;
  };
  $$('[data-words]').forEach((el) => splitWords(el, 'wd', true));
  const word = $('[data-word]');
  if (word) {
    word.innerHTML = [...word.textContent].map((ch, i) => `<span class="ch" style="--ci:${i}">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`).join('');
  }
  // the footer wordmark fills the width exactly, whatever the font and screen
  const fitWord = () => {
    if (!word) return;
    word.style.fontSize = '';
    const room = word.clientWidth, used = word.scrollWidth;
    if (room && used) word.style.fontSize = `${(parseFloat(getComputedStyle(word).fontSize) * room / used * 0.995).toFixed(2)}px`;
  };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitWord);
  addEventListener('resize', fitWord);
  fitWord();
  const sayText = $('[data-say-text]');
  if (sayText) splitWords(sayText, 'sw', false);
  const sayWords = sayText ? $$('.sw', sayText) : [];

  const show = (el) => el.classList.add('is-in');
  const io = ('IntersectionObserver' in window && !reduce)
    ? new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) { show(en.target); io.unobserve(en.target); } }), { rootMargin: '0px 0px -8% 0px', threshold: 0.12 })
    : null;
  const watch = (el) => { if (io) io.observe(el); else show(el); };
  $$('[data-rv], [data-words]:not([data-words="load"]), [data-word]').forEach(watch);
  // the hero title rises as soon as the page is up
  requestAnimationFrame(() => requestAnimationFrame(() => $$('[data-words="load"]').forEach(show)));

  /* ================= motion: scroll-linked ================= */
  const hdr = $('[data-hdr]');
  const hero = $('[data-hero]'), heroImgs = $$('[data-hero-panels] img'), heroCopy = $('[data-hero-copy]');
  const banner = $('[data-banner]'), bannerImg = $('[data-banner-img]');
  const drifts = $$('[data-drift]');
  const look = $('[data-look]'), lookTrack = $('[data-look-track]');
  const say = $('[data-say]');
  let lookSpan = 0, lit = -1;

  const progress = (el) => { const r = el.getBoundingClientRect(); return { r, p: (innerHeight - r.top) / (innerHeight + r.height) }; };
  const pinned = () => wide.matches && !reduce;
  const sizeLook = () => {
    if (!look) return;
    look.classList.toggle('lb--pin', pinned());
    if (!pinned()) { look.style.height = ''; lookTrack.style.transform = ''; return; }
    lookSpan = Math.max(0, lookTrack.scrollWidth - innerWidth);
    look.style.height = `${lookSpan + innerHeight}px`;
  };

  function frame() {
    ticking = false;
    const y = scrollY, vh = innerHeight;
    hdr.classList.toggle('is-solid', y > 8);
    if (reduce) return;
    // hero: the photos sink slowly, the words lift and fade
    // (measured from where the photo hero starts, since the ocean landing now sits above it)
    const hh = hero ? hero.offsetHeight : 0;
    const hy = hero ? Math.max(0, y - hero.offsetTop) : 0;
    if (hero && hy < hh + 40) {
      const t = `translate3d(0, ${(hy * 0.26).toFixed(1)}px, 0)`;
      heroImgs.forEach((img) => { img.style.transform = t; });
      heroCopy.style.transform = `translate3d(0, ${(-hy * 0.12).toFixed(1)}px, 0)`;
      heroCopy.style.opacity = String(clamp(1 - hy / (hh * 0.7)));
    }
    // banner: the photo settles from a slight zoom as it reaches the middle of the screen
    if (banner) {
      const { r, p } = progress(banner);
      if (r.bottom > 0 && r.top < vh) bannerImg.style.transform = `scale(${(1.16 - 0.16 * clamp(p * 1.7)).toFixed(4)})`;
    }
    // half banners: the prints drift against the scroll
    drifts.forEach((img) => {
      const { r, p } = progress(img.parentElement);
      if (r.bottom > 0 && r.top < vh) img.style.transform = `translate3d(0, ${((0.5 - p) * 12).toFixed(2)}%, 0)`;
    });
    // lookbook: pinned, the row slides sideways
    if (look && pinned()) {
      const r = look.getBoundingClientRect();
      const p = clamp(-r.top / Math.max(1, r.height - vh));
      lookTrack.style.transform = `translate3d(${(-lookSpan * p).toFixed(1)}px, 0, 0)`;
    }
    // statement: words light up as you read down
    if (say && sayWords.length) {
      const r = say.getBoundingClientRect();
      const p = clamp((vh * 0.82 - r.top) / (r.height * 0.75 + vh * 0.2));
      const n = Math.round(p * sayWords.length);
      if (n !== lit) { lit = n; sayWords.forEach((w, i) => w.classList.toggle('is-lit', i < n)); }
    }
  }
  let ticking = false;
  const onScroll = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', () => { sizeLook(); onScroll(); });
  wide.addEventListener?.('change', () => { sizeLook(); onScroll(); });
  addEventListener('load', () => { sizeLook(); onScroll(); });
  sizeLook(); frame();

  /* ================= announcement bar ================= */
  const msgs = $$('.bar__msg');
  if (msgs.length > 1) {
    let i = 0;
    setInterval(() => {
      if (document.hidden) return;
      const out = msgs[i];
      out.classList.remove('is-on'); out.classList.add('is-off');
      setTimeout(() => out.classList.remove('is-off'), 520);
      i = (i + 1) % msgs.length; msgs[i].classList.add('is-on');
    }, 4200);
  }

  /* ================= header and mega menu ================= */
  const mega = $('[data-mega]'), scrim = $('[data-scrim]');
  const openBtn = $('[data-mega-open]'), burger = $('[data-burger]');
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
  $$('.hdr__link:not([data-mega-open]), .srch, .hdr__tools').forEach((a) => a.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') setMega(false); }));
  scrim.addEventListener('click', () => setMega(false));
  mega.addEventListener('click', (e) => { if (e.target.closest('a,button')) setMega(false); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && megaOpen) { setMega(false); openBtn.focus(); } });

  /* ================= which page: the home page (categories only) or the shop (grid + product pages) ================= */
  // The home page shows the lines as tiles and links to shop.html; shop.html holds the grid, filters and product pages.
  const grid = $('[data-grid]');
  const isShop = !!grid;
  const pdp = $('[data-pdp]');
  const params = new URLSearchParams(location.search);
  // lines (category in products.json), the two-piece offer, and garment types (from the tags: short, tee)
  const LINES = ['lagon', 'maree', 'bundle', 'hoodies', 'shorts', 'tees'];
  const TYPE_TAG = { shorts: 'short', tees: 'tee' };
  if (!isShop && /^#product\//.test(location.hash)) location.replace(`shop.html${location.hash}`);   // old home-page product links

  /* ================= filters, sort and search ================= */
  const search = $('[data-search]');
  const toGrid = () => { const t = $('#shop'); if (t) scrollTo({ top: t.getBoundingClientRect().top + scrollY - 10, behavior: reduce ? 'auto' : 'smooth' }); };
  const setFilter = (f) => {
    filter = LINES.includes(f) ? f : 'all';
    $$('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === filter)));
    // keep the address in step, so the view can be shared
    const u = new URL(location.href);
    if (filter === 'all') u.searchParams.delete('line'); else u.searchParams.set('line', filter);
    if (isShop) history.replaceState(null, '', u.pathname + u.search + u.hash);
    render();
  };
  if (isShop) {
    const want = params.get('line') || params.get('type');
    filter = LINES.includes(want) ? want : 'all';
    $$('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === filter)));
    if (params.get('q') && search) { search.value = params.get('q'); query = search.value.trim().toLowerCase(); }
    $$('[data-filter]').forEach((b) => b.addEventListener('click', () => setFilter(b.dataset.filter)));
    $('[data-sort]').addEventListener('change', (e) => { sort = e.target.value; render(); });
    // menu links to a line stay on this page: filter in place instead of reloading
    document.addEventListener('click', (e) => {
      const a = e.target.closest('a[data-filter-link]'); if (!a) return;
      e.preventDefault();
      if (search && search.value) { search.value = ''; query = ''; }
      setFilter(a.dataset.filterLink);
      toGrid();
    });
  }
  if (search) {
    search.addEventListener('input', () => {
      if (!isShop) return;
      query = search.value.trim().toLowerCase();
      if (query && filter !== 'all') setFilter('all'); else render();
    });
    search.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (isShop) toGrid();
      else if (search.value.trim()) location.href = `shop.html?q=${encodeURIComponent(search.value.trim())}`;
    });
  }

  const eligible = (p) => !!(data && data.bundle && (data.bundle.eligible || []).includes(p.id));
  const lineName = (p) => (lines[p.category] || {}).name || '';
  const visible = () => {
    let list = products.filter((p) => {
      if (filter === 'bundle') return eligible(p);
      if (TYPE_TAG[filter]) return (p.tags || []).includes(TYPE_TAG[filter]);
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

  /* ================= shop grid ================= */
  // "stock" in products.json: 0 = sold out, a number = that many left, missing = no limit
  const soldOut = (p) => p.stock === 0;
  const stockNote = (p) => (soldOut(p) ? T('Sold out') : p.stock > 0 ? T(`${p.stock} left`) : '');

  const card = (p, i, reveal = true) => {
    const look = LOOK[p.id] || (p.imageHover && p.imageHover.src);   // a styled photo, or the back of the piece
    const second = look
      ? `<img class="pcard__b${p.imageHover && !LOOK[p.id] ? ' pcard__b--white' : ''}" src="${esc(look)}" alt="" width="1200" height="1500" loading="lazy" decoding="async">`
      : `<img class="pcard__b pcard__b--cut" src="${esc(p.cutout)}" alt="" width="1200" height="1500" loading="lazy" decoding="async">`;
    return `
      <li class="pcard"${reveal ? ` data-rv style="--d:${(i % 4) * 70}ms"` : ''}>
        <div class="pcard__frame">
          <a class="pcard__media" href="#product/${esc(p.handle)}" aria-label="${esc(p.title)}, ${esc((p.color || {}).name || '')}, ${esc(vnd.format(p.price))}">
            ${stockNote(p) ? `<span class="pcard__badge">${esc(stockNote(p))}</span>` : eligible(p) ? `<span class="pcard__badge">${esc(T('Two for 925.000 ₫'))}</span>` : ''}
            <img class="pcard__a" src="${esc(p.image.src)}" alt="${esc(p.image.alt || p.title)}" width="1200" height="1500" loading="lazy" decoding="async">
            ${second}
          </a>
          ${soldOut(p) ? '' : `<div class="pcard__sizes" aria-label="${esc(T('Quick pre-order'))}: ${esc(p.title)}">
            ${(p.sizes || []).map((s) => `<button type="button" data-quick="${esc(p.id)}" data-size="${esc(s)}" aria-label="${esc(T('Pre-order'))} ${esc(p.title)}, ${esc(s)}">${esc(s)}</button>`).join('')}
            <small>${esc(T('Quick pre-order'))}</small>
          </div>`}
        </div>
        <a class="pcard__meta" href="#product/${esc(p.handle)}" tabindex="-1" aria-hidden="true">
          <span class="pcard__name">${esc(p.title)} <span class="pcard__line">· ${esc((p.color || {}).name || lineName(p))}</span></span>
          <span class="pcard__price">${esc(vnd.format(p.price))}</span>
        </a>
      </li>`;
  };
  const NAMES = { all: 'View all', lagon: 'Shoreline', maree: 'Marée', bundle: 'Two for 925.000 ₫', hoodies: 'Hoodies', shorts: 'Shorts', tees: 'T-shirts' };
  // hoodies cannot be ordered yet, so each card leads to the Drop 002 page
  const HOODIES = [['red', 'Cream · red'], ['navy', 'Navy · cream'], ['teal', 'Cream · teal'], ['beige', 'Tonal beige']];
  const hoodieCard = ([key, name]) => `
      <li class="pcard">
        <div class="pcard__frame">
          <a class="pcard__media pcard__media--hoodie" href="interest.html" aria-label="${esc(T('The manta hoodie'))}, ${esc(T(name))}">
            <span class="pcard__badge">${esc(T('Pre-order only'))}</span>
            <img src="assets/img/drop002/manta-${key}.webp" alt="${esc(T('The manta hoodie'))}, ${esc(T(name))}" loading="lazy" decoding="async">
          </a>
        </div>
        <a class="pcard__meta" href="interest.html" tabindex="-1" aria-hidden="true">
          <span class="pcard__name">${esc(T('The manta hoodie'))} <span class="pcard__line">· ${esc(T(name))}</span></span>
          <span class="pcard__price">${esc(vnd.format(850000))}</span>
        </a>
      </li>`;

  function render() {
    if (!data || !isShop) return;
    const list = visible();
    const hoods = filter === 'hoodies' && (!query || 'manta hoodie'.includes(query));
    grid.innerHTML = hoods ? HOODIES.map(hoodieCard).join('') : list.length
      ? list.map((p, i) => card(p, i)).join('')
      : `<li class="grid__state">${esc(T(filter === 'tees' ? 'Coming soon' : 'No pieces match your search.'))}</li>`;
    $$('[data-rv]', grid).forEach(watch);
    $('[data-shop-name]').textContent = T(NAMES[filter] || 'View all');
    $('[data-shop-drop]').textContent = hoods ? 'Drop 002' : 'Drop 001';
    $('[data-shop-count]').textContent = String(hoods ? HOODIES.length : list.length);
    const note = $('[data-bundle-note]');
    note.hidden = filter !== 'bundle' || !data.bundle;
    if (!note.hidden) note.textContent = data.bundle.label;
  }
  const preorder = (p, size, color) => {
    if (window.laPlagePreorder) window.laPlagePreorder(p, size, color);
    else location.href = 'index.html#access';   // accounts unavailable: the sign-up on the home page is the way in
  };
  const quick = (e) => {
    const b = e.target.closest('[data-quick]'); if (!b) return false;
    const p = products.find((x) => x.id === b.dataset.quick);
    if (!soldOut(p)) preorder(p, b.dataset.size, (p.color || {}).name || '');
    return true;
  };
  if (isShop) grid.addEventListener('click', quick);
  const bag = $('[data-bag]'); if (bag) bag.addEventListener('click', () => preorder());
  const fee = () => vnd.format(Number(cfg.SHIPPING_FEE_OTHER) || 50000);

  /* ================= product page (shop.html only) ================= */
  let route = () => {};
  if (pdp) {
    const sheet = $('[data-pdp-sheet]'), more = $('[data-pdp-more]');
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

    function openPdp(index, fromNav) {
      const p = products[index]; if (!p) return;
      const wasOpen = !pdp.hidden;
      current = index; size = '';
      if (!wasOpen) { lastFocus = document.activeElement; viaNav = !!fromNav; }
      const line = lines[p.category] || {};
      const isShort = (p.tags || []).includes('short');
      const print = guide.find((g) => g.product === p.id && !g.color);
      const shots = [
        { src: p.image.src, alt: p.image.alt || p.title, cls: 'pdp__shot--white' },
        p.imageHover && { src: p.imageHover.src, alt: p.imageHover.alt || p.title, cls: 'pdp__shot--white' },
        LOOK[p.id] && { src: LOOK[p.id], alt: `${p.title}, ${T('styled by the sea')}` },
        print && print.pattern && { src: print.pattern, alt: `${p.title}: ${T('the print, up close')}` },
        print && print.patch && { src: print.patch, alt: `${p.title}: ${T('the embroidered patch')}` },
      ].filter(Boolean);

      $('[data-pdp-crumbs]').innerHTML = `<button type="button" data-crumb="all">Drop 001</button><span aria-hidden="true">/</span><button type="button" data-crumb="${esc(p.category)}">${esc(line.name || '')}</button><span aria-hidden="true">/</span><span>${esc(p.title)}</span>`;
      $('[data-pdp-title]').textContent = p.title;
      $('[data-pdp-price]').textContent = vnd.format(p.price);
      $('[data-pdp-desc]').textContent = p.description;
      $('[data-pdp-color]').textContent = (p.color || {}).name || '';
      $('[data-pdp-swatches]').innerHTML = p.color && p.color.hex ? `<span style="background:${esc(p.color.hex)}" title="${esc(p.color.name)}"></span>` : '';
      $('[data-pdp-sizes]').innerHTML = (p.sizes || []).map((s) => `<button type="button" role="radio" aria-checked="false" data-size="${esc(s)}">${esc(s)}</button>`).join('');
      $('[data-pdp-hint]').textContent = stockNote(p);
      const cta = $('[data-pdp-cta]');
      cta.disabled = soldOut(p);
      cta.textContent = T(soldOut(p) ? 'Sold out' : 'Pre-order');
      const offer = $('[data-pdp-offer]');
      offer.hidden = !eligible(p);
      if (eligible(p)) offer.textContent = data.bundle.label;
      $('[data-pdp-thumbs]').innerHTML = shots.map((s, i) => `<button type="button" data-shot="${i}" aria-label="${esc(T('Photo'))} ${i + 1}"${i === 0 ? ' aria-current="true"' : ''}><img src="${esc(s.src)}" alt="" loading="lazy"></button>`).join('');
      $('[data-pdp-gallery]').innerHTML = shots.map((s, i) => `<figure class="pdp__shot ${s.cls || ''}" data-shot-at="${i}"><img src="${esc(s.src)}" alt="${esc(s.alt)}" width="1200" height="1500" ${i ? 'loading="lazy"' : ''} decoding="async"></figure>`).join('');
      $('[data-pdp-acc]').innerHTML = [
        // the line note and the size table describe the shorts; other pieces only list their sizes
        acc('Details', `<p>${esc(p.description)}</p>${isShort ? `<p>${esc(line.name || '')} · ${esc(T(line.kind || ''))}. ${esc(T(line.note || ''))}</p>` : ''}<p>${esc(T('Made in Vietnam in a limited run.'))}</p>`, true),
        acc('Size & fit', isShort ? sizeTable() : `<p>${esc(T('Sizes'))}: ${esc((p.sizes || []).join(', '))}.</p><p><a href="contact.html">${esc(T('Ask us for measurements'))}</a></p>`, false, 'size'),
        print ? acc('Pattern & colours', `<p>${esc(print.name)} · ${esc(print.kind)}</p><div class="acc__dots">${(print.patternColours || []).map((c) => `<span style="background:${esc(c.hex)}" title="${esc(c.role)} ${esc(c.hex)}"></span>`).join('')}</div><p><a href="colour-guide.html">${esc(T('Open the colour guide'))}</a></p>`) : '',
        acc('Shipping & returns', `<p>${esc(T('Ho Chi Minh City: free shipping.'))}</p><p>${esc(T('Hanoi and Huế'))}: ${esc(fee())}.</p><p>${esc(T('Pre-orders join the next production batch. We confirm each one personally and arrange payment with you directly.'))}</p><p><a href="help.html#returns">${esc(T('Returns'))}</a> · <a href="help.html#shipping">${esc(T('Shipping'))}</a></p>`),
      ].join('');
      // the rest of the drop, under the piece
      more.innerHTML = products.filter((x) => x.id !== p.id).slice(0, 4).map((x, i) => card(x, i, false)).join('');

      if (!wasOpen) {
        pdp.hidden = false;
        document.documentElement.classList.add('pdp-lock');
        requestAnimationFrame(() => pdp.classList.add('is-open'));
        sheet.focus({ preventScroll: true });
      } else {
        // replay the entrance for the new piece
        pdp.classList.remove('is-open'); void pdp.offsetWidth; pdp.classList.add('is-open');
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
    // moving between pieces inside the product page replaces the address, so Close and Back still leave the product page
    const goTo = (n) => { if (!products[n]) return; history.replaceState(null, '', `#product/${products[n].handle}`); openPdp(n); };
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
      if (quick(e)) return;
      const link = e.target.closest('[data-pdp-more] a[href^="#product/"]');
      if (link) { e.preventDefault(); goTo(products.findIndex((x) => `#product/${x.handle}` === link.getAttribute('href'))); return; }
      const sz = e.target.closest('[data-pdp-sizes] [data-size]');
      if (sz) {
        size = sz.dataset.size;
        $$('[data-pdp-sizes] [data-size]').forEach((b) => b.setAttribute('aria-checked', String(b === sz)));
        $('[data-pdp-hint]').textContent = stockNote(products[current]);
        return;
      }
      const th = e.target.closest('[data-shot]');
      if (th) {
        $$('[data-shot]').forEach((b) => b.toggleAttribute('aria-current', b === th));
        const shot = $(`[data-shot-at="${th.dataset.shot}"]`);
        if (shot) shot.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: wide.matches ? 'start' : 'nearest', inline: 'start' });
        return;
      }
      const ab = e.target.closest('.acc__btn');
      if (ab) { ab.setAttribute('aria-expanded', String(ab.getAttribute('aria-expanded') !== 'true')); return; }
      const crumb = e.target.closest('[data-crumb]');
      if (crumb) {
        closePdp();
        setFilter(crumb.dataset.crumb);
        setTimeout(toGrid, 240);
      }
    });
    $('[data-pdp-sizeguide]').addEventListener('click', () => {
      const b = $('[data-acc="size"]'); if (!b) return;
      b.setAttribute('aria-expanded', 'true');
      b.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'center' });
    });
    $('[data-pdp-cta]').addEventListener('click', () => {
      const p = products[current]; if (!p || soldOut(p)) return;
      if (!size) { $('[data-pdp-hint]').textContent = T('Please choose a size.'); $('[data-pdp-sizes] button')?.focus(); return; }
      preorder(p, size, (p.color || {}).name || '');
    });
    const step = (d) => { if (current >= 0) goTo((current + d + products.length) % products.length); };
    $('[data-pdp-prev]').addEventListener('click', () => step(-1));
    $('[data-pdp-next]').addEventListener('click', () => step(1));
    // keep the thumbnail in step with the photo in view
    if ('IntersectionObserver' in window) {
      const shotIo = new IntersectionObserver((ents) => ents.forEach((en) => {
        if (en.isIntersecting) $$('[data-shot]').forEach((b) => b.toggleAttribute('aria-current', b.dataset.shot === en.target.dataset.shotAt));
      }), { root: sheet, threshold: 0.55 });
      new MutationObserver(() => $$('[data-shot-at]').forEach((el) => shotIo.observe(el))).observe($('[data-pdp-gallery]'), { childList: true });
    }


    // #product/<handle> (also what colour-guide.html links to)
    route = (fromNav) => {
      const m = /^#product\/([\w-]+)/.exec(location.hash);
      if (!m) { if (!pdp.hidden) closePdp(true); return; }
      const i = products.findIndex((p) => p.handle === m[1] || p.id === m[1]);
      if (i >= 0) openPdp(i, fromNav);
    };
    addEventListener('hashchange', () => route(true));
    // other scripts can still open a piece the old way
    document.addEventListener('laplage:view', (e) => { const i = e.detail && e.detail.index; if (products[i]) location.hash = `product/${products[i].handle}`; });
  }

  /* ================= data ================= */
  Promise.all([
    fetch('data/products.json', { cache: 'no-cache' }).then((r) => r.json()),
    fetch('data/colour-guide.json', { cache: 'no-cache' }).then((r) => r.json()).catch(() => ({ prints: [] })),
  ]).then(([d, g]) => {
    data = d;
    guide = (g.prints || []).filter((x) => !x.hidden);
    products = (d.products || []).filter((p) => !p.hidden);
    (d.categories || []).forEach((c) => { lines[c.key] = c; });
    render();
    // the menu lists kinds of clothing; what cannot be ordered yet says "Coming soon"
    const mp = $('[data-mega-pieces]');
    const soon = (name) => `<li><a href="index.html#news">${esc(T(name))} <small class="mega__soon">${esc(T('Coming soon'))}</small></a></li>`;
    if (mp) mp.innerHTML = `${soon('T-shirts')}${soon('Shirts')}<li><a href="shop.html?type=hoodies" data-filter-link="hoodies">${esc(T('Hoodies'))}</a></li><li><a href="shop.html?type=shorts" data-filter-link="shorts">${esc(T('Shorts'))}</a></li>`;
    route(false);
    sizeLook(); onScroll();
  }).catch(() => { if (grid) grid.innerHTML = `<li class="grid__state">${esc(T('The pieces could not be loaded. Please refresh and try again.'))}</li>`; });

  /* ================= shipping fee from the config ================= */
  $$('[data-fee-other]').forEach((el) => { el.textContent = `${fee()} ${T('shipping')}`; });
  $$('[data-fee-only]').forEach((el) => { el.textContent = fee(); });

  /* ================= mailing list (saved by portal/mailing.js through portal/site.js) ================= */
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
