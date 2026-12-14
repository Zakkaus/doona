import {useLayoutEffect, useMemo, useRef, type ComponentProps, type ReactNode} from 'react';
import {useT} from '../../i18n';
import {Badge, DataTable, TextTooltip, TimeCell, useFillHeight, type TableColumn} from '../../ui/ui';
import {columns, connectionId, groupRowId, connectionKey, isCollapsed, type ConnectionView, type GroupCollapse} from './viewState';
import type {ConnectionRowView, ConnectionTableRow} from './tableRows';
import {RuleHit} from './RuleHit';
import {AddressMenu} from '../shared/AddressMenu';
import {NodePath} from '../shared/NodePath';
import {QuickRuleButton} from '../shared/RuleDialog';
import type {ConnectionRowRule} from './useConnectionRule';

type Props = Pick<ComponentProps<typeof DataTable<ConnectionRowView>>, 'loading' | 'selected' | 'onSelect' | 'selectOnFocus' | 'onSort' | 'rowMenu'> & {
  view: ConnectionView;
  collection: ConnectionTableRow[];
  collapse: GroupCollapse;
  onToggleGroup: (group: string) => void;
  rule: ConnectionRowRule;
};
const target = (c: ConnectionRowView) => c.target;

export function ConnectionTable({collection, view, collapse, onToggleGroup, loading, selected, onSelect, selectOnFocus, onSort, rule, rowMenu}: Props) {
  const t = useT();
  const [ref, height] = useFillHeight<HTMLDivElement>(442);
  const latest = useRef(rule);
  useLayoutEffect(() => {
    latest.current = rule;
  });
  const definitions = useMemo((): TableColumn<ConnectionRowView>[] => {
    const renderers: Record<string, (c: ConnectionRowView) => ReactNode> = {
      // The target names the row, so a press on it opens the row's detail; its address menu is in the detail.
      dst: c => <TextTooltip>{c.target}</TextTooltip>,
      src: c => <AddressMenu address={c.source} code />,
      node: c => <NodePath row={c} />,
      rule: c => (
        <span className="rp-rule">
          <RuleHit row={c} action={latest.current} />
          {c.recomputed && <Badge tip={t('rule.sourceHelp.recomputed')}>{c.recomputed}</Badge>}
        </span>
      ),
      state: c => c.state,
      down: c => c.download,
      downRate: c => c.downloadRate,
      up: c => c.upload,
      upRate: c => c.uploadRate,
      age: c => <TimeCell at={c.startedAt} />
    };
    return [
      ...columns.filter(c => !view.hidden.includes(c.id)).map(c => ({...c, label: t(c.label), grow: 1, render: renderers[c.id]})),
      {
        id: 'actions',
        actions: true,
        label: t('ui.actions'),
        minWidth: 120,
        grow: 0,
        render: c => {
          const action = latest.current;
          const disabled = !action.canAdd(c.seed);
          return <QuickRuleButton label={action.label(c.target)} disabled={disabled} tip={action.noTarget} onPress={() => latest.current.open(c.seed)} />;
        }
      }
    ];
  }, [view.hidden, t]);
  // Ungrouped connections are the rows themselves, which keep their identity across polls.
  const rows = useMemo(() => collection.map(row => ('connection' in row ? row.connection : row)), [collection]);
  const tree = useMemo(
    () => ({grouped: view.group !== 'none', collapsed: (group: string) => isCollapsed(collapse, group), onToggle: onToggleGroup}),
    [view.group, collapse, onToggleGroup]
  );
  return (
    <div ref={ref}>
      <DataTable
        label={t('nav.connections')}
        rowDetail
        cols={definitions}
        rows={rows}
        height={height}
        selected={selected && connectionKey(selected)}
        onSelect={onSelect && (key => onSelect(key && connectionId(key)))}
        selectOnFocus={selectOnFocus}
        reveal
        empty={t('conn.empty')}
        loading={loading}
        sort={view.sort && {column: String(view.sort.column), direction: view.sort.direction}}
        onSort={onSort}
        getTextValue={target}
        stream
        tree={tree}
        // A row's key names its connection among the groups; a group's own row has no menu.
        rowMenu={rowMenu && {...rowMenu, actions: key => (key.startsWith(groupRowId('')) ? [] : rowMenu.actions(connectionId(key)))}}
      />
    </div>
  );
}
