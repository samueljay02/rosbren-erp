import { useNavigate } from 'react-router-dom';
import { CheckCircle2, X, ArrowRight } from 'lucide-react';
import { money, fmt } from '../lib/format';

// Shows exactly what an action changed or created, with links to where it went.
export default function ResultPanel({ result, onClose }) {
  const nav = useNavigate();
  const Link = ({ to, children }) => (
    <button onClick={() => nav(to)} className="inline-flex items-center gap-1 font-bold text-brand-700 hover:underline">{children}<ArrowRight size={13} /></button>
  );
  let title, body;
  if (result.kind === 'rop') {
    title = `Reorder points updated on ${result.changed.length} item${result.changed.length === 1 ? '' : 's'}`;
    body = (
      <>
        {result.changed.length > 0 && (
          <ul className="grid gap-x-6 gap-y-0.5 sm:grid-cols-2">
            {result.changed.map((c) => <li key={c.item}>{c.item}: <span className="text-slate-500 line-through">{fmt(c.old)}</span> → <b>{fmt(c.new)}</b></li>)}
          </ul>)}
        {result.unchanged > 0 && <p className="mt-1 text-slate-600">{result.unchanged} item{result.unchanged === 1 ? ' was' : 's were'} already at the calculated reorder point.</p>}
        <p className="mt-1 text-slate-600">Saved to each item’s <b>Stored ROP</b> (also shown in Items &amp; Pricing and Stock &amp; Locations). Low-stock alerts now use these values.</p>
      </>);
  } else if (result.kind === 'orders') {
    const pos = result.purchase_orders || []; const wos = result.production_orders || [];
    title = `Created ${pos.length} draft purchase order${pos.length === 1 ? '' : 's'}${wos.length ? ` and ${wos.length} production order${wos.length === 1 ? '' : 's'}` : ''}`;
    body = (
      <div className="space-y-2">
        {pos.length > 0 && <div>
          <div className="font-bold text-slate-700">Purchase orders (status: Draft — review, then click “Send order”)</div>
          <ul>{pos.map((p) => <li key={p.id}><b>{p.po_number}</b> · {p.supplier} · {p.lines} line{p.lines === 1 ? '' : 's'} · {money(p.total)}</li>)}</ul>
          <Link to="/purchasing">Open Purchase Orders</Link>
        </div>}
        {wos.length > 0 && <div>
          <div className="font-bold text-slate-700">Production orders for kits made in-house (status: Planned)</div>
          <ul>{wos.map((w) => <li key={w.id}><b>{w.wo_number}</b> · build {fmt(w.qty)} × {w.item}</li>)}</ul>
          <Link to="/production">Open Production Orders</Link>
        </div>}
        {result.skipped?.length > 0 && <p className="text-amber-800">Skipped (no preferred supplier set): {result.skipped.join(', ')}</p>}
        {!pos.length && !wos.length && <p>Nothing needed ordering.</p>}
      </div>);
  } else {
    title = `Marked ${result.count} item${result.count === 1 ? '' : 's'} as reviewed today`;
    body = <p className="text-slate-600">They move off the Periodic review list until the next review period.</p>;
  }
  return (
    <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-slate-800" role="status">
      <div className="mb-2 flex items-start justify-between gap-3">
        <div className="flex items-center gap-2 text-base font-black text-emerald-800"><CheckCircle2 size={18} />{title}</div>
        <button onClick={onClose} aria-label="Dismiss" className="text-slate-500 hover:text-slate-800"><X size={16} /></button>
      </div>
      {body}
    </div>
  );
}
