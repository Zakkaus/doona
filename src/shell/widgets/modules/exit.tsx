import {useMemo, useState} from 'react';
import {useT, useLang, LOCALE} from '../../../i18n';
import {formatBytes, localTime} from '../../../i18n/format';
import {getApi} from '../../../api';
import type {ExitIpResult} from '../../../api/embedv2';
import {outboundLabel, outboundUsage} from '../../../api/selectors';
import {useMode} from '../../../features/shared/useMode';
import {activityGroupView, GlobalTarget, ModeSwitch, useActivityNode} from '../../../features/activity/widgets';
import {ipLookupSites} from '../../../features/shared/ipLookup';
import {copyText} from '../../../features/shared/copy';
import {Button, Light, TextTooltip, toast, toastFailure} from '../../../ui/ui';
import {IpLookup} from '../../../ui/IpLookup';
import {WidgetRow} from '../../../ui/WidgetPanel';
import {readState} from '../../../ui/ModuleState';
import {body, type ViewProps} from '../module';
import {useExitIpOffered, useGroupsRead, useNodesRead, useOutboundsRead} from '../reads';
import {nodeHealthFacts} from './nodes';

// Where traffic leaves, a row each and every row a control's height, so neither a mode change nor a query moves the
// card: the mode, then the Global target in Global mode or else the followed group's node with its latency and
// stability, the exit IP, and the two rule groups that sent the most traffic with their nodes.
type Exit = {
  mode: ReturnType<typeof useMode>;
  node: ReturnType<typeof useActivityNode>;
  facts: ReturnType<typeof nodeHealthFacts>;
  rules: Array<{id: string; name: string; node: string; bytes: string}>;
  exitIp: boolean;
};
export const exit = body<Exit>({
  use: (item, change) => {
    const t = useT();
    const locale = LOCALE[useLang()];
    const mode = useMode();
    const node = useActivityNode({chosen: item.group ?? '', setChosen: group => change({...item, group})});
    const outbounds = useOutboundsRead();
    const groups = useGroupsRead();
    const nodes = useNodesRead();
    const exitIp = useExitIpOffered();
    const rules = useMemo(() => {
      const routes = new Map(activityGroupView(groups.data ?? [], nodes.data ?? [], '', t).options.map(group => [group.label, group.node?.name ?? '—']));
      return outboundUsage(outbounds.data)
        .rows.filter(row => (row.kind === 'group' || row.name === 'direct') && (row.bytes ?? 0n) > 0n)
        .slice(0, 2)
        .map(row => ({id: row.name, name: outboundLabel(row.name, t), node: routes.get(row.name) ?? '—', bytes: formatBytes(row.bytes, locale)}));
    }, [outbounds.data, groups.data, nodes.data, t, locale]);
    const current = node.nodes?.find(entry => entry.id === node.id);
    return {
      // The mode is a control drawn at once; the node and the rule groups wait for their reads.
      state: readState([nodes, groups], {unavailable: nodes.state.unavailable && groups.state.unavailable}),
      data: {mode, node, facts: nodeHealthFacts(current, t), rules, exitIp}
    };
  },
  views: {kv: ExitView},
  head: ({data}) => ({reason: data.mode.reasons.mode})
});
function ExitView({item, data}: ViewProps<Exit>) {
  const t = useT();
  const {mode, node, facts} = data;
  const global = mode.mode === 'global';
  const group = node.options.find(option => option.id === (node.chosen || item.group)) ?? node.options.find(option => option.node?.id === node.id);
  return (
    <div className="rp-exit-rows">
      <WidgetRow label={t('act.mode')}>
        <ModeSwitch model={mode} />
      </WidgetRow>
      {global ? (
        <WidgetRow label={t('act.global')}>
          <GlobalTarget model={mode} />
        </WidgetRow>
      ) : (
        <WidgetRow label={t('widgets.node')}>
          <span className="rp-exit-value">
            <span className="rp-exit-name">{node.name || '—'}</span>
            <TextTooltip text={t('widgets.stabilityTip', {stability: facts.stability, jitter: facts.jitter})}>
              <Light small tone={node.tone}>
                {t('ui.aside', {text: node.status ?? node.latency, note: facts.stability})}
              </Light>
            </TextTooltip>
          </span>
        </WidgetRow>
      )}
      <ExitIpRow offered={data.exitIp} group={global ? node.options.find(option => option.label === mode.target)?.id : group?.id} nodeId={node.id} />
      {[0, 1].map(i => {
        const rule = data.rules[i];
        return (
          <WidgetRow key={i} label={rule?.name ?? '—'}>
            <span className="rp-exit-value">
              <span className="rp-exit-name">{rule?.node ?? '—'}</span>
              <span className="rp-label">{rule?.bytes ?? '—'}</span>
            </span>
          </WidgetRow>
        );
      })}
    </div>
  );
}

// The exit IP, read only when asked: before that a button in the address's place, then the address, which opens the
// lookup sites, copying and a fresh query, and when it was read. Without the query, or without control access, a dash.
function ExitIpRow({offered, group, nodeId}: {offered: boolean; group?: string; nodeId: string}) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ExitIpResult | null>(null);
  const target = group ? {type: 'group' as const, group_id: group} : nodeId ? {type: 'node' as const, node_id: nodeId} : null;
  const query = async () => {
    if (!target) return;
    setBusy(true);
    try {
      setResult(await getApi().exitIp({target}));
    } catch (error) {
      toastFailure(error, t, t('widgets.exitIpFailed'));
    } finally {
      setBusy(false);
    }
  };
  const ip = result?.ipv4?.ip ?? result?.ipv6?.ip ?? null;
  return (
    <WidgetRow label={t('widgets.exitIp')}>
      {!offered || !target ? (
        <span className="rp-label">
          <TextTooltip text={t('widgets.unavailable')}>—</TextTooltip>
        </span>
      ) : ip ? (
        <span className="rp-exit-value">
          <IpLookup
            ip={ip}
            address={ip}
            sites={ipLookupSites(ip)}
            actions={[
              {id: 'copy', label: t('widgets.copyAddress'), onAction: () => void copyText(ip).then(ok => ok && toast('positive', t('widgets.addressCopied')))},
              {id: 'again', label: t('widgets.exitIpAgain'), onAction: () => void query()}
            ]}
          />
          <span className="rp-label">{localTime(result!.observed_at, locale)}</span>
        </span>
      ) : (
        <Button small quiet isPending={busy} onPress={() => void query()}>
          {t(result ? 'widgets.exitIpAgain' : 'widgets.exitIpQuery')}
        </Button>
      )}
    </WidgetRow>
  );
}
