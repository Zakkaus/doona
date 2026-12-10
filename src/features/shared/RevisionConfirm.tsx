import {lazy, Suspense, useContext} from 'react';
import {useT} from '../../i18n';
import {DraftContext, draftLabels} from '../../shell/draft';
import {Button, ConfirmDialog, Disclosure, InlineAlert, Kv} from '../../ui/ui';
import {LoadBoundary} from '../../ui/LoadBoundary';
import type {DiagnosticRow} from './diagnosticRows';
import type {useRevisionRestore} from './useRevisionRestore';

// The top bar holds the dialog, so the table, which only a refused restore needs, stays out of the startup bundle.
const DataTable = lazy(() => import('../../ui/Table').then(module => ({default: module.DataTable<DiagnosticRow>})));

// The import and restore confirmation, which the History tab and the top bar's revision menu share.
export function RevisionConfirm({h}: {h: ReturnType<typeof useRevisionRestore>}) {
  const t = useT();
  // Read as the dialog opens: no draft can change under it.
  const drafted = draftLabels(useContext(DraftContext).setDirty).includes('config.draftConfig');
  return (
    <ConfirmDialog
      title={h.confirmation?.revision === null ? t('config.backup.importTitle') : t('config.revisions.restoreTitle', {revision: h.target?.number ?? ''})}
      isOpen={!!h.confirmation}
      onCancel={h.close}
      onConfirm={() => void h.submit()}
      isPending={h.busy}
      isDisabled={h.confirmDisabled}
      confirmLabel={t(h.confirmation?.revision === null ? 'config.backup.import' : 'config.revisions.restore')}
      error={h.problem}
      scrollBody
    >
      <p>{h.confirmation?.revision === null ? t('config.backup.importHelp') : t('config.revisions.restoreHelp')}</p>
      {h.target && <Kv items={[...(h.target.name ? [[t('ui.name'), h.target.name] satisfies [string, string]] : []), ...h.target.metadata.slice(0, 2)]} />}
      {h.view.headNumber !== undefined && <Kv items={[[t('config.revisions.head'), h.view.headNumber]]} />}
      {drafted && <InlineAlert tone="notice">{t('config.revisions.unsaved')}</InlineAlert>}
      {h.confirmation?.operation && !h.busy && (
        <InlineAlert tone="informative">
          <p>{t('ui.operationUnknown')}</p>
          <Button onPress={() => void h.reread()}>{t('ui.refresh')}</Button>
        </InlineAlert>
      )}
      {h.diagnostics.length > 0 && (
        <LoadBoundary>
          <Suspense fallback={null}>
            <DataTable
              label={t('config.diagnostics')}
              rows={h.diagnostics}
              fit
              cols={[
                {
                  id: 'message',
                  isRowHeader: true,
                  label: t('config.diagnostics'),
                  minWidth: 220,
                  text: 'wrap',
                  render: row => (
                    <span>
                      {row.text}
                      {row.backend && row.backend !== row.message && (
                        <Disclosure flush title={t('config.backendText')}>
                          <code>{row.backend}</code>
                        </Disclosure>
                      )}
                    </span>
                  )
                }
              ]}
            />
          </Suspense>
        </LoadBoundary>
      )}
    </ConfirmDialog>
  );
}
