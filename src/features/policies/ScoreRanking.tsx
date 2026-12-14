import {lazy, Suspense, useState} from 'react';
import type {Group} from '../../api/model';
import {useT, type Key} from '../../i18n';
import {Disclosure, Kv, KvSections, Note} from '../../ui/ui';
import {scoreRanking} from './scoreBasis';
import {scoreColumns} from './scoreColumns';
import {phoneQuery, useMediaQuery} from '../../ui/hooks';

// The table loads apart from the page, when the basis is first opened, so a page that never opens it skips it.
const ScoreTable = lazy(() => import('./ScoreTable').then(module => ({default: module.ScoreTable})));
// The averages honk names as a ranking's metric; another one shows as honk spells it.
const metrics: Record<string, Key> = {moving_avg_ms: 'nodes.latency.moving', avg10_ms: 'nodes.latency.avg10', latency_ms: 'nodes.latency.latest'};
// The reasons honk gives for its pick; another one shows as honk spells it.
const reasons: Record<string, Key> = {minimum_with_hysteresis: 'policy.rank.why.hysteresis'};

// Why a Score group runs on its member: the order its sorting latency puts the members in, each one's metric and what
// the group adds to it, and apart from that order, what keeps the member in place. It stays folded until opened.
export function ScoreRanking({g}: {g: Group}) {
  const t = useT();
  const phone = useMediaQuery(phoneQuery);
  const [opened, setOpened] = useState(false);
  const ranking = scoreRanking(g);
  if (!ranking) return null;
  const metric = ranking.metric === null ? t('policy.rank.measured') : metrics[ranking.metric] ? t(metrics[ranking.metric]) : ranking.metric;
  const {current, reason} = ranking;
  const cols = scoreColumns(metric, t);
  const why = ranking.pinned ? t('policy.rank.why.pinned') : reason === null ? '—' : reasons[reason] ? t(reasons[reason]) : reason;
  return (
    <Disclosure flush title={t('policy.rank.title')} onExpandedChange={expanded => expanded && setOpened(true)}>
      <Note>{t('policy.rank.note', {metric})}</Note>
      {/* A phone stacks each member's facts under its name, as the table's five columns cannot share its width. */}
      {phone ? (
        <KvSections>
          {ranking.rows.map(row => (
            <Kv key={row.id} detail title={row.name} items={cols.filter(col => !col.isRowHeader).map(col => ({label: col.label, value: col.render(row)}))} />
          ))}
        </KvSections>
      ) : (
        opened && (
          <Suspense fallback={null}>
            <ScoreTable label={t('policy.rank.title')} rows={ranking.rows} cols={cols} />
          </Suspense>
        )
      )}
      {ranking.more > 0 && <Note>{t('policy.rank.more', {n: ranking.more})}</Note>}
      <Kv
        items={[
          {
            label: t('policy.rank.inPlace'),
            value: current
              ? current.rank === null
                ? t('policy.rank.unranked', {name: current.name})
                : t('policy.rank.ranked', {name: current.name, rank: current.rank})
              : '—',
            fit: true
          },
          {label: t('policy.rank.why'), value: why, fit: true}
        ]}
      />
    </Disclosure>
  );
}
