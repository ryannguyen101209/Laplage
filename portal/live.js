/* LA PLAGE · live sales screen. Admin only: it reads the real pre-orders from Firestore as they arrive
   (the database rules refuse anyone who is not an admin), spins them onto a globe and rings a cha-ching. */
import {
  isConfigured, auth, db, isAdminUser, fmtVND, onAuthStateChanged, collection, onSnapshot,
} from './firebase.js';
import { orderCode } from './pay.js';

const $ = (id) => document.getElementById(id);
const gate = $('gate'), app = $('app');
const say = (html) => { gate.hidden = false; app.hidden = true; gate.innerHTML = `<p>${html}</p>`; };
const num = (n) => Math.round(Number(n) || 0).toLocaleString('vi-VN');
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------- where orders land on the globe ---------- */
const CITY = {
  'ho chi minh city': [106.70, 10.78], 'saigon': [106.70, 10.78], 'hcmc': [106.70, 10.78],
  'hanoi': [105.85, 21.03], 'ha noi': [105.85, 21.03], 'hue': [107.59, 16.46],
  'da nang': [108.22, 16.05], 'nha trang': [109.19, 12.24], 'vung tau': [107.08, 10.35], 'can tho': [105.78, 10.03],
  'hai phong': [106.68, 20.86], 'phu quoc': [103.96, 10.29], 'da lat': [108.44, 11.94], 'bien hoa': [106.82, 10.95],
  'singapore': [103.82, 1.35], 'bangkok': [100.50, 13.75], 'seoul': [126.98, 37.57], 'tokyo': [139.69, 35.68],
  'sydney': [151.21, -33.87], 'melbourne': [144.96, -37.81], 'paris': [2.35, 48.86], 'london': [-0.13, 51.51],
  'los angeles': [-118.24, 34.05], 'new york': [-74.0, 40.71], 'hong kong': [114.17, 22.32],
};
const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
const cityName = (o) => (o.address && o.address.city) || '';
const coordsOf = (o) => {
  const c = plain(cityName(o)).replace(/^(tp\.?|thanh pho)\s*/, '');
  const hit = CITY[c] || Object.entries(CITY).find(([k]) => c.includes(k))?.[1] || CITY['ho chi minh city'];
  return [hit[0] + (Math.random() - 0.5) * 0.5, hit[1] + (Math.random() - 0.5) * 0.5];
};

/* ---------- state ---------- */
const MILESTONES = [1e6, 2.5e6, 5e6, 10e6, 25e6, 50e6, 100e6, 250e6, 500e6, 1e9];
let orders = new Map();          // id -> order
let range = 'all';
try { range = localStorage.getItem('lp-live-range') || 'all'; } catch (e) { /* private mode */ }
let shown = 0, target = 0, fresh = new Set(), firstSnap = true;

const tsOf = (o) => (o.createdAt && o.createdAt.seconds ? o.createdAt.seconds * 1000 : Date.now());
const live = (o) => o.status !== 'cancelled';
const startOfRange = () => {
  const now = new Date();
  if (range === 'today') {   // midnight in Saigon
    const s = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
    return now.getTime() - ((s.getHours() * 60 + s.getMinutes()) * 60 + s.getSeconds()) * 1000;
  }
  if (range === 'week') return now.getTime() - 7 * 86400e3;
  return 0;
};
const inRange = () => { const from = startOfRange(); return [...orders.values()].filter((o) => live(o) && tsOf(o) >= from).sort((a, b) => tsOf(b) - tsOf(a)); };
// revenue only counts money actually received: paid orders, dated by when they were paid
const paidTs = (o) => (o.paidAt && o.paidAt.seconds ? o.paidAt.seconds * 1000 : tsOf(o));
const paidInRange = () => { const from = startOfRange(); return [...orders.values()].filter((o) => live(o) && o.paid === true && paidTs(o) >= from).sort((a, b) => paidTs(b) - paidTs(a)); };
const totalOf = (list) => list.reduce((n, o) => n + (Number(o.total) || 0), 0);

/* ---------- sound ---------- */
let AC = null, soundOn = false;
const ching = new Audio('assets/sound/cha-ching.mp3?v=2'); ching.preload = 'auto';
const updSnd = () => { $('snd').textContent = soundOn ? '🔊 Sound on' : '🔇 Tap for sound'; };
function enableSound() {
  soundOn = true; updSnd();
  ching.volume = 0; ching.play().then(() => { ching.pause(); ching.currentTime = 0; ching.volume = 1; }).catch(() => {});   // unlock audio on iOS/Safari
}
function chaChing(big) {
  if (!soundOn) return;
  const play = () => { const c = ching.cloneNode(); c.play().catch(() => {}); };
  play(); if (big) { setTimeout(play, 260); setTimeout(play, 520); }
}
$('snd').addEventListener('click', () => { soundOn ? (soundOn = false, updSnd()) : enableSound(); });
addEventListener('pointerdown', () => { if (!soundOn && !AC) { AC = true; enableSound(); } }, { once: true });

/* ---------- canvases ---------- */
const G = $('globe'), g = G.getContext('2d');
const S = $('stars'), s = S.getContext('2d');
let W, H, DPR, cx, cy, R, LAND = [];
fetch('data/land.json').then((r) => r.json()).then((d) => { LAND = d; }).catch(() => {});
const starField = Array.from({ length: 260 }, () => ({ x: Math.random(), y: Math.random(), r: Math.random() * 1.2 + 0.2, a: Math.random() * 0.6 + 0.15 }));
function size() {
  DPR = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight;
  for (const c of [G, S]) { c.width = W * DPR; c.height = H * DPR; }
  g.setTransform(DPR, 0, 0, DPR, 0, 0); s.setTransform(DPR, 0, 0, DPR, 0, 0);
  const narrow = W < 900;
  cx = narrow ? W * 0.5 : W * 0.535; cy = narrow ? H * 0.5 : H * 0.53; R = narrow ? Math.min(W, H) * 0.4 : Math.min(W * 0.165, H * 0.36);
  s.clearRect(0, 0, W, H);
  for (const p of starField) { s.globalAlpha = p.a; s.fillStyle = '#F6EEDF'; s.beginPath(); s.arc(p.x * W, p.y * H, p.r, 0, 7); s.fill(); }
  s.globalAlpha = 1;
}
addEventListener('resize', size); size();

let rotLon = -106; const rotLat = 12; const rad = Math.PI / 180;
function project(lon, lat) {
  const l = (lon + rotLon) * rad, p = lat * rad, p0 = rotLat * rad;
  const z = Math.sin(p0) * Math.sin(p) + Math.cos(p0) * Math.cos(p) * Math.cos(l);
  const x = Math.cos(p) * Math.sin(l);
  const y = Math.cos(p0) * Math.sin(p) - Math.sin(p0) * Math.cos(p) * Math.cos(l);
  return [cx + R * x, cy - R * y, z];
}
const pings = [], meteors = [], dots = [];   // dots: every order in range stays lit faintly
function drawGlobe(t) {
  g.clearRect(0, 0, W, H);
  const at = g.createRadialGradient(cx, cy, R * 0.9, cx, cy, R * 1.25);
  at.addColorStop(0, 'rgba(43,123,182,.35)'); at.addColorStop(1, 'rgba(43,123,182,0)');
  g.fillStyle = at; g.beginPath(); g.arc(cx, cy, R * 1.25, 0, 7); g.fill();
  const sp = g.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
  sp.addColorStop(0, '#123c5e'); sp.addColorStop(1, '#061827');
  g.fillStyle = sp; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
  g.strokeStyle = 'rgba(246,238,223,.12)'; g.lineWidth = 1; g.stroke();
  g.fillStyle = '#e6f0f8';
  for (const [lon, lat] of LAND) {
    const [x, y, z] = project(lon, lat); if (z <= 0) continue;
    g.globalAlpha = 0.3 + z * 0.7; const r = 0.9 + z * 1.3; g.fillRect(x - r / 2, y - r / 2, r, r);
  }
  g.globalAlpha = 1;
  for (const [lon, lat] of dots) {
    const [x, y, z] = project(lon, lat); if (z <= 0) continue;
    g.fillStyle = 'rgba(199,162,114,.85)'; g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill();
  }
  for (let i = pings.length - 1; i >= 0; i--) {
    const p = pings[i], age = (t - p.t) / 1000; if (age < 0) continue; if (age > 6) { pings.splice(i, 1); continue; }
    const [x, y, z] = project(p.lon, p.lat); if (z <= 0) continue;
    const k = age / 6;
    g.strokeStyle = `rgba(199,162,114,${(1 - k) * 0.9})`; g.lineWidth = 2; g.beginPath(); g.arc(x, y, 4 + age * 10, 0, 7); g.stroke();
    g.fillStyle = `rgba(255,255,255,${1 - k * 0.6})`; g.shadowColor = '#fff'; g.shadowBlur = 16; g.beginPath(); g.arc(x, y, 3.2, 0, 7); g.fill(); g.shadowBlur = 0;
  }
  for (let i = meteors.length - 1; i >= 0; i--) {
    const m = meteors[i], age = (t - m.t) / 1000, dur = 0.9; if (age < 0) continue; if (age > dur) { meteors.splice(i, 1); continue; }
    const [x, y] = project(m.lon, m.lat);
    const k = 1 - Math.pow(1 - age / dur, 2), dist = (1 - k) * R * 1.6;
    const hx = x + Math.cos(m.ang) * dist, hy = y + Math.sin(m.ang) * dist;
    const tx = hx + Math.cos(m.ang) * R * 0.5, ty = hy + Math.sin(m.ang) * R * 0.5;
    const gr = g.createLinearGradient(hx, hy, tx, ty); gr.addColorStop(0, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = gr; g.lineWidth = 2; g.beginPath(); g.moveTo(hx, hy); g.lineTo(tx, ty); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(hx, hy, 2, 0, 7); g.fill();
  }
}
const strike = ([lon, lat], delay = 0) => {
  const t = performance.now() + delay;
  meteors.push({ lon, lat, t, ang: -Math.PI / 2 - 0.5 + (Math.random() - 0.5) * 0.9 });
  pings.push({ lon, lat, t: t + 900 });
};

/* ---------- drawing the numbers ---------- */
const SP = $('spark'), spc = SP.getContext('2d');
function drawSpark(list) {
  const w = SP.clientWidth, h = SP.clientHeight; SP.width = w * DPR; SP.height = h * DPR; spc.setTransform(DPR, 0, 0, DPR, 0, 0);
  const pts = [...list].sort((a, b) => paidTs(a) - paidTs(b));
  if (pts.length < 1) return;
  const from = startOfRange() || paidTs(pts[0]), to = Date.now(), span = Math.max(1, to - from);
  let run = 0; const xy = [[0, h - 2]];
  pts.forEach((o) => { run += Number(o.total) || 0; xy.push([((paidTs(o) - from) / span) * w, run]); });
  xy.push([w, run]);
  const max = run || 1;
  spc.beginPath();
  xy.forEach(([x, v], i) => { const y = i === 0 ? h - 2 : h - (v / max) * h * 0.9 - 2; i ? spc.lineTo(x, y) : spc.moveTo(x, y); });
  spc.strokeStyle = '#C7A272'; spc.lineWidth = 2; spc.stroke();
  spc.lineTo(w, h); spc.lineTo(0, h); spc.closePath();
  const gr = spc.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(199,162,114,.35)'); gr.addColorStop(1, 'rgba(199,162,114,0)');
  spc.fillStyle = gr; spc.fill();
}
const ago = (ms) => {
  const sec = Math.round((Date.now() - ms) / 1000);
  if (sec < 10) return 'just now'; if (sec < 60) return `${sec}s ago`;
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`; if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};
const firstName = (n) => String(n || 'Someone').trim().split(/\s+/).slice(-1)[0];   // Vietnamese given name comes last
const itemsText = (o) => (o.items || []).map((it) => `${Number(it.quantity) > 1 ? it.quantity + '× ' : ''}${it.title || 'Piece'}${it.size ? ' ' + it.size : ''}`).join(', ');

function render() {
  const list = inRange();
  const paid = paidInRange();
  const unpaid = list.filter((o) => o.paid !== true);
  target = totalOf(paid);
  $('revLabel').textContent = { today: 'Paid revenue, today', week: 'Paid revenue, last 7 days', all: 'Paid revenue, all time' }[range];
  $('orders').textContent = num(list.length);
  $('pill').textContent = `${num(list.length)} ${range === 'today' ? 'today' : range === 'week' ? 'this week' : 'in total'}`;
  $('pieces').textContent = num(paid.reduce((n, o) => n + (o.items || []).reduce((m, it) => m + (Number(it.quantity) || 0), 0), 0));
  $('paid').textContent = num(paid.length);
  $('unpaid').textContent = fmtVND(totalOf(unpaid));
  $('unpaidN').textContent = `${num(unpaid.length)} ${unpaid.length === 1 ? 'order' : 'orders'} waiting`;
  $('aov').textContent = fmtVND(paid.length ? target / paid.length : 0);
  document.querySelectorAll('[data-range]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.range === range)));
  dots.length = 0; list.forEach((o) => { if (!o._xy) o._xy = coordsOf(o); dots.push(o._xy); });
  drawSpark(paid);
  const feed = $('feed');
  feed.innerHTML = list.length ? list.slice(0, 14).map((o) => `
    <li class="${fresh.has(o.id) ? 'new' : ''}" data-t="${tsOf(o)}">
      <div class="bag">🛍</div>
      <div><div class="id">${esc(orderCode(o.id))} · ${esc(firstName(o.customerName))}</div>
        <div class="meta">${esc(cityName(o) || 'Vietnam')} · ${esc(itemsText(o))} · <span class="ago">${ago(tsOf(o))}</span></div></div>
      <div class="amt">${esc(fmtVND(o.total))}<small>${o.paid ? 'paid' : 'not yet paid'}</small></div>
    </li>`).join('') : `<li class="empty">No orders ${range === 'today' ? 'yet today' : range === 'week' ? 'in the last 7 days' : 'yet'}. The next one rings the bell.</li>`;
}

function milestone(m) {
  chaChing(true);
  $('boomTxt').textContent = `${num(m)} ₫`;
  const b = $('boom'); b.classList.remove('go'); void b.offsetWidth; b.classList.add('go');
  for (let i = 0; i < 14; i++) strike(coordsOf({ address: { city: ['Ho Chi Minh City', 'Hanoi', 'Hue'][i % 3] } }), i * 70);
}

/* ---------- live orders ---------- */
function start() {
  gate.hidden = true; app.hidden = false;
  document.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => {
    range = b.dataset.range; try { localStorage.setItem('lp-live-range', range); } catch (e) { /* ignore */ }
    render(); shown = target;
  }));
  onSnapshot(collection(db, 'orders'), (snap) => {
    const before = target;
    const added = [], nowPaid = [];
    snap.docChanges().forEach((ch) => {
      const o = { id: ch.doc.id, ...ch.doc.data() };
      if (ch.type === 'removed') { orders.delete(o.id); return; }
      const old = orders.get(o.id); if (old && old._xy) o._xy = old._xy;
      orders.set(o.id, o);
      if (ch.type === 'added' && !firstSnap) added.push(o);
      if (!firstSnap && o.paid === true && live(o) && (ch.type === 'added' || (old && old.paid !== true))) nowPaid.push(o);
    });
    added.forEach((o) => { fresh.add(o.id); setTimeout(() => { fresh.delete(o.id); render(); }, 15000); });
    render();
    if (firstSnap) { shown = target; firstSnap = false; return; }
    added.filter(live).forEach((o, i) => { o._xy = o._xy || coordsOf(o); strike(o._xy, i * 400); });
    // the cha-ching is for money in: a paid order arriving, or an order being marked paid
    nowPaid.forEach((o, i) => {
      o._xy = o._xy || coordsOf(o);
      if (!added.includes(o)) { fresh.add(o.id); setTimeout(() => { fresh.delete(o.id); render(); }, 15000); strike(o._xy, i * 400); }
      setTimeout(() => chaChing(false), 850 + i * 400);
    });
    if (nowPaid.length) render();
    const crossed = MILESTONES.filter((m) => before < m && target >= m).pop();
    if (crossed) setTimeout(() => milestone(crossed), 1300);
  }, () => say('Could not read the orders. Make sure you are signed in with your admin Gmail, then <a href="admin.html">open the admin panel</a> and come back.'));
}

if (!isConfigured) say('The store is not connected to Firebase yet.');
else onAuthStateChanged(auth, (user) => {
  if (!user) return say('Sign in first. <a href="admin.html">Open the admin panel</a>, sign in with Google using your admin Gmail, then come back to this page.');
  if (!isAdminUser(user) || !user.emailVerified) return say('This account does not have admin access. <a href="admin.html">Back to the admin panel</a>');
  start();
});

/* ---------- loop, clock, keys ---------- */
function tick(t) {
  rotLon += 0.025;
  shown += (target - shown) * 0.06; if (Math.abs(target - shown) < 1) shown = target;
  $('rev').textContent = num(shown);
  drawGlobe(t);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
setInterval(() => {
  $('clock').textContent = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh' });
  document.querySelectorAll('#feed li[data-t]').forEach((li) => { const a = li.querySelector('.ago'); if (a) a.textContent = ago(Number(li.dataset.t)); });
}, 1000);
addEventListener('keydown', (e) => {
  if (e.target.closest('input,select,textarea')) return;
  if (e.key === 's' || e.key === 'S') { soundOn ? (soundOn = false, updSnd()) : enableSound(); }
  if (e.key === 'm' || e.key === 'M') { const past = MILESTONES.filter((m) => m <= target); milestone(past.length ? past[past.length - 1] : target); }
  if (e.key === 'f' || e.key === 'F') { document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => {}); }
});
