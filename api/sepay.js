/* SePay webhook: when money arrives, find the order named in the transfer note and mark it paid.
   Vercel env vars: SEPAY_API_KEY (same value as in SePay's webhook settings),
   FIREBASE_SERVICE_ACCOUNT (the whole service account JSON). */
const crypto = require('crypto');
const { mail } = require('./send.js');
const { initializeApp, getApps, cert } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

const ACCOUNT_NO = '105600101209'; // must match PAYMENT.ACCOUNT_NO in firebase-config.js

const db = () => {
  if (!getApps().length) initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  return getFirestore();
};
const same = (a, b) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
const codeOf = (id) => String(id).replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase();

// the order is already saved as paid, so a failed email is only logged
const thank = async (o, code) => {
  try {
    await mail({ to: o.gmail, subject: `Payment received · ${code}`, link: `${process.env.SITE_URL || 'https://www.laplage.store'}/account.html`, linkLabel: 'View your order',
      text: `Hello ${String(o.customerName || '').trim() || 'there'},\n\nWe have received your payment for order ${code}. Thank you so much!\n\nYour order is now in process, and we are getting started on it.` });
  } catch (e) { console.error('sepay email', e); }
};

module.exports = async (req, res) => {
  if (req.method !== 'POST') return res.status(405).json({ success: false });
  const key = process.env.SEPAY_API_KEY;
  if (!key || !same(String(req.headers.authorization || ''), `Apikey ${key}`)) return res.status(401).json({ success: false });

  const t = req.body || {};
  const done = (why) => { console.log('sepay', t.id, why); return res.status(200).json({ success: true }); };
  if (t.transferType !== 'in' || String(t.accountNumber) !== ACCOUNT_NO) return done('not money into the shop account');

  // banks sometimes drop the dash or add their own text around the note
  const code = (/LP[- ]?([A-Z0-9]{6})/i.exec(String(t.content || '')) || [])[1];
  if (!code) return done('no order number in the note');

  try {
    const store = db();
    const snap = await store.collection('orders').where('status', '==', 'awaiting payment').get();
    const found = snap.docs.filter((d) => codeOf(d.id) === code.toUpperCase());
    if (found.length !== 1) return done(`${found.length} waiting orders for LP-${code}: check by hand`);
    const ref = found[0].ref;
    let paidOrder = null;
    const result = await store.runTransaction(async (tx) => {
      const o = (await tx.get(ref)).data();
      if (!o || o.paid === true || o.status !== 'awaiting payment') return 'already handled';
      if (!(Number(t.transferAmount) >= o.total)) return `LP-${code} underpaid (${t.transferAmount} of ${o.total}): check by hand`;
      tx.update(ref, { paid: true, paidAt: FieldValue.serverTimestamp(), status: 'in process', updatedAt: FieldValue.serverTimestamp() });
      paidOrder = o;
      return `LP-${code} marked paid`;
    });
    if (paidOrder && paidOrder.gmail) await thank(paidOrder, `LP-${code.toUpperCase()}`);
    return done(result);
  } catch (e) {
    console.error('sepay', e);
    return res.status(500).json({ success: false }); // SePay can send it again
  }
};
