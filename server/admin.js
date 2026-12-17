// Admin dashboard API. 'admin' = owner or staff; 'owner' = owner only.
import { createReadStream, existsSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import { all, get, run, insert, tx, setting, saveSetting, DEFAULTS, PUBLIC_UPLOADS, PRIVATE_UPLOADS } from './db.js';
import { route, clean, fail, hashPassword, checkPassword, saveImage, sha } from './lib.js';
import { STATUSES, CANCELLED, history, charges } from './repair.js';
import { productRow, releaseStock, orderHistory, razorpay } from './shop.js';
import { notify } from './notify.js';

const A = { auth: 'admin' }, O = { auth: 'owner' };

route('GET', '/api/admin/stats', () => {
  const n = (sql, ...a) => get(sql, ...a).n || 0;
  const min = setting('repairCharges').minBooking || 0;
  const repairRevenue = n("SELECT SUM(MAX(final_cost,?)+pickup_fee+delivery_fee) n FROM bookings WHERE status='Successfully Delivered' AND final_cost IS NOT NULL", min);
  const shopRevenue = n("SELECT SUM(total) n FROM orders WHERE payment_status='paid' AND status!='cancelled'");
  return {
    totalBookings: n('SELECT COUNT(*) n FROM bookings'),
    pendingBookings: n('SELECT COUNT(*) n FROM bookings WHERE status IN (?,?)', STATUSES[0], STATUSES[1]),
    pickedUp: n('SELECT COUNT(*) n FROM bookings WHERE status IN (?,?)', STATUSES[2], STATUSES[3]),
    underRepair: n('SELECT COUNT(*) n FROM bookings WHERE status IN (?,?,?,?)', ...STATUSES.slice(4, 8)),
    completed: n('SELECT COUNT(*) n FROM bookings WHERE status IN (?,?,?)', ...STATUSES.slice(8)),
    totalOrders: n('SELECT COUNT(*) n FROM orders'),
    pendingOrders: n("SELECT COUNT(*) n FROM orders WHERE status IN ('placed','confirmed','packed')"),
    refundsDue: n("SELECT COUNT(*) n FROM orders WHERE payment_status='refund_due'"),
    repairRevenue, shopRevenue, revenue: repairRevenue + shopRevenue,
    lowStock: all('SELECT id,name,stock FROM products WHERE deleted=0 AND stock<=3 ORDER BY stock LIMIT 10'),
    messages: all('SELECT * FROM messages WHERE handled=0 ORDER BY id DESC LIMIT 20'),
    recent: all('SELECT code,name,brand,model,status,created_at FROM bookings ORDER BY id DESC LIMIT 6'),
  };
}, A);
route('POST', '/api/admin/messages/:id/done', ({ params }) => { run('UPDATE messages SET handled=1 WHERE id=?', +params.id); return { ok: true }; }, A);

/* ---------- repair bookings ---------- */
const like = q => `%${String(q || '').trim().slice(0, 60)}%`;
route('GET', '/api/admin/bookings', ({ query }) => all(
  `SELECT id,code,name,phone,brand,model,category,pickup_date,slot,status,created_at FROM bookings
   WHERE (code LIKE ? OR name LIKE ? OR phone LIKE ?) AND (?='' OR status=?) ORDER BY id DESC LIMIT 500`,
  like(query.q), like(query.q), like(query.q), query.status || '', query.status || ''), A);

const bookingById = id => get('SELECT * FROM bookings WHERE id=?', +id) || fail('Booking not found', 404);
const detail = id => {
  const b = bookingById(id);
  return {
    ...b, statuses: [...STATUSES, CANCELLED],
    images: all('SELECT id FROM booking_images WHERE booking_id=?', b.id),
    history: all('SELECT status,note,created_at FROM booking_history WHERE booking_id=? ORDER BY id', b.id),
    notes: all('SELECT note,author,created_at FROM booking_notes WHERE booking_id=? ORDER BY id DESC', b.id),
  };
};
route('GET', '/api/admin/bookings/:id', ({ params }) => detail(params.id), A);

route('POST', '/api/admin/bookings/:id', ({ params, body, admin }) => {
  const b = bookingById(params.id);
  const u = clean(body, { executive: ['text', false, 80], completion_notes: ['text', false, 1000], est_min: ['int'], est_max: ['int'], final_cost: ['int'], status: ['text', false, 60], note: ['text', false, 1000], public_note: ['text', false, 300] }, true);
  const changed = k => u[k] !== undefined && u[k] !== b[k];
  const estMin = u.est_min === undefined ? b.est_min : u.est_min, estMax = u.est_max === undefined ? b.est_max : u.est_max;
  if ((estMin == null) !== (estMax == null)) fail('Enter both ends of the estimate range');
  if (estMin > estMax) fail('Estimate minimum is higher than maximum');
  const estimateChanged = changed('est_min') || changed('est_max'), finalChanged = changed('final_cost');
  let approval = b.approval;
  if ((estimateChanged && estMin != null) || (finalChanged && u.final_cost != null && u.final_cost > (b.est_max ?? -1))) approval = 'pending';
  const status = u.status || b.status;
  if (![...STATUSES, CANCELLED].includes(status)) fail('Unknown status');
  if (status === STATUSES[6] && b.status !== STATUSES[6]) approval = 'pending';
  if (status !== b.status && status === STATUSES[7] && ['pending', 'declined'].includes(approval) && !body.approved_offline)
    fail('The customer has not approved the estimate. Tick "Customer approved by phone" to proceed.');
  if (body.approved_offline) approval = 'approved';
  const events = [];
  tx(() => {
    // Delivery charges can only get cheaper after the customer has confirmed them.
    const c = charges(b.pincode, u.final_cost ?? estMin ?? 0);
    const pickup = c.serviceable ? Math.min(b.pickup_fee, c.pickup) : b.pickup_fee;
    const delivery = c.serviceable ? Math.min(b.delivery_fee, c.delivery) : b.delivery_fee;
    const set = { executive: u.executive === undefined ? b.executive : u.executive, completion_notes: u.completion_notes === undefined ? b.completion_notes : u.completion_notes,
      est_min: estMin, est_max: estMax, final_cost: u.final_cost === undefined ? b.final_cost : u.final_cost, approval, status, pickup_fee: pickup, delivery_fee: delivery };
    run(`UPDATE bookings SET ${Object.keys(set).map(k => k + '=?')} WHERE id=?`, ...Object.values(set), b.id);
    if (estimateChanged || finalChanged) {
      insert('estimates', { booking_id: b.id, est_min: set.est_min, est_max: set.est_max, final_cost: set.final_cost });
      events.push(['Repair Estimate Updated', finalChanged && set.final_cost != null ? `Final repair cost: ₹${set.final_cost}.` : `Estimate: ₹${set.est_min} - ₹${set.est_max}.`]);
    }
    if (status !== b.status) {
      history(b.id, status, u.public_note);
      const names = { 'Pickup Scheduled': 'Pickup Scheduled', 'Device Picked Up': 'Device Picked Up', 'Estimate Generated': 'Inspection Completed', 'Repair Completed': 'Repair Completed', 'Out for Delivery': 'Out for Delivery' };
      events.push([names[status] || status, `Status: ${status}.`]);
    } else if (u.public_note) history(b.id, status, u.public_note);
    if (u.note) insert('booking_notes', { booking_id: b.id, note: u.note, author: admin.username });
  });
  const fresh = bookingById(b.id);
  events.forEach(([event, msg]) => notify(event, fresh, `${b.code}: ${msg}`));
  return detail(b.id);
}, A);

route('GET', '/api/admin/booking-images/:id', ({ params, res }) => {
  const img = get('SELECT file FROM booking_images WHERE id=?', +params.id);
  const file = img && path.join(PRIVATE_UPLOADS, path.basename(img.file));
  if (!file || !existsSync(file)) fail('Image not found', 404);
  res.writeHead(200, { 'Content-Type': 'image/' + file.split('.').pop().replace('jpg', 'jpeg'), 'Cache-Control': 'private, no-store' });
  createReadStream(file).pipe(res);
}, A);

/* ---------- generic management tables ---------- */
const TABLES = {
  categories: { order: 'sort,id', spec: { name: ['text', true, 60], sort: ['int'], active: ['bool'] } },
  repair_categories: { order: 'sort,id', spec: { name: ['text', true, 60], description: ['text', false, 200], sort: ['int'], active: ['bool'] } },
  brands: { order: 'name', spec: { name: ['text', true, 60] } },
  models: { order: 'brand_id,name', spec: { brand_id: ['int', true], name: ['text', true, 80] } },
  repair_prices: { order: 'model_id,category_id', spec: { model_id: ['int', true], category_id: ['int', true], price_min: ['int', true], price_max: ['int', true] } },
  areas: { order: 'name', spec: { name: ['text', true, 80], pincode: ['pincode', true], pickup_fee: ['int'], delivery_fee: ['int'], combined_fee: ['int'], active: ['bool'] } },
  slots: { order: 'sort,id', spec: { label: ['text', true, 60], sort: ['int'], active: ['bool'] } },
  coupons: { order: 'id DESC', spec: { code: ['text', true, 30], type: ['text', true, 10], value: ['int', true], min_subtotal: ['int'], max_discount: ['int'], usage_limit: ['int'], expires: ['date'], active: ['bool'] } },
};
function row(table, body) {
  const data = clean(body, TABLES[table].spec);
  if ('sort' in data) data.sort ??= 0;
  if (table === 'coupons') {
    data.code = data.code.toUpperCase(); data.min_subtotal ??= 0;
    if (!['percent', 'flat'].includes(data.type)) fail('Coupon type must be percent or flat');
    if (data.type === 'percent' && data.value > 100) fail('Percent cannot exceed 100');
  }
  if (table === 'repair_prices' && data.price_min > data.price_max) fail('Minimum price is higher than maximum');
  return data;
}
const guard = fn => {
  try { return fn(); } catch (e) {
    if (/UNIQUE/.test(e.message)) fail('That entry already exists', 409);
    if (/FOREIGN KEY/.test(e.message)) fail('This item is in use, so it cannot be deleted. Deactivate it instead.', 409);
    throw e;
  }
};
for (const [t, cfg] of Object.entries(TABLES)) {
  route('GET', `/api/admin/table/${t}`, () => all(`SELECT * FROM ${t} ORDER BY ${cfg.order}`), A);
  route('POST', `/api/admin/table/${t}`, ({ body }) => guard(() => ({ id: insert(t, row(t, body)) })), O);
  route('PUT', `/api/admin/table/${t}/:id`, ({ params, body }) => guard(() => {
    const data = row(t, body);
    run(`UPDATE ${t} SET ${Object.keys(data).map(k => k + '=?')} WHERE id=?`, ...Object.values(data), +params.id);
    return { ok: true };
  }), O);
  route('DELETE', `/api/admin/table/${t}/:id`, ({ params }) => guard(() => { run(`DELETE FROM ${t} WHERE id=?`, +params.id); return { ok: true }; }), O);
}

/* ---------- products ---------- */
const PRODUCT = { category_id: ['int', true], name: ['text', true, 120], brand: ['text', true, 60], description: ['text', false, 3000], price: ['int', true], sale_price: ['int', true], stock: ['int', true], active: ['bool'] };
route('GET', '/api/admin/products', () => all('SELECT * FROM products WHERE deleted=0 ORDER BY id DESC').map(productRow), A);
function saveProduct(body, id) {
  const p = clean(body, PRODUCT);
  if (p.sale_price > p.price) fail('Discounted price cannot be higher than the original price');
  if (p.sale_price < 1) fail('Price must be at least ₹1');
  if (!get('SELECT 1 FROM categories WHERE id=?', p.category_id)) fail('Choose a category');
  const existing = id ? get('SELECT COUNT(*) n FROM product_images WHERE product_id=?', id).n : 0;
  const incoming = Array.isArray(body.new_images) ? body.new_images : [];
  const removing = (Array.isArray(body.remove_images) ? body.remove_images : []).map(Number);
  if (existing - removing.length + incoming.length > 8) fail('A product can have up to 8 images');
  const files = incoming.map(i => saveImage(i, PUBLIC_UPLOADS));
  return tx(() => {
    if (id) run(`UPDATE products SET ${Object.keys(p).map(k => k + '=?')} WHERE id=? AND deleted=0`, ...Object.values(p), id);
    else id = insert('products', p);
    for (const img of removing) run('DELETE FROM product_images WHERE id=? AND product_id=?', img, id);
    files.forEach(file => insert('product_images', { product_id: id, file }));
    return { id };
  });
}
route('POST', '/api/admin/products', ({ body }) => saveProduct(body), { ...O, maxBody: 45e6 });
route('PUT', '/api/admin/products/:id', ({ params, body }) => saveProduct(body, +params.id), { ...O, maxBody: 45e6 });
route('POST', '/api/admin/products/:id/stock', ({ params, body }) => {
  run('UPDATE products SET stock=? WHERE id=?', clean(body, { stock: ['int', true] }).stock, +params.id);
  return { ok: true };
}, A);
route('DELETE', '/api/admin/products/:id', ({ params }) => { // soft delete keeps old order history intact
  tx(() => { run('UPDATE products SET deleted=1, active=0 WHERE id=?', +params.id); run('DELETE FROM cart_items WHERE product_id=?', +params.id); run('DELETE FROM wishlist WHERE product_id=?', +params.id); });
  return { ok: true };
}, O);

/* ---------- orders ---------- */
const FLOW = ['placed', 'confirmed', 'packed', 'shipped', 'out_for_delivery', 'delivered'];
route('GET', '/api/admin/orders', ({ query }) => all(
  `SELECT id,code,name,phone,total,method,payment_status,status,created_at FROM orders
   WHERE (code LIKE ? OR name LIKE ? OR phone LIKE ?) AND (?='' OR status=?) ORDER BY id DESC LIMIT 500`,
  like(query.q), like(query.q), like(query.q), query.status || '', query.status || ''), A);
const orderDetail = id => {
  const o = get('SELECT * FROM orders WHERE id=?', +id) || fail('Order not found', 404);
  return { ...o, flow: FLOW, items: all('SELECT * FROM order_items WHERE order_id=?', o.id), payments: all('SELECT * FROM payments WHERE order_id=? ORDER BY id DESC', o.id), history: all('SELECT * FROM order_history WHERE order_id=? ORDER BY id', o.id) };
};
route('GET', '/api/admin/orders/:id', ({ params }) => orderDetail(params.id), A);
route('POST', '/api/admin/orders/:id', ({ params, body }) => {
  const o = orderDetail(params.id);
  const u = clean(body, { status: ['text', false, 30], courier: ['text', false, 80], tracking_no: ['text', false, 80], delivery_status: ['text', false, 120] }, true);
  const status = u.status || o.status;
  if (status !== o.status) {
    if (o.status === 'cancelled') fail('A cancelled order cannot be reopened');
    if (status !== 'cancelled' && !FLOW.includes(status)) fail('Unknown status');
    if (o.status === 'awaiting_payment' && status !== 'cancelled') fail('This order is not paid yet');
    if (o.status === 'delivered' && status === 'cancelled') fail('A delivered order cannot be cancelled. Use refund instead.');
  }
  tx(() => {
    let payment = o.payment_status;
    if (status !== o.status) {
      if (status === 'cancelled') { releaseStock(o.id); payment = payment === 'paid' ? 'refund_due' : payment === 'pending' ? 'failed' : payment; }
      if (status === 'delivered' && o.method === 'cod') payment = 'paid';
      orderHistory(o.id, status);
    }
    run('UPDATE orders SET status=?, payment_status=?, courier=?, tracking_no=?, delivery_status=? WHERE id=?', status, payment,
      u.courier === undefined ? o.courier : u.courier, u.tracking_no === undefined ? o.tracking_no : u.tracking_no, u.delivery_status === undefined ? o.delivery_status : u.delivery_status, o.id);
  });
  const event = status !== o.status && { shipped: 'Order Shipped', delivered: 'Order Delivered', cancelled: 'Order Cancelled', confirmed: 'Order Confirmed', out_for_delivery: 'Out for Delivery' }[status];
  if (event) notify(event, o, `Order ${o.code}: ${status.replace(/_/g, ' ')}.`);
  return orderDetail(o.id);
}, A);

const refunding = new Set();
route('POST', '/api/admin/orders/:id/refund', async ({ params }) => {
  const o = orderDetail(params.id);
  if (!['paid', 'refund_due'].includes(o.payment_status)) fail('There is nothing to refund on this order');
  if (refunding.has(o.id)) fail('A refund is already in progress');
  refunding.add(o.id);
  try {
    const p = o.payments.find(x => x.status === 'captured');
    let note = 'Refund recorded (paid in cash - return the money to the customer directly)';
    if (p) {
      const r = await razorpay(`/v1/payments/${p.gateway_payment_id}/refund`, { amount: p.amount * 100 });
      run("UPDATE payments SET status='refunded', refund_id=? WHERE id=?", r.id, p.id);
      note = `Refund ${r.id} created with Razorpay`;
    }
    run("UPDATE orders SET payment_status='refunded' WHERE id=?", o.id);
    orderHistory(o.id, o.status, note);
    return orderDetail(o.id);
  } finally { refunding.delete(o.id); }
}, O);

/* ---------- customers, reviews, notifications ---------- */
route('GET', '/api/admin/customers', ({ query }) => all(
  `SELECT u.id,u.name,u.phone,u.email,u.created_at,(SELECT COUNT(*) FROM bookings WHERE user_id=u.id) bookings,(SELECT COUNT(*) FROM orders WHERE user_id=u.id) orders
   FROM users u WHERE u.name LIKE ? OR u.phone LIKE ? ORDER BY u.id DESC LIMIT 500`, like(query.q), like(query.q)), A);
route('GET', '/api/admin/customers/:id', ({ params }) => {
  const u = get('SELECT id,name,phone,whatsapp,email,created_at FROM users WHERE id=?', +params.id) || fail('Customer not found', 404);
  return { ...u, addresses: all('SELECT * FROM addresses WHERE user_id=?', u.id), bookings: all('SELECT id,code,brand,model,status,created_at FROM bookings WHERE user_id=? ORDER BY id DESC', u.id), orders: all('SELECT id,code,total,status,created_at FROM orders WHERE user_id=? ORDER BY id DESC', u.id) };
}, A);
route('POST', '/api/admin/customers/:id', ({ params, body }) => {
  const u = clean(body, { name: ['text', true, 80], whatsapp: ['phone'], email: ['email'] });
  run('UPDATE users SET name=?, whatsapp=?, email=? WHERE id=?', u.name, u.whatsapp, u.email, +params.id);
  if (body.password) {
    if (String(body.password).length < 8) fail('Password must be at least 8 characters');
    run('UPDATE users SET pass=? WHERE id=?', hashPassword(body.password), +params.id);
    run("DELETE FROM sessions WHERE kind='user' AND uid=?", +params.id);
  }
  return { ok: true };
}, O);

route('GET', '/api/admin/reviews', () => all('SELECT r.*, b.code FROM reviews r JOIN bookings b ON b.id=r.booking_id ORDER BY r.id DESC'), A);
route('POST', '/api/admin/reviews/:id', ({ params, body }) => { run('UPDATE reviews SET approved=? WHERE id=?', body.approved ? 1 : 0, +params.id); return { ok: true }; }, O);
route('DELETE', '/api/admin/reviews/:id', ({ params }) => { run('DELETE FROM reviews WHERE id=?', +params.id); return { ok: true }; }, O);
route('GET', '/api/admin/notifications', () => all('SELECT * FROM notifications ORDER BY id DESC LIMIT 200'), A);

/* ---------- settings and admin accounts ---------- */
route('PUT', '/api/admin/settings/:key', ({ params, body }) => {
  const key = params.key;
  if (!(key in DEFAULTS)) fail('Unknown setting', 404);
  let value;
  if (key === 'faqs') value = (Array.isArray(body.items) ? body.items : []).slice(0, 50).map(f => clean(f, { q: ['text', true, 200], a: ['text', true, 1500] }));
  else if (key === 'pages') value = clean(body, { privacy: ['text', true, 20000], terms: ['text', true, 20000], refund: ['text', true, 20000], shipping: ['text', true, 20000] });
  else if (key === 'repairCharges') {
    value = clean(body, { pickup: ['int', true], delivery: ['int', true], combined: ['int'], freePickupAbove: ['int'], freeDelivery: ['bool'], freeDeliveryAbove: ['int'], minBooking: ['int'], onlyServiceAreas: ['bool'] });
  } else if (key === 'shopCharges') value = clean(body, { deliveryFee: ['int', true], freeAbove: ['int'], codEnabled: ['bool'] });
  else {
    value = clean(body, { name: ['text', true, 60], tagline: ['text', false, 100], address: ['text', false, 300], phone: ['text', false, 30], whatsapp: ['text', false, 20], email: ['email'], mapQuery: ['text', false, 200], hours: ['text', false, 300], instagram: ['text', false, 200], facebook: ['text', false, 200], youtube: ['text', false, 200], about: ['text', false, 4000] });
    for (const k of ['instagram', 'facebook', 'youtube']) if (value[k] && !/^https:\/\//.test(value[k])) fail('Social links must start with https://');
    value.logo = body.new_logo ? saveImage(body.new_logo, PUBLIC_UPLOADS) : body.remove_logo ? '' : setting('business').logo;
  }
  saveSetting(key, value);
  return { ok: true };
}, { ...O, maxBody: 8e6 });

route('GET', '/api/admin/admins', () => all('SELECT id,username,role,created_at FROM admins ORDER BY id'), O);
route('POST', '/api/admin/admins', ({ body }) => guard(() => {
  const a = clean(body, { username: ['text', true, 40], password: ['text', true, 100], role: ['text', true, 10] });
  if (!['owner', 'staff'].includes(a.role)) fail('Role must be owner or staff');
  if (String(body.password).length < 10) fail('Admin password must be at least 10 characters');
  insert('admins', { username: a.username, pass: hashPassword(body.password), role: a.role });
  return { ok: true };
}), O);
route('DELETE', '/api/admin/admins/:id', ({ params, admin }) => {
  if (+params.id === admin.id) fail('You cannot delete your own account');
  run('DELETE FROM admins WHERE id=?', +params.id);
  run("DELETE FROM sessions WHERE kind='admin' AND uid=?", +params.id);
  return { ok: true };
}, O);
route('POST', '/api/admin/password', ({ admin, body, cookies }) => {
  if (!checkPassword(body.current || '', admin.pass)) fail('Current password is wrong');
  if (String(body.password || '').length < 10) fail('New password must be at least 10 characters');
  run('UPDATE admins SET pass=? WHERE id=?', hashPassword(body.password), admin.id);
  run("DELETE FROM sessions WHERE kind='admin' AND uid=? AND token!=?", admin.id, sha(cookies.sid_admin));
  return { ok: true };
}, A);
