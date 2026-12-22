import {useState} from 'react';
import {getApi} from '../../api';
import {configOf} from '../../api/engines';
import {useVersion} from '../../store';
import {useConfigNaming, useConfigRevision} from '../../store/config';
import {useAction} from '../../store/action';
import {useT} from '../../i18n';
import {downloadFile} from '../../ui/ui';
import {useRevisionRestore} from '../shared/useRevisionRestore';
import {revisionChanges} from './view';

export function useConfigHistory() {
  const t = useT();
  const api = getApi();
  const extension = configOf(useVersion().data);
  const restore = useRevisionRestore(true);
  const exporting = useAction<'export'>();
  const [selected, setSelected] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // The name being typed for a backup.
  const [renamed, setRenamed] = useState<{revision: number; name: string} | null>(null);
  // A new dialog starts without the last one's error.
  const naming = useConfigNaming(extension, renamed?.revision ?? selected);
  const detail = restore.view.rows.find(row => row.id === selected);
  // A backend that lists revision names also serves each revision's files.
  const named = detail?.name !== undefined;
  const active = restore.list.data?.active ?? null;
  const compared = named && !detail.head && active !== null;
  const before = useConfigRevision(extension, active ?? 0, compared);
  const after = useConfigRevision(extension, detail?.revision ?? 0, compared);
  const rename = (revision: number, name: string) => naming.rename(revision, name.trim() || null, t('config.revisions.running'));
  return {
    ...restore,
    detail,
    selected,
    setSelected,
    compared,
    changes: before.data && after.data && revisionChanges(before.data, after.data, t),
    changesError: before.error ?? after.error,
    retryChanges: () => {
      void before.refetch();
      void after.refetch();
    },
    canRename: named && restore.management.canActivate,
    rename: {
      busy: naming.busy,
      error: naming.error,
      run: (name: string) => detail && rename(detail.revision, name)
    },
    saving,
    setSaving,
    renamed,
    startRename: (revision: number, name: string) => setRenamed({revision, name}),
    nameBackup: (name: string) => setRenamed(current => current && {...current, name}),
    closeRename: () => setRenamed(null),
    saveRename: async () => {
      if (renamed && (await rename(renamed.revision, renamed.name))) setRenamed(null);
    },
    exporting: !!exporting.busy,
    exportError: exporting.error,
    export: async () => {
      if (!extension) return;
      const result = await exporting.run('export', signal => api.exportConfig(extension, signal));
      if (result && getApi() === api) downloadFile(result.filename, result.content, result.contentType);
    }
  };
}
