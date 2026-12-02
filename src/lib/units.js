// Packets & tablets. The books keep tablet/capsule items in packets (how Rosbren buys them);
// the pharmacy dispenses and counts in tablets. 1 tablet = 1 / pack_size of a packet.
import { fmt, num } from './format';

export const packSize = (it) => Math.max(1, num(it?.pack_size) || 1);
export const isLoose = (it) => packSize(it) > 1;                         // dispensed in tablets/capsules
export const unitWord = (it, n = 2) => { const w = it?.unit_name || 'tablet'; return n === 1 ? w : w + 's'; };
const short = (it) => (it?.unit_name === 'capsule' ? 'caps' : 'tabs');

export const toPackets = (it, units) => num(units) / packSize(it);        // tablets → packets (what the database stores)
export const toUnits = (it, packets) => Math.round(num(packets) * packSize(it)); // packets → tablets

// Which unit a location works in: the Store keeps whole packets; the pharmacy counters count tablets.
export const countsInPackets = (loc) => !loc || loc.code === 'STORE';

// "12 pkts" / "3 pkts + 40 tabs"
export function packetsLabel(it, packets) {
  const n = num(packets);
  if (!isLoose(it)) return fmt(n);
  const whole = Math.trunc(n), rest = toUnits(it, n - whole);
  return rest ? `${fmt(whole)} pkt${whole === 1 ? '' : 's'} + ${fmt(rest)} ${short(it)}` : `${fmt(whole)} pkt${whole === 1 ? '' : 's'}`;
}
// "1,240 tabs"
export const unitsLabel = (it, packets) => (isLoose(it) ? `${fmt(toUnits(it, packets))} ${short(it)}` : fmt(packets));

// stock at a location, in that location's unit
export const stockAt = (it, packets, loc) => (countsInPackets(loc) ? packetsLabel(it, packets) : unitsLabel(it, packets));

// a sold / returned quantity (always dispensed in tablets for loose items)
export const soldQty = (it, packets) => (isLoose(it) ? `${fmt(toUnits(it, packets))} ${unitWord(it, toUnits(it, packets))}` : fmt(packets));

// price of one tablet
export const unitPrice = (it) => num(it?.price) / packSize(it);
