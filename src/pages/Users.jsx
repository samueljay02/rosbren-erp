import { api } from '../lib/api';
import { useData, useAction, useLookups } from '../lib/hooks';
import { useAuth } from '../auth/Auth';
import { Page, Card, Table, Select, Spinner, Badge, Btn } from '../components/ui';
import { useState } from 'react';
import { dt } from '../lib/format';
import { ShieldCheck, KeyRound, Timer, Users as UsersIcon, FileLock2, Database, UserCheck, UserX } from 'lucide-react';

const ROLES = [['admin', 'Administrator — everything + user roles'], ['manager', 'Manager — finance, settings'], ['pharmacist', 'Pharmacist — sales, returns, stock'], ['storekeeper', 'Store keeper — stock, production, purchasing'], ['customer', 'Customer — online ordering only'], ['disabled', 'Disabled — no access']];

export default function UsersPage() {
  const auth = useAuth();
  const L = useLookups();
  const mfaOn = L.setting?.require_staff_mfa !== 'false';
  const [run, busy] = useAction();
  const { data, reload } = useData(() => api.rpc('list_users'));
  const pending = (data || []).filter((u) => u.staff_request && u.role === 'customer');
  return (
    <Page title="Users & Security" subtitle="Who can access what, and the controls protecting Rosbren’s clinical, inventory and financial data.">
      <div className="mb-4 grid gap-3 md:grid-cols-3">
        {[[KeyRound, 'Strong passwords', '10+ characters with upper/lower case, number and symbol; Supabase Auth stores them as salted bcrypt hashes.'],
          mfaOn ? [ShieldCheck, 'Mandatory MFA for staff', 'Authenticator-app (TOTP) codes. The database itself refuses staff data unless the session is AAL2 (password + code).']
            : [ShieldCheck, 'Verified email + admin approval', 'Every account confirms its email. Sign-ups start as customers; staff access is requested at sign-up and only an admin can approve it. Authenticator-app MFA can be switched on in Settings → Security.'],
          [UsersIcon, 'Role-based access', 'Row-Level Security policies in Postgres: customers only see their own orders; finance & settings are manager-only.'],
          [Timer, 'Session protection', 'Auto sign-out after inactivity; sessions live only in the browser tab (cleared when it closes).'],
          [FileLock2, 'Audit trail', 'Every transaction, role change, sign-in and settings change is logged with user and time.'],
          [Database, 'Server-side business rules', 'Stock, costs and money only change through validated database functions — never by editing tables directly.']].map(([I, t, x]) => (
          <div key={t} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"><div className="flex items-center gap-2 font-black text-brand-800"><I size={18} />{t}</div><p className="mt-1 text-sm text-slate-600">{x}</p></div>))}
      </div>
      <PendingRequests pending={pending} isAdmin={auth.role === 'admin'} run={run} busy={busy} reload={reload} />
      <Card title="Accounts" pad={false}>
        {!data ? <Spinner /> : <Table rows={data} columns={[
          { key: 'full_name', label: 'Name', render: (r) => <b>{r.full_name}</b> }, { key: 'email', label: 'Email' },
          { key: 'role', label: 'Role', render: (r) => auth.role === 'admin' && r.id !== auth.session.user.id
            ? <Select value={r.role} onChange={(e) => run(() => api.rpc('set_user_role', { p_user: r.id, p_role: e.target.value }), 'Role updated')} options={ROLES.map(([v, l]) => ({ value: v, label: l }))} className="w-72" />
            : <Badge color={r.role === 'customer' ? 'gray' : r.role === 'disabled' ? 'red' : 'brand'}>{r.role}</Badge> },
          { key: 'staff_request', label: 'Staff request', render: (r) => (r.staff_request && r.role === 'customer' ? <Badge color="violet">wants {LABEL[r.staff_request]}</Badge> : '') },
          { key: 'customer_name', label: 'Linked customer' }, { key: 'created_at', label: 'Created', render: (r) => dt(r.created_at) }, { key: 'last_login_at', label: 'Last sign-in', render: (r) => dt(r.last_login_at) }]} />}
      </Card>
      <p className="mt-3 text-sm text-slate-500">New staff: ask them to create an account on the sign-in page, then change their role here. They’ll be required to set up an authenticator app at their next sign-in.</p>
    </Page>
  );
}

const LABEL = { pharmacist: 'Pharmacist', storekeeper: 'Store keeper', manager: 'Manager' };

function PendingRequests({ pending, isAdmin, run, busy, reload }) {
  const [choice, setChoice] = useState({});
  if (!pending.length) return null;
  const act = async (fn, msg) => { if (await run(fn, msg)) reload(); };
  return (
    <Card title={`Pending staff access requests (${pending.length})`} className="mb-4 border-violet-200">
      <p className="mb-3 text-sm text-slate-600">These people signed up and asked for staff access. Until approved they only have customer access.{!isAdmin && ' Only an administrator can approve or decline.'}</p>
      <ul className="divide-y divide-slate-100">
        {pending.map((u) => {
          const role = choice[u.id] || u.staff_request;
          return (
            <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div>
                <div className="font-bold">{u.full_name} <span className="font-normal text-slate-500">· {u.email}</span></div>
                <div className="text-sm">Asked for <Badge color="violet">{LABEL[u.staff_request]}</Badge> · {dt(u.staff_requested_at)}</div>
                {u.staff_request_note && <div className="mt-0.5 text-sm italic text-slate-600">“{u.staff_request_note}”</div>}
              </div>
              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2">
                  <Select value={role} onChange={(e) => setChoice({ ...choice, [u.id]: e.target.value })} className="w-44"
                    options={Object.entries(LABEL).map(([v, l]) => ({ value: v, label: l }))} />
                  <Btn size="sm" icon={UserCheck} busy={busy} onClick={() => act(() => api.rpc('set_user_role', { p_user: u.id, p_role: role }), `${u.full_name} approved as ${LABEL[role]}`)}>Approve</Btn>
                  <Btn size="sm" variant="secondary" icon={UserX} busy={busy} onClick={() => act(() => api.rpc('decline_staff_request', { p_user: u.id }), `Request declined — ${u.full_name} stays a customer`)}>Decline</Btn>
                </div>
              )}
            </li>);
        })}
      </ul>
    </Card>
  );
}
