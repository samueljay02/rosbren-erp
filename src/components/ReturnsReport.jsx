import { useNavigate } from 'react-router-dom';
import { Undo2, ArrowRight } from 'lucide-react';
import { api } from '../lib/api';
import { useData } from '../lib/hooks';
import { Card, Stat, Spinner, Table, Badge, StatusBadge } from './ui';
import { Bars, RankBars, SERIES } from './charts';
import { money, fmt, num, pct, d, dt } from '../lib/format';

const useReturns = (from, to) => useData(() => api.rpc('get_returns_report', { p_from: from, p_to: to }), [from, to]);
const reasonRows = (r) => r.by_reason.map((x) => ({ ...x, units: num(x.units) }));

// Full report — Management Reports → Returns & exchanges
export function ReturnsReport({ range }) {
  const { data: r } = useReturns(range[0], range[1]);
  if (!r) return <Spinner />;
  const t = r.totals;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-6">
        <Stat label="Returns & exchanges" value={fmt(t.returns)} sub={`${fmt(t.refunds)} refunds · ${fmt(t.exchanges)} exchanges`} tone="brand" />
        <Stat label="Units returned" value={fmt(t.units)} sub={`${fmt(t.restocked)} restocked · ${fmt(t.quarantined)} to quarantine`} />
        <Stat label="Value returned" value={money(t.value)} sub={`of ${money(t.sales_value)} sold`} />
        <Stat label="Return rate" value={pct(t.return_rate_pct, 2)} sub="returned value ÷ sales" tone={num(t.return_rate_pct) > 2 ? 'warn' : 'good'} />
        <Stat label="Cash refunded" value={money(t.refunded)} />
        <Stat label="Quality-related units" value={fmt(t.quality)} sub={`${fmt(t.in_quarantine_now)} units in quarantine now`} tone={num(t.quality) ? 'warn' : 'default'} />
      </div>
      <Card title="Returns by day">
        <Bars data={r.daily.map((x) => ({ ...x, value: num(x.value) }))} x="date" xFmt={(v) => d(v).slice(0, 6)} series={[{ key: 'value', label: 'Value returned', color: SERIES[1] }]} />
      </Card>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Why customers return (units)">
          {r.by_reason.length ? <RankBars data={reasonRows(r)} value="units" money={false} color={SERIES[1]} highlight={(x) => (x.quality ? SERIES[1] : '#9a9893')} />
            : <p className="text-sm text-slate-500">No returns in this period.</p>}
          <p className="mt-2 text-xs text-slate-500">Orange = quality reason (defective, expired, packaging, reaction): those units went to Damaged / Quarantine — a signal to check the supplier or storage. Grey = customer reason.</p>
        </Card>
        <Card title="Most-returned items" pad={false}>
          <Table rows={r.by_item.map((x, i) => ({ ...x, id: i }))} search={false} csv="returned-items.csv" columns={[
            { key: 'name', label: 'Item', render: (x) => <b>{x.name}</b> }, { key: 'units', label: 'Units returned', align: 'right', render: (x) => fmt(x.units) },
            { key: 'sold', label: 'Units sold', align: 'right', render: (x) => fmt(x.sold) },
            { key: 'rate_pct', label: 'Return rate', align: 'right', render: (x) => <Badge color={num(x.rate_pct) > 5 ? 'red' : num(x.rate_pct) > 2 ? 'amber' : 'gray'}>{x.rate_pct === null ? '—' : pct(x.rate_pct, 1)}</Badge> },
            { key: 'value', label: 'Value', align: 'right', render: (x) => money(x.value) }]} />
        </Card>
      </div>
      <Card title="Return log" pad={false}>
        <Table rows={r.recent} csv="returns-log.csv" initialSort={{ key: 'return_date', dir: 'desc' }} columns={[
          { key: 'return_number', label: 'Return #', render: (x) => <b className="font-mono text-xs">{x.return_number}</b> },
          { key: 'return_date', label: 'Date', render: (x) => dt(x.return_date) },
          { key: 'return_type', label: 'Type', render: (x) => <StatusBadge status={x.return_type} /> },
          { key: 'sale_number', label: 'Original sale', render: (x) => <span className="font-mono text-xs">{x.sale_number}</span> },
          { key: 'customer', label: 'Customer' }, { key: 'items', label: 'Items returned' }, { key: 'reason', label: 'Reason' },
          { key: 'location', label: 'Location' },
          { key: 'net_amount', label: 'Refund / (paid)', align: 'right', render: (x) => money(-num(x.net_amount)) },
          { key: 'user_name', label: 'Processed by' }]} />
      </Card>
    </div>
  );
}

// Compact card for the Dashboard — last 30 days
export function ReturnsCard({ from, to }) {
  const nav = useNavigate();
  const { data: r } = useReturns(from, to);
  return (
    <Card title={<span className="flex items-center gap-2"><Undo2 size={16} />Returns & exchanges — last 30 days</span>}
      actions={<button onClick={() => nav('/reports?tab=returns')} className="flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">Full report <ArrowRight size={14} /></button>}>
      {!r ? <Spinner /> : <div className="grid gap-4 lg:grid-cols-3">
        <div className="grid grid-cols-2 gap-3 self-start">
          <Mini label="Returns" value={fmt(r.totals.returns)} sub={`${fmt(r.totals.refunds)} refund · ${fmt(r.totals.exchanges)} exch.`} />
          <Mini label="Return rate" value={pct(r.totals.return_rate_pct, 2)} sub="of sales value" />
          <Mini label="Value returned" value={money(r.totals.value)} sub={`${fmt(r.totals.units)} units`} />
          <Mini label="To quarantine" value={fmt(r.totals.quarantined)} sub={`${fmt(r.totals.in_quarantine_now)} units held now`} />
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Top reasons (units)</p>
          {r.by_reason.length ? <RankBars data={reasonRows(r).slice(0, 5)} value="units" money={false} color={SERIES[1]} highlight={(x) => (x.quality ? SERIES[1] : '#9a9893')} />
            : <p className="text-sm text-slate-500">No returns in the last 30 days.</p>}
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Latest returns</p>
          <ul className="divide-y divide-slate-100 text-sm">
            {r.recent.slice(0, 5).map((x) => (
              <li key={x.id} className="py-1.5">
                <div className="flex justify-between gap-2"><span><b className="font-mono text-xs">{x.return_number}</b> <StatusBadge status={x.return_type} /></span><span className="text-xs text-slate-400">{dt(x.return_date)}</span></div>
                <div className="truncate text-xs text-slate-600">{x.items || '—'} · {x.reason || 'no reason'}</div>
              </li>))}
            {!r.recent.length && <li className="py-2 text-slate-500">None yet.</li>}
          </ul>
        </div>
      </div>}
    </Card>
  );
}

function Mini({ label, value, sub }) {
  return (
    <div className="rounded-lg border border-slate-100 bg-slate-50/60 p-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="text-lg font-semibold tabular-nums text-slate-900">{value}</div>
      <div className="text-[11px] text-slate-500">{sub}</div>
    </div>
  );
}
