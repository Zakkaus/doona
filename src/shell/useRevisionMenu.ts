import {useState} from 'react';
import {useT, useLang, LOCALE} from '../i18n';
import {localTime} from '../i18n/format';
import {revisionChoices} from '../features/shared/revisions';
import {useRevisionRestore} from '../features/shared/useRevisionRestore';
import {href} from './route';

// The top bar's menu of configurations to switch to. The list is read once the menu's button is pointed at, so a page
// that never opens it makes no request.
export function useRevisionMenu() {
  const t = useT();
  const locale = LOCALE[useLang()];
  const [armed, setArmed] = useState(false);
  const restore = useRevisionRestore(armed);
  const {choices, current} = revisionChoices(restore.view);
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
          items: choices.map(row => ({
            id: row.id,
            label: row.name || t('config.revisions.item', {revision: row.number}),
            desc: [localTime(row.created_at, locale), row.originText].join(t('ui.listSeparator'))
          })),
          value: current,
          closeOnSelect: true
        }
      ],
      onAction: (id: string) => {
        const row = choices.find(row => row.id === id);
        if (row?.canRestore && id !== current) restore.switchTo(row.revision, restore.list.data?.active);
      },
      actions: [{label: t('config.revisions.all'), onAction: () => location.assign(href('config', {tab: 'history'}))}]
    }
  };
}
