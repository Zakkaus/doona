import type {ConfigRevisionList} from '../../api/model';
import type {Translator} from '../../i18n';
import {formatNumber} from '../../i18n';
import {formatBytes, localTime} from '../../i18n/format';

export function historyView(
  list: ConfigRevisionList | undefined,
  store: {recorded: boolean} | undefined,
  canActivate: boolean,
  locale: string,
  t: Translator,
  head?: number | null
) {
  const unrecorded = store?.recorded === false;
  return {
    unrecorded,
    // Whether the backend names revisions.
    named: !!list?.revisions.some(revision => revision.name !== undefined),
    headNumber: head == null ? undefined : formatNumber(head, locale),
    rows: (list?.revisions ?? []).map(revision => ({
      ...revision,
      id: String(revision.revision),
      number: formatNumber(revision.revision, locale),
      head: revision.revision === list?.active,
      // The active revision is the running configuration only when the backend says it recorded it.
      badge: revision.revision === list?.active ? t(store?.recorded ? 'config.revisions.current' : 'config.revisions.head') : null,
      canRestore: canActivate && (revision.revision !== list?.active || unrecorded),
      originText:
        revision.origin === 'import'
          ? t('config.revisions.origin.import')
          : revision.origin === 'write'
            ? t('config.revisions.origin.write')
            : revision.origin === 'activate'
              ? typeof revision.restored_from === 'number'
                ? t('config.revisions.origin.restored', {revision: formatNumber(revision.restored_from, locale)})
                : t('config.revisions.origin.activate')
              : revision.origin,
      size: formatBytes(revision.bytes, locale),
      metadata: [
        [t('config.revisions.revision'), formatNumber(revision.revision, locale)],
        [t('config.revisions.createdAt'), localTime(revision.created_at, locale)],
        [t('config.revisions.parent'), revision.parent === null ? '—' : formatNumber(revision.parent, locale)],
        [t('config.revisions.principal'), revision.principal],
        [t('config.revisions.hash'), revision.content_sha256]
      ] satisfies [string, string][]
    }))
  };
}

// The revisions worth switching between: named ones, then recent ones, each content once. The current one is the row
// with the active revision's content, since switching records that content again under a new number; none is when the
// running configuration is not recorded.
export function revisionChoices({rows, unrecorded}: ReturnType<typeof historyView>) {
  const seen = new Set<string>();
  const choices = [...rows.filter(row => row.name), ...rows.filter(row => !row.name)]
    .filter(row => !seen.has(row.content_sha256) && seen.add(row.content_sha256))
    .slice(0, 5);
  const active = unrecorded ? undefined : rows.find(row => row.head)?.content_sha256;
  return {choices, current: choices.find(row => row.content_sha256 === active)?.id ?? ''};
}
