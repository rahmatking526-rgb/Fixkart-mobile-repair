// Repair booking, charges, estimates and tracking.
import { all, get, run, insert, tx, setting, PRIVATE_UPLOADS } from './db.js';
import { route, clean, fail, makeCode, saveImage, today } from './lib.js';
import { notify } from './notify.js';

export const STATUSES = ['Booking Confirmed', 'Pickup Scheduled', 'Device Picked Up', 'Received at Repair Center', 'Device Inspection', 'Estimate Generated', 'Customer Approval Pending', 'Repair in Progress', 'Repair Completed', 'Out for Delivery', 'Successfully Delivered'];
export const CANCELLED = 'Cancelled';

export function priceFor(brand, model, category) {
  return get(`SELECT p.price_min, p.price_max FROM repair_prices p JOIN models m ON m.id=p.model_id JOIN brands b ON b.id=m.brand_id JOIN repair_categories c ON c.id=p.category_id
    WHERE lower(b.name)=lower(?) AND lower(m.name)=lower(?) AND c.name=?`, brand || '', model || '', category || '') || null;
}

/** Single source of truth for pickup/delivery charges. Area values override the global ones. */
export function charges(pincode, repairAmount = 0) {
  const c = setting('repairCharges');
  const area = get('SELECT * FROM areas WHERE pincode=? AND active=1', pincode || '');
  if (c.onlyServiceAreas && pincode?.length === 6 && !area) return { serviceable: false };
  const combined = area ? area.combined_fee ?? (area.pickup_fee == null && area.delivery_fee == null ? c.combined : null) : c.combined;
  let pickup = area?.pickup_fee ?? c.pickup, delivery = area?.delivery_fee ?? c.delivery;
  if (combined != null && combined !== '') { pickup = Math.ceil(combined / 2); delivery = combined - pickup; }
  if (c.freePickupAbove && repairAmount >= c.freePickupAbove) pickup = 0;
  if (c.freeDelivery || (c.freeDeliveryAbove && repairAmount >= c.freeDeliveryAbove)) delivery = 0;
  return { serviceable: true, pickup, delivery, total: pickup + delivery, area: area?.name || null, minBooking: c.minBooking, freePickupAbove: c.freePickupAbove, freeDeliveryAbove: c.freeDeliveryAbove };
}

export const history = (id, status, note) => insert('booking_history', { booking_id: id, status, note });

/** What a customer may see: never internal notes or image files. */
export function publicBooking(b) {
  const amount = b.final_cost != null ? Math.max(b.final_cost, setting('repairCharges').minBooking || 0) : null;
  const { owner, user_id, id, ...safe } = b;
  return {
    ...safe, billed: amount, payable: amount != null ? amount + b.pickup_fee + b.delivery_fee : null,
    history: all('SELECT status,note,created_at FROM booking_history WHERE booking_id=? ORDER BY id', id),
    estimates: all('SELECT est_min,est_max,final_cost,note,created_at FROM estimates WHERE booking_id=? ORDER BY id DESC', id),
    reviewed: !!get('SELECT 1 FROM reviews WHERE booking_id=?', id),
  };
}

route('GET', '/api/repair/options', () => ({
  categories: all('SELECT name,description,icon FROM repair_categories WHERE active=1 ORDER BY sort,id'),
  brands: all('SELECT id,name FROM brands ORDER BY name').map(b => ({ name: b.name, models: all('SELECT name FROM models WHERE brand_id=? ORDER BY name', b.id).map(m => m.name) })),
  slots: all('SELECT label FROM slots WHERE active=1 ORDER BY sort,id').map(s => s.label),
  today: today(),
}));

route('GET', '/api/repair/quote', ({ query }) => {
  const price = priceFor(query.brand, query.model, query.category);
  return { price, charges: charges(query.pincode, price?.price_min || 0) };
});

const SPEC = {
  name: ['text', true, 80], phone: ['phone', true], whatsapp: ['phone', true], email: ['email'],
  address: ['text', true, 300], house: ['text', true, 150], area: ['text', true, 100], city: ['text', true, 60], state: ['text', true, 60], pincode: ['pincode', true],
  brand: ['text', true, 60], model: ['text', true, 80], color: ['text', false, 30], imei: ['imei'],
  category: ['text', true, 80], description: ['text', true, 2000], pickup_date: ['date', true], slot: ['text', true, 60],
};

route('POST', '/api/repair/bookings', ({ body, user, owner }) => {
  const b = clean(body, SPEC);
  if (!body.agree) fail('Please accept the doorstep pickup and home delivery service');
  if (!get('SELECT 1 FROM repair_categories WHERE name=? AND active=1', b.category)) fail('Choose a repair category');
  if (!get('SELECT 1 FROM slots WHERE label=? AND active=1', b.slot)) fail('Choose an available time slot');
  const days = (Date.parse(b.pickup_date) - Date.parse(today())) / 86400000;
  if (days < 0 || days > 30) fail('Pickup date must be within the next 30 days');
  const price = priceFor(b.brand, b.model, b.category);
  const c = charges(b.pincode, price?.price_min || 0);
  if (!c.serviceable) fail('Sorry, we do not currently pick up from this pincode');
  if (body.quoted_total !== c.total) fail('Pickup and delivery charges have changed. Please review the new total and confirm again.', 409);
  const images = Array.isArray(body.images) ? body.images : [];
  if (images.length > 4) fail('Upload up to 4 images');
  const files = images.map(i => saveImage(i, PRIVATE_UPLOADS));
  const code = tx(() => {
    const code = makeCode('RPR');
    const id = insert('bookings', { ...b, code, owner, user_id: user?.id, pickup_fee: c.pickup, delivery_fee: c.delivery, est_min: price?.price_min, est_max: price?.price_max, status: STATUSES[0] });
    files.forEach(file => insert('booking_images', { booking_id: id, file }));
    history(id, STATUSES[0]);
    return code;
  });
  notify('Repair Booking Confirmed', get('SELECT * FROM bookings WHERE code=?', code), `Your repair booking ${code} is confirmed. Pickup: ${b.pickup_date}, ${b.slot}.`);
  return { code };
}, { limit: [10, 3600], maxBody: 24e6 });

// Confirmation page: only the browser or account that made the booking can reload it.
route('GET', '/api/repair/bookings/:code', ({ params, user, owner }) => {
  const b = get('SELECT * FROM bookings WHERE code=?', params.code);
  if (!b || !(b.owner === owner || (user && b.user_id === user.id))) fail('Booking not found. Use Track Repair with your mobile number.', 404);
  return publicBooking(b);
});

function verified(body) {
  const { code, phone } = clean(body, { code: ['text', true, 20], phone: ['phone', true] });
  const b = get('SELECT * FROM bookings WHERE code=? AND phone=?', code.toUpperCase(), phone);
  if (!b) fail('No booking matches that Booking ID and mobile number', 404);
  return b;
}
route('POST', '/api/repair/track', ({ body }) => publicBooking(verified(body)), { limit: [30, 600] });

route('POST', '/api/repair/decision', ({ body }) => {
  const b = verified(body);
  if (b.approval !== 'pending') fail('There is no estimate waiting for your approval');
  const approval = body.approve ? 'approved' : 'declined';
  tx(() => {
    run('UPDATE bookings SET approval=? WHERE id=?', approval, b.id);
    history(b.id, b.status, `Customer ${approval} the estimate`);
  });
  return publicBooking(get('SELECT * FROM bookings WHERE id=?', b.id));
}, { limit: [30, 600] });

route('POST', '/api/repair/review', ({ body }) => {
  const b = verified(body);
  if (b.status !== 'Successfully Delivered') fail('You can review after your phone is delivered');
  if (get('SELECT 1 FROM reviews WHERE booking_id=?', b.id)) fail('This booking already has a review');
  const r = clean(body, { rating: ['int', true, 5], text: ['text', true, 500] });
  if (r.rating < 1) fail('Choose a rating');
  insert('reviews', { booking_id: b.id, name: b.name.split(' ')[0], ...r });
  return { ok: true };
}, { limit: [10, 600] });
