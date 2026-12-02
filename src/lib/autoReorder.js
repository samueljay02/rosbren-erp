import { api } from './api';
import { fmt, d } from './format';

const SHORT = /insufficient stock|not enough components/i;

// If an action failed because there wasn't enough stock, order more automatically and tell the user.
// lines: [{ item_id, qty }]. Returns true if it handled a stock shortage.
export async function autoReorder(err, { location_id, lines, source }, toast) {
  if (!SHORT.test(err?.message || '')) return false;
  let r;
  try { r = await api.rpc('auto_reorder_shortage', { p: { location_id, lines, source } }); } catch { return false; }
  for (const po of r.purchase_orders || []) {
    const items = (r.shortages || []).filter((s) => s.action === 'ordered').map((s) => `${fmt(s.order_qty)} × ${s.item}`).join(', ');
    toast(`More stock is being ordered — ${po.po_number} sent to ${po.supplier}${po.expected_date ? `, arriving ${d(po.expected_date)}` : ''} (${items}).`, 'order');
  }
  for (const s of (r.shortages || []).filter((x) => x.action === 'transfer'))
    toast(`Not enough ${s.item} at ${r.location} (${fmt(s.here)}), but ${fmt(s.elsewhere)} is in another location — transfer it in Stock & Locations, then try again.`, 'order');
  for (const s of (r.shortages || []).filter((x) => x.action === 'on_order'))
    toast(`More ${s.item} is already on order (${fmt(s.on_order)} coming) — no new order needed.`, 'order');
  for (const s of (r.shortages || []).filter((x) => x.action === 'no_supplier'))
    toast(`${s.item} is short and has no preferred supplier — set one in Items & Pricing to auto-order.`, 'order');
  return true;
}
