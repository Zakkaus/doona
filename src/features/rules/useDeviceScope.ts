import {useEffect, useState} from 'react';
import {offered} from '../../api/capabilities';
import type {ConfigSource} from '../../api/model';
import {connectionRows} from '../../api/selectors';
import {deviceLiteral, type DeviceScope} from '../../dae/deviceScope';
import {readDeviceScope, sameScope, writeDeviceScope} from '../../dae/deviceScopeEdit';
import {sourceFor} from '../../dae/ruleText';
import {useT} from '../../i18n';
import {useDialogSession} from '../../shell/draft';
import {within} from '../../shell/route';
import type {PageProps} from '../../shell/routes';
import {useCapabilities, useSectionConfig, useConnections, useDeviceAliases, useRules, type PendingFailure} from '../../store';
import type {CheckboxChoice} from '../../ui/CheckboxSet';
import {toast} from '../../ui/ui';
import {sectionSourceHref} from '../shared/link';
import {failureToast} from '../shared/pending';
import {deviceKey, deviceNames} from '../shared/ranking';
import {ruleRefusal, ruleWritable} from '../shared/rule';
import {usePendingApply} from '../shared/usePendingApply';

export type DeviceScopeModel = {
  // Null until the configuration is read, or when it has no place for the scope.
  mode: DeviceScope['mode'] | null;
  setMode: (mode: string) => void;
  chosen: string[];
  setChosen: (devices: string[]) => void;
  devices: CheckboxChoice[];
  // No current connection names a device, so they are typed.
  noneSeen: boolean;
  ipv4Note: boolean;
  entry: string;
  setEntry: (text: string) => void;
  entryError: string | undefined;
  add: () => void;
  refusal: string | null;
  // Why Apply is disabled: the refusal, or no device chosen.
  reason: string | null;
  failure: (PendingFailure & {id: number}) | null;
  loadError: Error | null;
  retry: () => void;
  sourceHref: string;
  busy: boolean;
  disabled: boolean;
  close: () => void;
  apply: () => void;
};

// The dialog's state lives while it is open: Rules mounts it for `scope=devices`, with the rules and configuration offered.
export function useDeviceScope({go, query}: PageProps): DeviceScopeModel {
  const t = useT();
  const resources = useCapabilities().data?.resources;
  const config = useSectionConfig(true);
  const rules = useRules(true);
  const connections = useConnections(undefined, offered(resources, 'connections', {whileLoading: false}));
  const aliases = useDeviceAliases();
  const sources = config.data?.sources ?? [];
  const pending = usePendingApply();
  // The choice made here, and the written scope it was made from.
  const [draft, setDraft] = useState<(DeviceScope & {base: DeviceScope}) | null>(null);
  // Devices typed here stay listed when they are cleared again.
  const [typed, setTyped] = useState<string[]>([]);
  const [entry, setEntry] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [failure, setFailure] = useState<(PendingFailure & {id: number}) | null>(null);
  // Back can close the dialog or leave the page while an apply runs; its outcome then no longer belongs to the dialog.
  const session = useDialogSession();
  useEffect(() => () => session.next(), [session]);
  const list = rules.data?.rules ?? [];
  const fallback = list.find(rule => rule.kind === 'fallback' && ruleWritable(rule, sources));
  const source = sourceFor(sources, fallback?.source);
  const written = source ? readDeviceScope(source.content) : null;
  const first = list[0]?.source;
  // The scope only works ahead of every rule, so the listed first rule must be the one this file starts with.
  const stored = written && first?.source_id === source!.id && first.line === written.line ? written : null;
  const loading = !config.data || !rules.data;
  const stale = config.data?.generation_id !== rules.data?.generation_id;
  const refusal = loading ? null : stale ? t('rule.stale') : !stored || !resources?.config.writable ? t(ruleRefusal(list, sources)) : null;
  // A scope written elsewhere replaces the choice, which an apply would otherwise write over it.
  if (draft && stored && !pending.busy && !sameScope(draft.base, stored) && !sameScope(draft, stored)) {
    setDraft(null);
    setFailure(prev => ({id: (prev?.id ?? 0) + 1, text: t('rule.stale'), lines: []}));
  }
  const scope = draft ?? stored ?? {mode: 'all', devices: []};
  const edit = (next: DeviceScope) => stored && setDraft({...next, base: draft?.base ?? stored});
  const rows = connectionRows(connections.data);
  const names = deviceNames(rows, aliases);
  const nameOf = (device: string) => names[device] ?? device;
  const seen = [...new Set(rows.flatMap(row => deviceKey(row) ?? []))].sort((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, {numeric: true}));
  // Choosing a device keeps its place; a typed one comes last, beside the field.
  const listed = [...new Set([...(stored?.devices ?? []), ...seen, ...typed, ...scope.devices])];
  // Apply takes a device still in the field too.
  const entered = scope.mode !== 'all' && !!entry.trim();
  const empty = scope.mode !== 'all' && !scope.devices.length && !entered;
  const disabled = loading || !!refusal || empty || (!!stored && sameScope(scope, stored) && !entered);
  const retry = () => {
    config.refetch();
    rules.refetch();
  };
  const close = () => {
    if (pending.busy) {
      pending.cancel();
      retry();
    }
    go('rules', within(query, {scope: null}));
  };
  // The scope with the typed device in it, or null when the text names none.
  const withEntry = (): DeviceScope | null => {
    if (!entered) return scope;
    const device = deviceLiteral(entry);
    setInvalid(!device);
    if (!device) return null;
    const next = {mode: scope.mode, devices: [...new Set([...scope.devices, device])]};
    edit(next);
    setTyped(current => [...current, device]);
    setEntry('');
    return next;
  };
  const apply = async () => {
    if (disabled || pending.busy) return;
    const next = withEntry();
    if (!next) return;
    setFailure(null);
    const current = session.start();
    // Only the configuration the dialog showed is edited: a change to any file could put a rule ahead of the scope.
    const digests = (list: ConfigSource[]) => list.map(source => `${source.id} ${source.content_sha256}`).join();
    const outcome = await pending.applyEdit(source!.id, (now, fresh) => (digests(now) === digests(sources) ? writeDeviceScope(fresh.content, next) : null));
    if (!outcome) return;
    if (!outcome.written) {
      if (current()) setFailure(prev => ({id: (prev?.id ?? 0) + 1, ...outcome.failure!}));
      else toast(...failureToast(outcome.failure!));
      return;
    }
    if (current()) close();
    if (outcome.failure) toast(...failureToast(outcome.failure));
    else toast('positive', t('rule.scope.applied'), {detail: t('rule.keepsRoute')});
  };
  return {
    mode: draft?.mode ?? stored?.mode ?? null,
    setMode: mode => edit({mode: mode as DeviceScope['mode'], devices: scope.devices}),
    chosen: scope.devices,
    setChosen: devices => edit({mode: scope.mode, devices}),
    devices: listed.map(device => ({id: device, label: nameOf(device), description: names[device] && device})),
    noneSeen: !seen.length && !(connections.loading && !connections.data),
    ipv4Note: scope.devices.some(device => !device.includes(':')),
    entry,
    setEntry: text => {
      setEntry(text);
      setInvalid(false);
    },
    entryError: invalid ? t('rule.scope.addInvalid') : undefined,
    add: () => void withEntry(),
    refusal,
    reason: refusal ?? (!loading && empty ? t('rule.scope.empty') : null),
    failure,
    loadError: config.error ?? rules.error,
    retry,
    sourceHref: sectionSourceHref(sources, 'routing'),
    busy: pending.busy,
    disabled,
    close,
    apply: () => void apply()
  };
}
