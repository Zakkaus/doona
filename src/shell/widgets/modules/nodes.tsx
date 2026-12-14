import {useCallback, useContext, useMemo} from 'react';
import {useT, useLang, LOCALE, formatNumber, type Translator} from '../../../i18n';
import {formatBytes, formatLatency} from '../../../i18n/format';
import type {Node, ProviderList} from '../../../api/model';
import {healthOf, historyOf, stabilityOf} from '../../../api/embedv2';
import {healthMillis, preferredHealth} from '../../../api/selectors';
import {parseU64} from '../../../api/u64';
import {href} from '../../route';
import {ResourceSamples} from '../../../store/preview';
import {activityGroupView, GroupMenu, nodeView, useActivityNode, useLatencySpark} from '../../../features/activity/widgets';
import {latencyAverages, latencyGroups, latencyMax, latencyPlotRow, latencySummary, providerRowView} from '../../../features/nodes/widgets';
import {SettingsContext} from '../../preferences';
import {
  FactStrip,
  NodeList,
  NodeMarkers,
  SeriesArea,
  SeriesBars,
  SeriesLine,
  SeriesTable,
  Spark,
  usePalette,
  type NodeData,
  type NodePoint,
  type SeriesData
} from '../../../ui/charts';
import {columns, ContextualHelp, HelpRow, Kv, Light, Link, Meter, TextTooltip, ValueTile} from '../../../ui/ui';
import {readState} from '../../../ui/ModuleState';
import Clock from '../../../ui/icons/Clock';
import {contentLimit} from '../layout';
import {body, view, type ViewProps} from '../module';
import {useGroupsRead, useNodeDetailRead, useNodesRead, useProvidersRead} from '../reads';

// The node a group sends traffic through now and its latency: the group the card follows, or the busiest one. Every form
// but the key-value one draws its recent samples: the node detail's last ten, or, from a backend that keeps none, the
// session's own readings. The card reads and samples whatever its form, so a change of form neither starts a read nor
// drops the history. The tile's line follows the sparklines setting.
type Current = ReturnType<typeof useActivityNode> & {samples: {values: Array<number | null>; timestamps: number[]}; color: string; locale: string};
export const latency = body<Current>({
  use: (item, change) => {
    const t = useT();
    const p = usePalette();
    const locale = LOCALE[useLang()];
    const vm = useActivityNode({chosen: item.group ?? '', setChosen: group => change({...item, group})});
    const sparklines = useContext(SettingsContext)?.ap.sparklines ?? true;
    const detail = useNodeDetailRead(vm.id);
    const recent = historyOf(nodeHealthFacts(detail.data, t).row);
    // The session's own readings stand in only for a backend that keeps no samples, so only then is a read brought forward.
    const session = useLatencySpark(
      vm.nodes,
      vm.id,
      JSON.stringify([vm.chosen, vm.id]),
      sparklines || item.form !== 'tile',
      vm.refetchNodes,
      !detail.loading && !recent?.length
    );
    const samples = recent?.length
      ? {values: recent.map(sample => sample.latency_ms), timestamps: recent.map(sample => Date.parse(sample.observed_at))}
      : session;
    return {
      // The data time is that of the source drawn: the detail's samples when it keeps some, else the node list.
      state: {
        loading: vm.loading,
        error: vm.error,
        retry: vm.retry,
        stale: !!vm.error && !vm.loading,
        missing: null,
        fresh: recent?.length ? detail.fresh : vm.nodesFresh
      },
      data: {...vm, samples, color: p.cat[4], locale}
    };
  },
  views: {
    tile: LatencyTile,
    area: view(SeriesArea, latencySeries),
    line: view(SeriesLine, latencySeries),
    bars: view(SeriesBars, latencySeries),
    table: view(SeriesTable, latencySeries),
    kv: LatencyList
  },
  head: ({form, data, surface, t}) =>
    form !== 'kv' && surface === 'dashboard'
      ? {
          ...(form === 'tile' && {tile: {icon: <Clock />, tint: 5, kind: 'metric', layout: 'responsive'}, className: 'rp-latency'}),
          aside: (
            <HelpRow help={{title: t('act.latency'), text: t('act.groupPickHelp')}}>
              <GroupMenu label={t('policy.pickGroups')} model={data} />
            </HelpRow>
          )
        }
      : {}
});
// A node's latency facts from its TCP data health row: the ten-probe average, and from embed-v2 how many of the last ten
// probes answered and their jitter; a backend without them reads a dash.
export function nodeHealthFacts(node: Node | undefined, t: Translator) {
  const row = healthOf(node)?.find(health => health.transport === 'tcp' && health.purpose !== 'dns');
  const stability = stabilityOf(row);
  return {
    avg10: formatLatency(row?.avg10_ms ?? null, t),
    stability: stability ? t('ui.fraction', {part: stability.successes, whole: stability.attempts}) : '—',
    jitter: formatLatency(stability?.jitter_ms ?? null, t),
    row
  };
}
// The current node's samples as a time series.
function latencySeries({data}: ViewProps<Current>, t: Translator): SeriesData {
  return {
    label: t('act.latency'),
    series: [{label: data.name || t('act.currentNode'), color: data.color, values: data.samples.values}],
    timestamps: data.samples.timestamps,
    fmt: value => formatLatency(value ?? null, t),
    locale: data.locale,
    period: t('ui.time')
  };
}
function LatencyTile({data: vm}: ViewProps<Current>) {
  const t = useT();
  const sparklines = useContext(SettingsContext)?.ap.sparklines ?? true;
  const latencyText = useCallback((value: number) => formatLatency(value, t), [t]);
  const spark = vm.samples;
  const facts = nodeHealthFacts(
    vm.nodes?.find(node => node.id === vm.id),
    t
  );
  return (
    <ValueTile
      value={
        vm.href ? (
          <Link appearance="link" href={vm.href} label={t('ui.valuePair', {label: vm.name, value: vm.latency})}>
            <span className={vm.latencyClass}>{vm.latency}</span>
          </Link>
        ) : (
          <span className={vm.latencyClass}>{vm.latency}</span>
        )
      }
      // An unavailable or unknown node's light takes the sparkline's place.
      status={
        vm.status && (
          <TextTooltip text={vm.healthError}>
            <Light small tone={vm.tone}>
              {vm.status}
            </Light>
          </TextTooltip>
        )
      }
      spark={sparklines && <Spark values={spark.values} timestamps={spark.timestamps} color={vm.color} fmt={latencyText} locale={vm.locale} />}
      facts={
        <FactStrip
          facts={[
            {label: t('nodes.latency.average'), value: facts.avg10},
            {label: t('widgets.stability'), value: facts.stability},
            {label: t('widgets.jitter'), value: facts.jitter}
          ]}
        />
      }
    />
  );
}
// Only the inert previews draw it without a place to store the choice, so their choice goes nowhere.
function LatencyList({item, data: vm}: ViewProps<Current>) {
  const t = useT();
  return (
    <>
      <div className="rp-cluster">
        <GroupMenu label={t('policy.pickGroups')} model={vm} />
        <ContextualHelp title={t('act.latency')} text={t('act.groupPickHelp')} />
      </div>
      <Kv compact row={item.size !== 'small'} items={[[vm.name || '—', vm.status ?? vm.latency]]} />
    </>
  );
}

// Every node's latency, or one group's, as a plot of their latest readings and averages or as a list. The panel gallery's
// preview shows the summary and the first rows whole inside its frame; a dashboard thumbnail shows the rows the card will.
type Latencies = {view: ReturnType<typeof latencyGroups>; preview: boolean};
export const nodeLatency = body<Latencies>({
  use: item => {
    const t = useT();
    const locale = LOCALE[useLang()];
    const nodes = useNodesRead();
    const groups = useGroupsRead();
    const preview = !!useContext(ResourceSamples);
    const view = useMemo(
      () => latencyGroups(nodes.data ?? [], groups.data, 'group', locale).filter(group => !item.group || group.id === `group:${item.group}`),
      [nodes.data, groups.data, item.group, locale]
    );
    return {
      state: readState([nodes, groups], {
        missing: nodes.state.missing === 'unsupported' ? 'unsupported' : null,
        empty: nodes.data && !view.length ? t('dashboard.noNodes') : null
      }),
      data: {view, preview}
    };
  },
  views: {dots: LatencyDots, list: view(NodeList, latencyNodes)},
  lines: 6
});
function latencyNodes({item, surface, data: {view, preview}}: ViewProps<Latencies>, t: Translator): NodeData {
  const {measured, missing} = latencySummary(view);
  const averages = latencyAverages(view);
  const points: NodePoint[] = [
    ...measured.map(row => {
      const {label, ...plot} = latencyPlotRow(row, t);
      return {...plot, name: label};
    }),
    ...missing.map(row => ({id: row.id, name: row.name, value: null, text: t(row.state === 'unavailable' ? 'ui.unavailable' : 'ui.unknown')}))
  ];
  return {
    label: t('ui.nodeLatency'),
    group: item.group ? (view[0]?.label ?? t('nodes.latency.noGroup')) : t('dashboard.allGroups'),
    points,
    limit: preview && surface === 'panel' ? 3 : (item.rows ?? contentLimit(item.size, [3, 6, 12])),
    fmt: value => formatLatency(value, t),
    showAll: n => t('nodes.latency.showAll', {n}),
    max: latencyMax(view),
    legend:
      averages.moving || averages.avg10
        ? [
            {kind: 'dot', label: t('nodes.latency.latest')},
            {kind: 'ring', label: t('nodes.latency.average')},
            {kind: 'line', label: t('nodes.latency.range')}
          ]
        : [],
    summary: (
      <Kv
        compact
        row
        items={[
          [t('nodes.latency.lowest'), formatLatency(measured[0]?.latest ?? null, t)],
          [t('nodes.latency.highest'), formatLatency(measured.at(-1)?.latest ?? null, t)]
        ]}
      />
    ),
    small: item.size === 'small'
  };
}
// The panel's small size has no room for the plot and lists the nodes.
function LatencyDots(props: ViewProps<Latencies>) {
  const data = latencyNodes(props, useT());
  return props.item.size === 'small' ? <NodeList {...data} /> : <NodeMarkers {...data} />;
}

// Every node once, by its preferred health: available, unavailable or not yet measured.
export const nodeAvailability = body<Node[]>({
  use: () => {
    const t = useT();
    const nodes = useNodesRead();
    return {state: {...nodes.state, empty: nodes.data && !nodes.data.length ? t('dashboard.noNodes') : null}, data: nodes.data ?? []};
  },
  views: {kv: NodeAvailabilityView}
});
function NodeAvailabilityView({item, data}: ViewProps<Node[]>) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const {measured, missing, down} = latencySummary(latencyGroups(data, undefined, 'protocol', locale));
  const available = t('ui.fraction', {part: measured.length, whole: measured.length + missing.length});
  const count = (n: number, tone: 'err' | 'neutral') => <Light tone={n ? tone : 'muted'}>{formatNumber(n, locale)}</Light>;
  return item.size === 'small' ? (
    <Kv compact items={[[t('ov.available'), available]]} />
  ) : (
    <Kv
      compact
      row
      items={[
        [t('ov.available'), <Light tone={measured.length ? 'ok' : 'muted'}>{available}</Light>],
        [t('ui.unavailable'), count(down, 'err')],
        [t('ui.unknown'), count(missing.length - down, 'neutral')]
      ]}
    />
  );
}

// Every source with its status, a subscription's quota as a meter and its expiry, under the data left on all the
// subscriptions, which shows only when each of them reports its allowance.
type Sources = {providers: ProviderList['providers']; left: string | null};
export const subscriptions = body<Sources>({
  use: () => {
    const t = useT();
    const locale = LOCALE[useLang()];
    const resource = useProvidersRead();
    const providers = (resource.data?.providers ?? []).filter(provider => provider.kind === 'subscription' || provider.kind === 'file');
    const quotas = providers.filter(provider => provider.kind === 'subscription').map(provider => provider.traffic);
    // Each allowance with what it used; one figure unknown leaves the sum unknown, never counted as nothing used.
    const known = quotas.map(traffic => [traffic?.total_bytes, traffic?.upload_bytes, traffic?.download_bytes].map(value => parseU64(value ?? null)));
    const left =
      known.length && known.every(figures => figures.every(value => value !== null))
        ? known.reduce((sum, [total, up, down]) => sum + (total! > up! + down! ? total! - up! - down! : 0n), 0n)
        : null;
    return {
      state: {...resource.state, empty: resource.data && !providers.length ? t('act.noSubscriptions') : null},
      data: {providers, left: left === null ? null : t('widgets.dataLeft', {bytes: formatBytes(left, locale)})}
    };
  },
  views: {kv: SourcesView},
  head: ({data}) => (data.left ? {aside: <span className="rp-label">{data.left}</span>} : {})
});
function SourcesView({item, data}: ViewProps<Sources>) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const providers = data.providers.slice(0, item.rows);
  return (
    <div className="rp-list rp-columns" style={columns(providers.length)}>
      {providers.map(provider => {
        const row = providerRowView(provider, undefined, locale, t);
        return (
          <div key={row.id} className="rp-entry">
            {row.quota ? (
              <Meter label={row.name} value={row.quota.pct} valueLabel={row.usage} tone={row.quota.tone} />
            ) : (
              <Kv compact row={item.size !== 'small'} items={[[row.name, row.status ?? '—']]} />
            )}
            {provider.expires_at && <span className="rp-note">{t('ui.valuePair', {label: t('nodes.expires'), value: row.expires})}</span>}
          </div>
        );
      })}
    </div>
  );
}

// The three nodes with the lowest latency, the current one marked, each with how far its latest reading is from its
// ten-probe average, which the plot draws as its ring.
type Fastest = {points: NodePoint[]};
export const fastest = body<Fastest>({
  use: () => {
    const t = useT();
    const nodes = useNodesRead();
    const current = useActivityNode({chosen: '', setChosen: () => {}}).id;
    const points = useMemo(
      () =>
        (nodes.data ?? [])
          .map(node => ({node, ms: healthMillis(preferredHealth(node)), avg: nodeHealthFacts(node, t).row?.avg10_ms ?? null}))
          .filter((row): row is typeof row & {ms: number} => row.ms !== undefined)
          .sort((a, b) => a.ms - b.ms)
          .slice(0, 3)
          .map(({node, ms, avg}): NodePoint => {
            const latency = formatLatency(ms, t);
            const change = avg === null || Math.round(ms - avg) === 0 ? null : `${ms > avg ? '+' : '−'}${formatLatency(Math.abs(ms - avg), t)}`;
            return {
              id: node.id,
              name: node.id === current ? t('ui.aside', {text: node.name, note: t('widgets.current')}) : node.name,
              value: ms,
              average: avg,
              range: avg === null ? null : [Math.min(ms, avg), Math.max(ms, avg)],
              text: latency,
              full: change ? t('ui.aside', {text: latency, note: change}) : undefined
            };
          }),
      [nodes.data, current, t]
    );
    return {state: {...nodes.state, empty: nodes.data && !points.length ? t('dashboard.noNodes') : null}, data: {points}};
  },
  views: {list: view(NodeList, fastestNodes), dots: view(NodeMarkers, fastestNodes)},
  head: ({t}) => ({
    aside: (
      <Link appearance="button" quiet small href={href('nodes')}>
        {t('act.viewAll')}
      </Link>
    )
  })
});
function fastestNodes({data}: ViewProps<Fastest>, t: Translator): NodeData {
  return {
    label: t('widgets.fastest'),
    group: t('widgets.fastest'),
    points: data.points,
    limit: 3,
    fmt: value => formatLatency(value, t),
    showAll: n => t('nodes.latency.showAll', {n}),
    legend: data.points.some(point => point.average != null)
      ? [
          {kind: 'dot', label: t('nodes.latency.latest')},
          {kind: 'ring', label: t('nodes.latency.avg10')}
        ]
      : []
  };
}

// Each group with the node it selects now and that node's latency or state, the plot's dot that latency.
type GroupRows = ReturnType<typeof activityGroupView>['options'];
export const policyGroups = body<GroupRows>({
  use: item => {
    const t = useT();
    const groups = useGroupsRead();
    const nodes = useNodesRead();
    const rows = activityGroupView(groups.data ?? [], nodes.data ?? [], '', t).options.filter(group => !item.group || group.id === item.group);
    return {
      state: readState([groups, nodes], {
        missing: groups.state.missing === 'unsupported' ? 'unsupported' : null,
        empty: groups.data && !rows.length ? t('dashboard.noGroups') : null
      }),
      data: rows
    };
  },
  views: {list: view(NodeList, groupNodes), dots: view(NodeMarkers, groupNodes)}
});
function groupNodes({item, data}: ViewProps<GroupRows>, t: Translator): NodeData {
  return {
    label: t('dashboard.policyGroups'),
    group: t('dashboard.allGroups'),
    points: data.map(group => {
      const health = nodeView(group.node ? [group.node] : [], '', t);
      return {
        id: group.id,
        name: group.label,
        value: (group.node && healthMillis(preferredHealth(group.node))) ?? null,
        text: health.status ?? health.latency,
        full: t('ui.valuePair', {label: group.node?.name ?? '—', value: health.status ?? health.latency})
      };
    }),
    limit: item.rows ?? contentLimit(item.size),
    fmt: value => formatLatency(value, t),
    showAll: n => t('nodes.latency.showAll', {n}),
    small: item.size === 'small'
  };
}
