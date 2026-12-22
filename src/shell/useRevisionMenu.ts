import {useEffect, useState} from 'react';
import {getApi} from '../api';
import {configOf} from '../api/engines';
import {useVersion} from '../store';
import {useConfigHead} from '../store/config';
import {followSave} from '../store/configSaves';
import {useT, useLang, LOCALE} from '../i18n';
import {localTime} from '../i18n/format';
import {revisionChoices} from '../features/shared/revisions';
import {useRevisionRestore} from '../features/shared/useRevisionRestore';
import {href} from './route';

// The top bar's menu of configurations to switch to. The list is read once the menu's button is pointed at, so a page
// that never opens it makes no request, or once the configuration has changed. Each list read, and each change after it,
// moves the running save's name to the newest revision.
export function useRevisionMenu() {
  const t = useT();
  const locale = LOCALE[useLang()];
  const api = getApi();
  const extension = configOf(useVersion().data);
  const [armed, setArmed] = useState(false);
  const [saving, setSaving] = useState(false);
  const head = useConfigHead(extension) ?? null;
  const [firstHead, setFirstHead] = useState(head);
  if (firstHead === null && head !== null) setFirstHead(head);
  const restore = useRevisionRestore(armed || (firstHead !== null && head !== firstHead));
  const {data: list, refetch} = restore.list;
  const {canActivate} = restore.management;
  useEffect(() => {
    if (!extension || !canActivate || !list) return;
    if (head !== null && list.active !== null && list.active < head) void refetch();
    // A failed move waits for the next change or read.
    else
      void followSave(api, extension, list).then(
        moved => void (moved && refetch()),
        () => undefined
      );
  }, [api, extension, canActivate, list, head, refetch]);
  const {choices, current} = revisionChoices(restore.view);
  const label = t('config.revisions.menu');
  if (!restore.management.revisions || !restore.management.canActivate) return null;
  return {
    restore,
    arm: () => setArmed(true),
    saving,
    closeSave: () => setSaving(false),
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
      actions: [
        ...(restore.canSave ? [{label: t('config.revisions.saveAs'), onAction: () => setSaving(true)}] : []),
        {label: t('config.revisions.all'), onAction: () => location.assign(href('config', {tab: 'history'}))}
      ]
    }
  };
}
