import {useEffect, useState} from 'react';
import {getApi} from '../../api';
import {ApiError, LocalError, errorText} from '../../api/error';
import type {ConfigDiagnostic} from '../../api/model';
import {configManagement, configOf} from '../../api/engines';
import {useCapabilities, useConfig, useVersion} from '../../store';
import {useConfigRevisions, useConfigRevisionAction} from '../../store/config';
import {useDialogSession} from '../../shell/draft';
import {useT, useLang, LOCALE} from '../../i18n';
import {toast, toastFailure} from '../../ui/ui';
import {restartRequired} from '../../dae/sources';
import {diagnosticRows} from './diagnosticRows';
import {historyView} from './revisions';

// The import and restore flow behind RevisionConfirm. `load` is false until the caller needs the revision list.
export function useRevisionRestore(load: boolean) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const api = getApi();
  const capabilities = useCapabilities().data;
  const extension = configOf(useVersion().data);
  const management = configManagement(extension, capabilities);
  const list = useConfigRevisions(extension, load && management.revisions);
  const config = useConfig(load && capabilities?.resources.config.available === true);
  // Says whether the running configuration is the active revision.
  const store = extension?.store(config.data);
  const action = useConfigRevisionAction(extension);
  const session = useDialogSession();
  useEffect(() => () => session.next(), [session]);
  const [dialog, setDialog] = useState<{revision: number | null; head: number | null | undefined} | null>(null);
  const confirmation = dialog && {...dialog, ...action.pending};
  const [problem, setProblem] = useState<{id: number; text: string} | null>(null);
  const [diagnostics, setDiagnostics] = useState<ConfigDiagnostic[]>([]);
  const view = historyView(list.data, store, management.canActivate, locale, t, confirmation?.head);
  const target = view.rows.find(row => row.revision === confirmation?.revision);
  const close = () => {
    session.next();
    setDialog(null);
  };
  const show = (revision: number | null) => {
    session.next();
    setProblem(null);
    setDiagnostics([]);
    setDialog(
      action.pending
        ? {revision: action.pending.revision, head: action.pending.head}
        : {revision, head: list.error && revision === null ? undefined : list.data?.active}
    );
  };
  const submit = async (reread = false) => {
    if (!confirmation || action.busy || (reread ? !action.pending : !!action.pending)) return;
    const current = session.start();
    setProblem(null);
    setDiagnostics([]);
    try {
      const result = reread ? await action.reread() : await action.apply(confirmation.revision, management.replaceRequired, confirmation.head);
      if (getApi() !== api || !result) return;
      if ('changed' in result) {
        if (current()) {
          setDialog({revision: confirmation.revision, head: result.changed});
          setProblem({id: Date.now(), text: t('config.revisions.changed')});
        }
        return;
      }
      toast('positive', confirmation.revision === null ? t('config.backup.imported') : t('config.revisions.restored', {revision: confirmation.revision}));
      if (current()) close();
    } catch (error) {
      if (getApi() !== api) return;
      toastFailure(error, t, t('ui.writeFailed'));
      if (current()) {
        if (error instanceof LocalError && error.key === 'ui.operationUnknown') return;
        const diagnostics = ((error instanceof ApiError || error instanceof LocalError ? error.details : null) as {diagnostics?: ConfigDiagnostic[]} | null)
          ?.diagnostics;
        setDiagnostics(diagnostics ?? []);
        const restart = restartRequired(diagnostics ?? []);
        setProblem({id: Date.now(), text: restart ? t('config.writeRestart', {n: restart}) : errorText(error, t)});
      }
    }
  };
  return {
    management,
    list,
    store,
    view,
    confirmation,
    target,
    problem,
    diagnostics: diagnosticRows(diagnostics, [], locale, t),
    busy: !!action.busy,
    confirmDisabled: !!confirmation?.operation || (confirmation?.revision === null ? !management.import : !target?.canRestore),
    show,
    close,
    submit: () => submit(),
    reread: () => submit(true)
  };
}
