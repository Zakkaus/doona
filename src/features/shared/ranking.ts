import type {Connection, ConnectionList} from '../../api/model';
import {connectionRows, sourceIp} from '../../api/selectors';
import {addU64, pctU64} from '../../api/u64';

// A device is its MAC address when the backend knows it, so one client's IPv4 and IPv6 connections count together, and
// otherwise its source address.
export const deviceKey = (row: Pick<Connection, 'src' | 'src_mac'>) => row.src_mac ?? sourceIp(row.src);

// What each device known by its MAC address reads as: the name the reader gave it, else the IPv4 address its latest
// connection came from, else its first address, so an unnamed device looks as it did before its addresses merged.
export function deviceNames(rows: ReadonlyArray<Pick<Connection, 'src' | 'src_mac' | 'started_at'>>, aliases: Readonly<Record<string, string>>) {
  const names: Record<string, string> = {};
  const latest: Record<string, number> = {};
  for (const row of rows) {
    const ip = sourceIp(row.src);
    if (!row.src_mac || !ip) continue;
    const mac = row.src_mac;
    const at = Date.parse(row.started_at ?? '') || 0;
    const v4 = !ip.includes(':');
    // An IPv4 address replaces an earlier or IPv6 one; an IPv6 address only names a device not seen yet.
    if (v4 ? !(mac in latest) || at > latest[mac] : !(mac in names)) {
      names[mac] = ip;
      if (v4) latest[mac] = at;
    }
  }
  return {...names, ...aliases};
}

// The busiest devices or hosts by download. A device known by its MAC address is labelled as deviceNames reads it.
export function connectionRanking(snapshot: ConnectionList | undefined, by: string, limit = 5, aliases: Readonly<Record<string, string>> = {}) {
  const totals = new Map<string, {download: bigint | null; mac: boolean}>();
  const rows = connectionRows(snapshot);
  for (const row of rows) {
    const name = by === 'dev' ? deviceKey(row) : row.domain || row.dst;
    if (!name) continue;
    totals.set(name, {download: addU64(totals.has(name) ? totals.get(name)!.download : 0n, row.download_bytes), mac: by === 'dev' && !!row.src_mac});
  }
  const devices = by === 'dev' ? deviceNames(rows, aliases) : {};
  const ranked = [...totals].map(([name, {download, mac}]) => ({name, label: (mac && devices[name]) || name, mac, download}));
  const total = addU64(...ranked.map(row => row.download));
  ranked.sort((a, b) => (a.download === b.download ? 0 : a.download === null ? 1 : b.download === null ? -1 : a.download > b.download ? -1 : 1));
  return ranked.slice(0, limit).map(row => ({...row, percent: pctU64(row.download, total)}));
}
