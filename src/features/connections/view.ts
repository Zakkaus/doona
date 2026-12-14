import type {BulkCloseQuery, Connection, ConnectionList} from '../../api/model';
import {tagId} from '../shared/taggedId';
import {enumLabel} from '../../i18n/enum';
import {chainLabel, chainNames, connectionStates, nodeSubscription, sourceIp, addressPort, type MessageRef, type OutboundNames} from '../../api/selectors';
import {localTime, formatBytes, formatRate} from '../../i18n/format';
import {addU64, parseU64} from '../../api/u64';
import {formatNumber, type Key, type Translator as LabelFn} from '../../i18n';
import {word} from '../../api/labels';
import type {Help} from '../../ui/ui';
import {csvLine} from '../../ui/ui';
import {ruleHref, traceQuery} from '../shared/link';
import {within} from '../../shell/route';
import {isBuiltinOutbound} from '../../dae/vocab';
import type {connectionsView} from './tableRows';

const observers: Record<Connection['observed_by'], Key> = {userspace: 'ov.v.userspace', ebpf: 'ov.v.ebpf', mixed: 'conn.observed.mixed'};
// Where the chain came from: captured when the connection was routed, rebuilt from retained records, or not known.
const chainSources: Partial<Record<Connection['chain_source'], Key>> = {
  evaluation: 'conn.chainSource.evaluation',
  reconstructed: 'conn.chainSource.reconstructed'
};
// An address with its menu.
type Destination = {ip: string; address: string};
// The source's MAC address, which the panel lets the reader name.
type DeviceMac = {mac: string};
// A byte count and, while the connection moves data, its rate.
type Amount = {total: string; rate: string | null};
type Field<T> = [Key, T | null];
const present = <T>(fields: Field<T>[]) => fields.filter((field): field is [Key, T] => field[1] != null);
// A value the backend did not learn ("unknown") says no more than a missing one.
const known = <T extends string>(value: T | null | undefined) => (value == null || value === 'unknown' ? null : value);
// The detail's fields by section, most read first; a field the connection lacks or does not know has no row.
export function connectionDetails(c: Connection, locale: string) {
  const ip = sourceIp(c.dst);
  const amount = (bytes: Connection['upload_bytes'], rate: Connection['upload_bytes_per_second']) =>
    bytes == null ? null : {total: formatBytes(bytes, locale), rate: rate == null ? null : formatRate(rate, locale)};
  const domainSource = known(c.domain_source);
  // A backend that predates chain_source leaves it out, and the row with it.
  const chainSource = known(c.chain_source);
  return {
    connection: present<string | MessageRef | Destination | DeviceMac>([
      ['ui.domain', c.domain || null],
      ['conn.f.dst', c.dst ? (ip ? {ip, address: c.dst} : c.dst) : null],
      ['ui.device', c.src || null],
      ['conn.f.mac', c.src_mac ? {mac: c.src_mac} : null],
      ['ui.process', c.pname || null],
      // A local process's owner; forwarded traffic has none. A UID is an identifier, so it takes no digit grouping.
      ['conn.f.ownerUid', c.owner_uid == null ? null : String(c.owner_uid)],
      ['conn.f.ingress', c.ingress ? word(c.ingress) : null],
      ['conn.f.started', c.started_at ? localTime(c.started_at, locale) : null]
    ]),
    traffic: present<Amount>([
      ['ui.download', amount(c.download_bytes, c.download_bytes_per_second)],
      ['ui.upload', amount(c.upload_bytes, c.upload_bytes_per_second)]
    ]),
    provenance: present<string | MessageRef>([
      ['conn.f.domainSource', domainSource && word(domainSource)],
      ['conn.f.chainSource', chainSource && (chainSources[chainSource] ? {key: chainSources[chainSource]} : chainSource)],
      ['conn.f.observedBy', observers[c.observed_by] ? {key: observers[c.observed_by]} : c.observed_by]
    ])
  };
}

// A phone folds the secondary filters into one menu: a row per filter showing its choice, each opening that filter's
// choices, and each with an entry that lifts it. The count of filters in force labels the menu's button.
export function filterMenu(
  lists: ReturnType<typeof connectionsView>,
  filters: {network: string; out: string; src: string | undefined; mac?: string; rule: string},
  t: LabelFn
) {
  const [devices, rules] = lists.picks;
  // Each row names the filter it sets, so the page binds its handler by name rather than by position.
  const one = (
    filter: 'network' | 'out' | 'src' | 'rule',
    title: string,
    items: Array<{id: string; label: string; desc?: string}>,
    value: string,
    searchLabel?: string
  ) => ({
    filter,
    label: title,
    sections: [{title, items, value}],
    searchLabel
  });
  return {
    active: [filters.network !== 'all', filters.out !== 'all', !!filters.src || !!filters.mac, filters.rule !== 'all'].filter(Boolean).length,
    submenus: [
      one(
        'network',
        t('ui.network'),
        lists.networks.map(([id, label]) => ({id, label})),
        filters.network
      ),
      one('out', t('ui.outbound'), lists.outbounds, filters.out, t('ui.filterOutbounds')),
      one('src', devices.title, [{id: tagId('src', ''), label: t('conn.allDevices')}, ...devices.items], devices.value, t('ui.filterDevices')),
      one('rule', rules.title, [{id: tagId('rule', 'all'), label: t('conn.allRules')}, ...rules.items], rules.value, t('ui.filterRules'))
    ]
  };
}

// The states before a connection is established say little by name, so each is explained beside the status: the
// three steps are listed together because a connection held at one of them is read against the others.
const pendingStates = {
  observed: ['conn.state.observed', 'conn.stateHelp.observed'],
  routing: ['conn.state.routing', 'conn.stateHelp.routing'],
  dialing: ['conn.state.dialing', 'conn.stateHelp.dialing']
} as const satisfies Record<string, [Key, Key]>;
export function connectionStateHelp(state: Connection['state'], t: LabelFn): Help | null {
  if (!Object.hasOwn(pendingStates, state)) return null;
  return {title: t('ui.state'), text: Object.values(pendingStates).map(([label, help]) => t('ui.valuePair', {label: t(label), value: t(help)}))};
}

export const closableState = (state: Connection['state']) => state === 'active' || state === 'dialing' || state === 'routing';

// The trace of a connection's target, from its source and process; null when it has neither a domain nor an address.
export const connectionTrace = (current: Connection & {network: string}) =>
  current.domain || sourceIp(current.dst)
    ? traceQuery({
        network: current.network === 'udp' ? 'udp' : 'tcp',
        domain: current.domain ?? '',
        dst_ip: sourceIp(current.dst),
        dst_port: addressPort(current.dst),
        src_ip: sourceIp(current.src),
        src_port: addressPort(current.src),
        pname: current.pname ?? ''
      })
    : null;

export function connectionDetail(
  current: (Connection & {network: string}) | undefined,
  locale: string,
  t: LabelFn,
  names: OutboundNames,
  rulesListed: boolean,
  subscriptions?: OutboundNames
) {
  // The subscription the chain's node came from, on a row of its own under the chain.
  const subscription = (current && nodeSubscription(current, subscriptions)) ?? null;
  const sections = current && connectionDetails(current, locale);
  return current && sections
    ? {
        id: current.id,
        title: current.domain || current.dst || current.id,
        tone: current.state === 'blocked' || current.state === 'failed' ? ('err' as const) : current.state === 'active' ? ('ok' as const) : ('info' as const),
        status: t('ui.aside', {text: enumLabel(connectionStates, current.state, t), note: current.network.toUpperCase()}),
        // A built-in outbound is its own chain, so the chain adds a row only for a group's route.
        chain: isBuiltinOutbound(current.outbound) ? null : current.chain.length ? chainLabel(current, t, names) : null,
        subscription,
        outbound: known(current.outbound),
        rule: current.rule_expression ? {expression: current.rule_expression, href: ruleHref(current.rule_id, rulesListed)} : null,
        sections: {
          connection: sections.connection.map(
            ([key, value]) =>
              [t(key), typeof value === 'string' || 'ip' in value || 'mac' in value ? value : t(value.key, value.params)] as [
                string,
                string | Destination | DeviceMac
              ]
          ),
          traffic: sections.traffic.map(([key, value]) => [t(key), value] as [string, Amount]),
          provenance: sections.provenance.map(([key, value]) => [t(key), typeof value === 'string' ? value : t(value.key, value.params)] as [string, string])
        },
        flowQuery: within('', {tab: 'records', ...(current.flow_id ? {id: current.flow_id} : {connection_id: current.id})}),
        traceQuery: connectionTrace(current),
        source: current.src ? (sourceIp(current.src) ?? current.src) : null,
        mac: current.src_mac ?? null,
        closable: closableState(current.state),
        // An ebpf-only observation is kernel-forwarded: the backend has no userspace transport to cancel.
        closeReason: current.observed_by === 'ebpf' ? t('conn.notClosable') : null,
        stateHelp: connectionStateHelp(current.state, t)
      }
    : null;
}

export function connectionsExport(shown: Array<Connection & {network: string}>, names: OutboundNames) {
  return (
    [
      csvLine(['id', 'target', 'domain', 'source', 'network', 'state', 'outbound', 'chain', 'rule', 'upload_bytes', 'download_bytes', 'started_at']),
      ...shown.map(c =>
        csvLine([
          c.id,
          c.dst,
          c.domain,
          c.src,
          c.network,
          c.state,
          c.outbound,
          chainNames(c.chain, names).join(' > '),
          c.rule_expression,
          c.upload_bytes,
          c.download_bytes,
          c.started_at
        ])
      )
    ].join('\n') + '\n'
  );
}

// The contract's bulk close selects every live connection of a network, source address and MAC; anything narrower (an
// outbound, rule or text filter, or a truncated list) closes the listed ids one by one. The ids travel with the
// bulk query so a 413 from the advertised limit can fall back to them without widening the confirmed scope.
export type CloseSelection = {ids: string[]; query?: NonNullable<BulkCloseQuery>};
export function closeSelection(
  shown: Connection[],
  scope: {network: string; src: string | undefined; mac?: string; narrowed: boolean; truncated: boolean; bulkLimit: number | null | undefined}
): CloseSelection {
  const ids = shown.map(c => c.id);
  const overLimit = scope.bulkLimit != null && ids.length > scope.bulkLimit;
  return scope.narrowed || scope.truncated || overLimit
    ? {ids}
    : {ids, query: {type: scope.network as 'all' | 'tcp' | 'udp', src: scope.src, mac: scope.mac, all: true}};
}

type SummaryFact = {id: 'listed' | 'total' | 'up' | 'down'; label: string; value: string; caption?: string};
// The list's summary: the connections listed after every filter, with the traffic they moved, beside the backend's
// count. That count honours only the source and MAC filters, so it is labelled apart. A truncated list holds only some
// connections, so it shows the counts alone: its traffic would be a partial sum. A connection with no rate adds none.
// Before the first snapshot each tile reads "—" and keeps its caption, so the Skeleton holds the loaded height.
export function connectionsSummary(shown: Connection[], data: ConnectionList | undefined, locale: string, t: LabelFn): SummaryFact[] {
  const count = (n: number | undefined) => (n === undefined ? '—' : formatNumber(n, locale));
  const facts: SummaryFact[] = [
    {id: 'listed', label: t('conn.summary.listed'), value: count(data && shown.length)},
    {
      id: 'total',
      label: t('conn.summary.total'),
      value: count(data && data.total_tcp + data.total_udp),
      // By protocol, whose names stay untranslated.
      caption: data ? ['TCP ' + count(data.total_tcp), 'UDP ' + count(data.total_udp)].join(t('ui.separator')) : '—'
    }
  ];
  if (!data) return [...facts, {id: 'up', label: t('ui.upload'), value: '—', caption: '—'}, {id: 'down', label: t('ui.download'), value: '—', caption: '—'}];
  if (data.truncated) return facts;
  const rate = (values: Array<string | null>) => {
    const known = values.flatMap(value => {
      const parsed = parseU64(value);
      return parsed === null ? [] : [parsed];
    });
    return known.length ? formatRate(addU64(...known), locale) : '—';
  };
  return [
    ...facts,
    {
      id: 'up',
      label: t('ui.upload'),
      value: formatBytes(addU64(...shown.map(c => c.upload_bytes)), locale),
      caption: rate(shown.map(c => c.upload_bytes_per_second))
    },
    {
      id: 'down',
      label: t('ui.download'),
      value: formatBytes(addU64(...shown.map(c => c.download_bytes)), locale),
      caption: rate(shown.map(c => c.download_bytes_per_second))
    }
  ];
}
