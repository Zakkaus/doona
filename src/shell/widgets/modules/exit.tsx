import {useMemo, useRef, useState} from 'react';
import {useT, useLang, LOCALE} from '../../../i18n';
import {formatBytes, localTime} from '../../../i18n/format';
import {getApi} from '../../../api';
import {errorLines} from '../../../api/error';
import type {ExitIpRequest, ExitIpResult} from '../../../api/embedv2';
import {outboundLabel, outboundUsage} from '../../../api/selectors';
import {useMode} from '../../../features/shared/useMode';
import {activityGroupView, GlobalTarget, ModeSwitch, useActivityNode} from '../../../features/activity/widgets';
import {copyAddressAction, ipLookupSites} from '../../../features/shared/ipLookup';
import {exitIpFamilies} from '../../../features/shared/exitIp';
import {Button, Light, TextTooltip, toastFailure} from '../../../ui/ui';
import {IpLookup} from '../../../ui/IpLookup';
import {WidgetRow} from '../../../ui/WidgetPanel';
import {MissingDash, missingFrom, readState, type MissingReason} from '../../../ui/ModuleState';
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
  // Why the rule groups are not known, if they are not: no traffic yet is no reason.
  rulesMissing: MissingReason | null;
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
    const rulesMissing = outbounds.state.missing ?? missingFrom(outbounds.error) ?? (outbounds.data === undefined ? 'notQueried' : null);
    return {
      // The mode is a control drawn at once; the node and the rule groups wait for the reads the backend offers, and
      // what one it does not offer would fill reads a dash.
      // A configuration that cannot be read fails the mode row with its own retry, whatever the card's reads show.
      state: readState(
        [nodes, groups].filter(read => read.state.missing !== 'unsupported'),
        {missing: nodes.state.missing === 'unsupported' && groups.state.missing === 'unsupported' && !mode.error ? 'unsupported' : null}
      ),
      data: {mode, node, facts: nodeHealthFacts(current, t), rules, rulesMissing, exitIp}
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
        {mode.error ? (
          <span className="rp-cluster">
            <span className="rp-label">{errorLines(mode.error, t).summary}</span>
            <Button small quiet onPress={mode.retry}>
              {t('ui.retry')}
            </Button>
          </span>
        ) : (
          <ModeSwitch model={mode} />
        )}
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
      <ExitIpRow
        offered={data.exitIp}
        target={global ? lookup(mode.targetRef) : lookup(group ? {kind: 'group', id: group.id} : node.id ? {kind: 'node', id: node.id} : null)}
      />
      {[0, 1].map(i => {
        const rule = data.rules[i];
        return (
          <WidgetRow key={i} label={rule?.name ?? '—'}>
            <span className="rp-exit-value">
              <span className="rp-exit-name">{rule?.node ?? (data.rulesMissing ? <MissingDash reason={data.rulesMissing} /> : '—')}</span>
              <span className="rp-label">{rule?.bytes ?? '—'}</span>
            </span>
          </WidgetRow>
        );
      })}
    </div>
  );
}

type Target = ExitIpRequest['target'];
const lookup = (ref: {kind: 'group' | 'node'; id: string} | null): Target | null =>
  ref && (ref.kind === 'group' ? {type: 'group', group_id: ref.id} : {type: 'node', node_id: ref.id});

// The exit IP, read only when asked: before that a button in the address's place, then each family's answer, an address
// that opens the lookup sites, copying and a fresh query, or a light naming the family that failed with its reason in
// the tip, and when it was read. A backend without the query, or a card with no node or group to ask about yet, reads a
// dash that says which.
// The answer belongs to the target it was read for: another target clears it, and only the latest query's answer for
// the target shown is kept.
function ExitIpRow({offered, target}: {offered: boolean; target: Target | null}) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const key = JSON.stringify(target);
  const [held, setHeld] = useState<{key: string; answer: ExitIpResult} | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const latest = useRef(0);
  if (held && held.key !== key) setHeld(null);
  const query = async () => {
    if (!target) return;
    const mine = ++latest.current;
    setPending(key);
    try {
      const answer = await getApi().exitIp({target, ip_version: 'both'});
      if (mine === latest.current) setHeld({key, answer});
    } catch (error) {
      if (mine === latest.current) toastFailure(error, t, t('widgets.exitIpFailed'));
    } finally {
      if (mine === latest.current) setPending(null);
    }
  };
  const result = held?.key === key ? held.answer : null;
  const busy = pending === key;
  const families = result ? exitIpFamilies(result, t) : [];
  const again = {id: 'again', label: t('widgets.exitIpAgain'), onAction: () => void query()};
  return (
    <WidgetRow label={t('widgets.exitIp')}>
      {!offered || !target ? (
        <span className="rp-label">
          <MissingDash reason={offered ? 'notQueried' : 'unsupported'} />
        </span>
      ) : families.length ? (
        <span className="rp-exit-value">
          {families.map(({family, ip, reason}) =>
            ip ? (
              <span key={family} className="rp-exit-name">
                <IpLookup
                  ip={ip}
                  address={ip}
                  sites={ipLookupSites(ip)}
                  actions={[copyAddressAction(ip, t), again]}
                />
              </span>
            ) : (
              <TextTooltip key={family} text={t('widgets.exitIpFamily', {family, reason: reason ?? ''})}>
                <Light small tone="err">
                  {family}
                </Light>
              </TextTooltip>
            )
          )}
          {families.some(family => family.ip) ? (
            <span className="rp-label">{localTime(result!.observed_at, locale)}</span>
          ) : (
            <Button small quiet isPending={busy} onPress={() => void query()}>
              {t('widgets.exitIpAgain')}
            </Button>
          )}
        </span>
      ) : (
        <Button small quiet isPending={busy} onPress={() => void query()}>
          {t('widgets.exitIpQuery')}
        </Button>
      )}
    </WidgetRow>
  );
}
