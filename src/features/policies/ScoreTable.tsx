import {useT} from '../../i18n';
import {formatLatency} from '../../i18n/format';
import {NodeName} from '../../ui/NodeName';
import {DataTable} from '../../ui/Table';
import type {ScoreRow} from './scoreBasis';

// The ranked members, in a chunk of their own that the basis loads when first opened.
export function ScoreTable({rows, metric}: {rows: ScoreRow[]; metric: string}) {
  const t = useT();
  const ms = (value: number | null) => formatLatency(value === null ? null : Math.round(value), t);
  // What the group adds to the measured latency, each part named; a member it adds nothing to reads a dash.
  const adjustment = (row: ScoreRow) =>
    [
      ...(row.penalty ? [t('policy.rank.penaltyBy', {value: ms(row.penalty)})] : []),
      ...(row.offset ? [t('policy.rank.offsetBy', {value: ms(row.offset)})] : [])
    ].join(t('ui.separator')) || '—';
  return (
    <DataTable<ScoreRow>
      fit
      label={t('policy.rank.title')}
      rows={rows}
      cols={[
        {id: 'rank', label: t('policy.rank.rank'), minWidth: 56, render: row => String(row.rank)},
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
      ]}
    />
  );
}
