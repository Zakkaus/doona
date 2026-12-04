import {ProbeOptionsDialog} from '../shared/ProbeOptionsDialog';
import {createContext, useContext, useMemo, useState, type ComponentProps} from 'react';
import {useT} from '../../i18n';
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
  Toolbar
} from '../../ui/ui';
import {CountryFlagsContext, NodeName, FlagEditingContext} from '../../ui/NodeName';
import {useWidestLabel} from '../../ui/WidestLabel';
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
  const countryFlag = useContext(CountryFlagsContext);
  const {canManage, canJoin, canCreate, busy, across} = m;
  const nameLabels = useMemo(
    () =>
      phone
        ? []
        : m.nodeNames.map(name => {
            const flag = countryFlag?.(name);
            return flag ? `${flag} ${name}` : name;
          }),
    [countryFlag, m.nodeNames, phone]
  );
  // Keep the column still when a web font finishes loading after the first rows appear.
  const {ref: nameMeasure, width: widestName} = useWidestLabel(nameLabels, false);
  const [resizedName, setResizedName] = useState<number>();
  const preferredNameWidth = !phone && widestName > 0 ? Math.min(280, widestName + 32) : undefined;
  const columns = useMemo<TableColumn<NodeTableView['rows'][number]>[]>(
    () => [
      {
        id: 'name',
        label: t('nodes.node'),
        minWidth: phone && canManage ? 100 : 150,
        preferredWidth: preferredNameWidth,
        width: phone ? undefined : resizedName,
        grow: 2,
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
              hasOthers={!!(canJoin || editFlag || row.edit)}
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
                ...(editFlag ? [{label: t('flags.edit'), onAction: () => editFlag(row.name)}] : [])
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
    [t, editFlag, across, canManage, canJoin, canCreate, busy, phone, preferredNameWidth, resizedName]
  );
  const cols = useMemo(() => (phone ? primaryFirst(columns, 'latency') : columns), [columns, phone]);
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
                    [t('act.latency'), row.latency]
                  ]}
                />
                <ChainFacts id={row.id} />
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
                    <Kv items={row.probeKinds.map(line => [line.label, <span className={line.tone}>{line.value}</span>])} />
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
        <span ref={nameMeasure} hidden />
        <DataTable
          label={m.label}
          loading={m.loading}
          rows={m.rows}
          selection={m.selection}
          height={520}
          empty={m.empty}
          sort={m.sort}
          onSort={m.setSort}
          onResize={(id, width) => {
            if (id === 'name') setResizedName(width);
          }}
          cols={cols}
          detail={detail}
        />
      </ProbeBusy.Provider>
    </Chains.Provider>
  );
}
