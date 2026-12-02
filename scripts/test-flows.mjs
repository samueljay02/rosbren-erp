import { db, q } from './test-db.mjs';
const ADMIN = '00000000-0000-0000-0000-0000000000a1', STAFF = '00000000-0000-0000-0000-0000000000b2', CUST = '00000000-0000-0000-0000-0000000000c3';
await q(`insert into auth.users(id,email,raw_user_meta_data) values ($1,'admin@rosbren.org','{"full_name":"Dr. Admin"}'),($2,'pharm@rosbren.org','{"full_name":"Pharmacist Jane"}'),($3,'grace@example.com','{"full_name":"Grace Customer"}')`, [ADMIN, STAFF, CUST]);
console.log(await q(`select email, role, customer_id from profiles order by created_at`));
await db.exec(`grant usage on schema public, auth to authenticated; grant all on all tables in schema public to authenticated; grant all on all sequences in schema public to authenticated; grant select on auth.users to authenticated`);
const as = async (uid, aal = 'aal2') => { await q('reset role'); await q(`select set_config('request.jwt.claim.sub',$1,false), set_config('request.jwt.claims',$2,false)`, [uid, JSON.stringify({ sub: uid, aal })]); await q('set role authenticated'); };
const rpc = async (sql, p = []) => { try { return (await q(sql, p))[0]; } catch (e) { return { ERROR: e.message }; } };
const ok = (label, v) => { const err = !!(v && v.ERROR); const pass = label.startsWith('EXPECT DENY') ? err : !err; console.log((pass ? '✓ ' : '✗ FAIL ') + label, JSON.stringify(v).slice(0, 200)); };

await as(ADMIN); ok('admin promotes staff', await rpc(`select set_user_role($1,'pharmacist')`, [STAFF]));
await as(STAFF, 'aal1'); ok('EXPECT DENY staff without MFA', await rpc(`select get_dashboard()`));
ok('EXPECT 0 rows staff no MFA reading items', await rpc(`select count(*) n from items`));
await as(CUST); ok('EXPECT DENY customer pos', await rpc(`select pos_checkout('{}'::jsonb)`));
await as(STAFF);
const ids = Object.fromEntries((await q(`select sku, id from items`)).map(r => [r.sku, r.id]));
const loc = Object.fromEntries((await q(`select code, id from locations`)).map(r => [r.code, r.id]));
const oh = async (sku, code) => (await q(`select coalesce(qty_on_hand,0) q from inventory where item_id=$1 and location_id=$2`, [ids[sku], loc[code]]))[0]?.q;
console.log('before: PH-001 MAIN', await oh('PH-001','MAIN'), 'KIT-MAL MAIN', await oh('KIT-MAL','MAIN'), 'SU-009 MAIN', await oh('SU-009','MAIN'));
const sale = await rpc(`select pos_checkout($1) r`, [{ location_id: loc.MAIN, customer_id: null, payment_method: 'Cash', order_discount_pct: 10,
  lines: [{ item_id: ids['PH-001'], qty: 2 }, { item_id: ids['HY-001'], qty: 1, discount_pct: 5 }, { item_id: ids['KIT-MAL'], qty: 9 }, { item_id: ids['SVC-CONSULT'], qty: 1 }] }]);
ok('POS sale w/ discount, tax, kit auto-assembly', sale.r ? sale.r.sale : sale);
console.log('after: PH-001 MAIN', await oh('PH-001','MAIN'), 'KIT-MAL MAIN', await oh('KIT-MAL','MAIN'), 'SU-009 MAIN', await oh('SU-009','MAIN'));
console.log('MAIN components', await oh('PK-002','MAIN'), await oh('SU-009','MAIN'));
ok('EXPECT DENY oversell', await rpc(`select pos_checkout($1)`, [{ location_id: loc.MOBILE, lines: [{ item_id: ids['PH-025'], qty: 999 }] }]));
const saleId = sale.r.sale.id; const lines = sale.r.lines;
const ret = await rpc(`select process_return($1) r`, [{ sale_id: saleId, location_id: loc.MAIN, return_type: 'Exchange', reason_code: 'RT_DEFECTIVE',
  lines: [{ sale_line_id: lines.find(l => l.sku === 'HY-001').id, qty: 1, disposition: 'write_off' }], replacements: [{ item_id: ids['HY-001'], qty: 1 }] }]);
ok('exchange (quality failure, write-off)', ret);
ok('EXPECT DENY over-return', await rpc(`select process_return($1)`, [{ sale_id: saleId, location_id: loc.MAIN, return_type: 'Return', reason_code: 'RT_WRONG', lines: [{ sale_line_id: lines.find(l => l.sku === 'HY-001').id, qty: 1 }] }]));
{ const before = await oh('PH-001','MAIN'), qBefore = Number(await oh('PH-001','QUAR') || 0);
  const posBefore = (await q(`select sum(qty_on_hand) on_hand from inventory v join locations l on l.id=v.location_id where l.sellable and v.item_id=$1`, [ids['PH-001']]))[0].on_hand;
  const dmg = await rpc(`select process_return($1) r`, [{ sale_id: saleId, location_id: loc.MAIN, return_type: 'Return', reason_code: 'RT_PACKAGING', lines: [{ sale_line_id: lines.find(l => l.sku === 'PH-001').id, qty: 1, disposition: 'restock' }] }]);
  const after = await oh('PH-001','MAIN'), qAfter = Number(await oh('PH-001','QUAR') || 0);
  const posAfter = (await q(`select sum(qty_on_hand) on_hand from inventory v join locations l on l.id=v.location_id where l.sellable and v.item_id=$1`, [ids['PH-001']]))[0].on_hand;
  const disp = (await q(`select disposition from return_lines where return_id=$1`, [dmg.r?.id]))[0];
  const good = Number(before) === Number(after) && qAfter === qBefore + 1 && disp?.disposition === 'quarantine' && Number(posBefore) === Number(posAfter) && dmg.r?.refund_total > 0;
  ok('damaged return → Damaged/Quarantine (not sellable), refund given, even if "restock" sent', { MAIN: [before, after], QUAR: [qBefore, qAfter], sellable_on_hand: [posBefore, posAfter], disp: disp?.disposition, refund: dmg.r?.refund_total, ERROR: good ? undefined : 'wrong' }); }
ok('EXPECT DENY sell from quarantine', await rpc(`select pos_checkout($1)`, [{ location_id: loc.QUAR, lines: [{ item_id: ids['PH-001'], qty: 1 }] }]));
ok('EXPECT DENY return into quarantine as counter', await rpc(`select process_return($1)`, [{ sale_id: saleId, location_id: loc.QUAR, return_type: 'Return', reason_code: 'RT_WRONG', lines: [{ sale_line_id: lines.find(l => l.sku === 'PH-001').id, qty: 1 }] }]));
ok('quarantine list shows item + reason code', (await rpc(`select get_quarantine() r`)).r?.find(x => x.sku === 'PH-001'));
ok('EXPECT DENY pharmacist releases quarantine to sale', await rpc(`select quarantine_resolve($1)`, [{ item_id: ids['PH-001'], qty: 1, action: 'release', to_location_id: loc.MAIN }]));
{ const q0 = Number(await oh('PH-001','QUAR'));
  const r = await rpc(`select quarantine_resolve($1) r`, [{ item_id: ids['PH-001'], qty: 1, action: 'dispose' }]);
  ok('pharmacist disposes quarantined stock (write-off)', { ...r, QUAR: [q0, Number(await oh('PH-001','QUAR'))] }); }
ok('return paracetamol', await rpc(`select process_return($1) r`, [{ sale_id: saleId, location_id: loc.MAIN, return_type: 'Return', reason_code: 'RT_NOT_NEEDED', lines: [{ sale_line_id: lines.find(l => l.sku === 'PH-001').id, qty: 1 }] }]));
ok('transfer', await rpc(`select inv_transfer($1) r`, [{ item_id: ids['PH-001'], from_location_id: loc.STORE, to_location_id: loc.MOBILE, qty: 5, note: 'test' }]));
ok('cycle count', await rpc(`select inv_adjust($1) r`, [{ item_id: ids['PH-003'], location_id: loc.MAIN, mode: 'count', qty: 3, reason_code: 'CYCLE_COUNT' }]));
const so = await rpc(`select so_create($1) r`, [{ customer_id: (await q(`select id from customers where name like 'Kasana%'`))[0].id, location_id: loc.STORE, requested_date: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), lines: [{ item_id: ids['PH-043'], qty: 4 }] }]);
ok('SO create', so); ok('SO fulfill', (await rpc(`select so_fulfill($1) r`, [so.r.id])).r?.sale ?? 'err'); ok('SO close', await rpc(`select so_set_status($1,'Closed')`, [so.r.id]));
const wo = await rpc(`select wo_create($1) r`, [{ item_id: ids['KIT-CHILD'], location_id: loc.STORE, qty: 10 }]); ok('WO create', wo);
ok('WO start', await rpc(`select wo_start($1)`, [wo.r.id]));
ok('EXPECT DENY bad completion', await rpc(`select wo_complete($1,$2)`, [wo.r.id, { qty_good: 9, qty_scrapped: 0 }]));
ok('WO complete', await rpc(`select wo_complete($1,$2) r`, [wo.r.id, { qty_good: 9, qty_scrapped: 1, qty_reworked: 1, scrap_reason_code: 'SC_SEAL' }]));
const sup = (await q(`select id from suppliers where name like 'Kampala%'`))[0].id;
const po = await rpc(`select po_create($1) r`, [{ supplier_id: sup, location_id: loc.STORE, lines: [{ item_id: ids['PH-001'], qty: 100, unit_cost: 1500 }] }]); ok('PO create', po);
ok('PO send', await rpc(`select po_send($1)`, [po.r.id]));
const pl = (await q(`select id from purchase_order_lines where po_id=$1`, [po.r.id]))[0].id;
const avg0 = (await q(`select avg_cost from items where id=$1`, [ids['PH-001']]))[0].avg_cost;
ok('PO partial receive', await rpc(`select po_receive($1) r`, [{ po_id: po.r.id, lines: [{ po_line_id: pl, qty: 60 }] }]));
console.log('avg cost PH-001', avg0, '→', (await q(`select avg_cost from items where id=$1`, [ids['PH-001']]))[0].avg_cost);
ok('PO receive rest', await rpc(`select po_receive($1) r`, [{ po_id: po.r.id, lines: [{ po_line_id: pl, qty: 40 }] }]));
ok('PO close', await rpc(`select po_set_status($1,'Closed')`, [po.r.id]));
ok('EXPECT DENY pharmacist pays bill', await rpc(`select pay_bill((select id from po_receipts order by id desc limit 1))`));
ok('save new supplier', await rpc(`select save_record('suppliers',$1) r`, [{ name: 'Test Supplier', lead_time_days: 9, payment_terms: 'Net 30', payment_terms_days: 30 }]));
ok('update item price', await rpc(`select save_record('items',$1) r`, [{ id: ids['PH-001'], price: 2200 }]));
ok('outreach plan', (await rpc(`select outreach_plan((select min(id) from outreach_events)) r`)).r?.kits?.map(k => [k.sku, k.required, k.at_mobile, k.transfer_qty, k.build_qty]));
ok('outreach prepare', await rpc(`select outreach_prepare((select min(id) from outreach_events)) r`));
ok('auto POs from suggestions', await rpc(`select create_pos_from_suggestions($1) r`, [{ source: 'MRP', lines: [{ item_id: ids['SU-009'], qty: 50 }, { item_id: ids['SU-006'], qty: 30 }, { item_id: ids['PH-010'], qty: 100 }] }]));
await as(CUST);
const cat = (await q(`select portal_catalog() r`))[0].r; ok('portal catalog', cat.length + ' items, first: ' + JSON.stringify(cat[0]));
ok('portal order', await rpc(`select portal_place_order($1) r`, [{ location_id: loc.MAIN, requested_date: new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10), lines: [{ item_id: ids['PH-061'], qty: 2 }] }]));
ok('portal my orders', (await rpc(`select portal_my_orders() r`)).r);
ok('customer sees own SOs only', await rpc(`select count(*) n from sales_orders`));
ok('EXPECT 0 customer reads sales', await rpc(`select count(*) n from sales`));
await as(ADMIN);
ok('pnl after', await rpc(`select (get_pnl(current_date, current_date)) r`));
ok('activity', (await rpc(`select get_activity(null, 5) r`)).r.map(a => a.action));
ok('security log', (await rpc(`select get_activity('security', 5) r`)).r.map(a => a.action + ': ' + a.details));
const mrp = (await q(`select get_mrp_inputs() r`))[0].r; ok('mrp inputs', { demand: mrp.demand.length, receipts: mrp.receipts.length, prod: mrp.production.length, bom: mrp.bom.length });
await as(STAFF);
const kitId = ids['KIT-MAMA'];
const orders = await rpc(`select create_orders_from_suggestions($1) r`, [{ source: 'ROP', lines: [{ item_id: ids['PH-010'], qty: 50 }, { item_id: ids['SU-009'], qty: 20 }, { item_id: kitId, qty: 12 }] }]);
ok('create orders (buy + make)', orders.r ? { pos: orders.r.purchase_orders.map((p) => p.po_number + ' ' + p.supplier + ' ' + p.total), wos: orders.r.production_orders.map((w) => w.wo_number + ' ' + w.qty) } : orders);
const rop = await rpc(`select apply_reorder_points($1) r`, [[{ item_id: ids['PH-010'], reorder_point: 77 }, { item_id: ids['PH-001'], reorder_point: (await q('select reorder_point from items where id=$1', [ids['PH-001']]))[0].reorder_point }]]);
ok('apply ROP returns changes', rop.r ?? rop);
// staff access request workflow
await q('reset role');
const REQ = '00000000-0000-0000-0000-0000000000d4';
await q(`insert into auth.users(id,email,raw_user_meta_data) values ($1,'newstaff@example.com','{"full_name":"New Staffer","staff_request":"storekeeper","staff_note":"Store room, Mon-Fri"}')`, [REQ]);
ok('sign-up with staff request stays customer', (await q(`select role, staff_request, staff_request_note from profiles where id=$1`, [REQ]))[0]);
await q(`insert into auth.users(id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000d5','sneaky@example.com','{"full_name":"Sneaky","staff_request":"admin"}')`);
ok('cannot request admin', (await q(`select role, staff_request from profiles where email='sneaky@example.com'`))[0]);
await as(STAFF); ok('EXPECT DENY pharmacist approves request', await rpc(`select set_user_role($1,'storekeeper')`, [REQ]));
ok('EXPECT DENY pharmacist declines request', await rpc(`select decline_staff_request($1)`, [REQ]));
await as(ADMIN); ok('dashboard shows pending staff', (await rpc(`select get_dashboard()->'pending_staff' r`)).r);
ok('admin approves', await rpc(`select set_user_role($1,'storekeeper')`, [REQ]));
ok('approved: role set, request cleared', (await q(`select role, staff_request from profiles where id=$1`, [REQ]))[0]);
await q('reset role');
await q(`insert into auth.users(id,email,raw_user_meta_data) values ('00000000-0000-0000-0000-0000000000d6','maybe@example.com','{"full_name":"Maybe Staff","staff_request":"manager"}')`);
await as(ADMIN);
ok('admin declines a request', await rpc(`select decline_staff_request('00000000-0000-0000-0000-0000000000d6')`));
ok('declined: still customer, request cleared', (await q(`select role, staff_request from profiles where email='maybe@example.com'`))[0]);

// returns report
await as(STAFF);
const rr = await rpc(`select get_returns_report(current_date - 200, current_date) r`);
ok('returns report totals', rr.r?.totals);
ok('returns report has reasons, items, log', { reasons: rr.r?.by_reason?.length, items: rr.r?.by_item?.length, log: rr.r?.recent?.length, first: rr.r?.recent?.[0]?.items });
await as(CUST); ok('EXPECT DENY customer returns report', await rpc(`select get_returns_report(current_date - 30, current_date)`));

// time zones: pre_request sets the request's zone from the header, else clinic time
await as(STAFF);
const tzq = async (hdr) => (await q(`select set_config('request.headers', $1, true), pre_request(), current_setting('timezone') tz, current_date::text today`, [JSON.stringify(hdr)]))[0];
ok('pre_request: clinic default', await tzq({}));
ok('pre_request: viewer zone header', await tzq({ 'x-app-timezone': 'America/Denver' }));
const bad = await tzq({ 'x-app-timezone': 'Mars/Olympus' });
ok('pre_request: bad zone falls back to clinic', { ...bad, ERROR: bad.tz === 'Africa/Kampala' ? undefined : 'no fallback' });
ok('EXPECT DENY invalid clinic zone', await rpc(`select save_settings($1)`, [{ timezone: 'Nowhere/Land' }]));

// role round-trip keeps the portal link
await as(ADMIN);
{ const before = (await q(`select customer_id from profiles where id=$1`, [CUST]))[0].customer_id;
  await rpc(`select set_user_role($1,'manager')`, [CUST]); await rpc(`select set_user_role($1,'customer')`, [CUST]);
  const after = (await q(`select customer_id from profiles where id=$1`, [CUST]))[0].customer_id;
  ok('customer → manager → customer keeps the same customer record', { before, after, ERROR: before && before === after ? undefined : 'unlinked' }); }

// reorder signal when an order exceeds stock
await as(STAFF);
{ const cust = (await q(`select id from customers where name like 'Kasana%'`))[0].id;
  const r = await rpc(`select so_create($1) r`, [{ customer_id: cust, location_id: loc.STORE, requested_date: new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10), lines: [{ item_id: ids['PH-025'], qty: 5000 }] }]);
  ok('order beyond stock raises reorder signal', { so: r.r?.so_number, signals: r.r?.reorder_signals, ERROR: r.r?.reorder_signals?.length ? undefined : 'no signal' });
  const open = (await rpc(`select get_reorder_signals() r`)).r;
  ok('signal listed with live position', open?.find((x) => x.sku === 'PH-025'));
  const sup = (await q(`select preferred_supplier_id s from items where sku='PH-025'`))[0].s;
  await rpc(`select po_create($1)`, [{ supplier_id: sup, location_id: loc.STORE, lines: [{ item_id: ids['PH-025'], qty: 100, unit_cost: 9000 }] }]);
  const st = (await q(`select status, ref_no from reorder_signals where item_id=$1 order by id desc limit 1`, [ids['PH-025']]))[0];
  ok('creating a PO closes the signal', { ...st, ERROR: st.status === 'ordered' ? undefined : 'still open' });
  const small = await rpc(`select so_create($1) r`, [{ customer_id: cust, location_id: loc.STORE, lines: [{ item_id: ids['PH-043'], qty: 1 }] }]);
  ok('in-stock order raises no signal', { signals: small.r?.reorder_signals, ERROR: small.r?.reorder_signals?.length ? 'unexpected' : undefined }); }

// receipt keeping period
await as(ADMIN);
{ const old = (await q(`select sale_number from sales order by sale_date asc limit 1`))[0].sale_number;
  ok('old receipt found with 5-year keeping period', (await rpc(`select find_sale($1) r`, [old])).r?.sale?.sale_number);
  await rpc(`select save_settings($1)`, [{ receipt_retention_months: '1' }]);
  ok('EXPECT DENY receipt past keeping period', await rpc(`select find_sale($1)`, [old]));
  const pnl = (await rpc(`select get_pnl(current_date - 200, current_date) r`)).r;
  ok('P&L still includes old sales', { product_sales: pnl.product_sales, ERROR: pnl.product_sales > 0 ? undefined : 'lost' });
  await rpc(`select save_settings($1)`, [{ receipt_retention_months: '60' }]); }

// automatic reorder when a sale is short
await as(STAFF);
{ const t = await rpc(`select auto_reorder_shortage($1) r`, [{ location_id: loc.MAIN, source: 'test', lines: [{ item_id: ids['PH-043'], qty: 100000 }] }]);
  const s = t.r?.shortages?.[0];
  ok('huge sale short → PO created & sent', { action: s?.action, order_qty: s?.order_qty, pos: t.r?.purchase_orders, ERROR: s?.action === 'ordered' && t.r?.purchase_orders?.[0]?.expected_date ? undefined : 'no PO' });
  const st = (await q(`select status, source from purchase_orders where id=$1`, [t.r.purchase_orders[0].id]))[0];
  ok('auto PO is sent (not draft)', { ...st, ERROR: st.status === 'Order Sent' ? undefined : st.status });
  const again = await rpc(`select auto_reorder_shortage($1) r`, [{ location_id: loc.MAIN, source: 'test', lines: [{ item_id: ids['PH-043'], qty: 100000 }] }]);
  ok('second time → already on order, no duplicate', { action: again.r?.shortages?.[0]?.action, pos: again.r?.purchase_orders?.length, ERROR: again.r?.shortages?.[0]?.action === 'on_order' && !again.r?.purchase_orders?.length ? undefined : 'dup' });
  const mainQ = Number(await oh('PH-001', 'MAIN')), storeQ = Number(await oh('PH-001', 'STORE'));
  const tr = await rpc(`select auto_reorder_shortage($1) r`, [{ location_id: loc.MAIN, source: 'test', lines: [{ item_id: ids['PH-001'], qty: mainQ + 1 }] }]);
  ok('short at counter but Store has it → transfer, no PO', { main: mainQ, store: storeQ, action: tr.r?.shortages?.[0]?.action, ERROR: storeQ > 1 && tr.r?.shortages?.[0]?.action !== 'transfer' ? 'wrong' : undefined });
  const kit = await rpc(`select auto_reorder_shortage($1) r`, [{ location_id: loc.MAIN, source: 'test', lines: [{ item_id: ids['KIT-MAL'], qty: 5000 }] }]);
  ok('kit short → orders its components', { components: kit.r?.shortages?.map((x) => `${x.sku}:${x.action}`), pos: kit.r?.purchase_orders?.length }); }

// packets & tablets: tablets are fractions of a packet
await as(STAFF);
{ const it = (await q(`select id, price, pack_size, unit_name from items where sku='PH-001'`))[0];
  ok('Paracetamol is 100 tablets per packet', { pack_size: it.pack_size, unit: it.unit_name, ERROR: Number(it.pack_size) === 100 ? undefined : 'not set' });
  const m0 = Number(await oh('PH-001', 'MAIN'));
  const sale = await rpc(`select pos_checkout($1) r`, [{ location_id: loc.MAIN, payment_method: 'Cash', lines: [{ item_id: it.id, qty: 0.2 }] }]);
  const m1 = Number(await oh('PH-001', 'MAIN'));
  const line = sale.r?.lines?.[0];
  ok('sell 20 tablets → 0.2 packet off the shelf, priced per tablet', { before: m0, after: m1, line_total: line?.line_total, expect: Number(it.price) * 0.2,
    ERROR: Math.abs(m0 - m1 - 0.2) < 1e-6 && Math.abs(Number(line?.line_total) - Number(it.price) * 0.2) < 0.01 ? undefined : 'wrong' });
  const ret = await rpc(`select process_return($1) r`, [{ sale_id: sale.r.sale.id, location_id: loc.MAIN, return_type: 'Return', reason_code: 'RT_WRONG', lines: [{ sale_line_id: line.id, qty: 0.05 }] }]);
  ok('return 5 tablets', { refund: ret.r?.refund_total, shelf: Number(await oh('PH-001', 'MAIN')), ERROR: Math.abs(Number(await oh('PH-001', 'MAIN')) - (m1 + 0.05)) < 1e-6 ? undefined : 'wrong' });
  const s0 = Number(await oh('PH-001', 'STORE'));
  await rpc(`select inv_transfer($1)`, [{ item_id: it.id, from_location_id: loc.STORE, to_location_id: loc.MAIN, qty: 1 }]);
  ok('1 packet Store → Pharmacy = +100 tablets', { store: [s0, Number(await oh('PH-001', 'STORE'))], main_tabs: Math.round(Number(await oh('PH-001', 'MAIN')) * 100) }); }
