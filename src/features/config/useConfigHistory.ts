import {useState} from 'react';
import {getApi} from '../../api';
import {configOf} from '../../api/engines';
import {useVersion} from '../../store';
import {useConfigRevision} from '../../store/config';
import {useAction} from '../../store/action';
import {useT} from '../../i18n';
import {downloadFile, toast} from '../../ui/ui';
import {useRevisionRestore} from '../shared/useRevisionRestore';
import {revisionChanges} from './view';

export function useConfigHistory() {
  const t = useT();
  const api = getApi();
  const extension = configOf(useVersion().data);
  const restore = useRevisionRestore(true);
  const exporting = useAction<'export'>();
  const [selected, setSelected] = useState<string | null>(null);
  // The name being typed for a revision, in the dialog that backs up the running configuration or renames a backup.
  const [backup, setBackup] = useState<{revision: number; name: string; renames?: boolean} | null>(null);
  // A new dialog starts without the last one's error.
  const renaming = useAction<'rename'>({scope: backup?.revision ?? selected});
  const detail = restore.view.rows.find(row => row.id === selected);
  // A backend that lists revision names also serves each revision's files.
  const named = detail?.name !== undefined;
  const head = restore.view.rows.find(row => row.head);
  const active = restore.list.data?.active ?? null;
  const compared = named && !detail.head && active !== null;
  const before = useConfigRevision(extension, active ?? 0, compared);
  const after = useConfigRevision(extension, detail?.revision ?? 0, compared);
  const rename = async (revision: number, name: string) => {
    if (!extension) return;
    const renamed = await renaming.run('rename', signal => api.renameConfigRevision(extension, revision, name.trim() || null, signal));
    await restore.list.refetch();
    return renamed;
  };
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
      busy: !!renaming.busy,
      error: renaming.error,
      run: (name: string) => detail && rename(detail.revision, name)
    },
    canBackUp: !!head && head.name !== undefined && restore.management.canActivate && restore.store?.recorded === true,
    backup,
    startBackup: () => head && setBackup({revision: head.revision, name: head.name ?? ''}),
    startRename: (revision: number, name: string) => setBackup({revision, name, renames: true}),
    nameBackup: (name: string) => setBackup(current => current && {...current, name}),
    closeBackup: () => setBackup(null),
    saveBackup: async () => {
      if (!backup || (!backup.renames && !backup.name.trim()) || !(await rename(backup.revision, backup.name))) return;
      setBackup(null);
      if (!backup.renames) toast('positive', t('config.backup.created'));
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
