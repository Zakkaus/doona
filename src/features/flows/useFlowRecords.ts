import {useMemo, useState} from 'react';
import {useCapabilities, useDeviceAliases, useFlow, useFlows, useGroups, useOutboundNames, useRules, type FlowFilter} from '../../store';
import {connectionStates, outboundLabel} from '../../api/selectors';
import {useLang, useT} from '../../i18n';
import {within} from '../../shell/route';
import {panelQuery, phoneQuery, useMediaQuery} from '../../ui/ui';
import type {PageProps} from '../../shell/routes';
import {flowDevices, flowsThrough, pinnedLabel} from './map';
import {flowDetailView, flowRecordsView} from './view';
import {offered} from '../../api/capabilities';
import {outboundTag, recordingSettingsHref} from '../shared/link';
import {useMissing} from '../shared/MissingData';
import {useQuickRule} from '../shared/useQuickRule';
import {storageKeys} from '../../api/storage';

// The record columns a reader may add from the column menu; the table starts without them.
export const optionalColumns = ['duration', 'trace'] as const;
function readPicked(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKeys.flowsColumns) ?? '[]');
    return Array.isArray(saved) ? optionalColumns.filter(id => saved.includes(id)) : [];
  } catch {
    return [];
  }
}

export function useFlowRecords({go, query}: PageProps) {
  const t = useT();
  const lang = useLang();
  const wide = useMediaQuery(panelQuery);
  // A phone reads each record as a card: the table's seven columns cannot share its width.
  const phone = useMediaQuery(phoneQuery);
  const params = useMemo(() => new URLSearchParams(query), [query]);
  // Filters live in the address, so they survive a tab switch like the other pages' filters.
  const requestedNetwork = params.get('network');
  const network: NonNullable<FlowFilter['network']> = requestedNetwork === 'tcp' || requestedNetwork === 'udp' ? requestedNetwork : 'all';
  const requestedState = params.get('state') ?? '';
  const state = (Object.hasOwn(connectionStates, requestedState) ? requestedState : 'all') as NonNullable<FlowFilter['state']>;
  const connectionId = params.get('connection_id') ?? undefined;
  const resources = useCapabilities().data?.resources;
  const resource = useFlows({connection_id: connectionId, network, state}, offered(resources, 'flows', {whileLoading: true}));
  const rulesListed = offered(resources, 'rules', {whileLoading: false});
  const rules = useRules(rulesListed);
  const names = useOutboundNames();
  const id = params.get('id');
  const detail = useFlow(id);
  const pinned = params.get('path');
  const shown = useMemo(() => {
    const all = resource.data?.flows ?? [];
    return pinned ? flowsThrough(all, pinned, rules.data) : all;
  }, [resource.data, pinned, rules.data]);
  const aliases = useDeviceAliases();
  const devices = useMemo(() => flowDevices(resource.data?.flows ?? [], aliases), [resource.data, aliases]);
  const generation = rules.data?.generation_id;
  const view = useMemo(() => flowRecordsView(shown, resource.data, generation, names, t, lang), [shown, resource.data, generation, names, t, lang]);
  const row = view.rows.find(flow => flow.id === id);
  const groups = useGroups(offered(resources, 'groups', {whileLoading: false})).data;
  const detailView = useMemo(() => {
    const shown = flowDetailView(detail.data ?? undefined, t, lang, row, groups);
    return shown && {...shown, outboundTag: outboundTag(detail.data!.outbound, groups, t)};
  }, [detail.data, t, lang, row, groups]);
  const quick = useQuickRule(go);
  const [picked, setPicked] = useState(readPicked);
  const filtered = network !== 'all' || state !== 'all' || !!connectionId || !!pinned || !!id;
  const missing = useMissing('flows', !filtered && resource.data?.flows.length === 0);
  return {
    missing,
    optionalColumns: optionalColumns.map(id => ({id, label: t(id === 'duration' ? 'flow.duration' : 'flow.traceStatus')})),
    shownColumns: picked,
    toggleColumn: (key: string | number) => {
      const next = picked.includes(String(key)) ? picked.filter(id => id !== String(key)) : optionalColumns.filter(id => id === key || picked.includes(id));
      setPicked(next);
      try {
        localStorage.setItem(storageKeys.flowsColumns, JSON.stringify(next));
      } catch {
        /* Retain this session's choice. */
      }
    },
    ...view,
    detail: detailView,
    rule: {
      canAdd: quick.canAdd,
      open: quick.open,
      label: (target: string) => t('conn.addRuleFor', {target}),
      noTarget: t('flow.ruleNoTarget'),
      dialog: quick.dialog
    },
    network,
    setNetwork: (value: string) => go('flows', within(query, {network: value === 'all' ? null : value})),
    state,
    setState: (value: string) => go('flows', within(query, {state: value === 'all' ? null : value})),
    wide,
    phone,
    id,
    rulesListed,
    error: resource.error,
    retry: resource.refetch,
    loading: resource.loading && !resource.data,
    panelOpen: !!id && (!!detail.data || detail.loading || !!detail.error),
    panelTitle: detailView?.title ?? id ?? '',
    detailError: detail.error,
    detailRetry: detail.refetch,
    detailLoading: !detail.data && detail.loading,
    // Opening a record adds a history entry; moving between records or closing replaces it, so Back skips the rows.
    select: (value: string | null) => go('flows', within(query, {id: value}), {replace: id !== null}),
    pinLabel: pinned
      ? t('flow.mapFilter', {
          label: pinnedLabel(pinned, rules.data?.rules ?? [], names, name => (name === null ? t('ui.unknown') : outboundLabel(name, t)), devices)
        })
      : null,
    clearPin: () => go('flows', within(query, {path: null})),
    connectionLabel: connectionId ? t('flow.connectionFilter', {connectionId}) : null,
    clearConnection: () => go('flows', within(query, {connection_id: null})),
    // Whether flows are recorded and how many are kept is set in Settings.
    recordingHref: resources?.runtime_settings.available ? recordingSettingsHref : null
  };
}
