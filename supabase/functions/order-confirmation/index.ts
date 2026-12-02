// Order confirmation email — Supabase Edge Function.
// The app calls this right after a sales order is placed. It checks that the caller is the customer who
// placed the order (or staff), builds the email from the database, and sends it through Brevo
// (free: 300 emails/day). Every attempt is written to email_log.
//
// Setup (once): Supabase → Edge Functions → Secrets:
//   BREVO_API_KEY = your Brevo API key   (brevo.com → SMTP & API → API keys)
//   SENDER_EMAIL  = the sender address you verified in Brevo (e.g. your Gmail)
//   SENDER_NAME   = Rosbren Health Clinic   (optional)
// Without BREVO_API_KEY the order still goes through; the email is logged as "not_configured".
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-app-timezone',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const ugx = (n: number) => 'UGX ' + Math.round(n).toLocaleString('en-US');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const url = Deno.env.get('SUPABASE_URL')!;
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });

  // who is calling?
  const token = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data: u } = await admin.auth.getUser(token);
  if (!u?.user) return json({ error: 'Sign in required' }, 401);
  const { data: me } = await admin.from('profiles').select('role, customer_id').eq('id', u.user.id).single();

  let soId: number;
  try { soId = Number((await req.json()).so_id); } catch { return json({ error: 'so_id required' }, 400); }
  if (!soId) return json({ error: 'so_id required' }, 400);

  const { data: so } = await admin.from('sales_orders').select('id, so_number, customer_id, location_id, requested_date, order_date, channel, status').eq('id', soId).single();
  if (!so) return json({ error: 'Order not found' }, 404);
  const isStaff = ['admin', 'manager', 'pharmacist', 'storekeeper'].includes(me?.role);
  if (!isStaff && me?.customer_id !== so.customer_id) return json({ error: 'Not your order' }, 403);

  const [{ data: cust }, { data: loc }, { data: lines }, { data: settings }] = await Promise.all([
    admin.from('customers').select('name, email').eq('id', so.customer_id).single(),
    admin.from('locations').select('name').eq('id', so.location_id).single(),
    admin.from('sales_order_lines').select('qty, unit_price, discount_pct, items(name, taxable)').eq('so_id', so.id),
    admin.from('settings').select('key, value').in('key', ['company_name', 'company_phone', 'company_address', 'tax_rate']),
  ]);
  const cfg = Object.fromEntries((settings || []).map((s: { key: string; value: string }) => [s.key, s.value]));
  const company = cfg.company_name || 'Rosbren Health Clinic';
  const subject = `${company}: order ${so.so_number} confirmed`;
  const log = async (status: string, detail: string) => {
    await admin.from('email_log').insert({ so_id: so.id, so_number: so.so_number, to_email: cust?.email || null, subject, status, detail });
    await admin.from('activity_log').insert({ user_id: u.user.id, user_name: 'Email', action: status === 'sent' ? 'Order confirmation emailed' : 'Order confirmation not sent',
      details: `${so.so_number} → ${cust?.email || 'no email on file'} (${detail})`, ref_type: 'sales_order', ref_no: so.so_number, category: 'operations' });
  };

  if (!cust?.email) { await log('no_email', 'customer has no email address'); return json({ status: 'no_email' }); }
  const key = Deno.env.get('BREVO_API_KEY'), sender = Deno.env.get('SENDER_EMAIL');
  if (!key || !sender) { await log('not_configured', 'email sending not set up yet'); return json({ status: 'not_configured', to: cust.email }); }

  const tax = Number(cfg.tax_rate || 0.18);
  let total = 0;
  const rows = (lines || []).map((l: any) => {
    const net = Number(l.qty) * Number(l.unit_price) * (1 - Number(l.discount_pct || 0) / 100);
    const line = net * (l.items?.taxable ? 1 + tax : 1); total += line;
    return `<tr><td style="padding:6px 8px;border-bottom:1px solid #eee">${esc(l.items?.name)}</td><td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right">${esc(Number(l.qty))}</td><td style="padding:6px 8px;border-bottom:1px solid #eee;text-align:right">${ugx(line)}</td></tr>`;
  }).join('');
  const pickup = new Date(so.requested_date + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1f2937">
    <div style="background:#1d5c4d;color:#fff;padding:16px 20px;border-radius:8px 8px 0 0"><b style="font-size:18px">${esc(company)}</b></div>
    <div style="border:1px solid #e5e7eb;border-top:0;padding:20px;border-radius:0 0 8px 8px">
      <p>Hello ${esc(cust.name)},</p>
      <p>Thank you — we've received your order <b>${esc(so.so_number)}</b>. We'll have it ready for pickup.</p>
      <p style="background:#f3f7f5;padding:10px 12px;border-radius:6px"><b>Pickup:</b> ${esc(pickup)}<br><b>Where:</b> ${esc(loc?.name)}</p>
      <table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr style="background:#f9fafb"><th style="padding:6px 8px;text-align:left">Item</th><th style="padding:6px 8px;text-align:right">Qty</th><th style="padding:6px 8px;text-align:right">Amount</th></tr></thead>
      <tbody>${rows}</tbody><tfoot><tr><td colspan="2" style="padding:8px;text-align:right"><b>Total (pay at pickup)</b></td><td style="padding:8px;text-align:right"><b>${ugx(total)}</b></td></tr></tfoot></table>
      <p style="font-size:13px;color:#6b7280">Need to change or cancel? Sign in to your account and open <i>My orders</i>${cfg.company_phone ? `, or call us on ${esc(cfg.company_phone)}` : ''}.</p>
    </div></div>`;

  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': key, 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { email: sender, name: Deno.env.get('SENDER_NAME') || company }, to: [{ email: cust.email, name: cust.name }], subject, htmlContent: html }),
  });
  if (!res.ok) { const t = (await res.text()).slice(0, 200); await log('failed', `Brevo ${res.status}: ${t}`); return json({ status: 'failed', error: t }, 502); }
  await log('sent', 'via Brevo');
  return json({ status: 'sent', to: cust.email });
});
