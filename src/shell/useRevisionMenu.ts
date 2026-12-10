import {useState} from 'react';
import {useT, useLang, LOCALE} from '../i18n';
import {localTime} from '../i18n/format';
import {useRevisionRestore} from '../features/shared/useRevisionRestore';
import {href} from './route';

// The top bar's menu of the latest revisions. The list is read once the menu's button is pointed at, so a page
// that never opens it makes no request.
export function useRevisionMenu() {
  const t = useT();
  const locale = LOCALE[useLang()];
  const [armed, setArmed] = useState(false);
  const restore = useRevisionRestore(armed);
  const rows = restore.view.rows.slice(0, 5);
  const label = t('config.revisions.menu');
  if (!restore.management.revisions || !restore.management.canActivate) return null;
  return {
    restore,
    arm: () => setArmed(true),
    menu: {
      label,
      sections: [
        {
          title: label,
          hideHeader: true,
          items: rows.map(row => ({
            id: row.id,
            label: row.name
              ? t('ui.valuePair', {label: t('config.revisions.item', {revision: row.number}), value: row.name})
              : t('config.revisions.item', {revision: row.number}),
            desc: [localTime(row.created_at, locale), row.originText].join(t('ui.listSeparator'))
          })),
          value: rows.find(row => row.head)?.id ?? ''
        }
      ],
      onAction: (id: string) => {
        const row = rows.find(row => row.id === id);
        if (row?.canRestore) restore.show(row.revision);
      },
      actions: [{label: t('config.tabHistory'), onAction: () => location.assign(href('config', {tab: 'history'}))}]
    }
  };
}
