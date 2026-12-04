import {useMemo} from 'react';
import {useCapabilities, useGroups, useVersion} from '../../store';
import {useConfig, useSourceComplete} from '../../store/config';
import {useMainSourceEdit} from '../../store/mainSource';
import {editProblem, editToast} from './pending';
import {useT} from '../../i18n';
import {toast} from '../../ui/ui';
import {useAction} from '../../store/action';
import {useModeDraft} from './useModeDraft';
import {readMode, sameMode, type OutboundMode} from '../../dae/outboundMode';
import {modeLabels, modeReasons, modeView} from './modeView';
import {offered} from '../../api/capabilities';
import {LocalError} from '../../api/error';
import {engineOf} from '../../api/engines';

export function useMode() {
  const t = useT();
  const capabilities = useCapabilities().data;
  const resources = capabilities?.resources;
  const groups = useGroups(offered(resources, 'groups', {whileLoading: false}));
  const config = useConfig(offered(resources, 'config', {whileLoading: false}));
  const {main, checking, writable, busy, error, retry, apply: write} = useMainSourceEdit();
  const version = useVersion().data;
  const engine = engineOf(version);
  const routing = engine.routing;
  const source = useMemo(() => engineOf(version).routing?.modeSource(config.data?.sources ?? []), [version, config.data]);
  const module = source?.kind === 'include';
  const complete = useSourceComplete(module && source.writable ? source : null);
  const content = source?.content;
  const current = useMemo<OutboundMode>(() => (content == null ? {mode: 'rule'} : readMode(content)), [content]);
  const [staged, setStaged] = useModeDraft();
  const action = useAction<'apply'>({shared: 'mode-action'});
  const configAvailable = (!!routing || !version) && !!resources?.config.available;
  // Each write changes the source, which is then checked again. The card keeps its controls meanwhile instead of
  // flashing the read-only status, so the Apply button a screen reader was just told about stays in place.
  const reason = capabilities && engine.reason('mode', capabilities);
  const editable = !!source && writable && (module ? source.writable && complete !== false : !!main || checking);
  const view = modeView(current, staged, groups.data ?? [], editable, configAvailable, t, content != null, reason, routing?.acceptsTarget);
  const note = view.readOnly && (reason && 'message' in reason ? reason.message : ((source && engine.sourceReadOnlyNote?.(source)) ?? routing?.readOnlyNote));
  const apply = () =>
    action.run('apply', async () => {
      const submitted = staged;
      if (!routing || !source || !editable || !submitted || (submitted.mode === 'global' && !submitted.target)) return;
      const result = await write(text => routing.writeMode(text, submitted), module ? source : undefined);
      if (result.kind === 'ok') {
        setStaged(current => (current === submitted ? null : current));
        toast('positive', t('act.modeApplied', {mode: t(modeLabels[submitted.mode])}));
      }
      // doona's own refusal is the whole story: its advice leads and the rule in the way is the second line.
      if (result.kind === 'failed' && result.error instanceof LocalError && result.error.key === 'act.modeInterleaved') {
        toast('negative', t(result.error.key), {detail: result.error.detail ?? undefined, error: result.error});
        return;
      }
      const problem = editProblem(result, config.data?.sources ?? [], t);
      if (problem) toast(...editToast(problem));
    });
  return {
    ...view,
    ...(note && {readOnly: false}),
    reasons: note ? {mode: t(note), global: t(note)} : modeReasons(view, busy || !!action.busy, t),
    error,
    retry,
    busy: busy || !!action.busy,
    pick: (mode: string) => {
      if (mode === 'global' || mode === 'direct' || mode === 'rule') {
        const next: OutboundMode = mode === 'global' ? {mode, target: view.target} : {mode};
        setStaged(sameMode(next, current) ? null : next);
      }
    },
    pickTarget: (target: string) => {
      const next: OutboundMode = {mode: 'global', target};
      setStaged(sameMode(next, current) ? null : next);
    },
    apply: () => void apply()
  };
}
