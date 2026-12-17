# Mobile Repair & Accessories Website

## Computer par chalane ke liye
1. Node.js (version 22.13 ya naya) install karein: https://nodejs.org
2. ZIP extract karke us folder mein terminal kholein.
3. `.env.example` ko copy karke `.env` banayein aur ADMIN_PASSWORD likhein.
4. `npm start` chalayein. (`npm install` ki zarurat nahi hai.)
5. Website: http://localhost:3000  |  Admin: http://localhost:3000/admin

## Live karne se pehle (Admin panel mein)
- Settings: business name, logo, phone, WhatsApp, address, map, hours, social links, About, FAQ.
- Policy pages ka sample text apne hisaab se badlein (legal check karwa lein).
- Repair Pricing aur Pickup & Delivery: apne asli rates aur pincodes.
- Products: sample products delete karke apne products aur real photos daalein.

## Internet par live karna
- Aisa Node.js hosting chahiye jisme **permanent disk** ho: VPS (Hostinger, DigitalOcean) ya Render/Railway with persistent disk.
  Vercel/Netlify jaise serverless host par ye nahi chalega.
- HTTPS zaroori hai. Live server par `.env` mein TRUST_PROXY=1 aur COOKIE_SECURE=1 rakhein.
- **Backup:** poora `data/` folder (database + photos) roz copy karein. Ye kho gaya to bookings/orders kho jayenge.

## UPI (Razorpay)
1. razorpay.com par account banayein aur KYC poori karein.
2. Key ID aur Secret `.env` mein daalein. Pehle test keys (rzp_test_...) se try karein.
3. Razorpay > Webhooks: URL `https://aapka-domain/api/payments/webhook`, events `payment.captured` aur `order.paid`,
   jo secret wahan likhein wahi RAZORPAY_WEBHOOK_SECRET mein daalein.

## Notifications
Email ke liye resend.com ki API key aur verified sender chahiye. WhatsApp optional hai.
Keys na hone par messages Admin > Notifications mein "Not sent" dikhte hain.

## Developer notes
- Stack: React 19 (bundled), Node HTTP server, SQLite (`node:sqlite`), plain CSS animations.
- `server/` API and database, `src/` frontend, `public/` built files, `test/` workflow tests (`npm test`).
- Frontend badalne ke baad: `npm install && npm run build`.
- Single server process ke liye bana hai (rate limits memory mein rehte hain).
