import type {Group, Node, Provider} from '../src/api/model';
import {ago} from './fixtures/clock';
import {uuid} from '../src/api/hash';
import {blockFields, quote, scanConfig, unquote} from '../src/dae/text';
import {nestedIn, nameText, readGroupEntries, writeGroupEntry} from '../src/dae/groups';
import {groupAdmits} from '../src/dae/groupFilters';
import {policyKind} from '../src/dae/vocab';
import {readSubscriptionEntries} from '../src/dae/subscriptions';
import {readChainEntries} from '../src/dae/nodes';
import {displayUrl} from './common';
import {groupCapabilities, groupConfig} from './groupDefaults';
import {resolveLeaf, scoreLatency} from './control';

// honk's mapping: an absent or empty claim is raw TCP, splithttp is xhttp, anything else unknown reports nothing.
const canonicalTransports = new Map([
  ['', 'tcp'],
  ['tcp', 'tcp'],
  ['ws', 'ws'],
  ['grpc', 'grpc'],
  ['xhttp', 'xhttp'],
  ['splithttp', 'xhttp']
]);

function streamTransport(link: string, protocol: string) {
  try {
    if (protocol === 'vmess') return canonicalTransports.get(JSON.parse(atob(link.slice('vmess://'.length))).net ?? '') ?? null;
    if (protocol === 'vless' || protocol === 'trojan') return canonicalTransports.get(new URL(link).searchParams.get('type') ?? '') ?? null;
  } catch {
    // An unparsable link carries no transport.
  }
  return null;
}

// The endpoint a share link names; a link that does not parse names none, as honk reports for an unreadable one.
function endpoint(link: string): Pick<Node, 'server' | 'port' | 'tls'> {
  try {
    const url = new URL(link);
    const port = url.port ? Number(url.port) : null;
    const security = url.searchParams.get('security');
    const tls = security ? security !== 'none' : ['trojan:', 'anytls:', 'hysteria2:', 'tuic:'].includes(url.protocol);
    return {server: url.hostname || null, port, tls};
  } catch {
    return {server: null, port: null, tls: null};
  }
}

// A Score group's counters since the engine started: its trials, its last switch and how far it has evaluated its
// candidates, scaled by its member count so each group reads its own.
function scoreCounters(size: number): NonNullable<Group['runtime']['score']> {
  const started = 180 * size + 412;
  return {
    connections_started: String(started),
    trials_succeeded: String(Math.round(started * 0.31)),
    trials_failed: String(Math.round(started * 0.04)),
    trials_cancelled: String(Math.round(started * 0.02)),
    last_switch_reason: 'slow_escape',
    last_switch_at: ago(1260 + size * 7),
    canary_rollbacks: String(size % 3),
    coverage: {candidates: size, evaluated: Math.max(0, size - 2), unevaluated: Math.min(size, 2), pending: 0}
  };
}
// What a Score group reports of the member at `index` of its `size`, the best first and the rest by latency. The third keeps failing, so it is
// excluded; the last two are not evaluated yet. Only the first, second and fourth carried enough traffic lately for rates.
function scoreReport(node: Node, index: number, size: number): Partial<Group['members'][number]> {
  if (index >= size - 2) return unmeasured;
  const failing = index === 2;
  const busy = index < 4 && !failing;
  const latency = node.health.find(h => h.transport === 'tcp')?.latency_ms ?? null;
  return {
    probe_rtt_ms: latency === null ? null : Math.round(latency),
    fail_streak: failing ? 3 : 0,
    avoided_targets: failing ? 2 : 0,
    sustained_tx_bps: busy ? String(9_600_000 - index * 1_200_000) : null,
    sustained_rx_bps: busy ? String(184_000_000 - index * 22_000_000) : null,
    coverage: failing ? {state: 'excluded', usable: false, question: 'recovery'} : {state: 'evaluated', usable: true, question: 'none'}
  };
}
// honk measures leaves only, so a nested group reads like a member without a report.
const unmeasured: Partial<Group['members'][number]> = {
  probe_rtt_ms: null,
  fail_streak: null,
  avoided_targets: null,
  sustained_tx_bps: null,
  sustained_rx_bps: null,
  coverage: {state: 'unevaluated', usable: false, question: 'none'}
};
export function activateInventory(
  text: string,
  revision: string,
  nodes: Node[],
  groups: Group[],
  providers: Provider[],
  newGroupId: (name: string) => string = uuid
) {
  const {blocks, tokens} = scanConfig(text);
  const fields = (section: string) => blocks.filter(block => block.name === section).flatMap(block => blockFields(text, block, tokens));
  const subscriptions = readSubscriptionEntries(text);
  const providerIds = new Set(subscriptions.map(entry => entry.tag));
  const inline = fields('node');
  const inlineNames = new Set(inline.map(field => field.name));
  const chains = new Map(readChainEntries(text).map(chain => [chain.name, chain.hops.map(hop => hop.name)]));
  const nextNodes = nodes.filter(node => (node.provider_id === 'inline' ? inlineNames.has(node.name) : providerIds.has(node.provider_id!)));
  for (const field of inline) {
    const link = unquote(field.value);
    const protocol = chains.has(field.name) ? 'chain' : link.split(':')[0];
    const stream_transport = streamTransport(link, protocol);
    const reach = chains.has(field.name) ? {server: null, port: null, tls: null, hops: chains.get(field.name)!} : {...endpoint(link), hops: null};
    const existing = nextNodes.find(node => node.provider_id === 'inline' && node.name === field.name);
    if (existing) Object.assign(existing, {protocol, stream_transport, ...reach});
    else
      nextNodes.push({
        id: field.name,
        name: field.name,
        protocol,
        ...reach,
        stream_transport,
        provider_id: 'inline',
        subscription_tag: null,
        group_ids: [],
        health: []
      });
  }
  const nextProviders = providers.filter(provider => provider.kind === 'inline' || providerIds.has(provider.name));
  for (const entry of subscriptions) {
    const url_redacted = displayUrl(entry.url);
    const existing = nextProviders.find(provider => provider.name === entry.tag);
    if (existing) {
      existing.url_redacted = url_redacted;
      continue;
    }
    nextProviders.push({
      id: entry.tag,
      name: entry.tag,
      kind: 'subscription',
      url_redacted,
      format: null,
      user_agent: null,
      node_count: 0,
      updated_at: null,
      expires_at: null,
      traffic: null,
      status: 'stale',
      last_error: null
    });
  }
  const declarations = readGroupEntries(text);
  // Only the last declaration of a name is visible, in configuration order.
  const entries = declarations.filter((entry, index) => !declarations.slice(index + 1).some(later => later.name === entry.name));
  const ids = new Map(entries.map(entry => [entry.name, groups.find(group => group.name === entry.name)?.id ?? newGroupId(entry.name)]));
  const memberships = new Map(nextNodes.map(node => [node.id, [] as string[]]));
  const nextGroups = entries.map((entry): Group => {
    const previous = groups.find(group => group.name === entry.name);
    const memberNodes = nextNodes.filter(node => groupAdmits(entry.filters, node));
    const members: Group['members'] = [
      ...nestedIn(entry)
        .filter(name => entries.some(group => group.name === name))
        .map(name => ({id: ids.get(name)!, name, kind: 'group' as const})),
      ...memberNodes.map(node => ({id: node.id, name: node.name, kind: 'node' as const}))
    ];
    for (const node of memberNodes) memberships.get(node.id)!.push(ids.get(entry.name)!);
    const native = entry.policy ?? 'fixed(0)';
    const kind = policyKind(native) ?? 'selector';
    const config = groupConfig(kind);
    config.member_ids = members.map(member => member.id);
    const block = blocks
      .filter(block => block.name === 'group')
      .flatMap(block => block.children)
      .filter(block => block.name === entry.name)
      .at(-1)!;
    for (const field of blockFields(text, block, tokens)) {
      // honk's own keys: `default` names a member by its tag, `final` an outbound.
      if (field.name === 'default') config.default_member_id = members.find(member => member.name === unquote(field.value))?.id ?? null;
      if (field.name === 'final') config.final_outbound = unquote(field.value);
      if (!(field.name in config)) continue;
      const value = unquote(field.value);
      Object.assign(config, {
        [field.name]:
          value === 'null'
            ? null
            : field.name === 'interrupt_connections'
              ? value === 'true'
              : ['check_interval', 'tolerance', 'idle_timeout'].includes(field.name)
                ? Number(value)
                : value
      });
    }
    // Without a default, a fixed policy starts on the member it numbers.
    // The automatic policies other than Score take the lowest latest latency.
    const latest = (node: Node) => node.health.find(h => h.transport === 'tcp')?.latency_ms ?? Infinity;
    const sorting = kind === 'score' ? scoreLatency : latest;
    if (kind === 'score') {
      const best = [...memberNodes].sort((a, b) => sorting(a) - sorting(b))[0];
      const listed = memberNodes.filter(node => node !== best).sort((a, b) => latest(a) - latest(b));
      if (best) listed.unshift(best);
      const reports = new Map(listed.map((node, index) => [node.id, scoreReport(node, index, listed.length)]));
      for (const member of members) Object.assign(member, reports.get(member.id) ?? unmeasured);
    }
    const fastest =
      kind !== 'selector'
        ? memberNodes.filter(node => node.health.some(h => h.transport === 'tcp' && h.state === 'healthy')).sort((a, b) => sorting(a) - sorting(b))[0]?.id
        : undefined;
    const fixed = kind === 'selector' ? members[Number(/^fixed\((\d+)\)$/.exec(native)?.[1] ?? 0)]?.id : undefined;
    const selection: Group['runtime']['selection'] = {tcp: null, udp: null};
    for (const network of ['tcp', 'udp'] as const) {
      const old = previous?.runtime.selection[network];
      const id = old && members.some(member => member.id === old.member_id) ? old.member_id : (config.default_member_id ?? fixed ?? fastest ?? members[0]?.id);
      if (id) selection[network] = {member_id: id, resolved_leaf_node_id: id, source: kind === 'selector' ? 'runtime' : 'policy'};
    }
    return {
      id: ids.get(entry.name)!,
      name: entry.name,
      icon: previous?.icon ?? null,
      config_revision: revision,
      policy: {kind, native},
      config,
      members,
      runtime: {
        selection,
        health: memberNodes.flatMap(node =>
          node.health.map(health => ({
            // Without a probe of the group's own, honk lists each member node's samples with their averages. It gives no
            // ranking.
            ...health,
            member_id: node.id,
            resolved_leaf_node_id: node.id,
            sorting_latency_ms: null,
            ranking: null
          }))
        ),
        ...(kind === 'score' && {score: previous?.runtime.score ?? scoreCounters(memberNodes.length)})
      },
      capabilities: groupCapabilities(kind)
    };
  });
  for (const group of nextGroups) {
    for (const network of ['tcp', 'udp'] as const) {
      const selection = group.runtime.selection[network];
      if (selection) selection.resolved_leaf_node_id = resolveLeaf(selection.member_id, network, nextNodes, nextGroups)?.id ?? null;
    }
  }
  for (const node of nextNodes) node.group_ids = memberships.get(node.id)!;
  for (const provider of nextProviders) provider.node_count = nextNodes.filter(node => node.provider_id === provider.id).length;
  // Like honk, a subscription reports the route its fetches take: empty or `routing` follows the rules, `direct` goes
  // straight out, and anything else names a group.
  const routes = new Map(subscriptions.map(entry => [entry.tag, entry.route]));
  for (const provider of nextProviders) {
    if (provider.kind !== 'subscription') continue;
    const route = routes.get(provider.name) || 'routing';
    provider.download =
      route === 'routing' || route === 'direct'
        ? {route, group_id: null}
        : {route: 'group', group_id: nextGroups.find(group => group.name === route)?.id ?? null};
  }
  nodes.splice(0, nodes.length, ...nextNodes);
  groups.splice(0, groups.length, ...nextGroups);
  providers.splice(0, providers.length, ...nextProviders);
}

export function writeGroupConfig(text: string, name: string, update: Pick<Group, 'policy' | 'config' | 'members'>): string {
  const entry = readGroupEntries(text)
    .filter(entry => entry.name === name)
    .at(-1)!;
  // The API's default_member_id and final_outbound are the native `default` member tag and `final` outbound.
  const {default_member_id, final_outbound, ...config} = update.config;
  const member = update.members.find(member => member.id === default_member_id)?.name ?? null;
  text = writeGroupEntry(text, name, {
    filters: entry.filters,
    policy: update.policy.native,
    default: nameText(member, entry.default),
    final: nameText(final_outbound, entry.final)
  });
  const {blocks, tokens} = scanConfig(text);
  const block = blocks
    .filter(block => block.name === 'group')
    .flatMap(block => block.children)
    .filter(block => block.name === name)
    .at(-1)!;
  const existing = blockFields(text, block, tokens).filter(field => field.name in config);
  const values = Object.entries(config)
    .map(([key, value]) => `${key}: ${typeof value === 'string' ? quote(value) : String(value)}`)
    .join('\n    ');
  text = text.slice(0, block.close) + '\n    ' + values + '\n  ' + text.slice(block.close);
  for (const field of existing.reverse()) text = text.slice(0, field.from) + text.slice(field.to);
  return text;
}
