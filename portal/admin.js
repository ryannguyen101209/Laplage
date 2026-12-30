/* LA PLAGE · admin panel. The page only checks the admin list to decide what to show;
   the real protection is firestore.rules, which refuses every admin read and write to anyone else. */
import {
  isConfigured, auth, db, STATUSES, STATUS_LABEL, PAYMENTS, esc, fmtVND, fmtDate, fmtAddress, authMessage, isAdminUser, loadProducts, bundleDiscount,
  onAuthStateChanged, signOut, doc, updateDoc, deleteDoc, addDoc, collection, getDocs, serverTimestamp,
} from './firebase.js';
import { unsubscribeLink } from './mailing.js';
import { orderCode, transferNote, countsAsOrder } from './pay.js';
import { sendStatusEmail, sendPaidEmail, sendTestEmail } from './emails.js';
import { watchMessages, drawMessages, unreadCount, pendingQuestions, openThread } from './admin-messages.js';
import { renderAuthForm } from './auth-form.js';

const root = document.querySelector('[data-admin]');
const state = (html) => { root.innerHTML = `<div class="pf-card pf-card--narrow"><p class="pf-state">${html}</p></div>`; };

let users = [], orders = [], subs = [], noAnswers = [], products = [], tab = 'overview';
const hashTab = location.hash.replace('#', '');
if (['overview', 'live', 'accounts', 'orders', 'mailing', 'messages'].includes(hashTab)) tab = hashTab;
const view = { q: '', sort: 'newest', status: 'all', oq: '' };

if (!isConfigured) {
  state('The admin panel is not set up yet. Fill in firebase-config.js first.');
} else {
  state('Loading…');
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      root.innerHTML = '<div class="pf-card pf-card--narrow"><h1 class="pf-title">Admin <em>sign in.</em></h1><div data-auth></div></div>';
      renderAuthForm(root.querySelector('[data-auth]'), { adminOnly: true });
      return;
    }
    if (!isAdminUser(user)) {
      root.innerHTML = `<div class="pf-card pf-card--narrow"><p class="pf-state">This account does not have admin access.</p>
        <p class="pf-actions"><a class="link link--underlined" href="index.html">Back to LA PLAGE</a> <button type="button" class="ui-btn link" data-signout>Sign out</button></p></div>`;
      root.querySelector('[data-signout]').addEventListener('click', () => signOut(auth));
      return;
    }
    if (!user.emailVerified) {
      root.innerHTML = `<div class="pf-card pf-card--narrow"><p class="pf-state">You are signed in with an old password login, which the database no longer accepts for admins. Please sign out, then sign in again with <b>Continue with Google</b> using your admin Gmail.</p>
        <p class="pf-actions"><button type="button" class="btn-outline" data-signout>Sign out</button></p></div>`;
      root.querySelector('[data-signout]').addEventListener('click', () => signOut(auth));
      return;
    }
    await load(user);
  });
}

async function load(user) {
  state('Loading accounts and pre-orders…');
  try {
    const [u, o, sb, nb, p] = await Promise.all([getDocs(collection(db, 'users')), getDocs(collection(db, 'orders')), getDocs(collection(db, 'subscribers')).catch(() => null), getDocs(collection(db, 'interest')).catch(() => null), loadProducts({ includeHidden: true }).catch(() => [])]);
    products = p;
    users = u.docs.map((d) => ({ id: d.id, ...d.data() }));
    orders = o.docs.map((d) => ({ id: d.id, ...d.data() })).filter(countsAsOrder);
    noAnswers = nb ? nb.docs.map((d) => ({ id: d.id, ...d.data() })) : null;   // null until the interest rules are published
    subs = sb ? sb.docs.map((d) => ({ id: d.id, ...d.data() })) : [];   // empty until the new firestore.rules are published
  } catch (e) {
    root.innerHTML = `<div class="pf-card pf-card--narrow"><p class="pf-state">Could not load the data. ${esc(authMessage(e))} Check that the latest firestore.rules are published and that you signed in with Google using your admin Gmail.</p>
      <p class="pf-actions"><button type="button" class="btn-outline" data-signout>Sign out and try again</button></p></div>`;
    root.querySelector('[data-signout]').addEventListener('click', () => signOut(auth));
    return;
  }
  shell(user);
}

const ts = (t) => (t && t.seconds) || 0;
const ordersOf = (uid) => orders.filter((o) => o.uid === uid);
// cancelled pre-orders stay in the history but are not counted as an account's orders
const activeOrdersOf = (uid) => ordersOf(uid).filter((o) => o.status !== 'cancelled');
const accountStatus = (uid) => (activeOrdersOf(uid).length ? 'Preordered' : 'No pre-order yet');

function shell(user) {
  root.innerHTML = `
    <div class="pf-adminbar">
      <div>
        <p class="label">The bridge · ${esc(user.email)}</p>
        <h1 class="pf-title">${esc(greeting())}<em> Here is the tide.</em></h1>
        <p class="adm-date">${esc(new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Ho_Chi_Minh' }))} · Saigon</p>
      </div>
      <button type="button" class="ui-btn link" data-signout>Sign out</button>
    </div>
    <div class="pf-tabs" role="tablist">
      <button type="button" role="tab" class="pf-tab" data-tab="overview">Tide report</button>
      <button type="button" role="tab" class="pf-tab" data-tab="live"><span class="pf-live-dot"></span>Live</button>
      <button type="button" role="tab" class="pf-tab" data-tab="accounts">Accounts <span data-count-accounts></span></button>
      <button type="button" role="tab" class="pf-tab" data-tab="orders">Orders <span data-count-orders></span></button>
      <button type="button" role="tab" class="pf-tab" data-tab="mailing">Mailing list <span data-count-subs></span></button>
      <button type="button" role="tab" class="pf-tab" data-tab="messages">Messages <span class="pf-tab__dot" data-count-msgs hidden></span></button>
    </div>
    <div data-panel></div>`;
  root.querySelector('[data-signout]').addEventListener('click', () => signOut(auth));
  root.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.tab; history.replaceState(null, '', '#' + tab); draw(); }));
  draw();
  // new messages arrive live: refresh the badge, and the Messages tab unless an answer is being typed
  watchMessages(() => {
    const dot = root.querySelector('[data-count-msgs]'); if (!dot) return;
    dot.textContent = unreadCount() ? String(unreadCount()) : ''; dot.hidden = !unreadCount();
    const typing = root.querySelector('[data-reply] textarea');
    if (tab === 'messages' && !(typing && typing.value)) drawMessages(root.querySelector('[data-panel]'));
    if (tab === 'orders') { const pn = root.querySelector('[data-panel]'); if (pn._repaint) pn._repaint(); }
  });
}

function draw() {
  root.querySelectorAll('[data-tab]').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  root.querySelector('[data-count-accounts]').textContent = `(${users.length})`;
  root.querySelector('[data-count-orders]').textContent = `(${orders.filter(live).length})`;   // cancelled ones are not counted
  root.querySelector('[data-count-subs]').textContent = `(${activeSubs().length})`;
  const dot = root.querySelector('[data-count-msgs]'); dot.textContent = unreadCount() ? String(unreadCount()) : ''; dot.hidden = !unreadCount();
  const panel = root.querySelector('[data-panel]');
  if (tab === 'overview') drawOverview(panel);
  else if (tab === 'live') drawLive(panel);
  else if (tab === 'accounts') drawAccounts(panel);
  else if (tab === 'mailing') drawMailing(panel);
  else if (tab === 'messages') drawMessages(panel);
  else drawOrders(panel);
}

/* ---------------- Tide report: the shop at a glance ---------------- */
function greeting() {
  const h = Number(new Date().toLocaleString('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Asia/Ho_Chi_Minh' }));
  return h < 12 ? 'Good morning.' : h < 18 ? 'Good afternoon.' : 'Good evening.';
}
const live = (o) => o.status !== 'cancelled';
const toMake = (o) => o.status === 'in process' || o.status === 'packaging';   // paid, still to make / pack
const toFulfil = (o) => o.status === 'awaiting payment' || toMake(o);
const isDone = (o) => o.status === 'shipped' || o.status === 'delivered';
const isPaid = (o) => o.paid === true;
const label = (st) => STATUS_LABEL[st] || st || '';
const qtyOf = (o) => (o.items || []).reduce((n, it) => n + (Number(it.quantity) || 0), 0);

function drawOverview(panel) {
  const open = orders.filter((o) => toFulfil(o) || o.status === 'shipped');
  const pieces = orders.filter(toMake).reduce((n, o) => n + qtyOf(o), 0);
  const collected = orders.filter((o) => live(o) && isPaid(o)).reduce((n, o) => n + (Number(o.total) || 0), 0);
  const owed = orders.filter((o) => live(o) && !isPaid(o)).reduce((n, o) => n + (Number(o.total) || 0), 0);
  const weekAgo = Date.now() / 1000 - 7 * 86400;
  const newUsers = users.filter((u) => ts(u.createdAt) > weekAgo).length;
  const count = (s) => orders.filter((o) => o.status === s).length;

  // what to make: every piece in pre-orders not yet made, by size
  const board = new Map();
  // a piece made in more than one colour gets a row per colour, since each is cut from its own fabric
  const multi = (id) => ((products.find((x) => x.id === id) || {}).colors || []).length > 1;
  orders.filter(toMake).forEach((o) => (o.items || []).forEach((it) => {
    const tone = multi(it.productId) ? (it.color || '') : '';
    const key = `${it.productId}|${tone}`;
    const row = board.get(key) || { id: it.productId, tone, title: tone ? `${it.title} · ${tone}` : it.title, total: 0, sizes: {} };
    row.total += Number(it.quantity) || 0;
    row.sizes[it.size] = (row.sizes[it.size] || 0) + (Number(it.quantity) || 0);
    board.set(key, row);
  }));
  const rows = [...board.values()].sort((a, b) => b.total - a.total);
  const most = Math.max(1, ...rows.map((r) => r.total));
  const sizeOrder = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
  const cutout = (id, tone) => {
    const p = products.find((x) => x.id === id); if (!p) return '';
    const c = (p.colors || []).find((x) => x.name === tone);
    return (c && c.cutout) || p.cutout || p.image.src;
  };
  const recent = [...orders].sort((a, b) => ts(b.createdAt) - ts(a.createdAt)).slice(0, 6);

  panel.innerHTML = `
    <section class="adm-stats" aria-label="At a glance">
      <div class="adm-stat"><p class="adm-stat__label">Open pre-orders</p><p class="adm-stat__value">${open.length}</p><p class="adm-stat__sub">not yet delivered</p></div>
      <div class="adm-stat"><p class="adm-stat__label">Pieces to make</p><p class="adm-stat__value">${pieces}</p><p class="adm-stat__sub">for the next batch</p></div>
      <div class="adm-stat adm-stat--gold"><p class="adm-stat__label">Money collected</p><p class="adm-stat__value">${esc(fmtVND(collected))}</p><p class="adm-stat__sub">${esc(fmtVND(owed))} not yet paid</p></div>
      <div class="adm-stat"><p class="adm-stat__label">Accounts</p><p class="adm-stat__value">${users.length}</p><p class="adm-stat__sub">${newUsers} new this week</p></div>
    </section>

    <section class="adm-card" aria-labelledby="adm-pipe">
      <h2 class="adm-h" id="adm-pipe">The voyage <span>every pre-order, stage by stage</span></h2>
      <ol class="adm-pipe">
        ${STATUSES.map((st, i) => `
          <li><button type="button" class="adm-stage adm-stage--${i}" data-goto="${esc(st)}" aria-label="${esc(label(st))}: ${count(st)}. Show the orders">
            <span class="adm-stage__n">${count(st)}</span><span class="adm-stage__l">${esc(label(st))}</span>
          </button></li>`).join('')}
      </ol>
    </section>

    <div class="adm-split">
      <section class="adm-card" aria-labelledby="adm-make">
        <h2 class="adm-h" id="adm-make">To make <span>paid orders, by size</span></h2>
        ${rows.length ? `<ul class="adm-board">${rows.map((r) => `
          <li class="adm-board__row">
            ${cutout(r.id, r.tone) ? `<img src="${esc(cutout(r.id, r.tone))}" alt="" loading="lazy">` : '<span class="adm-board__ph"></span>'}
            <div class="adm-board__main">
              <p class="adm-board__name">${esc(r.title)} <span>${r.total} ${r.total === 1 ? 'piece' : 'pieces'}</span></p>
              <span class="adm-board__bar" title="${r.total} pieces"><span style="width:${(r.total / most * 100).toFixed(1)}%"></span></span>
              <p class="adm-board__sizes">${Object.keys(r.sizes).sort((a, b) => sizeOrder.indexOf(a) - sizeOrder.indexOf(b)).map((sz) => `<span><b>${esc(sz)}</b> ${r.sizes[sz]}</span>`).join('')}</p>
            </div>
          </li>`).join('')}</ul>` : '<p class="pf-state">Nothing to make yet. Paid orders will gather here, piece by piece.</p>'}
      </section>

      <section class="adm-card" aria-labelledby="adm-recent">
        <h2 class="adm-h" id="adm-recent">Latest arrivals <span>newest pre-orders</span></h2>
        ${recent.length ? `<ul class="adm-recent">${recent.map((o) => `
          <li><button type="button" class="adm-recent__row" data-goto="all">
            <span class="adm-recent__who">${esc(o.customerName)}<small>${esc(fmtDate(o.createdAt))} · ${qtyOf(o)} ${qtyOf(o) === 1 ? 'piece' : 'pieces'}</small></span>
            <span class="adm-recent__amt">${esc(fmtVND(o.total))}<small class="adm-dot adm-dot--${STATUSES.indexOf(o.status)}">${esc(label(o.status))}</small></span>
          </button></li>`).join('')}</ul>` : '<p class="pf-state">The shore is quiet. New pre-orders will wash up here.</p>'}
      </section>
    </div>`;
  panel.querySelectorAll('[data-goto]').forEach((b) => b.addEventListener('click', () => { tab = 'orders'; history.replaceState(null, '', '#orders'); draw(); }));
}

/* ---------------- Live: the sales screen (live.html) inside the panel ---------------- */
function drawLive(panel) {
  panel.innerHTML = `
    <div class="pf-toolbar">
      <p class="pf-lead pf-grow">Real orders as they come in, with the cha-ching. Click inside the screen once to turn the sound on.</p>
      <a class="btn-outline pf-export" href="live.html" target="_blank" rel="noopener">Open full screen</a>
    </div>
    <div class="adm-live"><iframe src="live.html" title="LA PLAGE live sales screen" allow="autoplay; fullscreen"></iframe></div>`;
}

/* ---------------- Accounts ---------------- */
function drawAccounts(panel) {
  panel.innerHTML = `
    <div class="pf-toolbar">
      <label class="pf-field pf-field--grow"><span>Search</span><input type="search" data-q placeholder="Name, username or Gmail" value="${esc(view.q)}"></label>
      <label class="pf-field"><span>Sort</span><select data-sort>
        ${[['newest', 'Newest first'], ['oldest', 'Oldest first'], ['name', 'Name A–Z'], ['orders', 'Most pre-orders']].map(([v, l]) => `<option value="${v}"${view.sort === v ? ' selected' : ''}>${l}</option>`).join('')}
      </select></label>
      <button type="button" class="btn-outline pf-export" data-copy-emails>Copy all emails</button>
    </div>
    <div data-list></div>`;
  panel.querySelector('[data-copy-emails]').addEventListener('click', async (e) => {
    const list = [...new Set(users.filter((u) => u.gmail && !u.disabled).map((u) => u.gmail))].join(', ');
    try { await navigator.clipboard.writeText(list); e.target.textContent = 'Copied'; } catch (x) { prompt('Copy these emails (paste into BCC):', list); }
  });
  const list = panel.querySelector('[data-list]');
  const paint = () => {
    const q = view.q.trim().toLowerCase();
    let rows = users.filter((u) => !q || [u.name, u.username, u.gmail, u.phone, fmtAddress(u.address)].some((v) => String(v || '').toLowerCase().includes(q)));
    const by = {
      newest: (a, b) => ts(b.createdAt) - ts(a.createdAt),
      oldest: (a, b) => ts(a.createdAt) - ts(b.createdAt),
      name: (a, b) => String(a.name || '').localeCompare(String(b.name || '')),
      orders: (a, b) => activeOrdersOf(b.id).length - activeOrdersOf(a.id).length,
    }[view.sort];
    rows = rows.sort(by);
    if (!users.length) { list.innerHTML = '<p class="pf-state">No accounts yet.</p>'; return; }
    if (!rows.length) { list.innerHTML = '<p class="pf-state">No accounts match that search.</p>'; return; }
    list.innerHTML = `
      <table class="pf-table">
        <thead><tr><th>Name</th><th>Contact</th><th>Address</th><th>Joined</th><th>Status</th><th>Orders</th><th><span class="visually-hidden">Actions</span></th></tr></thead>
        <tbody>${rows.map((u) => `
          <tr class="${u.disabled ? 'is-disabled' : ''}">
            <td data-label="Name">${esc(u.name || '—')}<small>@${esc(u.username || '')}</small></td>
            <td data-label="Contact">${esc(u.phone || '—')}<small>${esc(u.gmail || '')}</small></td>
            <td data-label="Address">${esc(fmtAddress(u.address) || '—')}</td>
            <td data-label="Joined">${esc(fmtDate(u.createdAt))}</td>
            <td data-label="Status"><span class="pf-badge${accountStatus(u.id) === 'Preordered' ? ' is-on' : ''}">${esc(accountStatus(u.id))}</span>${u.disabled ? '<span class="pf-badge is-off">Disabled</span>' : ''}</td>
            <td data-label="Pre-orders">${activeOrdersOf(u.id).length}${ordersOf(u.id).length > activeOrdersOf(u.id).length ? `<small>${ordersOf(u.id).length - activeOrdersOf(u.id).length} cancelled</small>` : ''}</td>
            <td class="pf-table__actions">
              <button type="button" class="ui-btn link" data-toggle="${esc(u.id)}">${u.disabled ? 'Enable' : 'Disable'}</button>
              <button type="button" class="ui-btn link pf-danger" data-delete="${esc(u.id)}">Delete</button>
            </td>
          </tr>`).join('')}
        </tbody>
      </table>`;
  };
  panel.querySelector('[data-q]').addEventListener('input', (e) => { view.q = e.target.value; paint(); });
  panel.querySelector('[data-sort]').addEventListener('change', (e) => { view.sort = e.target.value; paint(); });
  list.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-toggle]'), d = e.target.closest('[data-delete]');
    if (t) {
      const u = users.find((x) => x.id === t.dataset.toggle);
      t.disabled = true;
      try { await updateDoc(doc(db, 'users', u.id), { disabled: !u.disabled }); u.disabled = !u.disabled; paint(); }
      catch (ex) { alert(authMessage(ex)); t.disabled = false; }
    }
    if (d) {
      const u = users.find((x) => x.id === d.dataset.delete);
      if (!confirm(`Delete the account record for ${u.name || u.username}?\n\nTheir pre-orders stay in the Orders tab. They will no longer be able to sign in to the site.`)) return;
      d.disabled = true;
      try { await deleteDoc(doc(db, 'users', u.id)); users = users.filter((x) => x.id !== u.id); draw(); }
      catch (ex) { alert(authMessage(ex)); d.disabled = false; }
    }
  });
  paint();
}

/* ---------------- Orders: to fulfil, questions to answer, done ---------------- */
const filteredOrders = () => {
  const q = view.oq.trim().toLowerCase();
  return orders
    .filter((o) => !q || [o.customerName, o.phone, o.gmail, o.username, fmtAddress(o.address), orderCode(o.id)].some((v) => String(v || '').toLowerCase().includes(q)))
    .sort((a, b) => ts(b.createdAt) - ts(a.createdAt));
};

const orderTable = (rows) => `
  <table class="pf-table pf-table--orders">
    <thead><tr><th>Order no.</th><th>Customer</th><th>Ship to</th><th>Pieces &amp; sizes</th><th>Total &amp; payment</th><th>Status</th></tr></thead>
    <tbody>${rows.map((o) => `
      <tr>
        <td data-label="Order"><strong>${esc(orderCode(o.id))}</strong><small>${esc(fmtDate(o.createdAt))}</small></td>
        <td data-label="Customer"><strong>${esc(o.customerName)}</strong>${o.manual ? '<span class="pf-badge">Added by hand</span>' : ''}<small>${esc(o.phone)}</small><small>${esc(o.gmail || '')}</small></td>
        <td data-label="Ship to">${esc(fmtAddress(o.address))}${o.note ? `<small>Note: ${esc(o.note)}</small>` : ''}</td>
        <td data-label="Pieces">${(o.items || []).map((it) => `${esc(it.title)}${it.color ? ` · ${esc(it.color)}` : ''} · <b>size ${esc(it.size)}</b> × ${esc(it.quantity)}`).join('<br>')}</td>
        <td data-label="Total"><strong>${esc(fmtVND(o.total))}</strong>${o.discount ? `<small>incl. −${esc(fmtVND(o.discount))} two-piece price</small>` : ''}<span class="pf-pay-badge">${esc(PAYMENTS[o.payment] || 'Payment ?')}</span><small>Note to look for: ${esc(transferNote(o.id, o.customerName))}</small>
          ${o.status === 'cancelled' ? '' : `<span class="pf-paid ${isPaid(o) ? 'is-paid' : 'is-unpaid'}">${isPaid(o) ? 'Paid' : 'Not yet paid'}</span><button type="button" class="ui-btn link pf-paid-btn" data-paid="${esc(o.id)}">${isPaid(o) ? 'Mark unpaid' : 'Mark as paid'}</button>`}</td>
        <td data-label="Status"><select class="pf-status-select" data-order="${esc(o.id)}" aria-label="Status for ${esc(o.customerName)}">
          ${STATUSES.map((s) => `<option value="${esc(s)}"${o.status === s ? ' selected' : ''}>${esc(label(s))}</option>`).join('')}
        </select></td>
      </tr>`).join('')}
    </tbody>
  </table>`;

function drawOrders(panel) {
  panel.innerHTML = `
    <div class="pf-toolbar">
      <label class="pf-field pf-field--grow"><span>Search</span><input type="search" data-oq placeholder="Customer, phone, address or order code" value="${esc(view.oq)}"></label>
      <button type="button" class="btn-outline pf-export" data-manual>+ Add order manually</button>
      <button type="button" class="btn-outline pf-export" data-test-mail>Send test email to me</button>
      <button type="button" class="btn-outline pf-export" data-export>Export CSV</button>
    </div>
    <p class="pf-hint" role="status" data-mail-msg></p>
    <div data-manual-form></div>
    <div data-body></div>`;
  const body = panel.querySelector('[data-body]');
  const mailMsg = panel.querySelector('[data-mail-msg]');
  // after a status change: email the customer and say so
  const tellCustomer = async (o, paid = false) => {
    if (!o.gmail) { mailMsg.textContent = 'Saved. No email sent: this order was added by hand and has no customer email.'; return; }
    mailMsg.textContent = `Emailing ${o.customerName || 'the customer'}…`;
    const r = paid ? await sendPaidEmail({ orderId: o.id }) : await sendStatusEmail({ orderId: o.id });
    mailMsg.textContent = r.ok ? `Email sent to ${o.gmail}.` : `The status was saved, but the email to ${o.gmail || 'the customer'} was NOT sent. Reason: ${r.reason}`;
  };
  panel.querySelector('[data-test-mail]').addEventListener('click', async (ev) => {
    ev.target.disabled = true; mailMsg.textContent = 'Sending a test email to you…';
    const r = await sendTestEmail();
    mailMsg.textContent = r.ok ? 'Test email sent to you. Check your inbox (and spam).' : `Test email NOT sent. Reason: ${r.reason}`;
    ev.target.disabled = false;
  });
  const paint = () => {
    const rows = filteredOrders();
    const fulfil = rows.filter(toFulfil), done = rows.filter(isDone), cancelled = rows.filter((o) => o.status === 'cancelled');
    const questions = pendingQuestions();
    body.innerHTML = `
      <div class="ord-top">
        <button type="button" class="${fulfil.length ? 'is-hot' : ''}" data-jump="fulfil"><b>${fulfil.length}</b><span>Orders to fulfil</span></button>
        <button type="button" class="${questions.length ? 'is-hot' : ''}" data-jump="questions"><b>${questions.length}</b><span>Questions to answer</span></button>
        <button type="button" data-jump="done"><b>${done.length}</b><span>Done &amp; shipped</span></button>
        <div class="ord-money"><b>${esc(fmtVND(rows.filter((o) => o.status !== 'cancelled' && isPaid(o)).reduce((n, o) => n + (Number(o.total) || 0), 0)))}</b><span>Collected</span><small>${esc(fmtVND(rows.filter((o) => o.status !== 'cancelled' && !isPaid(o)).reduce((n, o) => n + (Number(o.total) || 0), 0)))} still to collect</small></div>
      </div>

      <section class="ord-sec" id="ord-fulfil"><h2>Orders to fulfil <small>awaiting payment · in process · being packaged</small></h2>
        ${fulfil.length ? orderTable(fulfil) : '<p class="pf-state">Nothing to fulfil right now.</p>'}
      </section>

      <section class="ord-sec" id="ord-questions"><h2>Questions to answer <small>from the contact page</small></h2>
        ${questions.length ? `<ul class="ord-q">${questions.map((m) => { const last = m.thread[m.thread.length - 1]; return `<li><a href="#messages" data-q="${esc(m.id)}"><b>${esc(m.name)}</b><small>${esc(String(last.text).slice(0, 140))}</small></a></li>`; }).join('')}</ul>` : '<p class="pf-state">No unanswered questions.</p>'}
      </section>

      <section class="ord-sec" id="ord-done"><h2>Done &amp; shipped <small>shipped · delivered</small></h2>
        ${done.length ? orderTable(done) : '<p class="pf-state">Nothing shipped yet.</p>'}
      </section>
      ${cancelled.length ? `<section class="ord-sec"><h2>Cancelled</h2>${orderTable(cancelled)}</section>` : ''}`;
    body.querySelectorAll('[data-jump]').forEach((b) => b.addEventListener('click', () => document.getElementById('ord-' + b.dataset.jump).scrollIntoView({ behavior: 'smooth', block: 'start' })));
    body.querySelectorAll('[data-q]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); openThread(a.dataset.q); tab = 'messages'; history.replaceState(null, '', '#messages'); draw(); }));
  };
  panel.querySelector('[data-oq]').addEventListener('input', (e) => { view.oq = e.target.value; paint(); });
  panel.querySelector('[data-manual]').addEventListener('click', () => openManualOrder(panel.querySelector('[data-manual-form]'), (o) => { orders.push(o); draw(); }));
  panel.querySelector('[data-export]').addEventListener('click', exportCSV);
  body.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-paid]'); if (!btn) return;
    const o = orders.find((x) => x.id === btn.dataset.paid);
    const next = !isPaid(o);
    const patch = { paid: next, paidAt: next ? serverTimestamp() : null, updatedAt: serverTimestamp() };
    if (next && o.status === 'awaiting payment') patch.status = 'in process';   // paid -> the order is now in process
    btn.disabled = true;
    try { await updateDoc(doc(db, 'orders', o.id), patch); o.paid = next; if (patch.status) o.status = patch.status; paint(); if (next) tellCustomer(o, true); }   // marking paid always emails "Payment received"
    catch (ex) { alert(authMessage(ex)); btn.disabled = false; }
  });
  body.addEventListener('change', async (e) => {
    const sel = e.target.closest('[data-order]'); if (!sel) return;
    const o = orders.find((x) => x.id === sel.dataset.order);
    const prev = o.status;
    sel.disabled = true;
    try {
      const patch = { status: sel.value, updatedAt: serverTimestamp() };
      if (prev === 'awaiting payment' && sel.value === 'in process' && !isPaid(o)) { patch.paid = true; patch.paidAt = serverTimestamp(); }   // "in process" means they have paid
      await updateDoc(doc(db, 'orders', o.id), patch); o.status = sel.value; if (patch.paid) o.paid = true; paint(); tellCustomer(o); }
    catch (ex) { alert(authMessage(ex)); sel.value = prev; sel.disabled = false; }
  });
  paint();
  // the Messages snapshot also changes "questions to answer": repaint when it does
  panel._repaint = paint;
}

/* ---------------- Manual order: an admin records a sale made outside the site (in person, Instagram, Zalo) ---------------- */
const CITIES = ['Ho Chi Minh City', 'Hanoi', 'Hue'];
const shipFor = (city) => (city === 'Ho Chi Minh City' ? 0 : 50000);
function openManualOrder(box, onSaved) {
  const shop = products.filter((p) => !p.hidden);
  if (!shop.length) { box.innerHTML = '<p class="pf-state">Could not load the products. Refresh and try again.</p>'; return; }
  const colorsOf = (id) => ((shop.find((p) => p.id === id) || {}).colors || []);
  const sizesOf = (id) => ((shop.find((p) => p.id === id) || {}).sizes || ['S', 'M', 'L', 'XL']);
  let lines = [{ productId: shop[0].id, color: (colorsOf(shop[0].id)[0] || {}).name || '', size: sizesOf(shop[0].id).includes('M') ? 'M' : sizesOf(shop[0].id)[0], qty: 1 }];
  let paid = true, shipTouched = false;

  const lineRow = (l, i) => `
    <div class="mo-line" data-line="${i}">
      <label class="pf-field pf-field--grow"><span>Product</span><select name="product">${shop.map((p) => `<option value="${esc(p.id)}"${p.id === l.productId ? ' selected' : ''}>${esc(p.title)} · ${esc(fmtVND(p.price))}</option>`).join('')}</select></label>
      ${colorsOf(l.productId).length > 1 ? `<label class="pf-field"><span>Colour</span><select name="color">${colorsOf(l.productId).map((c) => `<option${c.name === l.color ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>` : ''}
      <label class="pf-field"><span>Size</span><select name="size">${sizesOf(l.productId).map((sz) => `<option${sz === l.size ? ' selected' : ''}>${esc(sz)}</option>`).join('')}</select></label>
      <label class="pf-field mo-qty"><span>Qty</span><input type="number" name="qty" min="1" max="20" value="${l.qty}"></label>
      ${lines.length > 1 ? `<button type="button" class="ui-btn link pf-danger" data-remove="${i}" aria-label="Remove this piece">Remove</button>` : ''}
    </div>`;

  box.innerHTML = `
    <form class="adm-card mo" novalidate>
      <h2 class="adm-h">Add an order manually <span>for sales made in person, on Instagram or Zalo</span></h2>
      <div class="mo-grid">
        <label class="pf-field"><span>Customer name</span><input name="name" required maxlength="80" placeholder="e.g. Nguyễn Minh Anh"></label>
        <label class="pf-field"><span>Phone (optional)</span><input name="phone" maxlength="20" inputmode="tel"></label>
        <label class="pf-field"><span>City</span><select name="city">${CITIES.map((c) => `<option>${c}</option>`).join('')}<option value="">Other…</option></select></label>
        <label class="pf-field" data-other hidden><span>Which city?</span><input name="cityOther" maxlength="60"></label>
        <label class="pf-field pf-field--grow"><span>Address (optional)</span><input name="street" maxlength="120"></label>
      </div>
      <div data-lines></div>
      <p><button type="button" class="ui-btn link" data-add-line>+ Add another piece</button></p>
      <div class="mo-grid">
        <fieldset class="mo-paid"><legend>Paid?</legend>
          <label><input type="radio" name="paid" value="yes" checked> Paid</label>
          <label><input type="radio" name="paid" value="no"> Not paid yet</label>
        </fieldset>
        <label class="pf-field"><span>Payment</span><select name="payment">${Object.entries(PAYMENTS).map(([k, v]) => `<option value="${k}"${k === 'cash' ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
        <label class="pf-field"><span>Shipping (₫)</span><input type="number" name="ship" min="0" step="1000" value="0"></label>
        <label class="pf-field pf-field--grow"><span>Note (optional)</span><input name="note" maxlength="500"></label>
      </div>
      <p class="mo-sum" data-sum></p>
      <p class="pf-hint" role="status" data-msg></p>
      <p class="pf-actions"><button type="submit" class="btn-outline">Save order</button> <button type="button" class="ui-btn link" data-cancel>Cancel</button></p>
    </form>`;
  const form = box.querySelector('form');
  const f = (n) => form.querySelector(`[name="${n}"]`);
  const city = () => f('city').value || f('cityOther').value.trim();
  const priced = () => lines.map((l) => { const p = shop.find((x) => x.id === l.productId); return { p, l }; }).filter((x) => x.p);
  const totals = () => {
    const sub = priced().reduce((n, { p, l }) => n + p.price * l.qty, 0);
    const disc = bundleDiscount(priced().map(({ p, l }) => ({ productId: p.id, price: p.price, quantity: l.qty })));
    const ship = Math.max(0, Math.round(Number(f('ship').value) || 0));
    return { sub, disc, ship, total: sub - disc + ship };
  };
  const sum = () => {
    const t = totals();
    form.querySelector('[data-sum]').innerHTML = `Subtotal ${esc(fmtVND(t.sub))}${t.disc ? ` · two-piece price −${esc(fmtVND(t.disc))}` : ''} · shipping ${esc(fmtVND(t.ship))} · <b>Total ${esc(fmtVND(t.total))}</b> · ${paid ? 'marked <b>paid</b> (goes to In process)' : '<b>not paid</b> (Awaiting payment)'}`;
  };
  const drawLines = () => { form.querySelector('[data-lines]').innerHTML = lines.map(lineRow).join(''); sum(); };
  const readLines = () => {
    lines = [...form.querySelectorAll('[data-line]')].map((row) => {
      const id = row.querySelector('[name="product"]').value;
      const c = row.querySelector('[name="color"]'), sz = row.querySelector('[name="size"]').value;
      return { productId: id, color: c ? c.value : ((colorsOf(id)[0] || {}).name || ''), size: sizesOf(id).includes(sz) ? sz : sizesOf(id)[0], qty: Math.min(20, Math.max(1, Math.round(Number(row.querySelector('[name="qty"]').value) || 1))) };
    });
  };
  form.addEventListener('change', (e) => {
    if (e.target.name === 'city') { form.querySelector('[data-other]').hidden = !!e.target.value; if (!shipTouched) f('ship').value = e.target.value ? shipFor(e.target.value) : 50000; }
    if (e.target.name === 'paid') paid = e.target.value === 'yes';
    if (e.target.name === 'ship') shipTouched = true;
    if (e.target.closest('[data-line]')) { readLines(); if (e.target.name === 'product') drawLines(); }
    sum();
  });
  form.addEventListener('input', (e) => { if (e.target.closest('[data-line]')) readLines(); sum(); });
  form.addEventListener('click', (e) => {
    if (e.target.closest('[data-add-line]')) { readLines(); lines.push({ ...lines[lines.length - 1], qty: 1 }); drawLines(); }
    const rm = e.target.closest('[data-remove]'); if (rm) { readLines(); lines.splice(Number(rm.dataset.remove), 1); drawLines(); }
    if (e.target.closest('[data-cancel]')) box.innerHTML = '';
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); readLines();
    const msg = form.querySelector('[data-msg]');
    const name = f('name').value.trim();
    if (!name) { msg.textContent = 'Please add the customer name.'; f('name').focus(); return; }
    if (!city()) { msg.textContent = 'Please say which city.'; f('cityOther').focus(); return; }
    const t = totals();
    const items = priced().map(({ p, l }) => ({ productId: p.id, title: p.title, color: colorsOf(p.id).length > 1 ? l.color : '', size: l.size, quantity: l.qty, price: p.price, lineTotal: p.price * l.qty }));
    const order = {
      uid: 'manual', username: '', gmail: '', customerName: name, phone: f('phone').value.trim(),
      address: { street: f('street').value.trim(), ward: '', district: '', city: city() },
      note: f('note').value.trim(), items, subtotal: t.sub, discount: t.disc, shippingFee: t.ship, total: t.total,
      payment: f('payment').value, status: paid ? 'in process' : 'awaiting payment', paid, paidAt: paid ? serverTimestamp() : null,
      manual: true, createdBy: (auth.currentUser && auth.currentUser.email) || '', createdAt: serverTimestamp(),
    };
    const btn = form.querySelector('[type="submit"]'); btn.disabled = true; msg.textContent = 'Saving…';
    try {
      const ref = await addDoc(collection(db, 'orders'), order);
      box.innerHTML = '';
      const nowTs = { seconds: Date.now() / 1000, toDate: () => new Date() };
      onSaved({ ...order, id: ref.id, createdAt: nowTs, paidAt: paid ? nowTs : null });
    } catch (ex) {
      msg.textContent = `Not saved. ${authMessage(ex)} If it says "not allowed", the new firestore.rules have not been published yet.`;
      btn.disabled = false;
    }
  });
  drawLines();
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
  f('name').focus({ preventScroll: true });
}

function exportCSV() {
  // quote every cell, and neutralise values a spreadsheet would treat as a formula
  const cell = (v) => {
    let s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const head = ['Order no.', 'Order ID', 'Date', 'Customer', 'Username', 'Phone', 'Gmail', 'Street', 'Ward', 'District', 'City', 'Pieces', 'Subtotal (VND)', 'Discount (VND)', 'Shipping (VND)', 'Total (VND)', 'Payment', 'Paid', 'Status', 'Note'];
  const rows = filteredOrders().map((o) => {
    const a = o.address || {};
    const d = o.createdAt && o.createdAt.toDate ? o.createdAt.toDate().toISOString().slice(0, 10) : '';
    return [orderCode(o.id), o.id, d, o.customerName, o.username, o.phone, o.gmail, a.street, a.ward, a.district, a.city,
      (o.items || []).map((it) => `${it.title}${it.color ? ` - ${it.color}` : ''} (${it.size}) x${it.quantity}`).join('; '),
      o.subtotal, o.discount || 0, o.shippingFee, o.total, PAYMENTS[o.payment] || '', isPaid(o) ? 'Paid' : 'Not yet', label(o.status), o.note];
  });
  const csv = '﻿' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url; a.download = `la-plage-preorders-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------------- Mailing list ----------------
   One person can sign up twice, so each address is judged by its most recent record:
   whatever they did last (sign up, unsubscribe, re-subscribe) wins. */
const lastTouch = (x) => Math.max(ts(x.updatedAt), ts(x.createdAt));
function currentSubs() {
  const byEmail = new Map();
  subs.forEach((x) => {
    const k = String(x.email || '').toLowerCase(); if (!k) return;
    const prev = byEmail.get(k);
    if (!prev || lastTouch(x) >= lastTouch(prev)) byEmail.set(k, x);
  });
  return [...byEmail.values()].sort((a, b) => ts(b.createdAt) - ts(a.createdAt));
}
const activeSubs = () => currentSubs().filter((x) => x.status === 'subscribed');

const INTEREST_GOAL = 80;
function interestCard() {
  const everyone = currentSubs();
  // emails left on /interest, still subscribed ("-tap" ones already have an anonymous yes counted)
  const key = (x) => String(x.email || '').toLowerCase();
  const yesEmails = new Set(subs.filter((x) => /^hoodie-interest(-tap)?$/.test(x.source)).map(key));
  const yes = everyone.filter((x) => yesEmails.has(String(x.email || '').toLowerCase()) && x.status === 'subscribed');
  const weekAgo = Date.now() / 1000 - 7 * 86400;
  const recent = (x) => ts(x.createdAt) >= weekAgo;
  const noKnown = Array.isArray(noAnswers), answers = noKnown ? noAnswers : [];
  const taps = answers.filter((x) => x.answer === 'yes'), noes = answers.filter((x) => x.answer !== 'yes');
  // yes answers = anonymous taps, plus emails whose tap was never counted (including every earlier sign-up)
  const tapped = new Set(subs.filter((x) => x.source === 'hoodie-interest-tap').map(key));
  const uncounted = yes.filter((x) => !tapped.has(key(x)));
  const yesCount = taps.length + uncounted.length, no = noes.length;
  const yesWeek = taps.filter(recent).length + uncounted.filter(recent).length;
  const noWeek = noes.filter(recent).length;
  const total = yesCount + no, yesPct = total ? Math.round((yesCount / total) * 100) : 0;
  const goalPct = Math.min(100, Math.round((yesCount / INTEREST_GOAL) * 100));
  return `<section class="pf-card pf-int" aria-label="Drop 002 interest results">
    <header class="pf-int__head">
      <h3>Drop 002 interest · manta hoodie</h3>
      <p>${total} ${total === 1 ? 'answer' : 'answers'}${noKnown && total ? ` · ${yesPct}% yes` : ''}</p>
    </header>
    <div class="pf-int__cols">
      <div class="pf-int__col pf-int__col--yes">
        <p class="pf-int__label">Yes</p>
        <p class="pf-int__big">${yesCount}</p>
        <p class="pf-int__meta">${yesWeek} in the last 7 days · goal ${INTEREST_GOAL} · ${yes.length} left an email</p>
        <div class="pf-int__bar" role="progressbar" aria-valuemin="0" aria-valuemax="${INTEREST_GOAL}" aria-valuenow="${yesCount}"><i style="width:${goalPct}%"></i></div>
        ${yes.length ? `<ul class="pf-int__list">${yes.map((x) => `<li><span>${esc(x.email)}</span><time>${esc(fmtDate(x.createdAt))}</time></li>`).join('')}</ul>` : '<p class="pf-int__empty">No emails yet.</p>'}
      </div>
      <div class="pf-int__col pf-int__col--no">
        <p class="pf-int__label">No</p>
        <p class="pf-int__big">${noKnown ? no : '–'}</p>
        <p class="pf-int__meta">${noKnown ? `${noWeek} in the last 7 days · anonymous, no email kept` : 'Not tracking yet'}</p>
        ${noKnown ? '' : '<p class="pf-int__empty">Publish the latest firestore.rules in the Firebase console to start counting answers without an email.</p>'}
      </div>
    </div>
  </section>`;
}
function drawMailing(panel) {
  const all = currentSubs(), active = all.filter((x) => x.status === 'subscribed');
  panel.innerHTML = `<div data-m>
    ${interestCard()}
    <div class="pf-toolbar">
      <p class="pf-lead pf-grow">${active.length} subscribed · ${all.length - active.length} unsubscribed. Only email people who are listed as <strong>subscribed</strong>, and keep the unsubscribe link in every message (the CSV has each person's link).</p>
      <button type="button" class="btn-outline pf-export" data-copy>Copy subscribed emails</button>
      <button type="button" class="btn-outline pf-export" data-csv>Export CSV</button>
    </div>
    ${all.length ? `<table class="pf-table">
      <thead><tr><th>Email</th><th>Signed up</th><th>Source</th><th>Status</th><th><span class="visually-hidden">Actions</span></th></tr></thead>
      <tbody>${all.map((x) => `<tr class="${x.status === 'subscribed' ? '' : 'is-disabled'}">
        <td data-label="Email">${esc(x.email)}</td>
        <td data-label="Signed up">${esc(fmtDate(x.createdAt))}</td>
        <td data-label="Source">${esc(x.source || '')}</td>
        <td data-label="Status"><span class="pf-badge${x.status === 'subscribed' ? ' is-on' : ' is-off'}">${esc(x.status)}</span></td>
        <td class="pf-table__actions">${x.status === 'subscribed' ? `<button type="button" class="ui-btn link" data-unsub="${esc(x.id)}">Unsubscribe</button>` : ''}
          <button type="button" class="ui-btn link pf-danger" data-del="${esc(x.id)}">Delete</button></td>
      </tr>`).join('')}</tbody></table>` : '<p class="pf-state">No one has joined the list yet. If you expected sign-ups, check that the new firestore.rules (mailing list section) are published.</p>'}</div>`;
  const m = panel.querySelector('[data-m]');
  panel.querySelector('[data-copy]').addEventListener('click', async (e) => {
    try { await navigator.clipboard.writeText(active.map((x) => x.email).join(', ')); e.target.textContent = 'Copied'; }
    catch (err) { prompt('Copy these addresses:', active.map((x) => x.email).join(', ')); }
  });
  panel.querySelector('[data-csv]').addEventListener('click', () => exportSubs(all));
  m.addEventListener('click', async (e) => {
    const u = e.target.closest('[data-unsub]'), d = e.target.closest('[data-del]');
    try {
      if (u) {
        u.disabled = true;
        await updateDoc(doc(db, 'subscribers', u.dataset.unsub), { status: 'unsubscribed', updatedAt: serverTimestamp() });
        const x = subs.find((r) => r.id === u.dataset.unsub); x.status = 'unsubscribed'; x.updatedAt = { seconds: Date.now() / 1000 }; draw();
      }
      if (d) {
        const x = subs.find((r) => r.id === d.dataset.del);
        if (!confirm(`Permanently delete ${x.email} from the list?\n\nIf you only want to stop emailing them, use Unsubscribe instead so they cannot be re-added by mistake.`)) return;
        // delete every record for this address
        const same = subs.filter((r) => String(r.email).toLowerCase() === String(x.email).toLowerCase());
        await Promise.all(same.map((r) => deleteDoc(doc(db, 'subscribers', r.id))));
        subs = subs.filter((r) => !same.includes(r)); draw();
      }
    } catch (ex) { alert(authMessage(ex)); }
  });
}

function exportSubs(all) {
  const cell = (v) => { let s = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; return `"${s.replace(/"/g, '""')}"`; };
  const day = (t) => (t && t.toDate ? t.toDate().toISOString().slice(0, 10) : '');
  const rows = all.map((x) => [x.email, x.status, day(x.createdAt), x.source, unsubscribeLink(x.id)]);
  const csv = '\ufeff' + [['Email', 'Status', 'Signed up', 'Source', 'Unsubscribe link'], ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = `la-plage-mailing-list-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
