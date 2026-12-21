import type {ReactNode} from 'react';
import {DataTable, type TableColumn} from '../../ui/Table';
import type {ScoreRow} from './scoreBasis';

// The basis's members, in a chunk of their own that the basis loads when first opened on a screen wider than a phone.
export function ScoreTable({
  label,
  rows,
  cols,
  detail
}: {
  label: string;
  rows: ScoreRow[];
  cols: TableColumn<ScoreRow>[];
  detail: (row: ScoreRow, dropped: TableColumn<ScoreRow>[]) => ReactNode;
}) {
  return <DataTable<ScoreRow> fit label={label} rows={rows} cols={cols} detail={detail} detailWhenDropped />;
}
