-- =====================================================================
-- Packets & tablets
-- Rosbren buys tablets/capsules by the packet (100 per packet) and keeps the Store in packets,
-- but the pharmacy dispenses — and counts at close of business — in tablets.
-- The books stay in packets (the purchase unit): one tablet = 1/pack_size of a packet.
-- The app converts at the edges: POS, pharmacy counts and pharmacy stock are shown in tablets.
-- =====================================================================
alter table items add column if not exists pack_size numeric(10,2) not null default 1;
alter table items add column if not exists unit_name text;            -- 'tablet' / 'capsule' when dispensed loose
do $$ begin
  alter table items add constraint items_pack_size_chk check (pack_size >= 1);
exception when duplicate_object then null; end $$;

-- quantities need to hold single tablets of a packet (1/100 = 0.01, or 1/30 etc.) exactly enough
alter table inventory              alter column qty_on_hand type numeric(16,4);
alter table inventory_transactions alter column qty_change  type numeric(16,4);
alter table sale_lines             alter column qty         type numeric(14,4);
alter table return_lines           alter column qty         type numeric(14,4);
alter table transfers              alter column qty         type numeric(14,4);

-- tablet & capsule lines bought by the packet: 100 per packet (editable per item in Items & Pricing)
create or replace function _apply_pack_sizes() returns void
language sql security definer set search_path = public as $$
  update items set pack_size = 100,
         unit_name = case when name ~* 'capsule' then 'capsule' else 'tablet' end
  where item_type = 'purchased' and uom = 'pack' and name ~* '(tablets|capsules|capsule)' and pack_size = 1;
$$;
select _apply_pack_sizes();
