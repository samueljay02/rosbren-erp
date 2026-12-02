// Concatenates the SQL parts into supabase/setup.sql (the one file you paste into Supabase)
import fs from 'node:fs';
const dir = new URL('../supabase/', import.meta.url);
const parts = ['01_schema.sql', '02_logic.sql', '03_reports.sql', '04_seed.sql', '04b_seed_body.sql', '05_units.sql'];
let out = '-- ROSBREN HEALTH CLINIC ERP — complete database setup\n-- Paste this whole file into Supabase → SQL Editor → Run.\n\n';
for (const p of parts) out += fs.readFileSync(new URL(p, dir), 'utf8') + '\n\n';
out += `-- explicit API permissions (works whether or not the project auto-grants new tables)
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke all on all tables in schema public from anon;

-- Function lock-down: anonymous visitors can call nothing; internal helpers (names starting with "_")
-- run only from inside the permission-checked functions, never directly through the API.
do $lock$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    if f.proname like '\\_%' or f.proname in ('ean13', 'rnd', 'handle_new_user') then
      execute format('revoke execute on function %s from authenticated', f.sig);
    else
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
    if f.proname in ('is_service_context', 'ean13', 'rnd', '_rnorm', '_visits_doy') then
      execute format('alter function %s set search_path = public', f.sig);
    end if;
  end loop;
end $lock$;

-- every API request (signed in or not) runs pre_request() first to set its time zone
grant execute on function pre_request() to anon, authenticated;
do $tz$ begin
  execute 'alter role authenticator set pgrst.db_pre_request = ''public.pre_request''';
  notify pgrst, 'reload config';
exception when others then raise notice 'pre-request hook not set (%): run this file on Supabase to enable time zones', sqlerrm;
end $tz$;

`;
out += '-- generate starting data (re-run any time to refresh history up to yesterday)\nselect reset_demo_data();\n';
fs.writeFileSync(new URL('setup.sql', dir), out);
console.log('setup.sql', (out.length / 1024).toFixed(0) + ' KB');
