import {useCallback} from 'react';
import {MAX_PAGE} from './cadence';
import {getApi} from '../api/index';
import type {Api} from '../api/api';
import type {BulkCloseQuery, BulkCloseResult, Connection, ConnectionList} from '../api/model';
import {normalizeResourceKey, type ResourceKey} from '../api/inflight';
import {parseU64} from '../api/u64';
import {ApiError} from '../api/error';
import {sourceIp} from '../api/selectors';
import {useResource} from './resource';
import {holds, snapshot} from './resourceCore';
import {useAction} from './action';
// The snapshot each connection list measures its next rates against, by resource key. A list the store no longer
// holds, such as a source filter left a minute ago, drops its baseline rather than keeping it for the life of the tab.
const baselines = new WeakMap<Api, Map<string, ConnectionList>>();
// The filters the backend applies: the protocol, an IP address, a MAC address, or both addresses. A missing protocol
// reads as both and shares the unfiltered list.
export type ConnectionFilter = {type?: 'tcp' | 'udp'; src?: string; mac?: string};
export function connectionsResource(api: Api, filter: ConnectionFilter = {}, every?: number) {
  const {type, src, mac} = filter;
  const key: ResourceKey = ['connections', {type, src, mac}];
  const name = normalizeResourceKey(key);
  return {
    key,
    every,
    fetch: async (signal: AbortSignal) => {
      const next = await api.connections({type: type ?? 'all', detail: 'full', limit: MAX_PAGE, src, mac}, signal);
      let held = baselines.get(api);
      if (!held) baselines.set(api, (held = new Map()));
      for (const other of held.keys()) if (other !== name && !holds(api, other)) held.delete(other);
      // A list starting from nothing, first opened or back after it expired, measures nothing against an old baseline.
      if (snapshot(api, name).data === undefined) held.delete(name);
      const {list, baseline} = withRates(held.get(name), next);
      held.set(name, baseline);
      return list;
    }
  };
}
export function useConnections(filter?: ConnectionFilter, enabled = true, paused = false, every?: number) {
  return useResource(connectionsResource(getApi(), filter, every), {enabled, paused});
}
const RATE_WINDOW_MS = 1000;
const rateFields = ['upload', 'download'] as const;
// Fills the rates a backend leaves null from the byte counters of two snapshots of the same engine instance:
// floor(Δbytes·1000/Δms) over the snapshots' observed_at. A connection new since `prev`, or whose counter went
// down, has no rate. A snapshot less than a second after `prev`, such as a refetch an event triggered, keeps `prev`
// as the baseline and repeats its rates rather than dividing by a short window.
export function withRates(prev: ConnectionList | undefined, next: ConnectionList): {list: ConnectionList; baseline: ConnectionList} {
  const base = prev?.instance_id === next.instance_id ? prev : undefined;
  const span = base ? Date.parse(next.observed_at) - Date.parse(base.observed_at) : NaN;
  const short = span < RATE_WINDOW_MS;
  const before = new Map(base && Number.isFinite(span) ? [...base.tcp, ...base.udp].map(c => [c.id, c]) : []);
  const rate = (c: Connection) => {
    const old = before.get(c.id);
    let out = c;
    for (const field of rateFields) {
      const key = `${field}_bytes_per_second` as const;
      if (c[key] !== null) continue;
      let value: string | null = null;
      if (old) {
        const from = parseU64(old[`${field}_bytes`]),
          to = parseU64(c[`${field}_bytes`]);
        if (from !== null && to !== null && to >= from) value = short ? old[key] : String(((to - from) * 1000n) / BigInt(span));
      }
      if (value !== null) out = {...out, [key]: value};
    }
    return out;
  };
  const list = {...next, tcp: next.tcp.map(rate), udp: next.udp.map(rate)};
  return {list, baseline: base && short ? base : list};
}
type CloseApi = Pick<Api, 'closeConnections' | 'closeConnection' | 'connections'>;
const tooLarge = (error: unknown) => error instanceof ApiError && error.status === 413;
const add = (tally: BulkCloseResult, more: BulkCloseResult) => {
  tally.closed += more.closed;
  tally.skipped += more.skipped;
};

// A 409 or 404 is a connection the backend does not own or no longer has.
async function closeEach(api: CloseApi, ids: string[], signal?: AbortSignal): Promise<BulkCloseResult> {
  const tally = {closed: 0, skipped: 0};
  for (const id of ids) {
    try {
      await api.closeConnection(id, signal);
      tally.closed += 1;
    } catch (error) {
      if (error instanceof ApiError && (error.status === 409 || error.status === 404)) tally.skipped += 1;
      else throw error;
    }
  }
  return tally;
}

// Over the advertised bulk limit the backend closes nothing (413), so the selection is narrowed to what the contract
// can express: each network, then each source address the listing shows. A source still over the limit, and entries
// without a visible source, close one by one. The listing stops at 1000 rows, so each round retries the whole
// selection until it fits, and stops once a round closes nothing or after one round more than the first listing has
// pages: a device that keeps opening connections would otherwise never let the next source have its turn. Entries that
// cannot be closed stay and every round meets them again, so skipped is the last round's count while closed adds up;
// a selection given up counts every entry its last listing totals, including those past its last row.
export async function closeInBatches(api: CloseApi, query: NonNullable<BulkCloseQuery>, signal?: AbortSignal): Promise<BulkCloseResult> {
  const type = query.type ?? 'all';
  let closed = 0;
  let rounds: number | undefined;
  for (;;) {
    const round = {closed: 0, skipped: 0};
    try {
      add(round, await api.closeConnections(query, signal));
      return {closed: closed + round.closed, skipped: round.skipped};
    } catch (error) {
      if (!tooLarge(error)) throw error;
    }
    if (type === 'all') {
      for (const network of ['tcp', 'udp'] as const) add(round, await closeInBatches(api, {...query, type: network}, signal));
      return {closed: closed + round.closed, skipped: round.skipped};
    }
    // Only the full detail tier carries `src`.
    const listing = await api.connections({type, src: query.src, mac: query.mac, detail: 'full', limit: MAX_PAGE}, signal);
    const listed = listing[type];
    const total = type === 'tcp' ? listing.total_tcp : listing.total_udp;
    rounds ??= Math.ceil(total / listed.length) + 1;
    if (!rounds--) return {closed, skipped: total};
    const sources = new Map<string | undefined, string[]>();
    for (const row of listed) {
      const src = query.src ?? sourceIp(row.src ?? undefined);
      sources.set(src, (sources.get(src) ?? []).concat(row.id));
    }
    for (const [src, ids] of sources)
      add(round, src && !query.src ? await closeInBatches(api, {type, src, mac: query.mac}, signal) : await closeEach(api, ids, signal));
    closed += round.closed;
    if (!round.closed) return {closed, skipped: total};
  }
}

export function useConnectionClose(refetch: () => void) {
  const api = getApi();
  const {busy, run, cancel} = useAction<string>({rethrow: true});
  // Bulk close for a selection the contract can express (network, source IP and MAC); anything narrower (a text
  // or outbound filter) closes one by one. Over the advertised bulk limit, listed ids keep the confirmed scope; a
  // selection without them (close everything) goes in batches the limit admits.
  const closeAll = useCallback(
    (selection: {ids: string[]; query?: BulkCloseQuery}): Promise<BulkCloseResult | undefined> =>
      run('all', async signal => {
        try {
          if (selection.query && !selection.ids.length) return await closeInBatches(api, selection.query, signal);
          if (selection.query)
            try {
              return await api.closeConnections(selection.query, signal);
            } catch (error) {
              if (!tooLarge(error)) throw error;
            }
          return await closeEach(api, selection.ids, signal);
        } finally {
          refetch();
        }
      }),
    [api, run, refetch]
  );
  return {
    busy,
    cancel,
    close: useCallback(
      (id: string) =>
        run(id, async signal => {
          await api.closeConnection(id, signal);
          refetch();
          return true;
        }),
      [api, run, refetch]
    ),
    closeAll
  };
}
