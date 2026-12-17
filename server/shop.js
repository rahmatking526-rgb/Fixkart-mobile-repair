// Accessories store: catalogue, cart, wishlist, coupons, checkout and Razorpay UPI.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { all, get, run, insert, tx, setting } from './db.js';
import { route, clean, fail, makeCode, today } from './lib.js';
import { notify } from './notify.js';

const env = () => process.env;
export const upiReady = () => !!(env().RAZORPAY_KEY_ID && env().RAZORPAY_KEY_SECRET);
export async function razorpay(path, body) {
  const r = await fetch((env().RAZORPAY_API || 'https://api.razorpay.com') + path, {
    method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(15000),
    headers: { Authorization: 'Basic ' + Buffer.from(`${env().RAZORPAY_KEY_ID}:${env().RAZORPAY_KEY_SECRET}`).toString('base64'), 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  }).catch(() => fail('Payment gateway is not reachable. Please try again.', 502));
  const data = await r.json().catch(() => ({}));
  if (!r.ok) fail(data.error?.description || 'Payment gateway error', 502);
  return data;
}

export function productRow(p) {
  const images = all('SELECT id,file FROM product_images WHERE product_id=? ORDER BY id', p.id);
  return { ...p, images, image: images[0]?.file || null, off: p.price > p.sale_price ? Math.round((1 - p.sale_price / p.price) * 100) : 0 };
}
const SELECT = 'SELECT p.*, c.name AS category FROM products p JOIN categories c ON c.id=p.category_id WHERE p.active=1 AND p.deleted=0 AND c.active=1';

route('GET', '/api/shop/categories', () => all('SELECT id,name FROM categories WHERE active=1 ORDER BY sort,id'));

route('GET', '/api/shop/products', ({ query }) => {
  let sql = SELECT; const args = [];
  if (query.q) { sql += ' AND (p.name LIKE ? OR p.brand LIKE ? OR c.name LIKE ?)'; const q = `%${query.q.slice(0, 60)}%`; args.push(q, q, q); }
  if (query.category) { sql += ' AND c.name=?'; args.push(query.category); }
  if (+query.min) { sql += ' AND p.sale_price>=?'; args.push(+query.min); }
  if (+query.max) { sql += ' AND p.sale_price<=?'; args.push(+query.max); }
  if (query.stock) sql += ' AND p.stock>0';
  sql += ' ORDER BY ' + ({ low: 'p.sale_price', high: 'p.sale_price DESC', discount: '(p.price-p.sale_price)*1.0/p.price DESC', name: 'p.name' }[query.sort] || 'p.id DESC') + ' LIMIT 200';
  return all(sql, ...args).map(productRow);
});

route('GET', '/api/shop/products/:id', ({ params }) => {
  const p = get(SELECT + ' AND p.id=?', +params.id);
  if (!p) fail('Product not found', 404);
  return { ...productRow(p), related: all(SELECT + ' AND p.category_id!=0 AND p.id!=? ORDER BY (p.category_id=?) DESC, p.id DESC LIMIT 4', p.id, p.category_id).map(productRow) };
});

export function couponDiscount(code, subtotal) {
  if (!code) return { discount: 0, code: null };
  const c = get('SELECT * FROM coupons WHERE code=? AND active=1', String(code).trim().toUpperCase());
  if (!c || (c.expires && c.expires < today()) || (c.usage_limit && c.used >= c.usage_limit)) fail('This coupon is not valid');
  if (subtotal < c.min_subtotal) fail(`Add items worth ₹${c.min_subtotal - subtotal} more to use ${c.code}`);
  let discount = c.type === 'percent' ? Math.floor(subtotal * Math.min(c.value, 100) / 100) : c.value;
  if (c.max_discount) discount = Math.min(discount, c.max_discount);
  return { discount: Math.min(discount, subtotal), code: c.code };
}

/** Totals are always computed here from database prices, never from the browser. */
export function cart(owner, coupon) {
  const items = all(`SELECT p.*, ci.qty FROM cart_items ci JOIN products p ON p.id=ci.product_id WHERE ci.owner=? AND p.active=1 AND p.deleted=0`, owner)
    .map(p => ({ ...productRow(p), qty: p.qty }));
  const subtotal = items.reduce((s, i) => s + i.sale_price * i.qty, 0);
  let applied = { discount: 0, code: null }, couponError = null;
  try { if (subtotal) applied = couponDiscount(coupon, subtotal); } catch (e) { couponError = e.message; }
  const s = setting('shopCharges');
  const delivery = !subtotal || (s.freeAbove && subtotal - applied.discount >= s.freeAbove) ? 0 : s.deliveryFee;
  return { items, subtotal, discount: applied.discount, coupon: applied.code, couponError, delivery, total: subtotal - applied.discount + delivery, freeAbove: s.freeAbove, methods: { cod: !!s.codEnabled, upi: upiReady() } };
}

route('GET', '/api/cart', ({ owner, query }) => cart(owner, query.coupon));
route('POST', '/api/cart', ({ owner, body }) => {
  const { product_id, qty } = clean(body, { product_id: ['int', true], qty: ['int', true, 20] });
  const p = get(SELECT + ' AND p.id=?', product_id);
  if (!p) fail('Product not found', 404);
  const have = get('SELECT qty FROM cart_items WHERE owner=? AND product_id=?', owner, product_id)?.qty || 0;
  const next = body.add ? have + qty : qty;
  if (next === 0) run('DELETE FROM cart_items WHERE owner=? AND product_id=?', owner, product_id);
  else {
    if (next > p.stock) fail(p.stock ? `Only ${p.stock} left in stock` : 'Out of stock');
    if (next > 20) fail('Maximum 20 of one item');
    run('INSERT INTO cart_items(owner,product_id,qty) VALUES(?,?,?) ON CONFLICT(owner,product_id) DO UPDATE SET qty=excluded.qty', owner, product_id, next);
  }
  return cart(owner, body.coupon);
});

const wishlist = owner => all(SELECT + ' AND p.id IN (SELECT product_id FROM wishlist WHERE owner=?)', owner).map(productRow);
route('GET', '/api/wishlist', ({ owner }) => wishlist(owner));
route('POST', '/api/wishlist', ({ owner, body }) => {
  const id = Number(body.product_id);
  if (!get('SELECT 1 FROM products WHERE id=? AND deleted=0', id || 0)) fail('Product not found', 404);
  if (!run('DELETE FROM wishlist WHERE owner=? AND product_id=?', owner, id).changes) run('INSERT INTO wishlist VALUES(?,?)', owner, id);
  return wishlist(owner);
});

export const orderHistory = (id, status, note) => insert('order_history', { order_id: id, status, note });

/** Return reserved stock (and the coupon use) once. */
export function releaseStock(orderId) {
  const o = get('SELECT * FROM orders WHERE id=?', orderId);
  if (!o?.stock_held) return;
  for (const i of all('SELECT * FROM order_items WHERE order_id=?', orderId)) run('UPDATE products SET stock=stock+? WHERE id=?', i.qty, i.product_id);
  if (o.coupon) run('UPDATE coupons SET used=MAX(used-1,0) WHERE code=?', o.coupon);
  run('UPDATE orders SET stock_held=0 WHERE id=?', orderId);
}

export function publicOrder(o) {
  const { owner, user_id, id, stock_held, ...safe } = o;
  return { ...safe, items: all('SELECT product_id,name,price,qty FROM order_items WHERE order_id=?', id), history: all('SELECT status,note,created_at FROM order_history WHERE order_id=? ORDER BY id', id) };
}

const ADDRESS = { name: ['text', true, 80], phone: ['phone', true], whatsapp: ['phone', true], email: ['email'], address: ['text', true, 400], city: ['text', true, 60], pincode: ['pincode', true] };

async function gatewayOrder(order) {
  const g = await razorpay('/v1/orders', { amount: order.total * 100, currency: 'INR', receipt: order.code });
  insert('payments', { order_id: order.id, gateway_order_id: g.id, amount: order.total, status: 'created' });
  return { key: env().RAZORPAY_KEY_ID, order_id: g.id, amount: order.total * 100, name: setting('business').name, prefill: { name: order.name, contact: order.phone, email: order.email || '' } };
}

route('POST', '/api/orders', async ({ body, owner, user }) => {
  const a = clean(body, ADDRESS);
  const method = body.method;
  const summary = cart(owner, body.coupon);
  if (!['cod', 'upi'].includes(method) || !summary.methods[method]) fail('Choose an available payment method');
  if (!summary.items.length) fail('Your cart is empty');
  if (summary.couponError) fail(summary.couponError);
  if (body.quoted_total !== summary.total) fail('Prices in your cart have changed. Please review the new total.', 409);
  const id = tx(() => {
    for (const i of summary.items)
      if (!run('UPDATE products SET stock=stock-? WHERE id=? AND stock>=?', i.qty, i.id, i.qty).changes) fail(`${i.name}: only ${i.stock} left in stock`, 409);
    const id = insert('orders', { ...a, code: makeCode('ORD'), owner, user_id: user?.id, subtotal: summary.subtotal, discount: summary.discount, delivery: summary.delivery, total: summary.total, coupon: summary.coupon, method, payment_status: 'pending', status: method === 'cod' ? 'placed' : 'awaiting_payment' });
    summary.items.forEach(i => insert('order_items', { order_id: id, product_id: i.id, name: i.name, price: i.sale_price, qty: i.qty }));
    if (summary.coupon) run('UPDATE coupons SET used=used+1 WHERE code=?', summary.coupon);
    orderHistory(id, method === 'cod' ? 'placed' : 'awaiting_payment');
    return id;
  });
  const order = get('SELECT * FROM orders WHERE id=?', id);
  if (method === 'cod') {
    run('DELETE FROM cart_items WHERE owner=?', owner);
    notify('Order Confirmed', order, `Order ${order.code} placed. Pay ₹${order.total} on delivery.`);
    return { code: order.code };
  }
  try { return { code: order.code, payment: await gatewayOrder(order) }; }
  catch (e) {
    tx(() => { releaseStock(id); run("UPDATE orders SET status='cancelled', payment_status='failed' WHERE id=?", id); orderHistory(id, 'cancelled', 'Payment could not be started'); });
    throw e;
  }
}, { limit: [20, 3600] });

const owns = (o, owner, user) => o && (o.owner === owner || (user && o.user_id === user.id));
route('GET', '/api/orders/:code', ({ params, owner, user }) => {
  const o = get('SELECT * FROM orders WHERE code=?', params.code);
  if (!owns(o, owner, user)) fail('Order not found', 404);
  return publicOrder(o);
});
route('POST', '/api/orders/track', ({ body }) => {
  const { code, phone } = clean(body, { code: ['text', true, 20], phone: ['phone', true] });
  const o = get('SELECT * FROM orders WHERE code=? AND phone=?', code.toUpperCase(), phone);
  if (!o) fail('No order matches that Order ID and mobile number', 404);
  return publicOrder(o);
}, { limit: [30, 600] });

// Retry payment for an unpaid order that still holds its stock.
route('POST', '/api/orders/:code/pay', async ({ params, owner, user }) => {
  const o = get('SELECT * FROM orders WHERE code=?', params.code);
  if (!owns(o, owner, user)) fail('Order not found', 404);
  if (o.status !== 'awaiting_payment' || !upiReady()) fail('This order cannot be paid online');
  return { code: o.code, payment: await gatewayOrder(o) };
}, { limit: [10, 600] });

const safeEqual = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const hmac = (secret, data) => createHmac('sha256', secret).update(data).digest('hex');

/** Idempotent. Called only after the signature AND the gateway's own record confirm the money. */
function markPaid(gatewayOrderId, paymentId) {
  const paid = tx(() => {
    const p = get('SELECT * FROM payments WHERE gateway_order_id=?', gatewayOrderId);
    if (!p || p.status === 'captured' || p.status === 'refunded') return null;
    run("UPDATE payments SET status='captured', gateway_payment_id=? WHERE id=?", paymentId, p.id);
    const o = get('SELECT * FROM orders WHERE id=?', p.order_id);
    if (o.payment_status === 'paid') { // second successful payment for the same order: flag it for refund
      orderHistory(o.id, o.status, `Duplicate payment ${paymentId} received - refund it in the Razorpay dashboard`);
      return null;
    }
    let status = 'placed', payment_status = 'paid';
    if (o.status === 'cancelled') { // paid after the reservation expired
      const items = all('SELECT * FROM order_items WHERE order_id=?', o.id);
      const enough = items.every(i => get('SELECT stock FROM products WHERE id=?', i.product_id)?.stock >= i.qty);
      if (enough) {
        items.forEach(i => run('UPDATE products SET stock=stock-? WHERE id=?', i.qty, i.product_id));
        run('UPDATE orders SET stock_held=1 WHERE id=?', o.id);
        if (o.coupon) run('UPDATE coupons SET used=used+1 WHERE code=?', o.coupon);
      } else { status = 'cancelled'; payment_status = 'refund_due'; }
    }
    run('UPDATE orders SET status=?, payment_status=? WHERE id=?', status, payment_status, o.id);
    orderHistory(o.id, status, payment_status === 'paid' ? 'UPI payment verified' : 'Paid after expiry, out of stock - refund due');
    run('DELETE FROM cart_items WHERE owner=?', o.owner);
    return { ...o, status };
  });
  if (paid?.status === 'placed') notify('Order Confirmed', paid, `Payment of ₹${paid.total} received. Order ${paid.code} is confirmed.`);
}

route('POST', '/api/payments/verify', async ({ body }) => {
  const { razorpay_order_id: oid, razorpay_payment_id: pid, razorpay_signature: sig } = clean(body, { razorpay_order_id: ['text', true], razorpay_payment_id: ['text', true], razorpay_signature: ['text', true] });
  if (!upiReady() || !safeEqual(sig, hmac(env().RAZORPAY_KEY_SECRET, `${oid}|${pid}`))) fail('Payment verification failed');
  const p = get('SELECT * FROM payments WHERE gateway_order_id=?', oid);
  if (!p) fail('Unknown payment', 404);
  if (!/^pay_\w+$/.test(pid)) fail('Payment verification failed');
  let pay = await razorpay(`/v1/payments/${pid}`);
  if (pay.order_id !== oid || pay.amount !== p.amount * 100 || pay.currency !== 'INR') fail('Payment details do not match this order');
  if (pay.status === 'authorized') pay = await razorpay(`/v1/payments/${pid}/capture`, { amount: p.amount * 100, currency: 'INR' });
  if (pay.status !== 'captured') fail('Payment is not complete yet. We will update the order when the gateway confirms it.', 402);
  markPaid(oid, pid);
  return { ok: true };
}, { limit: [30, 600] });

route('POST', '/api/payments/webhook', ({ raw, req }) => {
  const secret = env().RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !safeEqual(req.headers['x-razorpay-signature'] || '', hmac(secret, raw))) fail('Bad signature', 401);
  const event = JSON.parse(raw);
  const pay = event.payload?.payment?.entity;
  if (pay && ['payment.captured', 'order.paid'].includes(event.event)) {
    const p = get('SELECT * FROM payments WHERE gateway_order_id=?', pay.order_id);
    if (p && pay.status === 'captured' && pay.amount === p.amount * 100) markPaid(pay.order_id, pay.id);
  }
  return { ok: true };
}, { webhook: true });

/** Cancel unpaid online orders after 30 minutes so their stock returns to the shelf. */
export function expireUnpaid(minutes = 30) {
  for (const o of all("SELECT id FROM orders WHERE status='awaiting_payment' AND created_at <= datetime('now', ?)", `-${minutes} minutes`))
    tx(() => { releaseStock(o.id); run("UPDATE orders SET status='cancelled', payment_status='failed' WHERE id=?", o.id); orderHistory(o.id, 'cancelled', 'Payment not completed in time'); });
}
