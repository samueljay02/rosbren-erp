import { useMemo, useState } from 'react';
import { ShoppingBag } from 'lucide-react';
import { api } from '../lib/api';
import { useData, useLookups, useAction } from '../lib/hooks';
import { Modal, Btn, Input, Select, Badge, Spinner, Field, cx } from './ui';
import { money, fmt, num } from '../lib/format';

// Manually order stock: pick items (low-stock ones are pre-listed), set quantities, create purchase orders.
// preset: { [item_id]: qty } — e.g. the components a production order is short of.
export default function OrderStock({ onClose, preset = null, title = 'Order stock' }) {
  const L = useLookups();
  const { data } = useData(() => api.rpc('get_replenishment'));
  const [run, busy] = useAction();
  const [show, setShow] = useState(preset ? 'preset' : 'low');
  const [qty, setQty] = useState(() => ({ ...(preset || {}) }));
  const [pick, setPick] = useState(() => new Set(Object.keys(preset || {}).map(Number)));
  const [send, setSend] = useState(true);
  const [loc, setLoc] = useState(L.locations.find((l) => l.code === 'STORE')?.id || L.locations[0]?.id);
  const [q, setQ] = useState('');

  const all = useMemo(() => (data?.items || []).filter((i) => i.item_type === 'purchased'), [data]);
  const rows = useMemo(() => {
    let r = show === 'preset' ? all.filter((i) => preset && preset[i.id] != null) : show === 'low' ? all.filter((i) => num(i.position) <= num(i.reorder_point)) : all;
    if (q) r = r.filter((i) => (i.name + ' ' + i.sku).toLowerCase().includes(q.toLowerCase()));
    return r;
  }, [all, show, q, preset]);
  const qtyOf = (i) => (qty[i.id] != null ? qty[i.id] : num(i.suggested_qty) || '');
  const chosen = all.filter((i) => pick.has(i.id) && num(qtyOf(i)) > 0);
  const total = chosen.reduce((a, i) => a + num(qtyOf(i)) * num(i.avg_cost), 0);
  const noSupplier = chosen.filter((i) => !i.preferred_supplier_id);
  const toggle = (id) => setPick((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const submit = async () => {
    const r = await run(() => api.rpc('create_pos_from_suggestions', { p: { source: 'Manual', send, location_id: Number(loc),
      lines: chosen.filter((i) => i.preferred_supplier_id).map((i) => ({ item_id: i.id, qty: num(qtyOf(i)) })) } }),
      (r) => `${r.map((p) => p.po_number).join(', ')} ${send ? 'sent to supplier' : 'saved as draft'} — open until the goods arrive`);
    if (r) onClose();
  };

  return (
    <Modal open onClose={onClose} title={title} wide="xl" footer={<>
      <label className="mr-auto flex items-center gap-2 text-sm"><input type="checkbox" checked={send} onChange={(e) => setSend(e.target.checked)} /> Send to supplier now (otherwise save as draft)</label>
      <Btn variant="secondary" onClick={onClose}>Cancel</Btn>
      <Btn icon={ShoppingBag} busy={busy} disabled={!chosen.length || chosen.length === noSupplier.length} onClick={submit}>Create purchase order{chosen.length > 1 ? 's' : ''} · {money(total)}</Btn>
    </>}>
      {!data ? <Spinner /> : <>
        <div className="mb-3 grid gap-3 sm:grid-cols-4">
          <Field label="Show"><Select value={show} onChange={(e) => setShow(e.target.value)} options={[...(preset ? [{ value: 'preset', label: 'Components this order needs' }] : []), { value: 'low', label: 'Low stock (at/below reorder point)' }, { value: 'all', label: 'All purchased items' }]} /></Field>
          <Field label="Search"><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Item name or SKU…" /></Field>
          <Field label="Deliver to"><Select value={loc} onChange={(e) => setLoc(e.target.value)} options={L.locations.map((l) => ({ value: l.id, label: l.name }))} /></Field>
          <div className="self-end text-sm text-slate-600">{chosen.length} item(s) selected · one PO per supplier</div>
        </div>
        <div className="max-h-[55vh] overflow-auto rounded-lg ring-1 ring-slate-200">
          <table className="min-w-full text-sm">
            <thead className="sticky top-0 bg-slate-50 text-left text-xs font-bold uppercase text-slate-500"><tr>
              <th className="px-3 py-2"><input type="checkbox" aria-label="Select all" checked={rows.length > 0 && rows.every((r) => pick.has(r.id))} onChange={(e) => setPick((s) => { const n = new Set(s); rows.forEach((r) => (e.target.checked ? n.add(r.id) : n.delete(r.id))); return n; })} /></th>
              <th className="px-3 py-2">Item</th><th className="px-3 py-2">Supplier</th><th className="px-3 py-2 text-right">Position</th><th className="px-3 py-2 text-right">Reorder pt</th>
              <th className="px-3 py-2 text-right">Suggested</th><th className="px-3 py-2">Order qty</th><th className="px-3 py-2 text-right">Value</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((i) => (
                <tr key={i.id} className={cx(pick.has(i.id) && 'bg-brand-50/50')}>
                  <td className="px-3 py-2"><input type="checkbox" aria-label={`Select ${i.name}`} checked={pick.has(i.id)} onChange={() => toggle(i.id)} /></td>
                  <td className="px-3 py-2"><b>{i.name}</b><div className="text-xs text-slate-500">{i.sku} · {i.lead_time_days} d lead</div></td>
                  <td className="px-3 py-2">{i.supplier_name || <Badge color="red">no supplier</Badge>}</td>
                  <td className={cx('px-3 py-2 text-right tabular-nums', num(i.position) <= num(i.reorder_point) && 'font-bold text-red-700')}>{fmt(i.position)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{fmt(i.reorder_point)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{i.suggested_qty ? fmt(i.suggested_qty) : '—'}</td>
                  <td className="px-3 py-2"><Input type="number" min="0" className="w-24" value={qtyOf(i)} onChange={(e) => { setQty({ ...qty, [i.id]: e.target.value }); if (num(e.target.value) > 0) setPick((s) => new Set(s).add(i.id)); }} /></td>
                  <td className="px-3 py-2 text-right tabular-nums">{money(num(qtyOf(i)) * num(i.avg_cost))}</td>
                </tr>))}
              {!rows.length && <tr><td colSpan={8} className="px-3 py-6 text-center text-slate-500">Nothing to show — try "All purchased items".</td></tr>}
            </tbody>
          </table>
        </div>
        {noSupplier.length > 0 && <p className="mt-2 text-sm text-red-700">{noSupplier.map((i) => i.name).join(', ')} {noSupplier.length === 1 ? 'has' : 'have'} no preferred supplier and will be skipped — set one in Items &amp; Pricing.</p>}
      </>}
    </Modal>
  );
}
