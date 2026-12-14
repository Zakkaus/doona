import {DataTable, type TableColumn} from '../../ui/Table';
import type {ScoreRow} from './scoreBasis';

// The ranked members, in a chunk of their own that the basis loads when first opened on a screen wider than a phone.
export function ScoreTable({label, rows, cols}: {label: string; rows: ScoreRow[]; cols: TableColumn<ScoreRow>[]}) {
  return <DataTable<ScoreRow> fit label={label} rows={rows} cols={cols} />;
}
