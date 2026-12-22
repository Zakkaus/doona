import {useContext, useEffect, useRef, useState} from 'react';
import {getApi} from '../../api';
import {ApiError, LocalError, errorText} from '../../api/error';
import type {ConfigDiagnostic} from '../../api/model';
import {configManagement, configOf} from '../../api/engines';
import {useCapabilities, useConfig, useVersion} from '../../store';
import {useConfigRevisions, useConfigRevisionAction} from '../../store/config';
import {DraftContext, draftLabels, useDialogSession} from '../../shell/draft';
import {formatNumber, useT, useLang, LOCALE} from '../../i18n';
import {toast, toastFailure} from '../../ui/ui';
import {restartRequired} from '../../dae/sources';
import {diagnosticRows} from './diagnosticRows';
import {historyView} from './revisions';

// A longer name would widen the toast's button past a phone's screen, so the button gives the number instead.
const SHORT_NAME = 10;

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
  const {setDirty} = useContext(DraftContext);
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
  // `direct` runs without the dialog, which then opens on anything but success.
  const send = async (revision: number | null, head: number | null | undefined, {reread = false, direct = false} = {}) => {
    const current = session.start();
    setProblem(null);
    setDiagnostics([]);
    try {
      const result = reread ? await action.reread() : await action.apply(revision, management.replaceRequired, head, direct);
      if (getApi() !== api || !result) return;
      if ('changed' in result) {
        if (current()) {
          setDialog({revision, head: result.changed});
          setProblem({id: Date.now(), text: t('config.revisions.changed')});
        }
        return;
      }
      const name = result.left;
      toast(
        'positive',
        revision === null ? t('config.backup.imported') : t('config.revisions.restored', {revision}),
        direct && head != null
          ? {
              // One way back at a time: the next switch replaces this toast.
              id: 'config-revision-switch',
              action: {
                label: t('config.revisions.back', {revision: name && name.length <= SHORT_NAME ? name : formatNumber(head, locale)}),
                onAction: () => latest.current(head, result.recorded),
                closeOnAction: true
              }
            }
          : undefined
      );
      if (current()) close();
    } catch (error) {
      if (getApi() !== api) return;
      toastFailure(error, t, t('ui.writeFailed'));
      if (current()) {
        if (direct) setDialog({revision, head});
        if (error instanceof LocalError && error.key === 'ui.operationUnknown') return;
        const diagnostics = ((error instanceof ApiError || error instanceof LocalError ? error.details : null) as {diagnostics?: ConfigDiagnostic[]} | null)
          ?.diagnostics;
        setDiagnostics(diagnostics ?? []);
        const restart = restartRequired(diagnostics ?? []);
        setProblem({id: Date.now(), text: restart ? t('config.writeRestart', {n: restart}) : errorText(error, t)});
      }
    }
  };
  const submit = async (reread = false) => {
    if (!confirmation || action.busy || (reread ? !action.pending : !!action.pending)) return;
    await send(confirmation.revision, confirmation.head, {reread});
  };
  // Switches at once when `head`, the revision being replaced, is known to be what runs and nothing is unsaved;
  // otherwise the dialog asks first.
  const switchTo = (revision: number, head: number | null | undefined) => {
    if (action.busy) return;
    const direct = head != null && store?.recorded === true && !list.error && !action.pending && !draftLabels(setDirty).includes('config.draftConfig');
    if (direct) void send(revision, head, {direct});
    else show(revision);
  };
  // A toast outlives the render that showed it, so its action decides on what is known when it is pressed.
  const latest = useRef(switchTo);
  useEffect(() => {
    latest.current = switchTo;
  });
  return {
    management,
    list,
    store,
    view,
    canSave: view.named && management.canActivate && store?.recorded === true,
    confirmation,
    target,
    problem,
    diagnostics: diagnosticRows(diagnostics, [], locale, t),
    busy: !!action.busy,
    confirmDisabled: !!confirmation?.operation || (confirmation?.revision === null ? !management.import : !target?.canRestore),
    show,
    switchTo,
    close,
    submit: () => submit(),
    reread: () => submit(true)
  };
}
