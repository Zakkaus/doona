import type {Translator} from '../../i18n';
import {formatLatency} from '../../i18n/format';
import {NodeName} from '../../ui/NodeName';
import type {TableColumn} from '../../ui/Table';
import type {ScoreRow} from './scoreBasis';

// The basis's columns, shared by the table and a phone's stacked facts: rank, member, the metric, what the group adds, and the
// sorting latency.
export function scoreColumns(metric: string, t: Translator): TableColumn<ScoreRow>[] {
  const ms = (value: number | null) => formatLatency(value === null ? null : Math.round(value), t);
  // What the group adds to the metric, each part it reports named; a dash when it reports neither, and zero when what it
  // reports adds nothing.
  const adjustment = (row: ScoreRow) => {
    if (row.penalty === null && row.offset === null) return '—';
    const parts = [
      ...(row.penalty ? [t('policy.rank.penaltyBy', {value: ms(row.penalty)})] : []),
      ...(row.offset ? [t('policy.rank.offsetBy', {value: ms(row.offset)})] : [])
    ];
    return parts.length ? parts.join(t('ui.separator')) : ms(0);
  };
  return [
    {id: 'rank', label: t('policy.rank.rank'), minWidth: 56, render: row => (row.rank === null ? '—' : String(row.rank))},
    {
      id: 'member',
      label: t('policy.rank.member'),
      minWidth: 160,
      isRowHeader: true,
      render: row => (row.nodeName ? <NodeName name={row.name} /> : row.name)
    },
    {id: 'base', label: metric, minWidth: 96, render: row => ms(row.base)},
    {id: 'adjust', label: t('policy.rank.adjust'), minWidth: 160, render: row => adjustment(row)},
    {id: 'sorting', label: t('policy.rank.sorting'), minWidth: 96, render: row => ms(row.sorting)}
  ];
}
