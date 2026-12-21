import {isBuiltinOutbound} from '../../dae/vocab';
import type {Capabilities, FlowDetail, FlowList, FlowStep, FlowSummary} from '../../api/model';
import type {Engine} from '../../api/engines';
import {enumLabel} from '../../i18n/enum';
import type {Key} from '../../i18n';
import {formatList, formatNumber, LOCALE, type Lang, type Translator} from '../../i18n';
import {chainPath, connectionStates, nodeLabel, outboundLabel, sourceIp, type MessageRef, type OutboundNames} from '../../api/selectors';
import {word} from '../../api/labels';
import {formatDuration, localTime, formatLatency} from '../../i18n/format';
import {coverageView, type CoverageView} from '../shared/coverageView';
import {latencyTone} from '../../ui/ui';
import {groupPolicyText} from '../shared/policyText';
import type {RoutingTree, TreeBy, TreeItem} from './map';
import {stageOf, treeIndex, treeRows} from './map';
import {href, pickTab, tabQuery, within} from '../../shell/route';
import {flowsTabs, type FlowTab} from './nav';
import type {QuickRuleSeed} from '../shared/useQuickRule';
const traceGaps: Record<string, Key> = {
  not_instrumented: 'flow.m.notInstrumented',
  started_late: 'flow.m.startedLate',
  buffer_overflow: 'flow.m.bufferOverflow',
  sampled: 'flow.m.sampled',
  redacted: 'flow.m.redacted',
  evicted: 'flow.m.evicted'
};
// The routing inputs a trace records, labelled like the connection detail; kernel field names stay as they are.
const inputLabels: Record<string, Key | string> = {
  src: 'ui.device',
  dst: 'conn.f.dst',
  domain: 'ui.domain',
  domain_source: 'conn.f.domainSource',
  ingress: 'conn.f.ingress',
  pname: 'ui.process',
  network: 'ui.protocol',
  dscp: 'DSCP',
  mark: 'fwmark',
  uid: 'UID',
  pid: 'PID'
};
// honk's reason strings for a group's decision and for each candidate; the contract leaves both open.
const selectionReasons: Record<string, Key> = {
  no_eligible_candidate: 'flow.why.noEligibleCandidate',
  udp_tcp_affinity: 'flow.why.udpTcpAffinity',
  udp_tcp_mirror: 'flow.why.udpTcpMirror',
  score_hot_pool: 'flow.why.scoreHotPool',
  lowest_latency: 'flow.why.lowestLatency',
  tolerance_held: 'flow.why.toleranceHeld',
  round_robin: 'flow.why.roundRobin',
  first_member: 'flow.why.firstMember',
  first_alive: 'flow.why.firstAlive',
  pinned_alive: 'flow.why.pinnedAlive',
  pinned: 'flow.why.pinned',
  not_urltest: 'flow.why.notUrltest',
  selector_choice: 'flow.why.selectorChoice',
  selected_member_unavailable: 'flow.why.selectedMemberUnavailable',
  retry_candidates_pending: 'flow.why.retryCandidatesPending',
  cold_candidates_pending: 'flow.why.coldCandidatesPending',
  final_candidates_pending: 'flow.why.finalCandidatesPending',
  final_selected: 'flow.why.finalSelected',
  final_unavailable: 'flow.why.finalUnavailable',
  health_family_fallback: 'flow.why.healthFamilyFallback',
  sole_tcp_leaf_last_resort: 'flow.why.soleTcpLeafLastResort',
  resolution_limit: 'flow.why.resolutionLimit',
  exit_without_udp: 'flow.why.exitWithoutUdp',
  plan_candidate: 'flow.why.planCandidate',
  captured_plan: 'flow.why.capturedPlan'
};
const candidateReasons: Record<string, Key> = {
  eligible: 'flow.candidate.eligible',
  latency_ranked: 'flow.candidate.latencyRanked',
  failure_demoted: 'flow.candidate.failureDemoted',
  capability_or_health_unavailable: 'flow.candidate.capabilityOrHealthUnavailable',
  custom_url_unavailable: 'flow.candidate.customUrlUnavailable',
  exit_unavailable: 'flow.candidate.exitUnavailable',
  score_ordinary_eligible: 'flow.candidate.scoreEligible',
  score_ordinary_ineligible: 'flow.candidate.scoreIneligible',
  retry_excluded: 'flow.candidate.retryExcluded',
  empty_member: 'flow.candidate.emptyMember',
  final_eligibility: 'flow.candidate.finalEligibility',
  final_candidate: 'flow.candidate.finalCandidate',
  final_empty: 'flow.candidate.finalEmpty'
};
// DNS transports by their protocol names, which stay untranslated.
const transports: Record<string, string> = {udp: 'UDP', tcp: 'TCP', dot: 'DoT', doh: 'DoH', doq: 'DoQ', doh3: 'DoH3'};
const transport = (value: string | null) => (value == null ? '—' : (transports[value] ?? value));
const yesNo = (value: boolean | null | undefined): string | MessageRef => (value == null ? '—' : {key: value ? 'ui.yes' : 'ui.no'});
const errorRow = (error: string | null): Array<[Key, string]> => (error ? [['ui.error', error]] : []);

function flowStepFields(step: FlowStep): Array<[Key | MessageRef, string | MessageRef]> | null {
  const text = (value: unknown) => (value == null ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value));
  switch (step.stage) {
    case 'input':
      return Object.entries(step.data.values)
        .filter(([, value]) => value != null && value !== '')
        .map(([name, value]) => {
          const label = inputLabels[name];
          const labelRef: Key | MessageRef =
            label === undefined || !label.includes('.') ? {key: 'flow.f.input', params: {name: label ?? name}} : (label as Key);
          return [labelRef, typeof value === 'string' && (name === 'ingress' || name === 'domain_source') ? word(value) : text(value)];
        });
    case 'route':
      return [
        ['conn.chain', step.data.chain],
        ['flow.f.plane', word(step.data.plane)],
        [
          'ui.rule',
          step.data.rules
            .filter(rule => rule.result === 'matched')
            .map(rule => rule.expression ?? rule.rule_id)
            .join(', ') || '—'
        ],
        ['ui.outbound', text(step.data.outbound)],
        ['flow.f.must', yesNo(step.data.must)]
      ];
    case 'dial_mode':
      return [
        ['flow.f.dialTarget', step.data.configured + ' → ' + step.data.effective_target],
        ['flow.f.verification', word(step.data.verification)]
      ];
    case 'dns':
      return [
        ['ui.name', step.data.name],
        ['rule.dns.kind.qtype', step.data.qtype],
        ['ui.source', word(step.data.source)],
        ['ui.cache', word(step.data.cache)],
        ['ui.upstream', text(step.data.upstream)],
        ['flow.f.upstreamTransport', transport(step.data.upstream_transport)],
        ['flow.f.carrierTransport', transport(step.data.carrier_transport)],
        ['flow.f.selectedIp', text(step.data.selected_ip)],
        ['ui.state', step.data.status],
        ...errorRow(step.data.error)
      ];
    case 'outbound':
      return [
        ['ui.outbound', text(step.data.routed_outbound) + ' → ' + text(step.data.effective_outbound)],
        // A path with groups is drawn group by group below the fields.
        ...(step.data.selection_path.length ? [] : [['flow.f.selectionPath', '—'] as [Key, string]]),
        ['flow.f.leafNode', text(step.data.leaf_node_id)],
        ['ui.target', text(step.data.target)],
        ['flow.f.dialIp', text(step.data.dial_ip)],
        ['nodes.manual.host', text(step.data.server_addr)],
        ['flow.f.resolution', word(step.data.resolution_location)],
        ['dns.routeSource', word(step.data.routing_source)],
        ['ui.state', word(step.data.status)],
        ...errorRow(step.data.error)
      ];
    case 'connection':
      return [
        ['ui.state', Object.hasOwn(connectionStates, step.data.state) ? {key: connectionStates[step.data.state]} : step.data.state],
        ['flow.f.milestone', word(step.data.milestone)],
        ['flow.f.reason', word(step.data.reason)],
        ...errorRow(step.data.error)
      ];
    case 'datapath':
      return [
        ['flow.f.plane', word(step.data.plane)],
        ['flow.f.action', word(step.data.action)],
        ['flow.f.reason', word(step.data.reason)],
        ...errorRow(step.data.error)
      ];
    case 'reroute':
      return [
        ['flow.f.performed', yesNo(step.data.performed)],
        ['flow.f.reason', word(step.data.reason)]
      ];
    default:
      return null;
  }
}

type NamedGroups = ReadonlyArray<{id: string; name: string}>;
// `applied`, `previous_leaf_node_id` and a connection step's `selections` are honk's, outside the contract.
type PathItem = Extract<FlowStep, {stage: 'outbound'}>['data']['selection_path'][number] & {applied?: boolean};
// The groups each step chose through. The steps of one dial repeat its path, so it shows once; the choices evaluated
// before the dial show only when no dial followed.
function selectionPaths(steps: FlowStep[]): PathItem[][] {
  const dialled = steps.some(step => step.stage === 'outbound' && step.data.selection_path.length > 0);
  const shown = new Set<string>();
  return steps.map(step => {
    const path =
      step.stage === 'outbound'
        ? step.data.selection_path
        : step.stage === 'connection' && !dialled
          ? ((step.data as {selections?: PathItem[]}).selections ?? [])
          : [];
    const key = step.stage === 'outbound' ? step.data.attempt_id : 'connection';
    if (!path.length || shown.has(key)) return [];
    shown.add(key);
    return path;
  });
}
type SelectionView = {fields: [string, string][]; candidates: {title: string; items: [string, string][]} | null};
function selectionView(item: PathItem, path: PathItem[], groups: NamedGroups, t: Translator, lang: Lang): SelectionView {
  const decision = item.selection;
  const candidates = decision?.candidates ?? [];
  // A member is a node or a nested group, so an ID without a captured name may still be a listed group's.
  const nameOf = (id: string) => candidates.find(c => c.member_id === id)?.member_name ?? groups.find(g => g.id === id)?.name ?? id;
  const member = item.member_name ?? (item.member_id === null ? '—' : nameOf(item.member_id));
  // A nested member that stays may still change its node.
  const leaf = candidates.find(c => c.selected)?.leaf_node_id;
  const previousLeaf = (decision as {previous_leaf_node_id?: string} | null)?.previous_leaf_node_id;
  const leafName = (id: string) =>
    path.flatMap(p => p.selection?.candidates ?? []).find(c => c.leaf_node_id === id && c.leaf_node_name)?.leaf_node_name ?? nameOf(id);
  const previous =
    decision?.previous_member_id && decision.previous_member_id !== item.member_id
      ? nameOf(decision.previous_member_id)
      : previousLeaf && leaf && previousLeaf !== leaf
        ? leafName(previousLeaf)
        : null;
  // A renamed or removed nested group keeps the name the group around it recorded.
  const outer = path[path.indexOf(item) - 1];
  const recorded = outer?.member_id === item.group_id ? outer.member_name : null;
  const seen = new Set<string>();
  return {
    fields: [
      [t('ui.group'), groups.find(g => g.id === item.group_id)?.name ?? recorded ?? item.group_id],
      [t('flow.f.member'), member],
      [t('flow.f.reason'), enumLabel(selectionReasons, item.reason, t)],
      ...(previous ? [[t('flow.f.previousMember'), previous] as [string, string]] : []),
      ...(decision?.tolerance_ms == null ? [] : [[t('flow.f.tolerance'), formatLatency(decision.tolerance_ms, t)] as [string, string]]),
      ...(item.applied === false ? [[t('flow.f.applied'), t('flow.notApplied')] as [string, string]] : [])
    ],
    candidates: candidates.length
      ? {
          title: t('flow.candidates', {n: candidates.length}),
          items: candidates.map(c => {
            const member = c.member_name ?? nameOf(c.member_id);
            const name = c.leaf_node_id && c.leaf_node_id !== c.member_id ? `${member} → ${c.leaf_node_name ?? c.leaf_node_id}` : member;
            // The rows are keyed by their label, and two nodes may share a name.
            let label = name;
            for (let n = 2; seen.has(label); n++) label = `${name} (${n})`;
            seen.add(label);
            return [
              label,
              formatList(lang, [
                ...(c.selected ? [t('flow.selected')] : []),
                ...(c.sorting_latency_ms == null ? [] : [formatLatency(c.sorting_latency_ms, t)]),
                ...(c.score == null ? [] : [t('flow.measured', {n: formatLatency(c.score, t)})]),
                enumLabel(candidateReasons, c.reason, t)
              ])
            ];
          })
        }
      : null
  };
}

type TileNote = {text: string; tone?: 'ok' | 'warn' | 'err'};
export type TileView = {
  id: string;
  stage: TreeBy | 'outbound' | 'node';
  name: string;
  badge?: string;
  notes: TileNote[];
  count: number;
  countText: string;
  label: string;
};
export function tileViews(tree: RoutingTree, t: Translator, lang: Lang, engine: Engine['id'] = 'honk'): TileView[] {
  const unknown = (item: TreeItem, name: string) => (item.unknown ? t('ui.unknown') : name);
  type Bare = Omit<TileView, 'label' | 'countText'>;
  const tiles: Bare[] = [
    ...tree.leaves.map<Bare>(leaf => ({
      id: leaf.id,
      stage: tree.by,
      name: unknown(leaf, leaf.label),
      badge: leaf.must ? 'must' : undefined,
      notes: [],
      count: leaf.count
    })),
    ...tree.outbounds.map<Bare>(outbound => ({
      id: outbound.id,
      stage: 'outbound',
      name: unknown(outbound, outboundLabel(outbound.label, t)),
      notes: [
        ...outbound.groups.slice(1).map(group => ({text: '› ' + group.name})),
        ...outbound.groups.slice(-1).map(group => ({text: groupPolicyText({kind: group.kind, native: group.policy}, t, engine).label})),
        ...(outbound.kind === 'group' && !outbound.node ? [{text: t('flow.treeNoNode')}] : [])
      ],
      count: outbound.count
    })),
    ...tree.nodes.map<Bare>(node => ({
      id: node.id,
      stage: 'node',
      name: unknown(node, node.label),
      notes:
        node.latency != null
          ? [{text: formatLatency(node.latency, t), tone: latencyTone(node.latency)}]
          : node.unavailable
            ? [{text: t('ui.unavailable'), tone: 'err'}]
            : [],
      count: node.count
    }))
  ];
  const names = new Map(tiles.map(tile => [tile.id, tile.name]));
  const {outgoing, incoming} = treeIndex(tree);
  return tiles.map(tile => {
    const to = (outgoing.get(tile.id) ?? []).map(link => names.get(link.target)!);
    // A node's groups are drawn only as connectors, so its name carries them for assistive technology.
    const from = tile.stage === 'node' ? (incoming.get(tile.id) ?? []).map(link => names.get(link.source)!) : [];
    const parts = [tile.name, ...(tile.badge ? [tile.badge] : []), ...tile.notes.map(note => note.text), t('flow.treeFlows', {n: tile.count})];
    if (from.length) parts.push(t('flow.treeFrom', {names: formatList(lang, from)}));
    if (to.length) parts.push(t('flow.treeTo', {names: formatList(lang, to)}));
    return {...tile, countText: formatNumber(tile.count, LOCALE[lang]), label: parts.join(t('ui.separator'))};
  });
}

type RoutingMapView = {tree: RoutingTree; state: 'loading' | 'empty' | 'ready' | 'error'; pinLabel: string | null};
export function routingMapView(tree: RoutingTree, ready: boolean, failed: boolean, pinned: string | null, count: number, t: Translator): RoutingMapView {
  return {
    tree,
    state: !ready ? (failed ? 'error' : 'loading') : !tree.leaves.length && !tree.outbounds.length ? 'empty' : 'ready',
    pinLabel: pinned ? t('flow.viewPinned', {n: count}) : null
  };
}

const stages: Record<string, Key> = {
  input: 'flow.stage.input',
  route: 'flow.stage.route',
  dial_mode: 'flow.stage.dialMode',
  dns: 'nav.dns',
  outbound: 'ui.outbound',
  connection: 'flow.stage.connection',
  datapath: 'ov.datapath',
  reroute: 'flow.stage.reroute'
};
const traceStates: Record<string, Key> = {complete: 'flow.status.complete', partial: 'flow.status.partial', disabled: 'flow.status.disabled'};
// A trace short of complete is flagged, as the detail flags it.
const traceBadge = (status: FlowSummary['trace_status'], t: Translator) => ({
  label: enumLabel(traceStates, status, t),
  tone: status === 'complete' ? undefined : ('warn' as const)
});
// How long an ended flow lasted; one still open, or with either end unknown, has no duration yet. A flow under a
// second reads in milliseconds, so it differs from one that began and ended together, which lasted zero.
function flowDuration(flow: Pick<FlowSummary, 'started_at' | 'ended_at'>, locale: string, t: Translator): string {
  const span = flow.started_at && flow.ended_at ? Date.parse(flow.ended_at) - Date.parse(flow.started_at) : NaN;
  if (!Number.isFinite(span) || span < 0) return '—';
  return span > 0 && span < 1000 ? formatLatency(span, t) : formatDuration(String(Math.floor(span / 1000)), locale);
}
type FlowRow = {
  id: string;
  target: string;
  node: string;
  nodeName: boolean;
  path: string | null;
  expression: string | null;
  ruleId: string | null;
  recomputed: boolean;
  network: string;
  state: string;
  startedAt: string | null;
  duration: string;
  trace: {label: string; tone: 'warn' | undefined};
  seed: QuickRuleSeed;
};
type FlowDetailView = {
  title: string;
  status: string;
  tone: 'warn' | undefined;
  revision: string;
  fields: [string, string][];
  connectionHref: string | null;
  steps: {
    id: number;
    stage: string;
    observed: string;
    elapsed: string;
    fields: [string, string][] | null;
    selections: SelectionView[];
    raw: string;
  }[];
};
type FlowRecordsView = {rows: FlowRow[]; coverage: CoverageView | null; stateOptions: {id: string; label: string}[]};
// `generation` is the listed rules' generation: a flow routed by another or an unknown one keeps its rule text with no link.
export function flowRecordsView(
  flows: FlowSummary[],
  list: FlowList | undefined,
  generation: string | undefined,
  names: OutboundNames,
  t: Translator,
  lang: Lang
): FlowRecordsView {
  const locale = LOCALE[lang];
  return {
    rows: flows.map(flow => ({
      id: flow.id,
      target: flow.input?.domain || flow.input?.dst || flow.id,
      node: nodeLabel(flow, t, names),
      nodeName: !isBuiltinOutbound(flow.outbound) && flow.chain.length > 0,
      path: chainPath(flow, t, names),
      expression: flow.rule_expression,
      ruleId: flow.rule_generation_id !== null && flow.rule_generation_id === generation ? flow.rule_id : null,
      recomputed: flow.rule_source === 'recomputed',
      network: flow.network.toUpperCase(),
      state: enumLabel(connectionStates, flow.state, t),
      startedAt: flow.started_at,
      duration: flowDuration(flow, locale, t),
      trace: traceBadge(flow.trace_status, t),
      seed: {
        domain: flow.input?.domain ?? null,
        dip: sourceIp(flow.input?.dst ?? undefined) ?? null,
        sip: sourceIp(flow.input?.src ?? undefined) ?? null,
        outbound: flow.outbound,
        matched:
          flow.rule_id && flow.rule_source !== 'unknown' ? {id: flow.rule_id, expression: flow.rule_expression, generation: flow.rule_generation_id} : null
      }
    })),
    coverage: list ? coverageView(list, t, lang) : null,
    stateOptions: [{id: 'all', label: t('flow.allStates')}, ...Object.entries(connectionStates).map(([id, key]) => ({id, label: t(key)}))]
  };
}
// Kept apart from the rows, so selecting a flow or an update to it does not remap the list.
// `row` is the record's line in the list: the drawer repeats its node path and rule, which the list cuts short.
export function flowDetailView(
  detail: FlowDetail | undefined,
  t: Translator,
  lang: Lang,
  row?: Pick<FlowRow, 'node' | 'path' | 'expression'>,
  groups: NamedGroups = []
): FlowDetailView | null {
  if (!detail) return null;
  const locale = LOCALE[lang];
  const trace = traceBadge(detail.trace.status, t);
  const steps = [...detail.trace.steps].sort((a, b) => a.seq - b.seq);
  const paths = selectionPaths(steps);
  return {
    title: detail.input.domain || detail.input.dst || detail.id,
    status: trace.label,
    tone: trace.tone,
    revision: t('flow.revision', {n: detail.revision}),
    fields: [
      [t('ui.state'), enumLabel(connectionStates, detail.state, t)],
      ...(row ? [[t('nodes.node'), row.path ?? row.node] as [string, string]] : []),
      ...(row?.expression ? [[t('ui.rule'), row.expression] as [string, string]] : []),
      ...(detail.trace.missing.length
        ? [
            [
              t('flow.missing'),
              formatList(
                lang,
                detail.trace.missing.map(gap => enumLabel(traceGaps, gap, t))
              )
            ] as [string, string]
          ]
        : [])
    ],
    connectionHref: detail.connection_id ? href('connections', {id: detail.connection_id}) : null,
    steps: steps.map((step, at) => {
      const fields = flowStepFields(step);
      return {
        id: step.seq,
        stage: enumLabel(stages, step.stage, t),
        observed: localTime(step.observed_at, locale),
        elapsed: step.elapsed_us == null ? '—' : t('ui.microseconds', {n: step.elapsed_us}),
        fields:
          fields?.map(([key, value]) => [
            typeof key === 'string' ? t(key) : t(key.key, key.params),
            typeof value === 'string' ? value : t(value.key, value.params)
          ]) ?? null,
        selections: paths[at].map((item, _, path) => selectionView(item, path, groups, t, lang)),
        raw: fields ? '' : JSON.stringify(step.data, null, 2)
      };
    })
  };
}

export const TREE_STEP = 30;
// Narrow screens pan instead of compressing the diagram.
const MIN_WIDTH = 720;
const PITCH = 44;
const TILE = 36;
const GAP = 56;
const shares = [5, 4, 3];
type TreeStage = TreeBy | 'outbound' | 'node';
const columns: Record<TreeStage, number> = {rule: 0, client: 0, outbound: 1, node: 2};
export type TreePlacement = {top: number; left: number; width: number};

export function treeWindow(tree: RoutingTree, limit: number): RoutingTree {
  return tree.leaves.length <= limit ? tree : {...tree, leaves: tree.leaves.slice(0, limit)};
}

export function treeGeometry(tree: RoutingTree, measured: number | null, t: Translator, lang: Lang, engine: Engine['id'] = 'honk') {
  const width = measured === null ? undefined : Math.max(measured, MIN_WIDTH);
  const unit = ((width ?? 0) - 2 * GAP) / shares.reduce((sum, share) => sum + share);
  const column = (stage: TreeStage) => {
    const index = columns[stage];
    return {left: shares.slice(0, index).reduce((sum, share) => sum + share * unit + GAP, 0), width: shares[index] * unit};
  };
  const layout = treeRows(tree);
  const placed = tileViews(tree, t, lang, engine).map(view => ({view, style: {top: layout.at.get(view.id)! * PITCH, ...column(view.stage)}}));
  const outbounds = new Map(tree.outbounds.map(outbound => [outbound.id, outbound]));
  const geometry = tree.links.flatMap(link => {
    if (!layout.at.has(link.source) || !layout.at.has(link.target)) return [];
    const from = stageOf(link.source) === 'outbound' ? 'outbound' : tree.by;
    const start = column(from);
    const x1 = start.left + start.width;
    const x2 = column(from === 'outbound' ? 'node' : 'outbound').left;
    const y1 = layout.at.get(link.source)! * PITCH + TILE / 2;
    const y2 = layout.at.get(link.target)! * PITCH + TILE / 2;
    const xm = (x1 + x2) / 2;
    return [
      {
        link,
        id: link.source + '>' + link.target,
        path: `M${x1},${y1} C${xm},${y1} ${xm},${y2} ${x2},${y2}`,
        width: Math.min(8, 1.5 + Math.log2(1 + link.count) * 1.25),
        dash: link.count ? undefined : '4 4',
        kind: from === 'outbound' ? 'node' : (outbounds.get(link.target)?.kind ?? 'group')
      }
    ];
  });
  return {
    width,
    height: layout.rows * PITCH - (PITCH - TILE),
    captions: [
      {stage: tree.by, label: t(tree.by === 'rule' ? 'ui.rule' : 'ui.device'), style: column(tree.by)},
      {stage: 'outbound', label: t('ui.outbound'), style: column('outbound')},
      {stage: 'node', label: t('nodes.node'), style: column('node')}
    ],
    placed,
    geometry
  };
}

type FlowsView = {tabs: {id: FlowTab; label: string}[]; tab: string; fallback: string | null};
// The map is the default tab; until the capabilities are known it is not fixed (null).
export function flowsView(resources: Capabilities['resources'] | undefined, query: string, t: Translator): FlowsView {
  const tabs = flowsTabs(resources).map(tab => ({id: tab.id, label: t(tab.titleKey)}));
  const first = tabs[0]?.id ?? 'map';
  return {
    tabs,
    tab: pickTab(
      query,
      tabs.map(tab => tab.id),
      first
    ),
    fallback: resources ? first : null
  };
}
// The address of another tab. The grouping belongs to the map, the selected record and the connection filter to the
// records, and both share the pinned path. Left behind the map, which stays out of the address, a selected record or
// connection would read as an old records link and reopen the records.
export function flowsTabQuery(query: string, next: string, fallback: string | null): string {
  const left: Record<string, null> = next === 'map' ? {id: null, connection_id: null} : {by: null};
  return tabQuery(within(query, left), next, fallback);
}
