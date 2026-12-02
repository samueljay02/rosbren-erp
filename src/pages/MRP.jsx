import { useMemo, useState } from 'react';
import { ShoppingBag, Factory, AlertTriangle, ChevronDown, ChevronRight, Timer } from 'lucide-react';
import { api } from '../lib/api';
import { useData, useLookups, useAction } from '../lib/hooks';
import { runMRP, parentLeadTimes } from '../lib/mrp';
import ProductStructure from '../components/ProductStructure';
import ResultPanel from '../components/ResultPanel';
import { Page, Card, Btn, Spinner, Badge, Stat, Table, cx } from '../components/ui';
import { money, fmt, d, dShort } from '../lib/format';

export default function MRP() {
  const L = useLookups();
  const [netParents, setNetParents] = useState(true);
  const [expanded, setExpanded] = useState({});
  const [run, busy] = useAction();
  const [result, setResult] = useState(null);
  const { data: input } = useData(() => api.rpc('get_mrp_inputs'));
  const plan = useMemo(() => (input ? runMRP(input, { netParents, weeks: 4 }) : null), [input, netParents]);
  const usedIn = useMemo(() => {
    const m = {}; (input?.bom || []).forEach((b) => { (m[b.component] ||= []).push(input.items.find((i) => i.id === b.parent)?.name.replace(/\s*\(.*\)$/, '')); }); return m;
  }, [input]);
  const leadTimes = useMemo(() => (input && plan ? parentLeadTimes(input, plan) : []), [input, plan]);
  if (!plan || !L.ready) return <Spinner />;
  const buys = plan.suggestions.filter((s) => s.action === 'Buy');
  const makes = plan.suggestions.filter((s) => s.action === 'Make');
  const late = plan.suggestions.filter((s) => s.late).length;
  const createOrders = async (list) => {
    const r = await run(() => api.rpc('create_orders_from_suggestions', { p: { source: 'MRP', lines: list.map((b) => ({ item_id: b.item_id, qty: b.qty })) } }));
    if (r) setResult({ kind: 'orders', ...r });
  };
  const toggle = (id) => setExpanded((e) => ({ ...e, [id]: !e[id] }));
  return (
    <Page title="MRP Planner" subtitle="Time-phased material requirements for the next 4 weeks, driven by confirmed sales orders and the bills of material."
      concept={<>
        <ol className="list-decimal space-y-1 pl-5">
          <li><b>Gross requirements</b> — kit quantities on open (<i>Order Placed</i>) sales orders, bucketed by the week they’re needed. Past-due orders land in week 1.</li>
          <li><b>Net the parent</b> — subtract kits already on hand and open production orders (toggle below). Remaining kits become <b>planned production orders</b>, released 1 day before need (assembly lead time).</li>
          <li><b>Explode through the BOM</b> — each planned kit × qty-per gives the component’s <b>dependent demand</b> on the kit’s release date.</li>
          <li><b>Net the component</b> — subtract on-hand stock and <b>scheduled receipts</b> (open purchase orders by expected date). What’s left is the <b>net requirement</b> → a planned purchase (lot-for-lot).</li>
          <li><b>Lead-time offset</b> — order-by date = need date − the supplier’s lead time. A past order-by date means <b>expedite</b>.</li>
        </ol>
        <p>Change anything upstream — place a sales order, receive a PO, finish a production order — and this plan recalculates instantly.</p></>}
      actions={<label className="flex cursor-pointer items-center gap-2 rounded-lg bg-white px-3 py-2 text-sm font-bold ring-1 ring-slate-300">
        <input type="checkbox" checked={netParents} onChange={(e) => setNetParents(e.target.checked)} />Net parent kits on hand first</label>}>
      <ProductStructure />
      {result && <ResultPanel result={result} onClose={() => setResult(null)} />}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Open order demand lines" value={input.demand.length} sub={`${new Set(input.demand.map((x) => x.so_number)).size} sales orders`} />
        <Stat label="Planned kit builds" value={makes.length} sub={`${fmt(makes.reduce((a, b) => a + b.qty, 0))} kits`} tone="brand" />
        <Stat label="Planned purchases" value={buys.length} sub={money(buys.reduce((a, b) => a + b.est_cost, 0))} tone="brand" />
        <Stat label="Already late (expedite)" value={late} tone={late ? 'bad' : 'good'} sub="order-by date has passed" />
      </div>

      <ParentLeadTimes rows={leadTimes} weeks={plan.weeks} />

      <Card title="Suggested orders" className="mb-4" pad={false} actions={<>
        <Btn size="sm" variant="secondary" icon={Factory} disabled={!makes.length} busy={busy} onClick={() => createOrders(makes)}>Create production orders ({makes.length})</Btn>
        <Btn size="sm" icon={ShoppingBag} disabled={!buys.length} busy={busy} onClick={() => createOrders(buys)}>Create draft POs ({buys.length})</Btn></>}>
        <Table rows={plan.suggestions.map((s, i) => ({ ...s, id: i }))} search={false} csv="mrp-suggestions.csv" initialSort={{ key: 'order_by', dir: 'asc' }} columns={[
          { key: 'action', label: 'Action', render: (r) => <Badge color={r.action === 'Make' ? 'brand' : 'blue'}>{r.action}</Badge> },
          { key: 'name', label: 'Item', render: (r) => <b>{r.name}</b> },
          { key: 'qty', label: 'Suggested qty', align: 'right', render: (r) => <b>{fmt(r.qty)}</b> },
          { key: 'need_date', label: 'Needed by', render: (r) => d(r.need_date) },
          { key: 'lead_time_days', label: 'Lead time', align: 'right', render: (r) => `${r.lead_time_days} d` },
          { key: 'order_by', label: 'Order by', render: (r) => <span className={r.late ? 'font-bold text-red-700' : ''}>{d(r.order_by)}{r.late && ' · LATE'}</span> },
          { key: 'supplier_name', label: 'Source', render: (r) => r.supplier_name || 'In-house assembly' },
          { key: 'est_cost', label: 'Est. cost', align: 'right', render: (r) => money(r.est_cost) },
        ]} />
      </Card>

      <Card title="Time-phased MRP records" pad={false}>
        {/* the table scrolls inside its own box so the week headers stay pinned at the top while you scroll down */}
        <div className="max-h-[78vh] overflow-auto">
          <table className="min-w-full text-sm">
            <thead className="sticky top-0 z-10 bg-slate-50 text-xs font-bold uppercase text-slate-600 shadow-[0_1px_0_0_#e2e8f0]"><tr>
              <th className="px-3 py-2 text-left">Item</th><th className="px-3 py-2 text-left">Row</th>
              {plan.weeks.map((w, i) => <th key={w} className="px-3 py-2 text-right">Wk {i + 1}<div className="font-normal normal-case text-slate-500">{dShort(w)}</div></th>)}
            </tr></thead>
            <tbody>
              {plan.rows.map((r) => {
                const rowsDef = [['Gross requirements', r.gross], ['Scheduled receipts', r.scheduled], ['Projected on hand', r.projected], ['Net requirements', r.net], ['Planned order receipt', r.planned_receipt], ['Planned order release', r.planned_release]];
                const open = expanded[r.id] ?? r.planned.length > 0;
                return [
                  <tr key={r.id} className={cx('cursor-pointer border-t-2 border-slate-200', r.level === 0 ? 'bg-brand-50/60' : 'bg-white')} onClick={() => toggle(r.id)}>
                    <td className="px-3 py-2" colSpan={2}><span className="flex items-center gap-1.5 font-bold">{open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      {r.level === 1 && <span className="text-slate-400">└</span>}{r.name}
                      <Badge color={r.level === 0 ? 'brand' : 'gray'}>{r.level === 0 ? 'PARENT · level 0' : 'CHILD · level 1'}</Badge>
                      {r.past_due && <Badge color="red"><AlertTriangle size={11} />past-due demand</Badge>}</span>
                      <span className="ml-6 text-xs text-slate-500">On hand {fmt(r.on_hand)} · lead time {r.lead_time_days} d{r.supplier_name ? ` · ${r.supplier_name}` : ''}{r.level === 1 && usedIn[r.id] ? ` · child of: ${usedIn[r.id].join(', ')}` : ''}</span></td>
                    {r.planned_release.map((v, i) => <td key={i} className="px-3 py-2 text-right text-xs">{v > 0 && <Badge color={r.level === 0 ? 'brand' : 'blue'}>release {fmt(v)}</Badge>}</td>)}
                  </tr>,
                  ...(open ? rowsDef.map(([label, vals]) => (
                    <tr key={r.id + label} className="text-slate-700">
                      <td /><td className={cx('px-3 py-1 text-xs', label.startsWith('Planned order release') && 'font-bold text-brand-700', label.startsWith('Net') && 'font-bold')}>{label}</td>
                      {vals.map((v, i) => <td key={i} className={cx('px-3 py-1 text-right tabular-nums', v === 0 && 'text-slate-300', label.startsWith('Net') && v > 0 && 'font-bold text-red-700', label.startsWith('Planned order release') && v > 0 && 'font-black text-brand-700')}>{fmt(v)}</td>)}
                    </tr>)) : []),
                  ...(open && r.sources.length ? [<tr key={r.id + 'src'}><td /><td colSpan={5} className="px-3 pb-2 text-[11px] text-slate-500">Demand from: {r.sources.map((s) => `${dShort(s.date)} ${fmt(s.qty)} (${s.source})`).join(' · ')}</td></tr>] : []),
                ];
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </Page>
  );
}

// Total lead time per parent + simple weekly view (demand, planned builds, projected balance) for the next 4 weeks
function ParentLeadTimes({ rows, weeks }) {
  const [open, setOpen] = useState(null);
  return (
    <Card className="mb-4" pad={false} title={<span className="flex items-center gap-2"><Timer size={16} />Parent items — total lead time & next 4 weeks</span>}>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs font-bold uppercase text-slate-500">
            <tr>
              <th className="px-3 py-2">Parent item</th>
              <th className="px-3 py-2 text-right">On hand</th>
              <th className="px-3 py-2 text-right">Assembly</th>
              <th className="px-3 py-2">Slowest component</th>
              <th className="px-3 py-2 text-right">Total lead time</th>
              {weeks.map((w, i) => <th key={w} className="px-3 py-2 text-center">Wk {i + 1}<div className="font-normal normal-case text-slate-500">{dShort(w)}</div></th>)}
              <th className="px-3 py-2">Start by</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((r) => [
              <tr key={r.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(open === r.id ? null : r.id)}>
                <td className="px-3 py-2"><span className="flex items-center gap-1">{open === r.id ? <ChevronDown size={14} /> : <ChevronRight size={14} />}<b>{r.name}</b></span><div className="pl-5 text-xs text-slate-500">{r.sku}</div></td>
                <td className="px-3 py-2 text-right tabular-nums">{fmt(r.on_hand)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.own_lt} d</td>
                <td className="px-3 py-2">{r.critical ? <>{r.critical.name}<div className="text-xs text-slate-500">{r.critical.lt} d{r.critical.supplier ? ` · ${r.critical.supplier}` : ''}</div></> : '—'}</td>
                <td className="px-3 py-2 text-right"><span className="rounded-md bg-brand-50 px-2 py-1 font-black tabular-nums text-brand-800 ring-1 ring-brand-200">{r.total_lt} days</span><div className="mt-1 text-[11px] text-slate-500">{r.own_lt} + {r.critical?.lt || 0}</div></td>
                {r.demand.map((q, i) => (
                  <td key={i} className={cx('px-3 py-2 text-center tabular-nums', q > 0 && 'bg-amber-50/60')}>
                    <div className={q > 0 ? 'font-bold text-slate-900' : 'text-slate-300'}>{q > 0 ? fmt(q) : '—'}</div>
                    {r.builds[i] > 0 && <div className="text-[11px] font-semibold text-brand-700">+{fmt(r.builds[i])} build</div>}
                    <div className="text-[11px] text-slate-500">bal {fmt(r.balance[i])}</div>
                  </td>))}
                <td className="px-3 py-2">{r.start_by ? <span className={r.late ? 'font-bold text-red-700' : 'font-semibold'}>{d(r.start_by)}{r.late && <div className="text-[11px]">LATE — expedite</div>}</span> : <span className="text-slate-400">no demand</span>}</td>
              </tr>,
              open === r.id && <tr key={r.id + 'x'} className="bg-slate-50/60"><td colSpan={6 + weeks.length} className="px-8 py-2 text-xs text-slate-600">
                <b>Components:</b> {r.components.map((c) => `${c.name} ×${fmt(c.qty_per)} (${c.lt} d)`).join(' · ')}
                {r.first_need && <> — first needed {d(r.first_need)}; order the slowest component by <b>{d(r.start_by)}</b> so the {r.total_lt}-day chain finishes in time.</>}
              </td></tr>,
            ])}
          </tbody>
        </table>
      </div>
      <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-500">Each week shows <b>demand</b> from open sales orders, <b>+build</b> planned production, and the projected <b>balance</b> after that week. Total lead time = assembly time + the slowest component's lead time (the critical path). Start by = first need date − total lead time.</p>
    </Card>
  );
}
