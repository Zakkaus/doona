import type {HonkUsage, HonkUsageQuery} from '../src/api/model';
import type {ExitIpRequest, ExitIpResult} from '../src/api/embedv2';

const HOUR = 3600_000;
// Five weeks of hourly traffic: busy evenings, quiet nights, heavier weekends, and the current hour so far.
function hourBytes(start: number, now: number) {
  const date = new Date(start);
  const hour = date.getHours();
  const evening = 0.25 + 0.75 * Math.max(0, Math.sin(((hour - 6) / 24) * Math.PI * 2 - Math.PI / 3)) ** 2;
  const weekend = date.getDay() === 0 || date.getDay() === 6 ? 1.4 : 1;
  const wobble = 1 + 0.3 * Math.sin(start / (HOUR * 17));
  const part = Math.min(1, (now - start) / HOUR);
  const down = Math.round(420e6 * evening * weekend * wobble * part);
  return {
    download: down,
    upload: Math.round(down * (0.08 + 0.04 * Math.sin(start / (HOUR * 5)))),
    connections: Math.round((down / 2e6) * (1 + (hour % 3) / 5))
  };
}
export function usage(query: HonkUsageQuery, now = Date.now()): HonkUsage {
  const offset = query.tz_offset_minutes ?? 0;
  const last = Math.floor(now / HOUR) * HOUR;
  const hours = Array.from({length: 35 * 24}, (_, i) => last - (35 * 24 - 1 - i) * HOUR).map(start => ({start, ...hourBytes(start, now)}));
  const bucket = (start: number, date: string | null, rows: typeof hours) => ({
    bucket_start: new Date(start).toISOString(),
    date,
    upload_bytes: String(rows.reduce((sum, row) => sum + row.upload, 0)),
    download_bytes: String(rows.reduce((sum, row) => sum + row.download, 0)),
    connections: String(rows.reduce((sum, row) => sum + row.connections, 0))
  });
  const base = {observed_at: new Date(now).toISOString(), tz_offset_minutes: offset, retention_days: 90 as const};
  if (query.granularity === 'hour') return {...base, granularity: 'hour', buckets: hours.map(row => bucket(row.start, null, [row]))};
  const days = new Map<string, typeof hours>();
  for (const row of hours) {
    const date = new Date(row.start + offset * 60_000).toISOString().slice(0, 10);
    days.set(date, [...(days.get(date) ?? []), row]);
  }
  return {...base, granularity: 'day', buckets: [...days].map(([date, rows]) => bucket(rows[0].start, date, rows))};
}
// A stable address for each target, as one exit per node or group. A query for both families gets an IPv6 address from
// a target whose hash is even, and a timeout from the others; one for IPv4 alone, or the default, leaves IPv6 unasked.
export function exitIp(request: ExitIpRequest): ExitIpResult {
  const id = request.target.type === 'node' ? request.target.node_id : request.target.group_id;
  const hash = [...id].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
  const version = request.ip_version ?? 'auto';
  const row = (target: string, ip: string | null, error: string | null) => ({ip, resolved_node_id: null, target, error, socket_error: null});
  return {
    observed_at: new Date().toISOString(),
    target: request.target,
    ip_version: version,
    ipv4: version === 'ipv6' ? null : row('https://1.1.1.1/cdn-cgi/trace', `203.0.113.${(hash % 250) + 2}`, null),
    ipv6:
      version === 'ipv6' || version === 'both'
        ? hash % 2 === 0
          ? row('https://[2606:4700:4700::1111]/cdn-cgi/trace', `2001:db8:0:${(hash % 4096).toString(16)}::1`, null)
          : row('https://[2606:4700:4700::1111]/cdn-cgi/trace', null, 'timeout')
        : null
  };
}
