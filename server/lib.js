// Router, validation, passwords, uploads and rate limiting.
import { scryptSync, randomBytes, timingSafeEqual, createHash, randomInt } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
export const fail = (message, status = 400) => { throw new HttpError(status, message); };

export const routes = [];
/** route('POST', '/api/x/:id', handler, {auth:'admin'|'owner'|'user', limit:[count, seconds], maxBody}) */
export function route(method, pattern, handler, opts = {}) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => (keys.push(k), '([^/]+)')) + '$');
  routes.push({ method, re, keys, handler, opts });
}

export function hashPassword(pw) {
  const salt = randomBytes(16);
  return salt.toString('hex') + ':' + scryptSync(pw, salt, 32).toString('hex');
}
export function checkPassword(pw, stored) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(scryptSync(String(pw), Buffer.from(salt, 'hex'), 32), Buffer.from(hash, 'hex'));
}
export const sha = s => createHash('sha256').update(s).digest('hex');
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const makeCode = prefix => `${prefix}-` + Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

const hits = new Map();
export function rateLimit(key, max, seconds) {
  const now = Date.now();
  const list = (hits.get(key) || []).filter(t => now - t < seconds * 1000);
  if (list.length >= max) fail('Too many attempts. Please wait a few minutes and try again.', 429);
  list.push(now); hits.set(key, list);
  if (hits.size > 10000) hits.clear();
}

/** Validate an object against {field: [type, required, max]} and return only known fields. */
export function clean(body, spec, partial = false) {
  const out = {};
  for (const [k, [type, required = false, max = type === 'int' ? 10_000_000 : 200]] of Object.entries(spec)) {
    let v = body?.[k];
    if (partial && v === undefined) continue;
    if (type === 'bool') { out[k] = v ? 1 : 0; continue; }
    if (v === undefined || v === null || String(v).trim() === '') {
      if (required) fail(`${label(k)} is required`);
      out[k] = null; continue;
    }
    if (type === 'int') {
      v = Number(v);
      if (!Number.isInteger(v) || v < 0 || v > max) fail(`${label(k)} must be a whole number from 0 to ${max}`);
    } else {
      if (typeof v !== 'string' && typeof v !== 'number') fail(`${label(k)} is invalid`);
      v = String(v).trim();
      if (v.length > max) fail(`${label(k)} is too long`);
      if (type === 'phone') { v = v.replace(/[\s-]/g, '').replace(/^(\+91|91(?=\d{10}$)|0(?=\d{10}$))/, ''); if (!/^[6-9]\d{9}$/.test(v)) fail(`${label(k)} must be a valid 10-digit mobile number`); }
      if (type === 'email') { v = v.toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) fail('Enter a valid email address'); }
      if (type === 'pincode' && !/^[1-9]\d{5}$/.test(v)) fail('Pincode must be 6 digits');
      if (type === 'date' && !(/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)))) fail(`${label(k)} must be a date`);
      if (type === 'imei' && !/^\d{15}$/.test(v)) fail('IMEI must be 15 digits');
    }
    out[k] = v;
  }
  return out;
}
const label = k => k.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());

/** Save a data-URL image after checking its real file signature. Returns the file name. */
export function saveImage(dataUrl, dir) {
  const m = /^data:image\/[\w+.-]+;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || '');
  if (!m) fail('Only JPG, PNG or WEBP images are allowed');
  const buf = Buffer.from(m[1], 'base64');
  if (buf.length > 4 * 1024 * 1024) fail('Each image must be under 4 MB');
  const ext = buf.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ? 'jpg'
    : buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ? 'png'
    : buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP' ? 'webp' : null;
  if (!ext) fail('Only JPG, PNG or WEBP images are allowed');
  const file = randomBytes(16).toString('hex') + '.' + ext;
  writeFileSync(path.join(dir, file), buf);
  return file;
}

export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
