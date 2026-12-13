import {useMemo} from 'react';
import {getApi} from '../../api';
import {useCapabilities, useGroups, useNodes, useRuntime, useVersion} from '../../store';
import {useResource} from '../../store/resource';
import {useConfig, useSourceComplete} from '../../store/config';
import {useMainSourceEdit} from '../../store/mainSource';
import {editProblem, editToast} from './pending';
import {useT} from '../../i18n';
import {toast, toastFailure} from '../../ui/ui';
import {useAction} from '../../store/action';
import {useModeDraft} from './useModeDraft';
import {readMode, sameMode, type OutboundMode} from '../../dae/outboundMode';
import {groupTargets, modeLabels, modeReasons, modeView, type ModeTarget} from './modeView';
import {offered} from '../../api/capabilities';
import type {HonkResources, HonkRuntimeMode} from '../../api/model';
import {LocalError} from '../../api/error';
import {engineOf} from '../../api/engines';

type TargetRef = NonNullable<HonkRuntimeMode['target']>;
// honk's Global target in the menu: a group or a node, by its kind and ID.
const targetKey = (target: Pick<TargetRef, 'kind' | 'id'>) => `${target.kind}:${target.id}`;
function targetRef(key: string): Pick<TargetRef, 'kind' | 'id'> | null {
  const colon = key.indexOf(':');
  const kind = key.slice(0, colon);
  return kind === 'group' || kind === 'node' ? {kind, id: key.slice(colon + 1)} : null;
}

// The outbound mode and Global target. honk publishes them at runtime: the runtime's every read carries the mode, and
// its mode endpoint the pinned target, a group or a node, and whether it takes a write, which sets both. dae keeps them
// in the configuration text, which the card reads and writes back, and its target is a group by name.
export function useMode() {
  const t = useT();
  const capabilities = useCapabilities().data;
  const resources = capabilities?.resources;
  const owner = (capabilities?.extensions?.['x-honk'] as HonkResources | undefined)?.runtime_mode;
  const published = owner?.available === true;
  const groups = useGroups(offered(resources, 'groups', {whileLoading: false}));
  const nodes = useNodes(published && offered(resources, 'nodes', {whileLoading: false}));
  const runtime = useRuntime(published);
  const runtimeMode = useResource({key: ['runtimeMode'], fetch: signal => getApi().runtimeMode(signal)}, {enabled: published});
  const config = useConfig(!published && offered(resources, 'config', {whileLoading: false}));
  const {main, checking, writable, busy, error, retry, apply: write} = useMainSourceEdit();
  const version = useVersion().data;
  const engine = engineOf(version);
  const routing = engine.routing;
  const source = useMemo(() => engineOf(version).routing?.modeSource(config.data?.sources ?? []), [version, config.data]);
  const module = source?.kind === 'include';
  const complete = useSourceComplete(module && source.writable ? source : null);
  const content = source?.content;
  const mode = runtime.data?.mode ?? runtimeMode.data?.mode;
  const pinned = runtimeMode.data?.target;
  const pin = pinned ? targetKey(pinned) : '';
  const kept: ModeTarget | undefined = pinned ? {id: pin, label: pinned.name} : undefined;
  const targets = useMemo(
    () =>
      published
        ? [
            ...(groups.data ?? []).map(group => ({id: targetKey({kind: 'group', id: group.id}), label: group.name})),
            ...(nodes.data ?? []).map(node => ({id: targetKey({kind: 'node', id: node.id}), label: node.name}))
          ]
        : groupTargets(groups.data ?? []),
    [published, groups.data, nodes.data]
  );
  const current = useMemo<OutboundMode>(() => {
    if (published) return mode === 'global' ? {mode, target: pin} : {mode: mode ?? 'rule'};
    return content == null ? {mode: 'rule'} : readMode(content);
  }, [published, mode, pin, content]);
  const [staged, setStaged] = useModeDraft();
  const action = useAction<'apply'>({shared: 'mode-action'});
  const configAvailable = published || ((!!routing || !version) && !!resources?.config.available);
  // Each write changes the source, which is then checked again. The card keeps its controls meanwhile instead of
  // flashing the read-only status, so the Apply button a screen reader was just told about stays in place.
  const reason = capabilities && engine.reason('mode', capabilities);
  const editable = published
    ? owner.writable && runtimeMode.data?.writable === true
    : !!source && writable && (module ? source.writable && complete !== false : !!main || checking);
  const known = published ? !!mode : content != null;
  const view = modeView(
    current,
    staged,
    targets,
    editable,
    configAvailable,
    t,
    known,
    published ? undefined : reason,
    published ? undefined : routing?.acceptsTarget,
    kept
  );
  const note =
    !published &&
    view.readOnly &&
    (reason && 'message' in reason ? reason.message : ((source && engine.sourceReadOnlyNote?.(source)) ?? routing?.readOnlyNote));
  // A Global target goes with the write only when the reader chose another one; without it honk keeps its pin.
  const publish = (submitted: OutboundMode) =>
    action.run('apply', async signal => {
      const target = submitted.mode === 'global' && submitted.target !== pin ? targetRef(submitted.target) : null;
      try {
        await getApi().setRuntimeMode({mode: submitted.mode, ...(target && {target})}, signal);
      } catch (error) {
        toastFailure(error, t, t('ui.operationFailed'));
        return;
      }
      await Promise.all([runtimeMode.refetch(), runtime.refetch()]);
      setStaged(current => (current === submitted ? null : current));
      toast('positive', t('act.modeSwitched', {mode: t(modeLabels[submitted.mode])}));
    });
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
  const named = published ? undefined : groups.data?.find(group => group.name === view.target);
  return {
    ...view,
    // The Global target shown, by kind and ID, as the exit IP query names it.
    targetRef: view.mode !== 'global' ? null : published ? targetRef(view.target) : named ? {kind: 'group' as const, id: named.id} : null,
    ...(note && {readOnly: false}),
    reasons: note ? {mode: t(note), global: t(note)} : modeReasons(view, busy || !!action.busy, t),
    error: published ? (runtimeMode.error ?? null) : error,
    retry: published ? () => void runtimeMode.refetch() : retry,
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
    apply: () => void (published ? staged && editable && publish(staged) : apply())
  };
}
