import { useNavigate } from 'react-router-dom';
import { BellRing, ShoppingBag, X } from 'lucide-react';
import { api } from '../lib/api';
import { useData, useAction } from '../lib/hooks';
import { Card, Btn, Badge } from './ui';
import { fmt, dt, num } from '../lib/format';

// Dashboard card: items someone ordered that we don't have enough of. One click creates the POs / production orders.
export default function ReorderSignals() {
  const nav = useNavigate();
  const { data } = useData(() => api.rpc('get_reorder_signals', { p_status: 'open' }));
  const [run, busy] = useAction();
  if (!data?.length) return null;
  const toOrder = data.filter((s) => num(s.still_to_order) > 0);
  const byItem = Object.values(toOrder.reduce((m, s) => { m[s.item_id] ||= { item_id: s.item_id, qty: num(s.still_to_order) }; return m; }, {}));
  const createAll = async () => {
    const r = await run(() => api.rpc('create_orders_from_suggestions', { p: { source: 'Reorder signal', lines: byItem } }),
      (r) => `Created ${r.purchase_orders?.length || 0} draft PO(s) and ${r.production_orders?.length || 0} production order(s)`);
    if (r) nav('/purchasing');
  };
  return (
    <Card className="mb-4 ring-2 ring-amber-300" title={<span className="flex items-center gap-2 text-amber-900"><BellRing size={16} />Reorder signals — ordered but not in stock ({data.length})</span>}
      actions={byItem.length > 0 && <Btn size="sm" icon={ShoppingBag} busy={busy} onClick={createAll}>Create orders for {byItem.length} item{byItem.length === 1 ? '' : 's'}</Btn>}>
      <ul className="divide-y divide-slate-100 text-sm">
        {data.slice(0, 8).map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div>
              <b>{s.name}</b> <span className="text-xs text-slate-500">{s.sku}</span>
              <div className="text-xs text-slate-600">{s.so_number} · {s.customer} ordered {fmt(s.qty_ordered)} · short by <b>{fmt(s.short_qty)}</b> · {dt(s.created_at)}</div>
            </div>
            <div className="flex items-center gap-2">
              {num(s.still_to_order) > 0
                ? <Badge color="amber">order {fmt(s.still_to_order)}{s.item_type === 'kit' ? ' (build)' : s.lead_time_days ? ` · ${s.lead_time_days} d lead` : ''}</Badge>
                : <Badge color="green">covered by open orders</Badge>}
              <button title="Dismiss" aria-label="Dismiss signal" onClick={() => run(() => api.rpc('dismiss_reorder_signal', { p_id: s.id }))} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X size={15} /></button>
            </div>
          </li>))}
      </ul>
      <p className="mt-2 text-xs text-slate-500">Raised automatically when a sales or online order asks for more than is in stock. Creating a purchase or production order for the item closes the signal.</p>
    </Card>
  );
}
