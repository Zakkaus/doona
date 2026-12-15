import {LOCALE, useLang, useT} from '../../i18n';
import {formatLatency} from '../../i18n/format';
import {healthOf, historyOf, stabilityOf} from '../../api/embedv2';
import {offered} from '../../api/capabilities';
import {useCapabilities, useNodeDetail} from '../../store';
import {Spark, usePalette} from '../../ui/charts';
import {Kv} from '../../ui/ui';

// What a node's detail card adds from embed-v2: how many of the last ten probes answered, their jitter, and the latencies
// of the successful ones. The detail is read only while the card is open, and a backend that reports neither adds nothing.
export function HealthFacts({id}: {id: string}) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const p = usePalette();
  const detail = useNodeDetail(id, offered(useCapabilities().data?.resources, 'nodes', {whileLoading: false}));
  const row = healthOf(detail.data)?.find(health => health.transport === 'tcp' && health.purpose !== 'dns');
  const stability = stabilityOf(row);
  const recent = historyOf(row);
  if (!stability && !recent?.length) return null;
  return (
    <>
      {stability && (
        <Kv
          items={[
            [t('widgets.stability'), t('ui.fraction', {part: stability.successes, whole: stability.attempts})],
            [t('widgets.jitter'), formatLatency(stability.jitter_ms, t)]
          ]}
        />
      )}
      {!!recent?.length && (
        <div className="rp-list">
          <span className="rp-label">{t('nodes.recentLatency')}</span>
          <Spark
            values={recent.map(sample => sample.latency_ms)}
            timestamps={recent.map(sample => Date.parse(sample.observed_at))}
            color={p.cat[4]}
            fmt={value => formatLatency(value, t)}
            locale={locale}
          />
        </div>
      )}
    </>
  );
}
