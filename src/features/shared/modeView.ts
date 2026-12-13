import type {Group} from '../../api/model';
import type {Translator as LabelFn} from '../../i18n';
import {sameMode, type OutboundMode} from '../../dae/outboundMode';
import type {EngineReason} from '../../api/engines';

export const modeLabels = {rule: 'mode.rule', direct: 'mode.direct', global: 'mode.global'} as const;
// A Global target the menu offers: dae's a group by its name, honk's a group or a node by its kind and ID.
export type ModeTarget = {id: string; label: string};
export const groupTargets = (groups: Array<Pick<Group, 'name'>>): ModeTarget[] => groups.map(group => ({id: group.name, label: group.name}));
// `kept` is the target the backend keeps outside Global mode, which switching to Global goes back to.
export function modeView(
  current: OutboundMode,
  staged: OutboundMode | null,
  targets: ModeTarget[],
  writable: boolean,
  configAvailable: boolean,
  t: LabelFn,
  known = true,
  reason?: EngineReason,
  acceptsTarget?: (name: string) => boolean,
  kept?: ModeTarget
) {
  if (acceptsTarget) targets = targets.filter(target => acceptsTarget(target.id));
  const shown = writable ? (staged ?? current) : current;
  const target = shown.mode === 'global' ? shown.target : ((current.mode === 'global' ? current.target : kept?.id || targets[0]?.id) ?? '');
  const label = targets.find(entry => entry.id === target)?.label ?? (kept?.id === target ? kept.label : target);
  return {
    mode: known ? shown.mode : '',
    target: known ? target : '',
    targetText: known ? label || '—' : '—',
    writable,
    dirty: writable && staged !== null && !sameMode(staged, current),
    // Global mode needs a target to send everything to; without one there is nothing valid to write.
    incomplete: shown.mode === 'global' && !target,
    status: t(configAvailable ? 'act.modeReadOnly' : 'act.modeUnavailable'),
    readOnly: configAvailable && !writable,
    // Why the read-only mode cannot be written, when the engine gives a reason; the popover words it as the overview does.
    reason: configAvailable && !writable ? reason : undefined,
    modes: (['rule', 'direct', 'global'] as const).map(mode => [mode, t(modeLabels[mode])] as [string, string]),
    targets
  };
}
// Why the mode card's Apply and the global target are disabled, each under its own card; an Apply with nothing to apply
// needs no line, the disabled button says so. A read-only backend's status
// already sits beside the mode switch, so only the global target repeats it. Null while they can be used or a change is
// being applied.
export function modeReasons(
  {writable, incomplete, status}: Pick<ReturnType<typeof modeView>, 'writable' | 'incomplete' | 'status'>,
  busy: boolean,
  t: LabelFn
): {mode: string | null; global: string | null} {
  if (busy) return {mode: null, global: null};
  if (!writable) return {mode: null, global: status};
  return {mode: incomplete ? t('act.globalMissing') : null, global: null};
}
