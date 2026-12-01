import { useMemo, useState, useEffect } from 'react';
import { Package, ArrowDown } from 'lucide-react';
import { api } from '../lib/api';
import { useData, useLookups } from '../lib/hooks';
import { Card, Badge, Spinner, cx } from './ui';
import { money, fmt, num } from '../lib/format';

// Shared data: inventory status + BOM, with parent/child lookups
export function useBomData() {
  const { data } = useData(async () => {
    const [status, bom] = await Promise.all([api.rpc('get_inventory_status'), api.select('bom_lines', { order: 'id' })]);
    return { status, bom };
  });
  return useMemo(() => {
    if (!data) return null;
    const byId = Object.fromEntries(data.status.map((s) => [s.id, s]));
    const children = {}; const parents = {};
    for (const b of data.bom) {
      (children[b.parent_item_id] ||= []).push(b);
      (parents[b.component_item_id] ||= []).push(b);
    }
    return { ...data, byId, children, parents };
  }, [data]);
}

// Answers: What is the parent? How much of it do we have? What parts go into it? How much of each part do we have?
export default function ProductStructure({ initial, compact }) {
  const L = useLookups();
  const B = useBomData();
  const parentIds = useMemo(() => (B ? Object.keys(B.children).map(Number) : []), [B]);
  const [pid, setPid] = useState(initial || null);
  useEffect(() => { if (!pid && parentIds.length) setPid(parentIds[0]); }, [parentIds, pid]);
  if (!B || !L.ready) return <Spinner />;
  const p = B.byId[pid]; const kids = B.children[pid] || [];
  if (!p) return null;
  const rows = kids.map((b) => {
    const c = B.byId[b.component_item_id];
    return { ...c, qty_per: num(b.qty_per), supports: Math.floor(num(c?.on_hand) / num(b.qty_per)), alsoIn: (B.parents[b.component_item_id] || []).filter((x) => x.parent_item_id !== pid).map((x) => B.byId[x.parent_item_id]?.name) };
  });
  const buildable = rows.length ? Math.min(...rows.map((r) => r.supports)) : 0;
  const limiting = rows.filter((r) => r.supports === buildable).map((r) => r.name);
  const rolled = rows.reduce((a, r) => a + r.qty_per * num(r.avg_cost), 0);
  const locs = L.locations;
  return (
    <Card title="Product structure — parent item and its child components" className={compact ? '' : 'mb-4'}>
      <div className="mb-4 flex flex-wrap gap-1.5">
        {parentIds.map((id) => (
          <button key={id} onClick={() => setPid(id)} className={cx('rounded-full px-3 py-1.5 text-xs font-bold ring-1', id === pid ? 'bg-brand-600 text-white ring-brand-600' : 'bg-white text-slate-700 ring-slate-300 hover:bg-slate-50')}>
            {B.byId[id]?.name.replace(/\s*\(.*\)$/, '')}
          </button>))}
      </div>

      <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
        {/* parent */}
        <div className="rounded-xl border-2 border-brand-500 bg-brand-50/60 p-4">
          <Badge color="brand">PARENT ITEM · made in-house</Badge>
          <div className="mt-2 flex items-start gap-2 text-lg font-black text-brand-900"><Package className="mt-1 shrink-0" size={18} />{p.name}</div>
          <div className="text-xs text-slate-500">{p.sku} · {kids.length} child components · sells for {money(p.price)}</div>
          <div className="mt-3 text-xs font-bold uppercase text-slate-500">On hand now</div>
          <div className="text-3xl font-black tabular-nums text-brand-800">{fmt(p.on_hand)} <span className="text-sm font-bold text-slate-500">{p.uom}s</span></div>
          <div className="mt-1 grid grid-cols-3 gap-1 text-center text-xs">
            {locs.map((l) => <div key={l.id} className="rounded bg-white p-1.5"><div className="text-slate-500">{l.code}</div><b className="tabular-nums">{fmt(p.by_location?.[l.id])}</b></div>)}
          </div>
          <dl className="mt-3 space-y-1 text-sm">
            <Row k="Promised to open sales orders" v={fmt(p.allocated)} />
            <Row k="Available to sell" v={fmt(p.available)} />
            <Row k="In production (open work orders)" v={fmt(p.in_production)} />
            {num(p.backordered) > 0 && <Row k="Backordered" v={<b className="text-red-700">{fmt(p.backordered)}</b>} />}
            <Row k="Rolled-up cost per kit (from components)" v={money(rolled)} />
          </dl>
          <div className="mt-3 rounded-lg bg-white p-2 text-sm">
            Components on hand can build <b className="text-brand-800">{fmt(buildable)} more</b> kit{buildable === 1 ? '' : 's'}
            {rows.length > 0 && <span className="text-slate-500"> — limited by {limiting.slice(0, 2).join(', ')}</span>}.
          </div>
        </div>

        {/* children */}
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase text-slate-500"><ArrowDown size={14} />Child components — needed for ONE {p.name.replace(/\s*\(.*\)$/, '')}</div>
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-bold uppercase text-slate-600">
                <tr><th className="px-3 py-2">Child item</th><th className="px-3 py-2 text-right">Qty per kit</th><th className="px-3 py-2 text-right">On hand</th>
                  {locs.map((l) => <th key={l.id} className="px-2 py-2 text-right">{l.code}</th>)}
                  <th className="px-3 py-2 text-right">On order</th><th className="px-3 py-2 text-right">Enough for</th><th className="px-3 py-2">Lead time · supplier</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => (
                  <tr key={r.id} className={r.supports === buildable ? 'bg-amber-50/60' : ''}>
                    <td className="px-3 py-2"><b>{r.name}</b>{r.alsoIn.length > 0 && <div className="text-[11px] text-slate-500">also used in: {r.alsoIn.join(', ')}</div>}</td>
                    <td className="px-3 py-2 text-right font-black">× {fmt(r.qty_per, 2)}</td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums">{fmt(r.on_hand)}</td>
                    {locs.map((l) => <td key={l.id} className="px-2 py-2 text-right tabular-nums text-slate-600">{fmt(r.by_location?.[l.id])}</td>)}
                    <td className="px-3 py-2 text-right tabular-nums">{num(r.on_order) ? fmt(r.on_order) : '—'}</td>
                    <td className={cx('px-3 py-2 text-right tabular-nums', r.supports === buildable && 'font-bold text-amber-800')}>{fmt(r.supports)} kits</td>
                    <td className="px-3 py-2 text-xs text-slate-600">{r.lead_time_days} days · {r.supplier_name || '—'}</td>
                  </tr>))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">Selling or building one parent consumes these quantities from inventory. MRP multiplies open sales-order demand for the parent by these quantities to get each child’s <b>dependent demand</b>.</p>
        </div>
      </div>
    </Card>
  );
}
const Row = ({ k, v }) => <div className="flex justify-between gap-2"><dt className="text-slate-600">{k}</dt><dd className="tabular-nums">{v}</dd></div>;
