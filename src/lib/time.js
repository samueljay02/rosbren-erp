// Time zone handling.
// • The clinic has one official time zone (Settings → "Clinic time zone", default Africa/Kampala).
//   The database uses it for "today", day boundaries in reports and the times it stamps.
// • Each person can view the system in clinic time, in their own device's time, or in any zone they pick
//   (the clock in the top bar). The choice is remembered on that device and sent with every request,
//   so the database's "today" and the times on screen always match what the person sees.
import { useSyncExternalStore } from 'react';

export const DEFAULT_CLINIC_TZ = 'Africa/Kampala';
const KEY = 'rosbren-tz-mode';
export const deviceTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } };
export const validTz = (z) => { try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return true; } catch { return false; } };

let clinicTz = DEFAULT_CLINIC_TZ;
let mode = (() => { try { return localStorage.getItem(KEY) || 'clinic'; } catch { return 'clinic'; } })(); // 'clinic' | 'device' | IANA zone
let version = 0;
const listeners = new Set();
const emit = () => { version++; listeners.forEach((l) => l()); };

export const getMode = () => mode;
export const getClinicTz = () => clinicTz;
// the zone everything is shown and calculated in right now
export const getTz = () => (mode === 'clinic' ? clinicTz : mode === 'device' ? deviceTz() : validTz(mode) ? mode : clinicTz);
// sent to the database only when the person is NOT on clinic time (the database already knows clinic time)
export const requestTz = () => (mode === 'clinic' ? null : getTz());

export function setMode(m) {
  mode = m || 'clinic';
  try { localStorage.setItem(KEY, mode); } catch { /* storage blocked */ }
  emit();
}
export function setClinicTz(z) {
  if (z && validTz(z) && z !== clinicTz) { clinicTz = z; if (mode === 'clinic') emit(); }
}
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
// re-render when the zone changes; returns a number that changes with it (use as a React key to refetch data)
export const useTzVersion = () => useSyncExternalStore(subscribe, () => version);

// "EAT", "MST", "GMT+3"…
export function tzAbbr(z = getTz(), at = new Date()) {
  try { return new Intl.DateTimeFormat('en-US', { timeZone: z, timeZoneName: 'short' }).formatToParts(at).find((p) => p.type === 'timeZoneName')?.value || z; }
  catch { return z; }
}
export function tzLabel(z) {
  const city = z.split('/').pop().replace(/_/g, ' ');
  return `${city} (${tzAbbr(z)})`;
}
export const COMMON_ZONES = ['Africa/Kampala', 'Africa/Nairobi', 'UTC', 'Europe/London', 'America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'Asia/Kolkata'];
export const allZones = () => { try { return Intl.supportedValuesOf('timeZone'); } catch { return COMMON_ZONES; } };
