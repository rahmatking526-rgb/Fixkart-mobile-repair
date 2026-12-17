// Fallback data used when the API is unreachable or returns an error (e.g. 404 on static hosting),
// so the storefront still renders instead of showing a crash screen. Mirrors server/db.js DEFAULTS.

const POLICY_NOTE = 'Please contact us for the latest version of this policy.';

export const DEFAULT_SITE = {
  business: {
    name: 'FixKart', logo: '', tagline: 'Mobile Repair & Accessories',
    address: 'Shop address', phone: '', whatsapp: '', email: '',
    mapQuery: 'India', hours: 'Mon - Sat: 10:00 AM - 8:00 PM\nSunday: 11:00 AM - 5:00 PM',
    instagram: '', facebook: '', youtube: '',
    about: 'We repair smartphones and sell mobile accessories. Book a repair online and we collect your phone from your doorstep, fix it and bring it back.',
  },
  repairCharges: { pickup: 99, delivery: 99, combined: 149, freePickupAbove: 2000, freeDelivery: false, freeDeliveryAbove: 3000, minBooking: 299, onlyServiceAreas: false },
  shopCharges: { deliveryFee: 49, freeAbove: 499, codEnabled: true },
  faqs: [
    { q: 'How does doorstep repair work?', a: 'Book online, our executive collects your phone, we inspect and repair it, then deliver it back to you.' },
    { q: 'Is the price shown online final?', a: 'No. Online prices are estimates. The final charge is confirmed after physical inspection, and you can approve or decline it.' },
    { q: 'Should I back up my data?', a: 'Yes. Please back up your phone before pickup whenever it is possible to do so.' },
    { q: 'How can I track my repair?', a: 'Open Track Repair and enter your Booking ID and registered mobile number.' },
  ],
  pages: { privacy: POLICY_NOTE, terms: POLICY_NOTE, refund: POLICY_NOTE, shipping: POLICY_NOTE },
  reviews: [],
  areas: [],
  user: null,
  admin: null,
};

export const DEFAULT_CART = { items: [], subtotal: 0, discount: 0, coupon: null, couponError: null, delivery: 0, total: 0, freeAbove: 0, methods: { cod: false, upi: false } };

const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const list = (v, fallback = []) => Array.isArray(v) ? v : fallback;
const merge = (base, v) => isObj(v) ? { ...base, ...v } : { ...base };

/** Fill in anything missing from /api/site so pages can read it safely. */
export function normalizeSite(s) {
  const d = DEFAULT_SITE;
  if (!isObj(s)) s = {};
  return {
    ...s,
    business: merge(d.business, s.business),
    repairCharges: merge(d.repairCharges, s.repairCharges),
    shopCharges: merge(d.shopCharges, s.shopCharges),
    pages: merge(d.pages, s.pages),
    faqs: list(s.faqs, d.faqs),
    reviews: list(s.reviews),
    areas: list(s.areas),
    user: isObj(s.user) ? s.user : null,
    admin: isObj(s.admin) ? s.admin : null,
  };
}

/** Fill in anything missing from /api/cart. */
export function normalizeCart(c) {
  if (!isObj(c)) return { ...DEFAULT_CART };
  return { ...DEFAULT_CART, ...c, items: list(c.items).filter(isObj), methods: merge(DEFAULT_CART.methods, c.methods) };
}

/** Wishlist responses are a list of products; keep only valid entries. */
export const normalizeWishlist = w => list(w).filter(p => isObj(p) && p.id != null);
