// Database schema, settings and first-run sample data (SQLite, built into Node 22+).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { hashPassword } from './lib.js';
import { productArt } from './art.js';

export const DATA = path.resolve(process.env.DATA_DIR || 'data');
export const PUBLIC_UPLOADS = path.join(DATA, 'uploads'); // product images, logo
export const PRIVATE_UPLOADS = path.join(DATA, 'private'); // customer problem photos (admin only)
for (const d of [DATA, PUBLIC_UPLOADS, PRIVATE_UPLOADS]) mkdirSync(d, { recursive: true });

export const db = new DatabaseSync(path.join(DATA, 'store.db'));
db.exec(`
PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS admins(id INTEGER PRIMARY KEY, username TEXT UNIQUE NOT NULL, pass TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN('owner','staff')), created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT UNIQUE NOT NULL, whatsapp TEXT, email TEXT, pass TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, kind TEXT NOT NULL, uid INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS addresses(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, label TEXT, address TEXT NOT NULL, area TEXT, city TEXT NOT NULL, state TEXT, pincode TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS areas(id INTEGER PRIMARY KEY, name TEXT NOT NULL, pincode TEXT UNIQUE NOT NULL, pickup_fee INTEGER, delivery_fee INTEGER, combined_fee INTEGER, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS slots(id INTEGER PRIMARY KEY, label TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS repair_categories(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, description TEXT, icon TEXT, sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS brands(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS models(id INTEGER PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE, name TEXT NOT NULL, UNIQUE(brand_id,name));
CREATE TABLE IF NOT EXISTS repair_prices(id INTEGER PRIMARY KEY, model_id INTEGER NOT NULL REFERENCES models(id) ON DELETE CASCADE, category_id INTEGER NOT NULL REFERENCES repair_categories(id) ON DELETE CASCADE, price_min INTEGER NOT NULL, price_max INTEGER NOT NULL, UNIQUE(model_id,category_id));
CREATE TABLE IF NOT EXISTS bookings(id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, owner TEXT, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL, phone TEXT NOT NULL, whatsapp TEXT NOT NULL, email TEXT, address TEXT NOT NULL, house TEXT NOT NULL, area TEXT NOT NULL, city TEXT NOT NULL, state TEXT NOT NULL, pincode TEXT NOT NULL,
  brand TEXT NOT NULL, model TEXT NOT NULL, color TEXT, imei TEXT, category TEXT NOT NULL, description TEXT NOT NULL, pickup_date TEXT NOT NULL, slot TEXT NOT NULL,
  pickup_fee INTEGER NOT NULL, delivery_fee INTEGER NOT NULL, est_min INTEGER, est_max INTEGER, final_cost INTEGER, approval TEXT, executive TEXT, completion_notes TEXT,
  status TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS booking_images(id INTEGER PRIMARY KEY, booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE, file TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS booking_history(id INTEGER PRIMARY KEY, booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE, status TEXT NOT NULL, note TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS booking_notes(id INTEGER PRIMARY KEY, booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE, note TEXT NOT NULL, author TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS estimates(id INTEGER PRIMARY KEY, booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE, est_min INTEGER, est_max INTEGER, final_cost INTEGER, note TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS categories(id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY, category_id INTEGER NOT NULL REFERENCES categories(id), name TEXT NOT NULL, brand TEXT NOT NULL, description TEXT, price INTEGER NOT NULL, sale_price INTEGER NOT NULL, stock INTEGER NOT NULL DEFAULT 0 CHECK(stock>=0), active INTEGER NOT NULL DEFAULT 1, deleted INTEGER NOT NULL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS product_images(id INTEGER PRIMARY KEY, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, file TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS cart_items(owner TEXT NOT NULL, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, qty INTEGER NOT NULL, PRIMARY KEY(owner,product_id));
CREATE TABLE IF NOT EXISTS wishlist(owner TEXT NOT NULL, product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE, PRIMARY KEY(owner,product_id));
CREATE TABLE IF NOT EXISTS coupons(id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, type TEXT NOT NULL CHECK(type IN('percent','flat')), value INTEGER NOT NULL, min_subtotal INTEGER NOT NULL DEFAULT 0, max_discount INTEGER, usage_limit INTEGER, used INTEGER NOT NULL DEFAULT 0, expires TEXT, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY, code TEXT UNIQUE NOT NULL, owner TEXT, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  name TEXT NOT NULL, phone TEXT NOT NULL, whatsapp TEXT NOT NULL, email TEXT, address TEXT NOT NULL, city TEXT NOT NULL, pincode TEXT NOT NULL,
  subtotal INTEGER NOT NULL, discount INTEGER NOT NULL, delivery INTEGER NOT NULL, total INTEGER NOT NULL, coupon TEXT,
  method TEXT NOT NULL, payment_status TEXT NOT NULL, status TEXT NOT NULL, courier TEXT, tracking_no TEXT, delivery_status TEXT, stock_held INTEGER NOT NULL DEFAULT 1, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS order_items(id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, product_id INTEGER, name TEXT NOT NULL, price INTEGER NOT NULL, qty INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS order_history(id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE, status TEXT NOT NULL, note TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS payments(id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id), gateway_order_id TEXT UNIQUE, gateway_payment_id TEXT, refund_id TEXT, amount INTEGER NOT NULL, status TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS reviews(id INTEGER PRIMARY KEY, booking_id INTEGER UNIQUE REFERENCES bookings(id) ON DELETE CASCADE, name TEXT NOT NULL, rating INTEGER NOT NULL, text TEXT NOT NULL, approved INTEGER NOT NULL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL, message TEXT NOT NULL, handled INTEGER NOT NULL DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY, event TEXT NOT NULL, ref TEXT, user_id INTEGER, channel TEXT NOT NULL, recipient TEXT, message TEXT NOT NULL, status TEXT NOT NULL, error TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
`);

export const all = (sql, ...a) => db.prepare(sql).all(...a);
export const get = (sql, ...a) => db.prepare(sql).get(...a);
export const run = (sql, ...a) => db.prepare(sql).run(...a);
export function tx(fn) {
  db.exec('BEGIN IMMEDIATE');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}
export const insert = (table, obj) => {
  const k = Object.keys(obj);
  return Number(run(`INSERT INTO ${table}(${k}) VALUES(${k.map(() => '?')})`, ...k.map(x => obj[x] ?? null)).lastInsertRowid);
};

const POLICY_NOTE = 'SAMPLE TEXT - have this reviewed and edit it in Admin > Settings before you go live.\n\n';
export const DEFAULTS = {
  business: {
    name: 'Your Brand', logo: '', tagline: 'Mobile Repair & Accessories',
    address: 'Shop address (edit in Admin > Settings)', phone: '+91 00000 00000', whatsapp: '919525637912', email: 'hello@example.com',
    mapQuery: 'India', hours: 'Mon - Sat: 10:00 AM - 8:00 PM\nSunday: 11:00 AM - 5:00 PM',
    instagram: '', facebook: '', youtube: '',
    about: 'We repair smartphones and sell mobile accessories. Book a repair online and we collect your phone from your doorstep, fix it and bring it back.\n\nReplace this with your own story in Admin > Settings.',
  },
  repairCharges: { pickup: 99, delivery: 99, combined: 149, freePickupAbove: 2000, freeDelivery: false, freeDeliveryAbove: 3000, minBooking: 299, onlyServiceAreas: false },
  shopCharges: { deliveryFee: 49, freeAbove: 499, codEnabled: true },
  faqs: [
    { q: 'How does doorstep repair work?', a: 'Book online, our executive collects your phone, we inspect and repair it, then deliver it back to you.' },
    { q: 'Is the price shown online final?', a: 'No. Online prices are estimates. The final charge is confirmed after physical inspection, and you can approve or decline it.' },
    { q: 'Should I back up my data?', a: 'Yes. Please back up your phone before pickup whenever it is possible to do so.' },
    { q: 'How can I track my repair?', a: 'Open Track Repair and enter your Booking ID and registered mobile number.' },
    { q: 'Which payment methods do you accept for accessories?', a: 'Cash on Delivery and UPI, when enabled by the store.' },
  ],
  pages: {
    privacy: POLICY_NOTE + 'We collect your name, phone numbers, address, device details and any photos you upload, only to provide repairs, deliver orders and contact you about them. We do not sell your data. Payments are processed by our payment gateway; we do not store your UPI PIN or bank details. Contact us to correct or delete your information.',
    terms: POLICY_NOTE + 'Online repair prices are estimates; the final charge is confirmed after inspection. Please back up your data and remove SIM and memory cards before pickup. We are not responsible for data loss. Devices with liquid or board damage may develop further faults.',
    refund: POLICY_NOTE + 'A repair booking can be cancelled free of charge before pickup. If you decline the estimate after inspection, pickup and delivery charges may apply. Accessory orders can be cancelled before shipping. Approved refunds for online payments go back to the original payment method.',
    shipping: POLICY_NOTE + 'Accessory orders are delivered to the address given at checkout. Delivery charges are shown before you place the order. Delivery timelines depend on your location.',
  },
};
export const setting = key => {
  const row = get('SELECT value FROM settings WHERE key=?', key);
  const value = row ? JSON.parse(row.value) : DEFAULTS[key];
  return Array.isArray(value) ? value : { ...DEFAULTS[key], ...value };
};
export const saveSetting = (key, value) => run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, JSON.stringify(value));

export function seed() {
  if (!get('SELECT 1 FROM admins')) {
    const username = process.env.ADMIN_USER || 'admin';
    const password = process.env.ADMIN_PASSWORD || randomBytes(9).toString('base64url');
    insert('admins', { username, pass: hashPassword(password), role: 'owner' });
    if (!process.env.ADMIN_PASSWORD) console.log(`\n  FIRST RUN - admin login:  ${username} / ${password}\n  Save it now. It is not shown again.\n`);
  }
  if (get('SELECT 1 FROM repair_categories')) return;
  tx(() => {
    const cats = [
      ['Display Replacement', 'Cracked, blank or unresponsive screens', 'screen'], ['Battery Replacement', 'Fast drain, swelling or sudden shutdown', 'battery'],
      ['Charging Port Repair', 'Loose cable or not charging', 'plug'], ['Speaker Repair', 'Low, crackling or no sound', 'speaker'],
      ['Microphone Repair', 'Callers cannot hear you', 'mic'], ['Camera Repair', 'Blurry, black or cracked lens', 'camera'],
      ['Water Damage Repair', 'Liquid spills and drops in water', 'drop'], ['Motherboard Repair', 'Dead phone and board-level faults', 'chip'],
      ['Software Issues', 'Hanging, boot loops and updates', 'code'], ['Network Issues', 'No signal, SIM or Wi-Fi problems', 'signal'], ['Other Problems', 'Tell us what is wrong', 'wrench'],
    ];
    cats.forEach(([name, description, icon], sort) => insert('repair_categories', { name, description, icon, sort }));
    const catId = n => get('SELECT id FROM repair_categories WHERE name=?', n).id;
    const brands = { Samsung: ['Galaxy A Series', 'Galaxy M Series', 'Galaxy S Series'], Apple: ['iPhone 13', 'iPhone 14', 'iPhone 15'], Xiaomi: ['Redmi Note Series'], OnePlus: ['Nord Series'], Vivo: ['V Series'], Oppo: ['Reno Series'], Realme: ['Number Series'] };
    for (const [b, models] of Object.entries(brands)) {
      const brand_id = insert('brands', { name: b });
      for (const m of models) {
        const model_id = insert('models', { brand_id, name: m });
        const k = b === 'Apple' ? 2.4 : m.includes('S Series') ? 2 : 1;
        for (const [c, lo, hi] of [['Display Replacement', 1500, 2500], ['Battery Replacement', 700, 1200], ['Charging Port Repair', 400, 800]])
          insert('repair_prices', { model_id, category_id: catId(c), price_min: Math.round(lo * k / 100) * 100, price_max: Math.round(hi * k / 100) * 100 });
      }
    }
    ['10:00 AM - 12:00 PM', '12:00 PM - 2:00 PM', '2:00 PM - 4:00 PM', '4:00 PM - 7:00 PM'].forEach((label, sort) => insert('slots', { label, sort }));
    const catNames = ['Mobile Covers', 'Back Covers', 'Tempered Glass', 'Screen Protectors', 'Chargers & Adapters', 'Data Cables', 'Earphones', 'TWS Earbuds', 'Bluetooth Speakers', 'Headphones', 'Power Banks', 'Mobile Holders', 'Other Mobile Accessories'];
    catNames.forEach((name, sort) => insert('categories', { name, sort }));
    const items = [
      [0, 'Leather Flip Cover', 599, 399, 25], [1, 'Matte Armour Back Cover', 499, 299, 40], [2, '9H Tempered Glass (Pack of 2)', 399, 199, 80], [3, 'Privacy Screen Protector', 449, 299, 30],
      [4, '33W Fast Charger', 999, 699, 22], [5, 'Braided USB-C Cable 1.5m', 399, 249, 60], [6, 'Wired Bass Earphones', 599, 349, 35], [7, 'TWS Earbuds with Case', 2499, 1499, 15],
      [8, 'Pocket Bluetooth Speaker', 1999, 1299, 12], [9, 'Over-Ear Wireless Headphones', 3499, 2299, 8], [10, '10000mAh Power Bank', 1799, 1199, 18], [11, 'Car Dashboard Phone Holder', 699, 449, 20], [12, 'Cleaning Kit for Phones', 299, 199, 0],
    ];
    for (const [i, name, price, sale_price, stock] of items) {
      const category_id = get('SELECT id FROM categories WHERE name=?', catNames[i]).id;
      const id = insert('products', { category_id, name, brand: 'Sample Brand', price, sale_price, stock, description: `Demonstration product. Edit or delete it from Admin > Products and add your own photos, details and prices.` });
      for (let v = 0; v < 3; v++) {
        const file = `sample-${id}-${v}.svg`;
        writeFileSync(path.join(PUBLIC_UPLOADS, file), productArt(i, v));
        insert('product_images', { product_id: id, file });
      }
    }
  });
}
