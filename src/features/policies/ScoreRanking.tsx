import {lazy, Suspense, useState} from 'react';
import type {Group} from '../../api/model';
import {useT, type Key} from '../../i18n';
import {Disclosure} from '../../ui/ui';
import {scoreRanking} from './scoreBasis';

// The table loads apart from the page, when the basis is first opened, so a page that never opens it skips it.
const ScoreTable = lazy(() => import('./ScoreTable').then(module => ({default: module.ScoreTable})));
// The averages honk names as a ranking's metric; another one shows as honk spells it.
const metrics: Record<string, Key> = {moving_avg_ms: 'nodes.latency.moving', avg10_ms: 'nodes.latency.avg10', latency_ms: 'nodes.latency.latest'};

// Why a Score group runs on its member: each member's measured latency, the penalty and offset the group adds, and the
// sorting latency it compares, lowest first. It stays folded until the reader opens it.
export function ScoreRanking({g}: {g: Group}) {
  const t = useT();
  const [opened, setOpened] = useState(false);
  const ranking = scoreRanking(g);
  if (!ranking) return null;
  const metric = ranking.metric === null ? t('policy.rank.measured') : metrics[ranking.metric] ? t(metrics[ranking.metric]) : ranking.metric;
  const current = ranking.rows.find(row => row.selected);
  return (
    <Disclosure flush title={t('policy.rank.title')} onExpandedChange={expanded => expanded && setOpened(true)}>
      <p className="rp-note">{t('policy.rank.note', {metric})}</p>
      {opened && (
        <Suspense fallback={null}>
          <ScoreTable rows={ranking.rows} metric={metric} />
        </Suspense>
      )}
      <p className="rp-note">
        {[
          ...(current ? [t('policy.rank.current', {name: current.name, rank: current.rank})] : []),
          ...(ranking.more > 0 ? [t('policy.rank.more', {n: ranking.more})] : [])
        ].join(t('ui.separator'))}
      </p>
    </Disclosure>
  );
}
