import {groupConfigLabels, healthStatus, type OutboundCatalogue} from '../shared/groupText';
import {compareNames} from '../../i18n/format';
import {enumLabel} from '../../i18n/enum';
import type {Group, HealthObservation, JsonPatch, Node, ProbeResult, Provider} from '../../api/model';
import type {Engine} from '../../api/engines';
import type {Key} from '../../i18n';
import {compareLatency, foldFamilies, healthMillis, measured, safeHttpUrl, type MessageRef} from '../../api/selectors';
import {groupPolicyText} from '../shared/policyText';
import {formatList, formatNumber, type Lang, type Translator} from '../../i18n';
import type {Help, NodeStatus, KvItem} from '../../ui/ui';
import {builtinOutboundNames} from '../../dae/vocab';
import {regionOf} from '../shared/geo';
import type {PartialProbeError} from '../../store/groups';
import {ApiError, errorText} from '../../api/error';
import {within} from '../../shell/route';
import {subscriptionNames} from '../shared/subscriptionNames';
import type {SubscriptionText} from '../../dae/subscriptions';
const units: Record<string, Key> = {check_interval: 'ui.seconds', idle_timeout: 'ui.seconds', tolerance: 'ui.latency'};
// Known fields get a label and a unit; anything the contract adds later shows its raw name.
export function groupConfigFields(group: Group, t: Translator): Array<[Key | MessageRef, string | MessageRef]> {
  return Object.entries(group.config)
    .filter(([, value]) => value !== null)
    .map(([key, value]) => {
      const label: Key | MessageRef = (groupConfigLabels as Record<string, Key | undefined>)[key] ?? {key: 'flow.f.input', params: {name: key}};
      if (typeof value === 'boolean') return [label, {key: value ? 'ui.yes' : 'ui.no'}];
      if (typeof value === 'number' && units[key]) return [label, {key: units[key], params: {n: value}}];
      if (key === 'default_member_id') return [label, group.members.find(member => member.id === value)?.name ?? String(value)];
      if (key === 'member_ids' && Array.isArray(value))
        return [label, value.map(id => group.members.find(member => member.id === id)?.name ?? String(id)).join(t('ui.listSeparator'))];
      return [label, typeof value === 'object' ? JSON.stringify(value) : String(value)];
    });
}

// The settings the check dialog edits, in the order it shows them.
const checkFieldOrder = ['check_url', 'check_interval', 'tolerance', 'idle_timeout'] as const;
export type CheckField = (typeof checkFieldOrder)[number];
type CountField = Exclude<CheckField, 'check_url'>;
const countFields = ['check_interval', 'tolerance', 'idle_timeout'] as const satisfies readonly CountField[];
export type CheckDraft = Record<CheckField, string>;
// The check settings a group takes writes to, as its mutable_config lists them. honk leaves check_url out for a
// selector group, which it does not probe; a backend that probes one lists it.
export function checkFields(g: Group): CheckField[] {
  return checkFieldOrder.filter(field => g.capabilities.mutable_config.includes(field));
}
const countText = (value: number | null) => (value === null ? '' : String(value));
export const checkDraft = (g: Group): CheckDraft => ({
  check_url: g.config.check_url ?? '',
  check_interval: countText(g.config.check_interval),
  tolerance: countText(g.config.tolerance),
  idle_timeout: countText(g.config.idle_timeout)
});
// A tolerance the group leaves unset opens as an empty field; while it stays empty its caption says the engine default
// applies, in place of the help.
export const checkUnset = (g: Group, field: CheckField, value: string) => field === 'tolerance' && g.config.tolerance === null && value === '';
// `theirs`: the fields both the user and the group changed since the dialog opened, with the group's value.
export type CheckEditDraft = {base: CheckDraft; value: CheckDraft; theirs: Partial<CheckDraft>};
// After a save refused as conflicting, a field only the group changed takes its current value and a field the user
// changed keeps the edit, with the group's value beside it. The current values become the base the next save tests
// against, so saving again replaces the group's value with the user's.
export function checkRebase(draft: CheckEditDraft, current: CheckDraft): CheckEditDraft {
  const value = {...draft.value};
  const theirs = {...draft.theirs};
  for (const field of checkFieldOrder) {
    if (current[field] === draft.base[field]) continue;
    if (draft.value[field] === draft.base[field]) value[field] = current[field];
    else if (draft.value[field] !== current[field]) theirs[field] = current[field];
  }
  return {base: current, value, theirs};
}
// A check URL read back with a listener secret in it carries the secret as this literal (the contract's MaskedHttpUrl).
// honk tests against the unmasked value and stores the literal as written, so a masked URL is neither tested nor sent back.
const maskedUrl = (url: string) => url.includes('<redacted>');
// The contract's floor: a check interval of at least one second, a tolerance or idle timeout of zero or more.
export const countMinimum: Record<CountField, number> = {check_interval: 1, tolerance: 0, idle_timeout: 0};
// An empty field is valid: it clears the group's own value, so the global or default one applies.
export function checkInvalid(field: CheckField, value: string): boolean {
  const text = value.trim();
  if (!text) return false;
  return field === 'check_url'
    ? maskedUrl(text) || !safeHttpUrl(text)
    : !/^\d+$/.test(text) || !Number.isSafeInteger(Number(text)) || Number(text) < countMinimum[field];
}
// For each offered field the user changed from `base`, the values the dialog opened with: a test that the group still holds
// the base value, then the replace; an empty field sends null. A field the user left alone is not sent, so a change another
// client made to it in the meantime is kept, and one made to a changed field fails the test with 409 instead of being overwritten.
// A masked opening check URL cannot be tested, so its replace goes alone under the request's If-Match.
export function checkPatch(g: Group, base: CheckDraft, draft: CheckDraft): JsonPatch {
  const fields = checkFields(g);
  const ops: JsonPatch = [];
  const url = (text: string) => text.trim() || null;
  const count = (text: string) => (text.trim() ? Number(text.trim()) : null);
  if (fields.includes('check_url') && url(draft.check_url) !== url(base.check_url)) {
    const path = '/config/check_url';
    if (!maskedUrl(base.check_url)) ops.push({op: 'test', path, value: url(base.check_url)});
    ops.push({op: 'replace', path, value: url(draft.check_url)});
  }
  for (const field of countFields) {
    if (!fields.includes(field) || count(draft[field]) === count(base[field])) continue;
    const path = `/config/${field}` as const;
    ops.push({op: 'test', path, value: count(base[field])}, {op: 'replace', path, value: count(draft[field])});
  }
  return ops;
}

// A partial probe says how far it got and why it stopped.
export function actionErrorText(error: Error, t: Translator, showRequestId = true): string {
  if (!('partialResult' in error)) return errorText(error, t, showRequestId);
  const {completed, total, cause} = error as PartialProbeError;
  const progress = t('policy.probePartial', {done: completed, n: total, error: errorText(cause, t, showRequestId)});
  return t('ui.valuePair', {label: errorText(error, t, showRequestId), value: progress});
}
// What a refused group delete says still names the group, one line each: groups and subscriptions by the names the
// page has for their ids, routing rules by their 1-based place, and DNS upstreams and download routes as written.
type Named = ReadonlyArray<{id: string; name: string}>;
export function groupReferenceLines(error: unknown, groups: Named, providers: Named, t: Translator): string[] | undefined {
  if (!(error instanceof ApiError && error.status === 409 && error.code === 'state_conflict')) return undefined;
  const details = (error.details ?? {}) as Record<string, unknown>;
  const list = (key: string, line: (item: string) => string) => {
    const value = details[key];
    return Array.isArray(value) ? value.map(item => line(String(item))) : [];
  };
  const nameOf = (items: Named, id: string) => items.find(item => item.id === id)?.name ?? id;
  const lines = [
    ...list('routing_rules', n => t('policy.deleteRef.rule', {n})),
    ...(details.routing_fallback === true ? [t('policy.deleteRef.fallback')] : []),
    ...list('dns_upstreams', name => t('policy.deleteRef.upstream', {name})),
    ...list('groups', id => t('policy.deleteRef.group', {name: nameOf(groups, id)})),
    ...list('download_routes', path => t('policy.deleteRef.download', {path})),
    ...list('providers', id => t('policy.deleteRef.subscription', {name: nameOf(providers, id)}))
  ];
  return lines.length ? lines : undefined;
}
const unknownReasons = new Map<string | null, Key>([
  ['deadline', 'policy.probeReason.deadline'],
  ['address_unavailable', 'policy.probeReason.address'],
  ['cancelled', 'policy.probeReason.cancelled']
]);
// Count each member once, its address families folded as its tile folds them; an unknown member counts under the error
// of the row that decided its state.
export function probeSummary(result: ProbeResult, t: Translator, lang: Lang): string {
  const rows = new Map<string, ProbeResult['results']>();
  for (const item of result.results.filter(measured)) rows.set(item.member_id, [...(rows.get(item.member_id) ?? []), item]);
  const folded = [...rows.values()].map(items => foldFamilies(items));
  const states = folded.map(row => row?.state);
  const unknown = folded.filter(row => row?.state === 'unknown').map(row => unknownReasons.get(row!.error) ?? 'policy.probeReason.other');
  const reasons = [...unknownReasons.values(), 'policy.probeReason.other' as const]
    .map(key => ({key, n: unknown.filter(reason => reason === key).length}))
    .filter(({n}) => n > 0)
    .map(({key, n}) => t(key, {n}));
  return t(result.selection_changed.tcp || result.selection_changed.udp ? 'policy.probeChanged' : 'policy.probeUnchanged', {
    healthy: states.filter(s => s === 'healthy').length,
    unavailable: states.filter(s => s === 'unavailable').length,
    unknown: reasons.length ? t('policy.probeUnknownWhy', {n: unknown.length, reasons: formatList(lang, reasons)}) : unknown.length
  });
}

export type MemberView = {
  nodeName: boolean;
  id: string;
  name: string;
  tcp?: number;
  unavailable: boolean;
  healthy: boolean;
  status: NodeStatus;
  description: string;
  // The subscription a node member comes from, as the nodes page names it.
  source?: string;
  region: string;
};
// The subscription each node comes from, by node id, named as the nodes page names it; other nodes are left out.
export function subscriptionSources(providers: readonly Provider[], nodes: readonly Node[], entries: readonly SubscriptionText[]) {
  const names = subscriptionNames(providers, nodes, entries);
  return new Map(nodes.flatMap(node => (node.provider_id && names.has(node.provider_id) ? [[node.id, names.get(node.provider_id)!] as const] : [])));
}
const purposes: Record<HealthObservation['purpose'], Key> = {data: 'policy.purpose.data', dns: 'nav.dns', shared: 'policy.purpose.shared'};
// The tile's status slot: a latency with its tone, or the state when there is no latency. A group member adds its
// badge and shows a status only when it has an observation.
function memberStatus(member: {kind: string; health?: HealthObservation}, t: Translator): NodeStatus {
  if (member.kind === 'group') return {...(member.health ? healthStatus(member.health, t) : {text: ''}), badge: t('ui.group')};
  return healthStatus(member.health, t);
}
// `sources` maps a node's id to the subscription it comes from, which tells same-named nodes apart.
export function memberViews(
  members: Array<Group['members'][number] & {health?: HealthObservation}>,
  t: Translator,
  sources?: ReadonlyMap<string, string>
): MemberView[] {
  return members.map(member => {
    const source = member.kind === 'node' ? sources?.get(member.id) : undefined;
    // Only an observation other than the usual TCP on the data path says how it was made.
    const via =
      member.health && (member.health.transport !== 'tcp' || member.health.purpose !== 'data')
        ? t('policy.observedVia', {
            transport: t(member.health.transport === 'udp' ? 'ui.udp' : 'ui.tcp'),
            purpose: enumLabel(purposes, member.health.purpose, t)
          })
        : undefined;
    return {
      id: member.id,
      name: member.name,
      nodeName: member.kind === 'node',
      tcp: healthMillis(member.health),
      unavailable: member.health?.state === 'unavailable',
      healthy: member.health?.state === 'healthy',
      status: memberStatus(member, t),
      description: [source, via].filter(Boolean).join(t('ui.separator')) || ' ',
      source,
      region: regionOf(member.name) ?? '?'
    };
  });
}
// Which filter a group falls under: manual when the backend runs it as a selector, whose member is picked by hand, and
// automatic for every other policy it lists. The contract's kind is honk's own reading of the policy, so a spelling
// doona does not know still lands on the right side.
type GroupKind = 'manual' | 'auto';
type KindFilter = GroupKind | 'all';
export const groupKind = (policy: Pick<Group['policy'], 'kind'>): GroupKind => (policy.kind === 'selector' ? 'manual' : 'auto');
// The filter a query asks for; anything else shows every group.
export const kindFilter = (value: string | null): KindFilter => (value === 'manual' || value === 'auto' ? value : 'all');
export const kindQuery = (query: string, next: string) => within(query, {kind: kindFilter(next) === 'all' ? null : kindFilter(next), group: null});
// The groups the filter shows and its choices with their counts. A link to a group the filter would hide shows every
// group instead, so the link still lands on it.
export function kindView<T extends {id: string; kind: GroupKind}>(cards: T[], requested: KindFilter, focus: string | null, t: Translator) {
  const target = focus === null ? undefined : cards.find(card => card.id === focus);
  const kind: KindFilter = target && requested !== 'all' && target.kind !== requested ? 'all' : requested;
  const manual = cards.filter(card => card.kind === 'manual').length;
  const shown = kind === 'all' ? cards : cards.filter(card => card.kind === kind);
  return {
    kind,
    shown,
    items: [
      ['all', t('ui.allCount', {n: cards.length})],
      ['manual', t('policy.kind.manual', {n: manual})],
      ['auto', t('policy.kind.auto', {n: cards.length - manual})]
    ] as Array<[KindFilter, string]>,
    // Only a filter can leave the list empty here; no groups at all has its own message.
    empty: cards.length && !shown.length ? t(kind === 'manual' ? 'policy.kind.noManual' : 'policy.kind.noAuto') : null
  };
}
// The card whose editor is open, kept while its group is listed and returned as gone once the list drops it, removed or
// renamed elsewhere; a group back under the same id is listed again.
export function editedCard<T extends {id: string}>(cards: T[], editing: string | null, kept: T | null): {kept: T | null; gone: T | null} {
  const live = editing === null ? undefined : cards.find(card => card.id === editing);
  if (live) return {kept: live, gone: null};
  return editing !== null && kept?.id === editing ? {kept, gone: kept} : {kept: null, gone: null};
}
// A folded group's one line: the member in place, or each network's when they differ, which the card marks with the
// network's name. The card's header already counts the available members.
export type SelectionSummary = {text: string} | {tcp: string; udp: string};
export function selectionSummary(g: Pick<Group, 'runtime'>, members: MemberView[], t: Translator, renderName?: (id: string) => string): SelectionSummary {
  const name = renderName ?? ((id: string) => members.find(member => member.id === id)?.name ?? id);
  const tcp = g.runtime.selection.tcp?.member_id;
  const udp = g.runtime.selection.udp?.member_id;
  if (tcp && udp && tcp !== udp) return {tcp: name(tcp), udp: name(udp)};
  const id = tcp ?? udp;
  return {text: t('policy.summary', {member: id ? name(id) : t('policy.noneSelected')})};
}
export function policyCardView(
  g: Group,
  members: MemberView[],
  network: 'both' | 'tcp' | 'udp',
  t: Translator,
  outbounds?: OutboundCatalogue,
  engine: Engine['id'] = 'honk'
) {
  const tcp = g.runtime.selection.tcp?.member_id;
  const udp = g.runtime.selection.udp?.member_id;
  const selectable = g.policy.kind === 'selector' && g.capabilities.can_select;
  const overridable = !selectable && g.capabilities.can_override;
  const pinned = overridable && [g.runtime.selection.tcp, g.runtime.selection.udp].some(item => item?.source === 'override');
  const interruptable = g.capabilities.mutable_config.includes('interrupt_connections');
  const healthy = members.filter(member => member.healthy).length;
  const down = members.filter(member => member.unavailable).length;
  const untested = members.length - healthy - down;
  return {
    id: g.id,
    name: g.name,
    policy: groupPolicyText(g.policy, t, engine),
    selected: network === 'tcp' ? tcp : network === 'udp' ? udp : tcp === udp ? tcp : undefined,
    // Both networks on different members: neither is the selection, so each is marked with the network it carries.
    marks: network === 'both' && tcp && udp && tcp !== udp ? {[tcp]: t('ui.tcp'), [udp]: t('ui.udp')} : undefined,
    selectable,
    overridable,
    pinned,
    automatic: groupKind(g.policy) === 'auto',
    interruptable,
    interrupt: g.config.interrupt_connections === true,
    // null: the group sets no value and the engine's default applies.
    interruptUnset: g.config.interrupt_connections === null,
    showNetwork: selectable || overridable || tcp !== udp,
    networkLabel: t('policy.network', {name: g.name}),
    healthy: t('policy.healthy', {n: healthy}),
    down: down ? t('policy.down', {n: down}) : null,
    untested: untested ? t('policy.untested', {n: untested}) : null,
    fields: groupConfigFields(g, t)
      .filter(([key]) => !(interruptable && key === 'policy.cfg.interruptConnections'))
      .map(([key, value]): KvItem => ({
        label: typeof key === 'string' ? t(key) : t(key.key, key.params),
        nodeName:
          (key === 'policy.cfg.defaultMember' && g.members.some(member => member.id === g.config.default_member_id && member.kind === 'node')) ||
          (key === 'policy.cfg.finalOutbound' &&
            !builtinOutboundNames.some(name => name === g.config.final_outbound) &&
            !outbounds?.groups.includes(g.config.final_outbound ?? '') &&
            !!outbounds?.nodes.some(node => node.name === g.config.final_outbound)),
        value: typeof value === 'string' ? value : t(value.key, value.params)
      }))
  };
}

export function nodeGridView(
  nodes: MemberView[],
  filter: {q: string; region: string; sort: string; aliveOnly: boolean},
  contains: (value: string, query: string) => boolean,
  t: Translator,
  locale: string
) {
  const big = nodes.length > 12;
  const counts = new Map<string, number>();
  for (const node of nodes) counts.set(node.region, (counts.get(node.region) ?? 0) + 1);
  // The saved region may have no node in this group: list them all then, and keep the choice for the other groups.
  const region = counts.has(filter.region) ? filter.region : 'all';
  const shown = big
    ? nodes.filter(
        node =>
          (!filter.q || contains(node.name, filter.q) || (!!node.source && contains(node.source, filter.q))) &&
          (region === 'all' || node.region === region) &&
          (!filter.aliveOnly || node.healthy)
      )
    : nodes;
  if (big && filter.sort === 'latency') shown.sort((a, b) => compareLatency(a.tcp, b.tcp));
  else if (big && filter.sort === 'name') shown.sort((a, b) => compareNames(locale)(a.name, b.name));
  const down = shown.filter(node => node.unavailable).length;
  return {
    big,
    shown,
    region,
    regions: [
      {id: 'all', label: t('policy.allRegions')},
      ...[...counts].sort((a, b) => b[1] - a[1]).map(([id, count]) => ({id, label: id === '?' ? '—' : id, desc: formatNumber(count, locale)}))
    ],
    regionLabel: region === 'all' ? t('policy.allRegions') : region === '?' ? '—' : region,
    count: down ? t('policy.membersDown', {n: shown.length, down}) : t('policy.members', {n: shown.length})
  };
}

// Why members are untested, and whether Test all can settle it: it cannot when the backend offers no TCP probe within
// its limits, or the group has no members or takes no TCP probe.
export function untestedHelp(untested: string | null, canProbe: boolean, t: Translator): Help | null {
  return untested ? {title: untested, text: [t('policy.untestedHelp'), t(canProbe ? 'policy.untestedProbe' : 'policy.untestedNoProbe')]} : null;
}

// Why a group's header actions are disabled, shown under them: Edit first, then Test all. Null while both can run, while
// Edit is hidden, or while a change is in flight (the pending button shows that).
export function groupActionsReason(
  edit: {shown: boolean; busy: boolean; blocked: string | null},
  probe: {busy: boolean; canProbe: boolean},
  t: Translator
): string | null {
  if (edit.shown && !edit.busy && edit.blocked) return edit.blocked;
  return probe.busy || probe.canProbe ? null : t('policy.noProbe');
}
