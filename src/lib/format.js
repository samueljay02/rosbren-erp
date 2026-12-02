import { getTz } from './time';
export const num = (v) => (v === null || v === undefined || v === '' ? 0 : Number(v));
const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const nf2 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
export const fmt = (v, d = 0) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? '—' : (d === 0 ? nf0 : d === 1 ? nf1 : nf2).format(Number(v)));
export const money = (v) => (v === null || v === undefined ? '—' : `UGX ${nf0.format(Math.round(Number(v)))}`);
export const usd = (v, rate = 3500) => `$${nf0.format(Number(v) / rate)}`;
export const pct = (v, d = 1) => (v === null || v === undefined ? '—' : `${Number(v).toFixed(d)}%`);
export const compact = (v) => {
  const n = Number(v); const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M';
  if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'k';
  return nf0.format(n);
};
// ---- dates & times, always in the selected time zone (see lib/time.js) ----
// A date-only value ("2026-12-03") is a calendar date and is never shifted between zones.
const isDateOnly = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const toDateOnlyUTC = (v) => (v instanceof Date ? new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate())) : new Date(v + 'T00:00:00Z'));
const fmtDate = (v, opts) => {
  if (!v) return '—';
  if (isDateOnly(v) || v instanceof Date) return toDateOnlyUTC(v).toLocaleDateString('en-GB', { ...opts, timeZone: 'UTC' });
  const x = new Date(v); if (Number.isNaN(x.getTime())) return '—';
  return x.toLocaleDateString('en-GB', { ...opts, timeZone: getTz() });
};
export const d = (v) => fmtDate(v, { day: '2-digit', month: 'short', year: 'numeric' });
export const dShort = (v) => fmtDate(v, { day: '2-digit', month: 'short' });
export const dt = (v) => (v ? new Date(v).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: getTz() }) : '—');
export const timeOnly = (v = new Date(), withSeconds = false) => new Date(v).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', ...(withSeconds ? { second: '2-digit' } : {}), timeZone: getTz() });
// calendar date of an instant in the selected zone, as YYYY-MM-DD
export const isoInTz = (v = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: getTz(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(v));
export const todayISO = () => isoInTz(new Date());
export const hourNow = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: getTz(), hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
export const addDaysISO = (s, n) => { const x = new Date(s + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
export const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);
export function downloadCSV(filename, rows, columns) {
  const cols = columns || Object.keys(rows[0] || {}).map((k) => ({ key: k, label: k }));
  const esc = (v) => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = [cols.map((c) => esc(c.label)).join(','), ...rows.map((r) => cols.map((c) => esc(typeof c.csv === 'function' ? c.csv(r) : r[c.key])).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = filename; a.click();
}
