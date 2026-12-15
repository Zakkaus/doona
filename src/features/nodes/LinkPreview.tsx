import {useMemo} from 'react';
import {useT} from '../../i18n';
import type {HonkNodeLinkPreview} from '../../api/model';
import {DataTable, Light, phoneQuery, useMediaQuery, type TableColumn} from '../../ui/ui';
import {previewLines, type PreviewLine} from './previewLines';

// What honk reads in the pasted links, before anything is written: a line each, what it imports as or why it is skipped.
// One link reads as a single light, several as a table under their count.
export function LinkPreview({preview}: {preview: HonkNodeLinkPreview}) {
  const t = useT();
  const lines = useMemo(() => previewLines(preview, t), [preview, t]);
  const phone = useMediaQuery(phoneQuery);
  if (!lines.length) return null;
  const result = (minWidth: number): TableColumn<PreviewLine> => ({
    id: 'result',
    label: t('nodes.preview.result'),
    minWidth,
    text: 'wrap',
    render: row => (
      <Light small tone={row.imports ? 'ok' : 'err'}>
        {row.text}
      </Light>
    )
  });
  // The dialog is narrower than the four columns on a phone: the line number leads the name, and the protocol, which the
  // import result does not depend on, is left to the wide layout. The two minimums sum below the phone dialog's width, so
  // the table does not scroll sideways and draws no fade at its end.
  const phoneCols: Array<TableColumn<PreviewLine>> = [
    {id: 'name', label: t('ui.name'), minWidth: 96, isRowHeader: true, text: 'wrap', render: row => `${row.line}. ${row.name}`},
    result(120)
  ];
  const cols: Array<TableColumn<PreviewLine>> = [
    {id: 'line', label: t('nodes.preview.line'), minWidth: 56, isRowHeader: true, render: row => row.line},
    {id: 'name', label: t('ui.name'), minWidth: 120, text: 'wrap', render: row => row.name},
    {id: 'protocol', label: t('ui.protocol'), minWidth: 80, render: row => row.protocol},
    result(160)
  ];
  if (lines.length === 1)
    return (
      <Light small tone={lines[0].imports ? 'ok' : 'err'}>
        {lines[0].text}
      </Light>
    );
  return (
    <>
      <span className="rp-label">{t('nodes.preview.summary', {importable: preview.importable_count, skipped: preview.skipped_count})}</span>
      <DataTable label={t('nodes.batchPreview')} rows={lines} cols={phone ? phoneCols : cols} />
      {preview.warnings_truncated && <span className="rp-label">{t('nodes.preview.truncated')}</span>}
    </>
  );
}
