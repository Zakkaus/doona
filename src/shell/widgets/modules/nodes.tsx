import {useCallback, useContext, useMemo} from 'react';
import {useT, useLang, LOCALE, formatNumber} from '../../../i18n';
import {formatLatency} from '../../../i18n/format';
import type {Node, ProviderList} from '../../../api/model';
import {ResourceSamples} from '../../../store/preview';
import {activityGroupView, GroupMenu, nodeView, useActivityNode, useLatencySpark} from '../../../features/activity/widgets';
import {seriesFacts} from '../../../features/shared/widgetSeries';
import {latencyAverages, latencyGroups, latencyMax, latencyPlotRow, latencySummary, providerRowView} from '../../../features/nodes/widgets';
import {SettingsContext} from '../../preferences';
import {FactStrip, MarkerPlot, Spark, usePalette} from '../../../ui/charts';
import {columns, ContextualHelp, HelpRow, Kv, Light, Link, Meter, TextTooltip, ValueTile} from '../../../ui/ui';
import {readState} from '../../../ui/ModuleState';
import Clock from '../../../ui/icons/Clock';
import {contentLimit} from '../layout';
import {body, type ViewProps} from '../module';
import {useGroupsRead, useNodesRead, useProvidersRead} from '../reads';

// The node a group sends traffic through now and its latency: the group the card follows, or the busiest one.
type Current = ReturnType<typeof useActivityNode>;
export const latency = body<Current>({
  use: (item, change) => {
    const vm = useActivityNode(undefined, {chosen: item.group ?? '', setChosen: group => change({...item, group})});
    return {state: {loading: vm.loading, error: vm.error, retry: vm.retry, stale: !!vm.error && !vm.loading, unavailable: false}, data: vm};
  },
  views: {tile: LatencyTile, kv: LatencyList},
  head: ({form, data, surface, t}) =>
    form === 'tile' && surface === 'dashboard'
      ? {
          tile: {icon: <Clock />, tint: 5, kind: 'metric', layout: 'responsive'},
          className: 'rp-latency',
          aside: (
            <HelpRow help={{title: t('act.latency'), text: t('act.groupPickHelp')}}>
              <GroupMenu label={t('policy.pickGroups')} model={data} />
            </HelpRow>
          )
        }
      : {}
});
// The backend keeps no latency history, so the tile's line is the session's own readings of its node.
function LatencyTile({data: vm, wide}: ViewProps<Current>) {
  const t = useT();
  const p = usePalette();
  const locale = LOCALE[useLang()];
  const sparklines = useContext(SettingsContext)?.ap.sparklines ?? true;
  const latencyText = useCallback((value: number) => formatLatency(value, t), [t]);
  const spark = useLatencySpark(vm.nodes, vm.id, JSON.stringify([vm.chosen, vm.id]), sparklines, vm.refetchNodes);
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
      spark={sparklines && <Spark values={spark.values} timestamps={spark.timestamps} color={p.cat[4]} fmt={latencyText} locale={locale} />}
      facts={wide && <FactStrip facts={seriesFacts([{label: t('act.latency'), values: spark.values}], latencyText, t)} />}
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

// Every node's latency, or one group's, as a plot of their latest readings and averages or as a list.
type Latencies = {view: ReturnType<typeof latencyGroups>};
export const nodeLatency = body<Latencies>({
  use: item => {
    const t = useT();
    const locale = LOCALE[useLang()];
    const nodes = useNodesRead();
    const groups = useGroupsRead();
    const view = useMemo(
      () => latencyGroups(nodes.data ?? [], groups.data, 'group', locale).filter(group => !item.group || group.id === `group:${item.group}`),
      [nodes.data, groups.data, item.group, locale]
    );
    return {
      state: readState([nodes, groups], {unavailable: nodes.state.unavailable, empty: nodes.data && !view.length ? t('dashboard.noNodes') : null}),
      data: {view}
    };
  },
  views: {dots: NodeLatencyView, ranked: NodeLatencyView},
  lines: 6
});
function NodeLatencyView({item, form, surface, data: {view}}: ViewProps<Latencies>) {
  const t = useT();
  const {measured, missing} = latencySummary(view);
  const averages = latencyAverages(view);
  // The panel gallery's preview shows the summary and the first rows whole inside its frame; a dashboard thumbnail
  // shows the rows the card will.
  const limit = useContext(ResourceSamples) && surface === 'panel' ? 3 : (item.rows ?? contentLimit(item.size, [3, 6, 12]));
  return form === 'dots' && item.size !== 'small' ? (
    <MarkerPlot
      label={t('ui.nodeLatency')}
      summary={
        <Kv
          compact
          row
          items={[
            [t('nodes.latency.lowest'), formatLatency(measured[0]?.latest ?? null, t)],
            [t('nodes.latency.highest'), formatLatency(measured.at(-1)?.latest ?? null, t)]
          ]}
        />
      }
      max={latencyMax(view)}
      fmt={value => formatLatency(value, t)}
      limit={limit}
      showAll={n => t('nodes.latency.showAll', {n})}
      legend={
        averages.moving || averages.avg10
          ? [
              {kind: 'dot', label: t('nodes.latency.latest')},
              {kind: 'ring', label: t('nodes.latency.average')},
              {kind: 'line', label: t('nodes.latency.range')}
            ]
          : []
      }
      groups={[
        {
          id: 'nodes',
          label: item.group ? (view[0]?.label ?? t('nodes.latency.noGroup')) : t('dashboard.allGroups'),
          rows: measured.map(row => latencyPlotRow(row, t)),
          notes: missing.map(row => t('ui.valuePair', {label: row.name, value: t(row.state === 'unavailable' ? 'ui.unavailable' : 'ui.unknown')}))
        }
      ]}
    />
  ) : (
    <div className="rp-list">
      {measured.slice(0, limit).map(row => (
        <Kv key={row.id} compact row={item.size !== 'small'} items={[[row.name, formatLatency(row.latest, t)]]} />
      ))}
      {missing.slice(0, Math.max(0, limit - measured.length)).map(row => (
        <Kv key={row.id} compact row={item.size !== 'small'} items={[[row.name, t(row.state === 'unavailable' ? 'ui.unavailable' : 'ui.unknown')]]} />
      ))}
    </div>
  );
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

// Source health lists every source with its status, and its quota under it when the provider reports one; the quota
// card lists the subscriptions, each as its quota's meter or, without an allowance, its usage, and its expiry.
type Providers = ProviderList['providers'];
const sourceModule = (quota: boolean) =>
  body<Providers>({
    use: () => {
      const t = useT();
      const resource = useProvidersRead();
      const providers = (resource.data?.providers ?? []).filter(provider => !quota || provider.kind === 'subscription');
      return {
        state: {...resource.state, empty: resource.data && !providers.length ? t(quota ? 'act.noSubscriptions' : 'dashboard.noSources') : null},
        data: providers
      };
    },
    views: {kv: quota ? QuotaView : SourcesView}
  });
function SourcesView(props: ViewProps<Providers>) {
  return <ProviderRows {...props} quota={false} />;
}
function QuotaView(props: ViewProps<Providers>) {
  return <ProviderRows {...props} quota />;
}
function ProviderRows({item, data, quota}: ViewProps<Providers> & {quota: boolean}) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const providers = data.slice(0, item.rows);
  return (
    <div className="rp-list rp-columns" style={columns(providers.length)}>
      {providers.map(provider => {
        const row = providerRowView(provider, undefined, locale, t);
        const meter = row.quota && <Meter label={quota ? row.name : t('nodes.usage')} value={row.quota.pct} valueLabel={row.usage} tone={row.quota.tone} />;
        const kv = (value: string) => <Kv compact row={item.size !== 'small'} items={[[row.name, value]]} />;
        return (
          <div key={row.id} className="rp-entry">
            {quota ? (
              <>
                {meter ?? kv(row.usage)}
                {provider.expires_at && <span className="rp-note">{t('ui.valuePair', {label: t('nodes.expires'), value: row.expires})}</span>}
              </>
            ) : (
              <>
                {kv(row.status ?? '—')}
                {meter}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
export const sourceHealth = sourceModule(false);
export const providerBudget = sourceModule(true);

// Each group with the node it selects now and that node's latency or state.
type GroupRows = ReturnType<typeof activityGroupView>['options'];
export const policyGroups = body<GroupRows>({
  use: item => {
    const t = useT();
    const groups = useGroupsRead();
    const nodes = useNodesRead();
    const rows = activityGroupView(groups.data ?? [], nodes.data ?? [], '', t).options.filter(group => !item.group || group.id === item.group);
    return {
      state: readState([groups, nodes], {unavailable: groups.state.unavailable, empty: groups.data && !rows.length ? t('dashboard.noGroups') : null}),
      data: rows
    };
  },
  views: {kv: GroupRowsView}
});
function GroupRowsView({item, data}: ViewProps<GroupRows>) {
  const t = useT();
  const rows = data.slice(0, item.rows ?? contentLimit(item.size));
  return (
    <div className="rp-list rp-columns" style={columns(rows.length)}>
      {rows.map(group => {
        const health = nodeView(group.node ? [group.node] : [], '', t);
        return (
          <Kv
            key={group.id}
            compact
            row={item.size !== 'small'}
            items={[[group.label, t('ui.valuePair', {label: group.node?.name ?? '—', value: health.status ?? health.latency})]]}
          />
        );
      })}
    </div>
  );
}
