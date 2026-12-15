import {useMemo} from 'react';
import {useT} from '../../i18n';
import type {HonkNodeLinkPreview} from '../../api/model';
import {DataTable, Light} from '../../ui/ui';
import {previewLines} from './linkPreview';

// What honk reads in the pasted links, before anything is written: a line each, what it imports as or why it is skipped.
// One link reads as a single light, several as a table under their count.
export function LinkPreview({preview}: {preview: HonkNodeLinkPreview}) {
  const t = useT();
  const lines = useMemo(() => previewLines(preview, t), [preview, t]);
  if (!lines.length) return null;
  if (lines.length === 1)
    return (
      <Light small tone={lines[0].imports ? 'ok' : 'err'}>
        {lines[0].text}
      </Light>
    );
  return (
    <>
      <span className="rp-label">{t('nodes.preview.summary', {importable: preview.importable_count, skipped: preview.skipped_count})}</span>
      <DataTable
        label={t('nodes.batchPreview')}
        rows={lines}
        cols={[
          {id: 'line', label: t('nodes.preview.line'), minWidth: 56, isRowHeader: true, render: row => row.line},
          {id: 'name', label: t('ui.name'), minWidth: 120, text: 'wrap', render: row => row.name},
          {id: 'protocol', label: t('ui.protocol'), minWidth: 80, render: row => row.protocol},
          {
            id: 'result',
            label: t('nodes.preview.result'),
            minWidth: 160,
            text: 'wrap',
            render: row => (
              <Light small tone={row.imports ? 'ok' : 'err'}>
                {row.text}
              </Light>
            )
          }
        ]}
      />
      {preview.warnings_truncated && <span className="rp-label">{t('nodes.preview.truncated')}</span>}
    </>
  );
}
