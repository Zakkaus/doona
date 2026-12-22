import {ProbeOptionsDialog} from '../shared/ProbeOptionsDialog';
import {createContext, useContext, useLayoutEffect, useMemo, useRef, type ComponentProps, type ReactNode} from 'react';
import {copyText} from '../shared/copy';
import {LOCALE, useLang, useT} from '../../i18n';
import {formatBytes} from '../../i18n/format';
import {addU64} from '../../api/u64';
import {TimeCell} from '../../ui/TimeCell';
import {trafficFacts} from '../shared/outboundTraffic';
import {
  Button,
  ChoiceMenu,
  DataTable,
  FitTags,
  LabeledSelect,
  LinkTag,
  Tags,
  TextField,
  TextTooltip,
  Kv,
  Card,
  SkeletonBar,
  SkeletonGroup,
  type TableColumn,
  toast,
  Toolbar
} from '../../ui/ui';
import {NodeName, FlagEditingContext} from '../../ui/NodeName';
import {flagKey} from '../../dae/flags';
import {SettingsContext} from '../../shell/preferences';
import {flagForName} from '../shared/countryFlags';
import {FlagField} from '../../ui/FlagPicker';
import {phoneQuery, useMediaQuery} from '../../ui/hooks';
import Close from '../../ui/icons/Close';
import MoreHorizontal from '../../ui/icons/MoreHorizontal';
import {SearchSelect} from '../../ui/SearchSelect';
import SpeedFast from '../../ui/icons/SpeedFast';
import {primaryFirst} from './tableColumns';
import {HealthFacts} from './HealthFacts';
import type {NodeTableView} from './useNodeTable';

// Probe controls read the running node without rebuilding the table rows or columns.
const ProbeBusy = createContext<string | null>(null);
// A proxy chain's hops and UDP, read by its details without rebuilding the rows.
const Chains = createContext<NodeTableView['chains']>(new Map());
function ChainFacts({id}: {id: string}) {
  const t = useT();
  const chain = useContext(Chains).get(id);
  if (!chain) return null;
  return (
    <>
      <div className="rp-list">
        <span className="rp-label">{t('nodes.proxyChain.hops')}</span>
        <Kv items={chain.hops.map(hop => [hop.label, <span className={hop.tone}>{hop.value}</span>])} />
      </div>
      <Kv items={[{label: t('nodes.proxyChain.udp'), value: chain.udp, wide: true}]} />
    </>
  );
}
// The node's counters, read by its cell and its details without rebuilding the rows.
const Traffic = createContext<NodeTableView['traffic']>(new Map());
function TrafficCell({id}: {id: string}) {
  const traffic = useContext(Traffic).get(id);
  const locale = LOCALE[useLang()];
  return traffic ? formatBytes(addU64(traffic.upload_bytes, traffic.download_bytes), locale) : '—';
}
function TrafficFacts({id}: {id: string}) {
  const t = useT();
  const traffic = useContext(Traffic).get(id) ?? null;
  return <Kv detail title={t('obs.traffic')} items={trafficFacts(traffic, LOCALE[useLang()], t)} />;
}
function useProbeDisabled(row: NodeTableView['rows'][number]) {
  return !!useContext(ProbeBusy) || !row.canProbe;
}
function ProbeButton({row}: {row: NodeTableView['rows'][number]}) {
  const busy = useContext(ProbeBusy);
  const disabled = useProbeDisabled(row);
  return (
    <Button small quiet icon isPending={busy === row.id} isDisabled={disabled} label={row.probeLabel} onPress={row.probe}>
      <SpeedFast />
    </Button>
  );
}
// The menu's probe entry follows the probe button: it is left out while a probe runs or the node cannot be probed,
// and a menu with nothing else in it is left out with it.
type RowMenuProps = Extract<ComponentProps<typeof ChoiceMenu>, {submenus: unknown}>;
function ProbeMenu({
  row,
  hasOthers,
  submenus,
  ...props
}: Omit<RowMenuProps, 'submenus'> & {
  row: NodeTableView['rows'][number];
  hasOthers: boolean;
  submenus: (probeOptions: Array<{label: string; onAction: () => void}>) => Exclude<RowMenuProps['submenus'], () => unknown>;
}) {
  const t = useT();
  const disabled = useProbeDisabled(row);
  const probeOptions = !disabled ? [{label: t('probe.options'), onAction: row.probeOptions}] : [];
  return hasOthers || probeOptions.length ? <ChoiceMenu {...props} submenus={() => submenus(probeOptions)} /> : null;
}
export function NodeTable({model: m}: {model: NodeTableView}) {
  const t = useT();
  const phone = useMediaQuery(phoneQuery);
  const settings = useContext(SettingsContext);
  const editFlag = useContext(FlagEditingContext);
  const {canManage, canJoin, canCreate, busy, across, showStability} = m;
  const columns = useMemo<TableColumn<NodeTableView['rows'][number]>[]>(
    () => [
      {
        id: 'name',
        label: t('nodes.node'),
        minWidth: phone && canManage ? 100 : 150,
        grow: 1,
        isRowHeader: true,
        sortable: true,
        render: row => (
          <span className="rp-chain">
            <NodeName name={row.name} />
          </span>
        )
      },
      ...(across
        ? [
            {
              id: 'source',
              label: t('nodes.provider'),
              minWidth: 140,
              drop: 3,
              render: (row: NodeTableView['rows'][number]) => <TextTooltip>{row.source}</TextTooltip>
            }
          ]
        : []),
      {id: 'protocol', label: t('ui.protocol'), minWidth: 144, grow: 0, drop: 2, sortable: true, render: row => row.protocol},
      {
        id: 'latency',
        label: t('act.latency'),
        // Fits the longest value, English "Unavailable" after its dot, with the cell's padding.
        minWidth: 128,
        grow: 0,
        sortable: true,
        render: row => <span className={row.latencyClass}>{row.latency}</span>
      },
      // Left to the details on a phone, as traffic is.
      ...(phone || !showStability
        ? []
        : [
            {
              id: 'stability',
              label: t('widgets.stability'),
              minWidth: 112,
              grow: 0,
              drop: 1,
              sortable: true,
              render: (row: NodeTableView['rows'][number]) => row.stability
            }
          ]),
      // A phone list leaves traffic to the details, so the columns that matter on a phone stay within reach.
      ...(phone
        ? []
        : [
            {
              id: 'traffic',
              label: t('obs.traffic'),
              minWidth: 112,
              grow: 0,
              drop: 1,
              render: (row: NodeTableView['rows'][number]) => <TrafficCell id={row.id} />
            }
          ]),
      {
        id: 'groups',
        drop: 1,
        label: t('nodes.groups'),
        minWidth: 200,
        render: row =>
          row.groupLinks.length ? <FitTags label={t('nodes.groups')} items={row.groupLinks} more={n => t('nodes.moreGroups', {n})} /> : row.groups
      },
      {
        id: 'actions',
        actions: true,
        label: t('ui.actions'),
        hideLabel: phone,
        minWidth: canManage ? 148 : 104,
        grow: 0,
        render: row => (
          <span className="rp-chain">
            {row.canProbe && <ProbeButton row={row} />}
            <ProbeMenu
              row={row}
              hasOthers={!!(canJoin || editFlag || row.edit || row.shareLink)}
              quiet
              small
              chevron={false}
              label={t('nodes.actions')}
              submenus={probeOptions => [
                ...(row.edit ? [{label: t('nodes.editAction'), onAction: row.edit}] : []),
                ...probeOptions,
                ...(canJoin
                  ? [
                      {
                        label: t('nodes.addToGroup'),
                        sections: [{title: t('nodes.addToGroup'), selectionMode: 'none' as const, value: '', items: row.menu()}],
                        onAction: row.join,
                        actions: canCreate ? [{label: t('nodes.newGroup'), onAction: () => row.join('/new')}] : [],
                        searchLabel: t('ui.filterGroups')
                      }
                    ]
                  : []),
                ...(editFlag ? [{label: t('flags.edit'), onAction: () => editFlag(row.name)}] : []),
                ...(row.shareLink ? [{label: t('nodes.copyShareLink'), onAction: row.shareLink}] : [])
              ]}
            >
              <MoreHorizontal />
            </ProbeMenu>
            {row.removable && (
              <Button small quiet icon isDisabled={busy || !!row.removeReason} tip={row.removeReason ?? undefined} label={row.removeLabel} onPress={row.remove}>
                <Close />
              </Button>
            )}
          </span>
        )
      }
    ],
    [t, editFlag, across, canManage, canJoin, canCreate, busy, phone, showStability]
  );
  const cols = useMemo(() => (phone ? primaryFirst(columns, 'latency') : columns), [columns, phone]);
  // The row's menu offers the row's own actions: its test, its details, its name and share link to copy and its edit.
  const latest = useRef(m);
  useLayoutEffect(() => {
    latest.current = m;
  });
  const rowMenu = useMemo(
    () => ({
      label: t('nodes.actions'),
      actions: (id: string, open?: () => void) => {
        const row = latest.current.rows.find(row => row.id === id);
        if (!row) return [];
        return [
          ...(row.canProbe && !latest.current.probeBusy ? [{label: t('nodes.testLatency'), onAction: row.probe}] : []),
          ...(open ? [{label: t('act.viewDetails'), onAction: open}] : []),
          {label: t('ui.copyName'), onAction: () => void copyText(row.name).then(ok => ok && toast('positive', t('ui.copied')))},
          ...(row.shareLink ? [{label: t('nodes.copyShareLink'), onAction: row.shareLink}] : []),
          ...(row.edit ? [{label: t('nodes.editAction'), onAction: row.edit}] : [])
        ];
      }
    }),
    [t]
  );
  // Kept across renders, so a node read that changes no row leaves the table's collection as it was.
  const detail = useMemo(
    () =>
      settings
        ? (row: NodeTableView['rows'][number]) => (
            <Card title={t('nodes.details')}>
              <div className="rp-list">
                <NodeName name={row.name} />
                <Kv
                  items={[
                    [t('nodes.provider'), row.source],
                    [t('ui.protocol'), row.protocol],
                    [t('act.latency'), row.latency],
                    ...(row.showProbeKinds ? [] : [[t('obs.tested'), <TimeCell at={row.testedAt} />] as [string, ReactNode]])
                  ]}
                />
                <HealthFacts id={row.id} />
                <ChainFacts id={row.id} />
                <TrafficFacts id={row.id} />
                {/* The groups take a row of their own, so their tags wrap across the card instead of stretching
                    the facts above into a narrow column. */}
                <div className="rp-list">
                  <span className="rp-label">{t('nodes.groups')}</span>
                  {row.groupLinks.length ? (
                    <Tags label={t('nodes.groups')}>
                      {row.groupLinks.map(group => (
                        <LinkTag key={group.id} href={group.href}>
                          {group.label}
                        </LinkTag>
                      ))}
                    </Tags>
                  ) : (
                    row.groups
                  )}
                </div>
                {row.showProbeKinds && (
                  <div className="rp-list">
                    <span className="rp-label">{t('nodes.probeKinds')}</span>
                    <Kv
                      items={row.probeKinds.map(line => [
                        line.label,
                        <>
                          <span className={line.tone}>{line.value}</span>
                          {t('ui.separator')}
                          <TimeCell at={line.at} />
                        </>
                      ])}
                    />
                  </div>
                )}
                <FlagField
                  name={row.name}
                  value={settings.ap.flagOverrides[flagKey(row.name)] ?? 'automatic'}
                  automaticFlag={flagForName(row.name)}
                  onChange={value => settings.ap.pickFlag(row.name, value)}
                />
              </div>
            </Card>
          )
        : undefined,
    [settings, t]
  );
  return (
    <Chains.Provider value={m.chains}>
      <Traffic.Provider value={m.traffic}>
        {m.probeOptions && <ProbeOptionsDialog model={m.probeOptions} />}
        {m.writable && m.sourceTip && <p className="rp-note">{m.sourceTip}</p>}
        {m.scope ? (
          <p className="rp-label">{m.scope}</p>
        ) : (
          m.scopePending && (
            <SkeletonGroup>
              <p className="rp-label">
                <SkeletonBar line="caption" />
              </p>
            </SkeletonGroup>
          )
        )}
        <Toolbar page>
          <TextField label={t('nodes.search')} search value={m.search} width={240} onChange={m.setSearch} />
          {m.groupSections ? (
            <SearchSelect side label={t('ui.group')} searchLabel={t('ui.filterGroups')} value={m.group} onChange={m.setGroup} sections={m.groupSections} />
          ) : (
            <LabeledSelect label={t('ui.group')} side value={m.group} onChange={m.setGroup} items={m.groups} />
          )}
          <LabeledSelect label={t('ui.protocol')} side value={m.protocol} onChange={m.setProtocol} items={m.protocols} />
          <span className="rp-label">{m.shown}</span>
          {m.clearNodes && <Button onPress={m.clearNodes}>{t('ui.clearFilters')}</Button>}
          <span className="rp-grow" />
          <Button onPress={m.testAll} isDisabled={!!m.testReason} tip={m.testReason ?? undefined}>
            <span aria-live="polite">{m.testLabel}</span>
          </Button>
          {m.probeBusy === '*' && <Button onPress={m.cancelTest}>{t('ui.cancel')}</Button>}
          {m.selection.keys.size > 0 && <Button onPress={m.clearSelection}>{t('ui.clear')}</Button>}
          {m.deleteSelectedLabel && (
            <Button negative onPress={m.removeSelected} isDisabled={m.busy}>
              {m.deleteSelectedLabel}
            </Button>
          )}
          {m.canManage && <Button onPress={m.onAdd}>{t('nodes.addNode')}</Button>}
        </Toolbar>
        <ProbeBusy.Provider value={m.probeBusy}>
          <DataTable
            label={m.label}
            loading={m.loading}
            rows={m.rows}
            selection={m.selection}
            height={520}
            empty={m.empty}
            sort={m.sort}
            onSort={m.setSort}
            cols={cols}
            detail={detail}
            rowMenu={rowMenu}
          />
        </ProbeBusy.Provider>
      </Traffic.Provider>
    </Chains.Provider>
  );
}
