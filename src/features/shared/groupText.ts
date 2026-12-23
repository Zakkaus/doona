import type {ConfigSource, Group, HealthObservation, Node} from '../../api/model';
import {isWritableName, nestedIn, readGroupEntries, type GroupEntry} from '../../dae/groups';
import {tunnelDialable} from '../../dae/nodes';
import {unquote} from '../../dae/text';
import {backendCode} from '../../i18n/backend';
import {builtinOutboundNames} from '../../dae/vocab';
import {formatLatency} from '../../i18n/format';
import type {Key, Translator} from '../../i18n';
import {latencyTone, type NodeStatus} from '../../ui/ui';
import type {SearchItem, SearchSection} from '../../ui/SearchSelect';
import {manualPolicy} from './policyText';
import {errorText} from '../../api/error';
import {healthMillis} from '../../api/selectors';
export const groupConfigLabels = {
  default_member_id: 'policy.cfg.defaultMember',
  final_outbound: 'policy.cfg.finalOutbound',
  check_url: 'policy.cfg.checkUrl',
  check_interval: 'policy.cfg.checkInterval',
  tolerance: 'policy.cfg.tolerance',
  idle_timeout: 'policy.cfg.idleTimeout',
  interrupt_connections: 'policy.cfg.interruptConnections',
  member_ids: 'policy.cfg.members',
  exit: 'groups.exit.label',
  tcp_udp_affinity: 'policy.cfg.tcpUdpAffinity'
} as const satisfies Record<string, Key>;
// The default member and final outbound, which the edit dialog offers under the filters when the backend lists them as
// writable. The file names both by tag: a member's name, and a node, group, direct or block. honk reads the default
// member only under manual selection, so it follows `policy`, the one the dialog has selected.
const routeFieldOrder = ['default_member_id', 'final_outbound'] as const;
export type RouteField = (typeof routeFieldOrder)[number];
export const routeFields = (g: Group | undefined, policy: string | null): RouteField[] =>
  g ? routeFieldOrder.filter(field => g.capabilities.mutable_config.includes(field) && (field !== 'default_member_id' || manualPolicy(policy))) : [];
// Picker ids carry the value behind a prefix, so None cannot collide with a name.
export const routeChoiceId = (value: string | null) => (value === null ? 'none' : `=${value}`);
export const routeChoiceValue = (id: string) => (id.startsWith('=') ? id.slice(1) : null);
// A value as the file writes it, read back without its quotes.
export const routeValue = (written: string | null) => (written === null ? null : unquote(written));
// A changed name must be one the file can hold; one read from the file is written back as it was.
export const routeWritable = (value: string | null, written: string | null) => value === null || value === routeValue(written) || isWritableName(value);

// What a final outbound can name, from what the page already reads: every group, every node with its latency, and
// the groups each declared group points at through `group(...)` filters and its own `final`.
export type OutboundCatalogue = {
  groups: string[];
  nodes: Array<{id: string; name: string; tcp?: number; alive?: boolean}>;
  links: ReadonlyMap<string, string[]>;
};
export function outboundLinks(owners: ReadonlyMap<string, GroupOwner>): Map<string, string[]> {
  const links = new Map<string, string[]>();
  for (const [name, owner] of owners) {
    if (owner === 'ambiguous') continue;
    const final = routeValue(owner.entry.final);
    links.set(name, [...nestedIn(owner.entry), ...(final ? [final] : [])]);
  }
  return links;
}
// The groups a final outbound of `name` must not name: the group itself, and every group that leads back to it through
// nesting or finals, which honk would resolve in a cycle and fail closed.
export function finalExcluded(name: string, links: ReadonlyMap<string, string[]>): Set<string> {
  const back = new Map<string, string[]>();
  for (const [from, targets] of links)
    for (const to of targets) {
      const parents = back.get(to);
      if (parents) parents.push(from);
      else back.set(to, [from]);
    }
  const excluded = new Set([name]);
  const queue = [name];
  while (queue.length) {
    for (const from of back.get(queue.pop()!) ?? []) {
      if (excluded.has(from)) continue;
      excluded.add(from);
      queue.push(from);
    }
  }
  return excluded;
}

const noneFirst = (values: SearchItem[], held: Array<string | null>, t: Translator): SearchSection => ({
  id: 'none',
  // A value outside the lists, such as a tag the file names that is gone, stays choosable after None.
  items: [
    {id: routeChoiceId(null), label: t('ui.none')},
    ...[...new Set(held)]
      .filter((value): value is string => value !== null && !values.some(item => item.id === routeChoiceId(value)))
      .map(value => ({id: routeChoiceId(value), label: value}))
  ]
});
// A node row's description: what its status says and the subscription it comes from, or why it cannot be chosen.
const described = (parts: Array<string | undefined>, t: Translator) => parts.filter(Boolean).join(t('ui.separator'));
const nodeTone = (node: {tcp?: number; alive?: boolean}) => (node.alive === false ? 'err' : node.tcp === undefined ? undefined : latencyTone(node.tcp));
// The final outbound's choices in sections: None, then direct and block, the groups that close no cycle, and the nodes
// with their latency as the node menus show it. `held`: the values the dialog opened with and holds now. `sources` names
// each node's subscription by node id. honk resolves a repeated name to its first declaration, and the picker's ids are
// names, so a later node of a name, or one whose name a group or built-in has, is listed disabled under an id of its own.
export function finalSections(
  name: string,
  catalogue: OutboundCatalogue,
  held: Array<string | null>,
  t: Translator,
  sources?: ReadonlyMap<string, string>
): SearchSection[] {
  const excluded = finalExcluded(name, catalogue.links);
  const taken = new Set([...builtinOutboundNames, ...catalogue.groups]);
  const listed = new Set<string>();
  const builtin = builtinOutboundNames.map(value => ({id: routeChoiceId(value), label: value}));
  const groups = catalogue.groups.filter(group => !excluded.has(group)).map(group => ({id: routeChoiceId(group), label: group}));
  const nodes = catalogue.nodes.map((node, index): SearchItem => {
    const problem = taken.has(node.name) ? t('policy.nodeNameTaken') : listed.has(node.name) ? t('policy.nodeNameRepeated') : undefined;
    listed.add(node.name);
    const source = sources?.get(node.id);
    const status = node.alive === false ? t('ui.unavailable') : node.tcp === undefined ? '—' : formatLatency(node.tcp, t);
    return {
      id: problem ? `unreachable:${index}` : routeChoiceId(node.name),
      label: node.name,
      nodeName: true,
      desc: described(problem ? [source, problem] : [status, source], t),
      tone: problem ? undefined : nodeTone(node),
      keywords: source,
      isDisabled: !!problem
    };
  });
  const all = [...builtin, ...groups, ...nodes];
  return [
    noneFirst(all, held, t),
    {id: 'builtin', title: t('policy.pickBuiltin'), items: builtin},
    {id: 'groups', title: t('policy.pickGroups'), items: groups},
    {id: 'nodes', title: t('policy.pickNodes'), items: nodes}
  ].filter(section => section.items.length);
}
// A group exit's choices: None, then each node name a proxy chain can tunnel through, as honk checks an exit. A name
// several nodes share, or one the file cannot write, is listed but disabled.
export function exitSections(nodes: readonly Node[], held: Array<string | null>, t: Translator): SearchSection[] {
  const byName = new Map<string, Node[]>();
  for (const node of nodes) {
    const same = byName.get(node.name);
    if (same) same.push(node);
    else byName.set(node.name, [node]);
  }
  const items = [...byName]
    .filter(([, matches]) => matches.some(tunnelDialable))
    .map(([name, [node, ...more]]): SearchItem => {
      const problem = more.length ? backendCode('ambiguous-group-exit-target', t) : !isWritableName(name) ? t('nodes.proxyChain.unquotable') : null;
      return {id: routeChoiceId(name), label: name, nodeName: true, desc: problem ?? node.protocol ?? '—', isDisabled: !!problem};
    });
  return [noneFirst(items, held, t), {id: 'nodes', title: t('policy.pickNodes'), items}].filter(section => section.items.length);
}
// The default member's choices: None, then the group's direct members with the status their tiles show and each node's
// subscription. honk takes the first node of a name among the members, before a group of that name: a later node is listed
// disabled, as in finalSections, and the group is left out.
export function memberSections(
  members: Array<{name: string; nodeName?: boolean; source?: string; status: NodeStatus}>,
  held: Array<string | null>,
  t: Translator
): SearchSection[] {
  const nodeNames = new Set(members.filter(member => member.nodeName).map(member => member.name));
  const listed = new Set<string>();
  const items = members.flatMap((member, index): SearchItem[] => {
    const repeated = listed.has(member.name);
    if (!member.nodeName && (repeated || nodeNames.has(member.name))) return [];
    const problem = repeated ? t('policy.nodeNameRepeated') : undefined;
    listed.add(member.name);
    const status =
      member.status.badge && member.status.text
        ? t('ui.valuePair', {label: member.status.badge, value: member.status.text})
        : member.status.text || member.status.badge;
    return [
      {
        id: problem ? `unreachable:${index}` : routeChoiceId(member.name),
        label: member.name,
        nodeName: member.nodeName,
        desc: described(problem ? [member.source, problem] : [status, member.source], t),
        tone: problem ? undefined : member.status.tone,
        keywords: member.source,
        isDisabled: !!problem
      }
    ];
  });
  return [noneFirst(items, held, t), {id: 'members', title: t('policy.pickMembers'), items}].filter(section => section.items.length);
}

export function healthStatus(health: Pick<HealthObservation, 'state' | 'latency_ms'> | undefined, t: Translator): NodeStatus {
  const ms = healthMillis(health);
  if (ms !== undefined) return {text: formatLatency(ms, t), tone: latencyTone(ms)};
  return health?.state === 'unavailable' ? {text: t('ui.unavailable'), tone: 'err'} : {text: '—'};
}

// Where a group is declared: its entry and the source whose group section holds it. 'ambiguous' when more than one
// entry declares the name, since editing one would leave the other in force.
export type GroupOwner = {entry: GroupEntry; origin: ConfigSource} | 'ambiguous';
export function groupOwners(sources: ConfigSource[]): Map<string, GroupOwner> {
  const owners = new Map<string, GroupOwner>();
  for (const origin of sources) {
    for (const entry of readGroupEntries(origin.content)) owners.set(entry.name, owners.has(entry.name) ? 'ambiguous' : {entry, origin});
  }
  return owners;
}

// A source served with its listener secret masked: honk refuses the whole file back, and changes the groups in it through
// the groups API instead.
export const holdsListenerSecret = (source: Pick<ConfigSource, 'writable' | 'read_only_reason'>) =>
  !source.writable && (source.read_only_reason === 'listener_secret_source' || source.read_only_reason === 'listener_secret_in_content');

// Why a group's Edit is disabled, or null when it can open: the configuration is read, the group is declared once, and
// the declaring source is writable and complete. `complete` is undefined while its digest is being checked. A failed
// fetch explains a missing declaration better than its absence does.
export function editBlocked(
  owner: GroupOwner | undefined,
  state: {loaded: boolean; complete: boolean | undefined; error: Error | null},
  t: Translator
): string | null {
  if (state.error) return errorText(state.error, t);
  if (!state.loaded) return t('policy.editNoConfig');
  if (!owner) return t('policy.editNoEntry');
  if (owner === 'ambiguous') return t('policy.editAmbiguous');
  if (!owner.origin.writable) return t('policy.editReadOnly', {file: owner.origin.path});
  if (state.complete === undefined) return t('policy.editNoConfig');
  return state.complete ? null : t('config.incomplete');
}
