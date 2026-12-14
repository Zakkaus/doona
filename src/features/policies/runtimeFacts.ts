import type {Group, ProbeResult} from '../../api/model';
import {parseU64} from '../../api/u64';
import {formatNumber, type Key, type Translator} from '../../i18n';
import {count} from '../shared/outboundTraffic';

type Score = NonNullable<Group['runtime']['score']>;

const switchReasons: Record<NonNullable<Score['last_switch_reason']>, Key> = {
  initial: 'obs.switch.initial',
  failover: 'obs.switch.failover',
  wave_promotion: 'obs.switch.wave',
  dial_promotion: 'obs.switch.dial',
  slow_escape: 'obs.switch.slow',
  canary_rollback: 'obs.switch.canary',
  reload_eviction: 'obs.switch.reload'
};

// A Score group's own counters: its last switch and why, its canary rollbacks, the connections it started with the
// share of its trials that succeeded, failed or were cancelled, and how many candidates it has evaluated.
export function scoreFacts(score: Score, locale: string, t: Translator) {
  const pct = (part: bigint, whole: bigint) => Number((part * 1000n) / whole) / 10;
  const succeeded = parseU64(score.trials_succeeded) ?? 0n,
    failed = parseU64(score.trials_failed) ?? 0n,
    cancelled = parseU64(score.trials_cancelled) ?? 0n;
  const trials = succeeded + failed + cancelled;
  const share = (part: bigint) => formatNumber(pct(part, trials), locale, 1);
  const {candidates, evaluated, unevaluated, pending} = score.coverage;
  return {
    switchedAt: score.last_switch_at ?? null,
    reason: score.last_switch_reason ? t(switchReasons[score.last_switch_reason]) : '—',
    rollbacks: count(score.canary_rollbacks, locale),
    started: count(score.connections_started, locale),
    trials: trials
      ? {
          value: pct(succeeded, trials),
          label: t('obs.trials.value', {succeeded: share(succeeded), failed: share(failed), cancelled: share(cancelled)}),
          tone: failed * 5n > trials ? ('warn' as const) : ('ok' as const)
        }
      : null,
    coverage: t('obs.coverage.value', {
      evaluated: formatNumber(evaluated, locale),
      candidates: formatNumber(candidates, locale),
      unevaluated: formatNumber(unevaluated, locale),
      pending: formatNumber(pending, locale)
    })
  };
}

// What a speed test changed, from the selections each batch's response captured around it rather than the group's
// selection now, which a later switch may have moved again; a switch between two batches is no batch's. One line per
// network whose member changed, or one for both when they changed alike. Null when nothing changed.
type Selections = Pick<ProbeResult, 'selection_before' | 'selection_after'>;
export function probeSwitch(batches: Selections[], memberName: (id: string) => string, t: Translator) {
  const lines = [...new Set(batches.flatMap(batch => batchSwitch(batch, memberName, t)))];
  return lines.length ? lines : null;
}
function batchSwitch(result: Selections, memberName: (id: string) => string, t: Translator) {
  const name = (id: string | null) => (id === null ? t('policy.noneSelected') : memberName(id));
  const changed = (['tcp', 'udp'] as const).filter(network => result.selection_before[network] !== result.selection_after[network]);
  const line = (network?: 'tcp' | 'udp') => {
    const from = name(result.selection_before[network ?? changed[0]]),
      to = name(result.selection_after[network ?? changed[0]]);
    return network ? t('obs.probeSwitchedOn', {network: t(network === 'tcp' ? 'ui.tcp' : 'ui.udp'), from, to}) : t('obs.probeSwitched', {from, to});
  };
  const alike =
    changed.length === 2 && result.selection_before.tcp === result.selection_before.udp && result.selection_after.tcp === result.selection_after.udp;
  return alike ? [line()] : changed.map(network => line(network));
}
