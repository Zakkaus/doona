import type {Group, ProbeResult} from '../../api/model';
import {parseU64} from '../../api/u64';
import {formatNumber, type Key, type Translator} from '../../i18n';
import {enumLabel} from '../../i18n/enum';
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
  // The shares need all three counts: one missing leaves them unknown rather than reading it as zero.
  const counts = [score.trials_succeeded, score.trials_failed, score.trials_cancelled].map(parseU64);
  const [succeeded, failed, cancelled] = counts.map(n => n ?? 0n);
  const trials = counts.includes(null) ? 0n : succeeded + failed + cancelled;
  const share = (part: bigint) => formatNumber(pct(part, trials), locale, 1);
  const coverage = score.coverage ?? null;
  return {
    switchedAt: score.last_switch_at ?? null,
    reason: score.last_switch_reason ? enumLabel(switchReasons, score.last_switch_reason, t) : '—',
    rollbacks: count(score.canary_rollbacks, locale),
    started: count(score.connections_started, locale),
    trials: trials
      ? {
          value: pct(succeeded, trials),
          label: t('obs.trials.value', {succeeded: share(succeeded), failed: share(failed), cancelled: share(cancelled)}),
          tone: failed * 5n > trials ? ('warn' as const) : ('ok' as const)
        }
      : null,
    coverage:
      coverage && [coverage.evaluated, coverage.candidates, coverage.unevaluated, coverage.pending].every(n => n != null)
        ? t('obs.coverage.value', {
            evaluated: count(coverage.evaluated, locale),
            candidates: count(coverage.candidates, locale),
            unevaluated: count(coverage.unevaluated, locale),
            pending: count(coverage.pending, locale)
          })
        : '—'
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
