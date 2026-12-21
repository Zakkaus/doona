import {lazy, Suspense, useState} from 'react';
import type {Group} from '../../api/model';
import {LOCALE, useLang, useT} from '../../i18n';
import {Disclosure, Kv, KvSections, Note} from '../../ui/ui';
import type {TableColumn} from '../../ui/Table';
import {scoreBasis, type ScoreRow} from './scoreBasis';
import {scoreColumns} from './scoreColumns';
import {phoneQuery, useMediaQuery} from '../../ui/hooks';

// The table loads apart from the page, when the basis is first opened, so a page that never opens it skips it.
const ScoreTable = lazy(() => import('./ScoreTable').then(module => ({default: module.ScoreTable})));

// What a Score group picks its member by: what it measured of each. The card already names the member in place and the
// last switch. It stays folded until opened.
export function SelectionBasis({g}: {g: Group}) {
  const t = useT();
  const locale = LOCALE[useLang()];
  const phone = useMediaQuery(phoneQuery);
  const [opened, setOpened] = useState(false);
  const basis = scoreBasis(g);
  if (!basis) return null;
  const cols = scoreColumns(basis.rows, locale, t);
  // A member's facts under its name.
  const facts = (row: ScoreRow, of: TableColumn<ScoreRow>[]) => (
    <Kv key={row.id} detail title={row.name} items={of.map(col => ({label: col.label, value: col.render(row)}))} />
  );
  return (
    <Disclosure flush title={t('policy.basis.title')} onExpandedChange={expanded => expanded && setOpened(true)}>
      <Note>{t('policy.basis.note')}</Note>
      {/* A phone stacks each member's facts under its name, as the table's columns cannot share its width; the evaluation
          only where it says something. */}
      {phone ? (
        <KvSections>
          {basis.rows.map(row =>
            facts(
              row,
              cols.filter(col => !col.isRowHeader && (col.id !== 'state' || row.state))
            )
          )}
        </KvSections>
      ) : (
        opened && (
          <Suspense fallback={null}>
            <ScoreTable label={t('policy.basis.title')} rows={basis.rows} cols={cols} detail={facts} />
          </Suspense>
        )
      )}
      {basis.more > 0 && <Note>{t('policy.basis.more', {n: basis.more})}</Note>}
    </Disclosure>
  );
}
