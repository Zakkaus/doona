import type {Group} from '../../api/model';
import {outboundTraffic} from '../../api/selectors';
import {LOCALE, useLang, useT} from '../../i18n';
import {Kv} from '../../ui/ui';
import {TimeCell} from '../../ui/TimeCell';
import {scoreFacts} from './runtimeFacts';
import {trafficFacts, useOutboundTraffic} from '../shared/outboundTraffic';

// The group's counters under its name; a card scrolled away stops reading them with the rest of its reads and keeps
// the last ones.
export function GroupTraffic({name, paused}: {name: string; paused: boolean}) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const snapshot = useOutboundTraffic(paused);
  return <Kv items={trafficFacts(outboundTraffic(snapshot, 'group', name), locale, t)} />;
}

// A Score group's last switch, its trials and how far it has evaluated its candidates.
export function ScoreFacts({score}: {score: NonNullable<Group['runtime']['score']>}) {
  const t = useT();
  const facts = scoreFacts(score, LOCALE[useLang()], t);
  return (
    <Kv
      items={[
        {
          label: t('obs.lastSwitch'),
          value: facts.switchedAt ? (
            <>
              {facts.reason}
              {t('ui.separator')}
              <TimeCell at={facts.switchedAt} />
            </>
          ) : (
            '—'
          )
        },
        [t('obs.rollbacks'), facts.rollbacks],
        [t('obs.started'), facts.started],
        facts.trials
          ? {label: t('obs.trials'), value: facts.trials.label, meter: {value: facts.trials.value, tone: facts.trials.tone}}
          : [t('obs.trials'), '—'],
        {label: t('obs.coverage'), value: facts.coverage, fit: true}
      ]}
    />
  );
}
