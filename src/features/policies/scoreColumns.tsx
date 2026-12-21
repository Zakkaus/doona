import {parseU64} from '../../api/u64';
import {formatNumber, type Translator} from '../../i18n';
import {formatLatency, formatRate} from '../../i18n/format';
import {NodeName} from '../../ui/NodeName';
import type {TableColumn} from '../../ui/Table';
import type {ScoreRow} from './scoreBasis';

// The basis's columns, shared by the table and a phone's stacked facts: the member, what the group measured of it, and the
// evaluation when it explains a listed member's place.
export function scoreColumns(rows: ScoreRow[], locale: string, t: Translator): TableColumn<ScoreRow>[] {
  const ms = (value: number | null) => formatLatency(value === null ? null : Math.round(value), t);
  // The contract reports bits per second; doona writes rates in bytes.
  const rate = (bits: string | null) => {
    const value = parseU64(bits);
    return formatRate(value === null ? null : value / 8n, locale);
  };
  const count = (value: number | null) => (value === null ? '—' : formatNumber(value, locale));
  const states = {excluded: t('policy.basis.excluded'), pending: t('policy.basis.pending')};
  return [
    {
      id: 'member',
      label: t('policy.basis.member'),
      minWidth: 160,
      isRowHeader: true,
      render: row => (row.nodeName ? <NodeName name={row.name} /> : row.name)
    },
    {id: 'probe', label: t('policy.basis.probe'), minWidth: 112, render: row => ms(row.probe)},
    {id: 'failures', label: t('policy.basis.failures'), minWidth: 136, drop: 4, render: row => count(row.failures)},
    {id: 'avoided', label: t('policy.basis.avoided'), minWidth: 136, drop: 3, render: row => count(row.avoided)},
    {id: 'tx', label: t('policy.basis.tx'), minWidth: 144, drop: 1, render: row => rate(row.tx)},
    {id: 'rx', label: t('policy.basis.rx'), minWidth: 160, drop: 2, render: row => rate(row.rx)},
    ...(rows.some(row => row.state)
      ? [{id: 'state', label: t('policy.basis.state'), minWidth: 128, drop: 5, render: (row: ScoreRow) => (row.state ? states[row.state] : '—')}]
      : [])
  ];
}
