// Customer accounts, site info, contact form, and admin/customer sign-in.
import { randomBytes } from 'node:crypto';
import { all, get, run, insert, tx, setting } from './db.js';
import { route, clean, fail, hashPassword, checkPassword, sha, rateLimit } from './lib.js';
import { publicBooking } from './repair.js';
import { publicOrder } from './shop.js';

export function startSession(res, kind, uid, secure) {
  const token = randomBytes(32).toString('base64url');
  const days = kind === 'admin' ? 1 : 30;
  insert('sessions', { token: sha(token), kind, uid, expires: Date.now() + days * 86400000 });
  res.setCookie(kind === 'admin' ? 'sid_admin' : 'sid', token, days * 86400, secure);
}

/** Move the guest's cart, wishlist, bookings and orders into the account. */
function claim(guest, userId) {
  const me = 'u:' + userId;
  run('INSERT OR IGNORE INTO cart_items SELECT ?,product_id,qty FROM cart_items WHERE owner=?', me, guest);
  run('INSERT OR IGNORE INTO wishlist SELECT ?,product_id FROM wishlist WHERE owner=?', me, guest);
  run('DELETE FROM cart_items WHERE owner=?', guest);
  run('DELETE FROM wishlist WHERE owner=?', guest);
  // Only records made in this browser are attached: matching by phone alone would let anyone claim a stranger's history.
  run('UPDATE bookings SET user_id=? WHERE owner=? AND user_id IS NULL', userId, guest);
  run('UPDATE orders SET user_id=? WHERE owner=? AND user_id IS NULL', userId, guest);
}

const profile = u => ({ id: u.id, name: u.name, phone: u.phone, whatsapp: u.whatsapp, email: u.email });

route('GET', '/api/site', ({ user, admin }) => ({
  business: setting('business'), faqs: setting('faqs'), pages: setting('pages'), repairCharges: setting('repairCharges'), shopCharges: setting('shopCharges'),
  reviews: all('SELECT name,rating,text FROM reviews WHERE approved=1 ORDER BY id DESC LIMIT 9'),
  areas: all('SELECT name,pincode FROM areas WHERE active=1 ORDER BY name'),
  user: user ? profile(user) : null, admin: admin ? { username: admin.username, role: admin.role } : null,
}));

route('POST', '/api/contact', ({ body }) => {
  insert('messages', clean(body, { name: ['text', true, 80], phone: ['phone', true], message: ['text', true, 1000] }));
  return { ok: true };
}, { limit: [5, 3600] });

route('POST', '/api/auth/register', ({ body, res, owner, guest, secure }) => {
  const u = clean(body, { name: ['text', true, 80], phone: ['phone', true], email: ['email'], password: ['text', true, 100] });
  if (String(u.password).length < 8) fail('Password must be at least 8 characters');
  if (get('SELECT 1 FROM users WHERE phone=?', u.phone)) fail('An account with this mobile number already exists', 409);
  const id = tx(() => {
    const id = insert('users', { name: u.name, phone: u.phone, whatsapp: u.phone, email: u.email, pass: hashPassword(body.password) });
    claim(guest, id);
    return id;
  });
  startSession(res, 'user', id, secure);
  return { ok: true };
}, { limit: [10, 3600] });

route('POST', '/api/auth/login', ({ body, res, guest, secure }) => {
  const { phone } = clean(body, { phone: ['phone', true] });
  rateLimit('login:' + phone, 8, 900);
  const u = get('SELECT * FROM users WHERE phone=?', phone);
  if (!u || !checkPassword(body.password, u.pass)) fail('Wrong mobile number or password', 401);
  tx(() => claim(guest, u.id));
  startSession(res, 'user', u.id, secure);
  return { ok: true };
}, { limit: [20, 900] });

route('POST', '/api/auth/logout', ({ cookies, res, secure }) => {
  run('DELETE FROM sessions WHERE token=?', sha(cookies.sid || ''));
  res.setCookie('sid', '', 0, secure);
  return { ok: true };
});

route('POST', '/api/admin/login', ({ body, res, secure }) => {
  const username = String(body.username || '').trim();
  rateLimit('admin:' + username, 6, 900);
  const a = get('SELECT * FROM admins WHERE username=?', username);
  if (!a || !checkPassword(body.password, a.pass)) fail('Wrong username or password', 401);
  startSession(res, 'admin', a.id, secure);
  return { username: a.username, role: a.role };
}, { limit: [15, 900] });

route('POST', '/api/admin/logout', ({ cookies, res, secure }) => {
  run('DELETE FROM sessions WHERE token=?', sha(cookies.sid_admin || ''));
  res.setCookie('sid_admin', '', 0, secure);
  return { ok: true };
});

route('GET', '/api/account', ({ user }) => ({
  profile: profile(user),
  addresses: all('SELECT * FROM addresses WHERE user_id=? ORDER BY id', user.id),
  bookings: all('SELECT * FROM bookings WHERE user_id=? ORDER BY id DESC', user.id).map(publicBooking),
  orders: all('SELECT * FROM orders WHERE user_id=? ORDER BY id DESC', user.id).map(publicOrder),
  payments: all('SELECT o.code, p.amount, p.status, p.gateway_payment_id, p.created_at FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.user_id=? ORDER BY p.id DESC', user.id),
  notifications: all('SELECT event,ref,message,created_at FROM notifications WHERE user_id=? GROUP BY event,ref,message ORDER BY MAX(id) DESC LIMIT 30', user.id),
}), { auth: 'user' });

route('POST', '/api/account/profile', ({ user, body, cookies }) => {
  const p = clean(body, { name: ['text', true, 80], whatsapp: ['phone'], email: ['email'] });
  run('UPDATE users SET name=?, whatsapp=?, email=? WHERE id=?', p.name, p.whatsapp, p.email, user.id);
  if (body.password) {
    if (String(body.password).length < 8) fail('Password must be at least 8 characters');
    if (!checkPassword(body.current || '', user.pass)) fail('Current password is wrong');
    run('UPDATE users SET pass=? WHERE id=?', hashPassword(body.password), user.id);
    run("DELETE FROM sessions WHERE kind='user' AND uid=? AND token!=?", user.id, sha(cookies.sid));
  }
  return { ok: true };
}, { auth: 'user' });

route('POST', '/api/account/addresses', ({ user, body }) => {
  const a = clean(body, { label: ['text', false, 30], address: ['text', true, 400], area: ['text', false, 100], city: ['text', true, 60], state: ['text', false, 60], pincode: ['pincode', true] });
  if (get('SELECT COUNT(*) n FROM addresses WHERE user_id=?', user.id).n >= 10) fail('You can save up to 10 addresses');
  insert('addresses', { ...a, user_id: user.id });
  return { ok: true };
}, { auth: 'user' });
route('DELETE', '/api/account/addresses/:id', ({ user, params }) => {
  run('DELETE FROM addresses WHERE id=? AND user_id=?', +params.id, user.id);
  return { ok: true };
}, { auth: 'user' });
