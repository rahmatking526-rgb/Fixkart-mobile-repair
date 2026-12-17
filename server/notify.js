// Every notification is recorded in the database. Email (Resend) and WhatsApp (Meta Cloud API) are sent when configured.
import { insert, run, setting } from './db.js';

async function post(url, token, body) {
  const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 200)}`);
}

function deliver(row, configured, send) {
  const id = insert('notifications', { ...row, status: !row.recipient || !configured ? 'not_sent' : 'sending', error: !configured ? 'Channel not configured' : !row.recipient ? 'No address' : null });
  if (!row.recipient || !configured) return;
  send().then(() => run("UPDATE notifications SET status='sent' WHERE id=?", id))
    .catch(e => run("UPDATE notifications SET status='failed', error=? WHERE id=?", String(e.message).slice(0, 300), id));
}

/** target is a booking or order row. */
export function notify(event, target, message) {
  const env = process.env, brand = setting('business').name;
  const base = { event, ref: target.code, user_id: target.user_id, message };
  deliver({ ...base, channel: 'email', recipient: target.email }, env.EMAIL_API_KEY && env.EMAIL_FROM,
    () => post(env.EMAIL_API || 'https://api.resend.com/emails', env.EMAIL_API_KEY, { from: env.EMAIL_FROM, to: [target.email], subject: `${brand}: ${event} (${target.code})`, text: message }));
  if (env.WHATSAPP_TOKEN) // optional; business-initiated messages need a Meta-approved template with one body variable
    deliver({ ...base, channel: 'whatsapp', recipient: target.whatsapp }, env.WHATSAPP_PHONE_ID && env.WHATSAPP_TEMPLATE,
      () => post(`https://graph.facebook.com/v21.0/${env.WHATSAPP_PHONE_ID}/messages`, env.WHATSAPP_TOKEN, {
        messaging_product: 'whatsapp', to: '91' + target.whatsapp, type: 'template',
        template: { name: env.WHATSAPP_TEMPLATE, language: { code: env.WHATSAPP_LANG || 'en' }, components: [{ type: 'body', parameters: [{ type: 'text', text: message.replace(/\s+/g, ' ') }] }] },
      }));
}
