// End-to-end API test against a fresh database and a stand-in Razorpay server.  Run: npm test
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const gateway = { orders: {}, payments: {}, n: 0 };
const mock = http.createServer((req, res) => {
  let raw = '';
  req.on('data', c => raw += c).on('end', () => {
    const body = raw ? JSON.parse(raw) : {}; let out;
    if (req.url === '/v1/orders') { out = { id: 'order_' + ++gateway.n, ...body }; gateway.orders[out.id] = out; }
    else if (req.url.endsWith('/refund')) out = { id: 'rfnd_1' };
    else out = gateway.payments[req.url.split('/')[3]];
    res.writeHead(out ? 200 : 404); res.end(JSON.stringify(out || {}));
  });
});
await new Promise(ok => mock.listen(0, ok));

const dir = mkdtempSync(path.join(tmpdir(), 'store-'));
Object.assign(process.env, { DATA_DIR: dir, ADMIN_USER: 'owner', ADMIN_PASSWORD: 'test-password-123', RAZORPAY_KEY_ID: 'rzp_test_x', RAZORPAY_KEY_SECRET: 'secret', RAZORPAY_WEBHOOK_SECRET: 'hook', RAZORPAY_API: `http://127.0.0.1:${mock.address().port}` });
const { start } = await import('../server/index.js');
const server = await start(0);
const base = `http://127.0.0.1:${server.address().port}`;

function client() {
  const jar = {};
  return async (url, body, method, headers = {}) => {
    const r = await fetch(base + url, { method: method || (body ? 'POST' : 'GET'), body: typeof body === 'string' ? body : body && JSON.stringify(body),
      headers: { ...(body || method ? { 'Content-Type': 'application/json' } : {}), Cookie: Object.entries(jar).map(x => x.join('=')).join('; '), ...headers } });
    for (const c of r.headers.getSetCookie()) { const [k, v] = c.split(';')[0].split('='); jar[k] = v; }
    const type = r.headers.get('content-type') || '';
    return { status: r.status, data: type.includes('json') ? await r.json() : await r.text() };
  };
}
let passed = 0;
const test = async (name, fn) => { await fn(); passed++; console.log('  ok  ' + name); };
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.data)); return r.data; };

const guest = client(), stranger = client(), admin = client();
const tomorrow = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const form = { name: 'Asha Verma', phone: '+91 98765 43210', whatsapp: '9876543210', address: '12 Lake Road', house: 'Flat 3', area: 'Model Town', city: 'Pune', state: 'Maharashtra', pincode: '411001', brand: 'Samsung', model: 'Galaxy A Series', category: 'Display Replacement', description: 'Cracked screen', pickup_date: tomorrow, slot: '10:00 AM - 12:00 PM', agree: true };
let code, bookingId;

await test('estimate and charges come from the database', async () => {
  const q = ok(await guest('/api/repair/quote?brand=Samsung&model=Galaxy%20A%20Series&category=Display%20Replacement&pincode=411001'));
  assert.deepEqual({ ...q.price }, { price_min: 1500, price_max: 2500 });
  assert.equal(q.charges.total, 149);
});
await test('booking validates input and the quoted charge', async () => {
  assert.equal((await guest('/api/repair/bookings', { ...form, phone: '123', quoted_total: 149 })).status, 400);
  assert.equal((await guest('/api/repair/bookings', { ...form, agree: false, quoted_total: 149 })).status, 400);
  assert.equal((await guest('/api/repair/bookings', { ...form, quoted_total: 0 })).status, 409);
  assert.equal((await guest('/api/repair/bookings', { ...form, quoted_total: 149, images: ['data:image/png;base64,PHN2Zz4='] })).status, 400);
  code = ok(await guest('/api/repair/bookings', { ...form, quoted_total: 149, images: [png] })).code;
  assert.match(code, /^RPR-\w{8}$/);
});
await test('booking is private to its owner; tracking needs ID + mobile', async () => {
  assert.equal(ok(await guest('/api/repair/bookings/' + code)).phone, '9876543210');
  assert.equal((await stranger('/api/repair/bookings/' + code)).status, 404);
  assert.equal((await stranger('/api/repair/track', { code, phone: '9000000000' })).status, 404);
  const t = ok(await stranger('/api/repair/track', { code, phone: '9876543210' }));
  assert.equal(t.status, 'Booking Confirmed');
  assert.ok(!('notes' in t) && !('images' in t) && !('owner' in t));
});
await test('admin API is closed to the public and rejects cross-site posts', async () => {
  for (const url of ['/api/admin/stats', '/api/admin/bookings', '/api/admin/orders', '/api/admin/table/areas']) assert.equal((await stranger(url)).status, 401, url);
  assert.equal((await stranger('/api/admin/booking-images/1')).status, 401);
  assert.equal((await admin('/api/admin/login', { username: 'owner', password: 'wrong' })).status, 401);
  assert.equal((await admin('/api/admin/login', { username: 'owner', password: 'x' }, 'POST', { Origin: 'https://evil.example' })).status, 403);
  ok(await admin('/api/admin/login', { username: 'owner', password: 'test-password-123' }));
});
await test('admin runs a repair; customer approves the estimate', async () => {
  bookingId = ok(await admin('/api/admin/bookings?q=Asha'))[0].id;
  const url = '/api/admin/bookings/' + bookingId;
  assert.equal(ok(await admin(url)).images.length, 1);
  ok(await admin(url, { status: 'Device Picked Up', executive: 'Ravi', note: 'private note' }));
  const est = ok(await admin(url, { status: 'Customer Approval Pending', final_cost: 2200 }));
  assert.equal(est.approval, 'pending');
  assert.equal(est.pickup_fee, 0, 'free pickup from 2000');
  assert.equal((await admin(url, { status: 'Repair in Progress' })).status, 400);
  const t = ok(await stranger('/api/repair/decision', { code, phone: '9876543210', approve: true }));
  assert.equal(t.approval, 'approved');
  assert.equal(t.payable, 2200 + t.delivery_fee);
  assert.ok(!JSON.stringify(t).includes('private note'));
  ok(await admin(url, { status: 'Repair in Progress' }));
  ok(await admin(url, { status: 'Successfully Delivered', completion_notes: 'New screen fitted' }));
  ok(await stranger('/api/repair/review', { code, phone: '9876543210', rating: 5, text: 'Quick service' }));
  assert.equal(ok(await guest('/api/site')).reviews.length, 0, 'unapproved reviews stay hidden');
});
await test('admin edits prices, areas and charges', async () => {
  const price = ok(await admin('/api/admin/table/repair_prices'))[0];
  ok(await admin('/api/admin/table/repair_prices/' + price.id, { ...price, price_min: 1800, price_max: 2800 }, 'PUT'));
  ok(await admin('/api/admin/table/areas', { name: 'Camp', pincode: '411001', combined_fee: 60, active: 1 }));
  assert.equal(ok(await guest('/api/repair/quote?pincode=411001')).charges.total, 60);
});

const address = { name: 'Asha Verma', phone: '9876543210', whatsapp: '9876543210', address: '12 Lake Road', city: 'Pune', pincode: '411001' };
let product;
const stockOf = async () => ok(await admin('/api/admin/products')).find(p => p.id === product.id).stock;
await test('cart totals, coupons and COD order', async () => {
  product = ok(await guest('/api/shop/products?q=Charger'))[0];
  ok(await admin('/api/admin/table/coupons', { code: 'save10', type: 'percent', value: 10, active: 1 }));
  assert.equal((await guest('/api/cart', { product_id: product.id, qty: 999 })).status, 400);
  ok(await guest('/api/cart', { product_id: product.id, qty: 2, add: true }));
  const cart = ok(await guest('/api/cart?coupon=SAVE10'));
  assert.equal(cart.total, 1398 - 139);
  assert.equal((await guest('/api/orders', { ...address, method: 'cod', coupon: 'SAVE10', quoted_total: 1 })).status, 409);
  const order = ok(await guest('/api/orders', { ...address, method: 'cod', coupon: 'SAVE10', quoted_total: cart.total }));
  assert.equal(await stockOf(), 20);
  assert.equal((await stranger('/api/orders/' + order.code)).status, 404);
  assert.equal(ok(await stranger('/api/orders/track', { code: order.code, phone: '9876543210' })).payment_status, 'pending');
  const id = ok(await admin('/api/admin/orders?q=' + order.code))[0].id;
  ok(await admin('/api/admin/orders/' + id, { status: 'cancelled' }));
  assert.equal(await stockOf(), 22, 'stock returns on cancel');
});

const upiOrder = async () => {
  ok(await guest('/api/cart', { product_id: product.id, qty: 1 }));
  const total = ok(await guest('/api/cart')).total;
  return ok(await guest('/api/orders', { ...address, method: 'upi', quoted_total: total }));
};
const sign = (o, p) => createHmac('sha256', 'secret').update(`${o}|${p}`).digest('hex');
await test('UPI is marked paid only after server verification', async () => {
  const { code: orderCode, payment } = await upiOrder();
  const oid = payment.order_id;
  const forged = await guest('/api/payments/verify', { razorpay_order_id: oid, razorpay_payment_id: 'pay_1', razorpay_signature: 'f'.repeat(64) });
  assert.equal(forged.status, 400);
  gateway.payments.pay_1 = { id: 'pay_1', order_id: oid, amount: 100, currency: 'INR', status: 'captured' };
  const good = { razorpay_order_id: oid, razorpay_payment_id: 'pay_1', razorpay_signature: sign(oid, 'pay_1') };
  assert.equal((await guest('/api/payments/verify', good)).status, 400, 'wrong amount rejected');
  assert.equal(ok(await guest('/api/orders/' + orderCode)).payment_status, 'pending');
  gateway.payments.pay_1.amount = payment.amount;
  ok(await guest('/api/payments/verify', good));
  ok(await guest('/api/payments/verify', good));
  const o = ok(await guest('/api/orders/' + orderCode));
  assert.equal(o.payment_status, 'paid'); assert.equal(o.status, 'placed');
  const id = ok(await admin('/api/admin/orders?q=' + orderCode))[0].id;
  assert.equal(ok(await admin(`/api/admin/orders/${id}/refund`, {})).payment_status, 'refunded');
});
await test('signed webhook confirms payment; unsigned is rejected', async () => {
  const { code: orderCode, payment } = await upiOrder();
  const raw = JSON.stringify({ event: 'payment.captured', payload: { payment: { entity: { id: 'pay_2', order_id: payment.order_id, amount: payment.amount, status: 'captured' } } } });
  assert.equal((await stranger('/api/payments/webhook', raw)).status, 401);
  ok(await stranger('/api/payments/webhook', raw, 'POST', { 'x-razorpay-signature': createHmac('sha256', 'hook').update(raw).digest('hex') }));
  assert.equal(ok(await guest('/api/orders/' + orderCode)).payment_status, 'paid');
});
await test('unpaid orders expire and release stock', async () => {
  const before = await stockOf();
  const { code: orderCode } = await upiOrder();
  assert.equal(await stockOf(), before - 1);
  const { expireUnpaid } = await import('../server/shop.js');
  expireUnpaid(0);
  assert.equal(await stockOf(), before);
  assert.equal(ok(await guest('/api/orders/' + orderCode)).status, 'cancelled');
});
await test('accounts see only their own history', async () => {
  const me = client(), other = client();
  ok(await me('/api/auth/register', { name: 'Meena', phone: '9123456780', password: 'password-1' }));
  ok(await other('/api/auth/register', { name: 'Someone', phone: '9876543210', password: 'password-2' }));
  assert.equal(ok(await other('/api/account')).bookings.length, 0, 'same phone number does not claim a guest booking');
  ok(await guest('/api/auth/register', { name: 'Asha', phone: '9988776655', password: 'password-3' }));
  assert.ok(ok(await guest('/api/account')).bookings.length === 1, 'bookings from this browser move to the account');
  assert.equal((await stranger('/api/account')).status, 401);
});
await test('staff accounts cannot change prices or settings', async () => {
  ok(await admin('/api/admin/admins', { username: 'staff1', password: 'staff-password-1', role: 'staff' }));
  const staff = client();
  ok(await staff('/api/admin/login', { username: 'staff1', password: 'staff-password-1' }));
  ok(await staff('/api/admin/bookings'));
  assert.equal((await staff('/api/admin/table/coupons', { code: 'X', type: 'flat', value: 1 })).status, 403);
  assert.equal((await staff('/api/admin/settings/shopCharges', { deliveryFee: 0 }, 'PUT')).status, 403);
});
await test('notifications recorded; pages served; files not exposed', async () => {
  assert.ok(ok(await admin('/api/admin/notifications')).length > 3);
  assert.match(ok(await guest('/track')), /<div id="root">/);
  assert.match(ok(await guest('/..%2fserver%2fdb.js')), /<div id="root">/);
  assert.equal((await guest('/uploads/..%2fstore.db')).status, 404);
});

console.log(`\n${passed} workflow tests passed`);
server.close(); mock.close(); rmSync(dir, { recursive: true, force: true });
process.exit(0);
