import { useEffect, useRef, useState } from 'react';
import { Clock, Check, Globe2 } from 'lucide-react';
import { getMode, setMode, getTz, getClinicTz, deviceTz, tzAbbr, tzLabel, COMMON_ZONES, allZones, useTzVersion } from '../lib/time';
import { timeOnly } from '../lib/format';

// Live clock in the top bar. Click it to choose which time zone the whole system is shown in.
export default function TzClock() {
  useTzVersion();
  const [, tick] = useState(0);
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', close); return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const mode = getMode(), tz = getTz(), clinic = getClinicTz(), dev = deviceTz();
  const day = new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz });
  const pick = (m) => { setMode(m); setOpen(false); };
  const Opt = ({ m, title, sub }) => (
    <button onClick={() => pick(m)} className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50">
      <Check size={15} className={mode === m ? 'mt-0.5 text-brand-600' : 'mt-0.5 opacity-0'} />
      <span><span className="block text-sm font-semibold text-slate-800">{title}</span><span className="block text-xs text-slate-500">{sub}</span></span>
    </button>
  );
  const custom = mode !== 'clinic' && mode !== 'device';

  return (
    <div className="relative" ref={box}>
      <button onClick={() => setOpen(!open)} title="Time zone — click to change"
        className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50">
        <Clock size={13} />
        <span className="font-semibold tabular-nums text-slate-800">{timeOnly(new Date(), true)}</span>
        <span className="hidden sm:inline">{day}</span>
        <span className="rounded bg-slate-100 px-1 font-semibold">{tzAbbr(tz)}</span>
      </button>
      {open && (
        <div className="absolute left-0 z-50 mt-2 w-80 rounded-xl bg-white p-2 shadow-lg ring-1 ring-slate-200">
          <div className="px-2.5 pb-1 pt-1 text-xs font-bold uppercase tracking-wide text-slate-500">Show times in</div>
          <Opt m="clinic" title={`Clinic time — ${tzLabel(clinic)}`} sub="The clinic's official time (set by an admin in Settings). Best for running the clinic." />
          <Opt m="device" title={`My device's time — ${tzLabel(dev)}`} sub="Real local time wherever you are; follows your computer or phone." />
          <div className="flex items-start gap-2 rounded-lg px-2.5 py-2">
            <Globe2 size={15} className={custom ? 'mt-1 text-brand-600' : 'mt-1 text-slate-400'} />
            <div className="flex-1">
              <div className="text-sm font-semibold text-slate-800">Another time zone</div>
              <select value={custom ? mode : ''} onChange={(e) => e.target.value && pick(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1 text-sm" aria-label="Choose a time zone">
                <option value="">Choose…</option>
                <optgroup label="Common">{COMMON_ZONES.map((z) => <option key={z} value={z}>{tzLabel(z)}</option>)}</optgroup>
                <optgroup label="All time zones">{allZones().map((z) => <option key={'a' + z} value={z}>{z.replace(/_/g, ' ')}</option>)}</optgroup>
              </select>
            </div>
          </div>
          <p className="border-t border-slate-100 px-2.5 pt-2 text-[11px] leading-snug text-slate-500">
            Applies to this device only. "Today", report dates and every timestamp switch to the chosen zone; the data itself is not changed.
          </p>
        </div>
      )}
    </div>
  );
}
