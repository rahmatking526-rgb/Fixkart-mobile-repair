// HTTP server: security headers, sessions, API routing and static files.
import http from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { get, run, seed, PUBLIC_UPLOADS } from './db.js';
import { routes, HttpError, sha, rateLimit } from './lib.js';
import './repair.js';
import { expireUnpaid } from './shop.js';
import './account.js';
import './admin.js';

const PUBLIC = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
const CSP = "default-src 'self'; script-src 'self' https://checkout.razorpay.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob: https://*.razorpay.com; connect-src 'self' https://*.razorpay.com; frame-src https://maps.google.com https://www.google.com https://*.razorpay.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'";

const readBody = (req, max) => new Promise((resolve, reject) => {
  const chunks = []; let size = 0;
  req.on('data', c => { size += c.length; if (size > max) { reject(new HttpError(413, 'Upload is too large')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  req.on('error', reject);
});

function session(token, kind) {
  if (!token) return null;
  const s = get('SELECT uid FROM sessions WHERE token=? AND kind=? AND expires>?', sha(token), kind, Date.now());
  return s ? get(`SELECT * FROM ${kind === 'admin' ? 'admins' : 'users'} WHERE id=?`, s.uid) : null;
}

async function api(req, res, url) {
  const match = routes.find(r => r.method === req.method && r.re.test(url.pathname));
  if (!match) throw new HttpError(404, 'Not found');
  const { opts, keys, re, handler } = match;
  const secure = process.env.COOKIE_SECURE === '1' || (process.env.TRUST_PROXY === '1' && req.headers['x-forwarded-proto'] === 'https');
  const ip = (process.env.TRUST_PROXY === '1' && req.headers['x-forwarded-for']?.split(',').pop().trim()) || req.socket.remoteAddress;

  const cookies = Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(c => c.length === 2));
  const jar = [];
  res.setCookie = (name, value, maxAge, sec) => { jar.push(`${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${sec ? '; Secure' : ''}`); res.setHeader('Set-Cookie', jar); };

  let raw = '', body = {};
  if (req.method !== 'GET') {
    if (!opts.webhook) { // CSRF protection: JSON only, and same origin when the browser says where it came from
      if (!req.headers['content-type']?.startsWith('application/json')) throw new HttpError(415, 'JSON required');
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) throw new HttpError(403, 'Cross-site request blocked');
    }
    const admin = opts.auth === 'admin' || opts.auth === 'owner';
    if (admin && !session(cookies.sid_admin, 'admin')) throw new HttpError(401, 'Please sign in');
    raw = await readBody(req, opts.maxBody || 100_000);
    if (!opts.webhook) { try { body = JSON.parse(raw || '{}') || {}; } catch { throw new HttpError(400, 'Invalid request'); } }
  }
  if (opts.limit) rateLimit(match.re.source + req.method + ip, ...opts.limit);

  const user = session(cookies.sid, 'user');
  const admin = session(cookies.sid_admin, 'admin');
  if (opts.auth === 'user' && !user) throw new HttpError(401, 'Please sign in');
  if ((opts.auth === 'admin' || opts.auth === 'owner') && !admin) throw new HttpError(401, 'Please sign in');
  if (opts.auth === 'owner' && admin.role !== 'owner') throw new HttpError(403, 'Only the owner account can do this');

  let guest = cookies.gid;
  if (!guest || !/^[\w-]{20,}$/.test(guest)) { guest = randomBytes(18).toString('base64url'); res.setCookie('gid', guest, 31536000, secure); }
  const values = url.pathname.match(re).slice(1);
  const params = Object.fromEntries(keys.map((k, i) => [k, decodeURIComponent(values[i])]));
  const out = await handler({ req, res, raw, body, params, query: Object.fromEntries(url.searchParams), cookies, user, admin, secure, guest: 'g:' + guest, owner: user ? 'u:' + user.id : 'g:' + guest });
  if (out !== undefined) { res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(out)); }
}

function serveFile(res, file, cache) {
  res.writeHead(200, { 'Content-Type': TYPES[file.split('.').pop()] || 'application/octet-stream', 'Cache-Control': cache });
  createReadStream(file).pipe(res);
}

export function start(port = process.env.PORT || 3000) {
  seed();
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy', CSP);
    try {
      const url = new URL(req.url, 'http://local');
      if (url.pathname.startsWith('/api/')) return await api(req, res, url);
      if (url.pathname.startsWith('/uploads/')) {
        const file = path.join(PUBLIC_UPLOADS, path.basename(url.pathname));
        if (!existsSync(file) || !statSync(file).isFile()) throw new HttpError(404, 'Not found');
        return serveFile(res, file, 'public, max-age=604800');
      }
      const asset = path.join(PUBLIC, path.basename(url.pathname));
      if (url.pathname !== '/' && existsSync(asset) && statSync(asset).isFile()) return serveFile(res, asset, 'no-cache');
      serveFile(res, path.join(PUBLIC, 'index.html'), 'no-cache'); // client-side routes
    } catch (e) {
      const status = e.status || (e instanceof URIError ? 400 : 500);
      if (status === 500) console.error(e);
      if (!res.headersSent) { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: status === 500 ? 'Something went wrong. Please try again.' : e.message })); }
    }
  });
  const sweep = () => { expireUnpaid(); run('DELETE FROM sessions WHERE expires<?', Date.now()); };
  sweep();
  setInterval(sweep, 60_000).unref();
  return new Promise(ok => server.listen(port, () => { console.log(`Running on http://localhost:${server.address().port}   (admin: /admin)`); ok(server); }));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) start();
