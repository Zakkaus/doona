import {useEffect, useState} from 'react';
import {useT} from '../../../i18n';
import {noticeText} from '../../../api/error';
import type {Group, JsonPatch} from '../../../api/model';
import {useDialogSession} from '../../../shell/draft';
import type {EditResult} from '../../../store/mainSource';
import {toast, type Problem} from '../../../ui/ui';
import type {OutboundCatalogue} from '../../shared/groupText';
import {editProblem, editToast} from '../../shared/pending';
import {groupNameError} from '../../shared/policyText';

export type GroupRenameView = {
  available: boolean;
  open: boolean;
  busy: boolean;
  title: string;
  value: string;
  error: string | null;
  problem: Problem | null;
  change: (value: string) => void;
  show: () => void;
  close: () => void;
  save: () => void;
};
// `onRenamed` gets the new name, under which the backend may list the group with a new id.
export function useGroupRename({
  g,
  outbounds,
  busy,
  write,
  onRenamed
}: {
  g: Group | undefined;
  outbounds: OutboundCatalogue;
  busy: boolean;
  write: (ops: JsonPatch) => Promise<EditResult>;
  onRenamed?: (name: string) => void;
}): GroupRenameView {
  const t = useT();
  const [value, setValue] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const session = useDialogSession();
  // Leaving the page ends the session, as Cancel does.
  useEffect(() => session.next, [session]);
  const name = value?.trim() ?? '';
  const taken = new Set([...outbounds.groups, ...outbounds.links.keys()].filter(other => other !== g?.name));
  const error = groupNameError(name, taken, t);
  const open = (next: string | null) => {
    session.next();
    setValue(next);
    setTried(false);
    setProblem(null);
  };
  return {
    available: !!g?.capabilities.mutable_config.includes('name'),
    open: value !== null,
    busy,
    title: t('policy.renameTitle', {name: g?.name ?? ''}),
    value: value ?? '',
    error: tried || name ? error : null,
    problem,
    change: next => {
      if (!busy) setValue(next);
    },
    show: () => open(g?.name ?? ''),
    close: () => open(null),
    save: () => {
      if (!g || busy) return;
      setTried(true);
      if (error) return;
      if (name === g.name) {
        open(null);
        return;
      }
      const current = session.start();
      void write([{op: 'replace', path: '/name', value: name}]).then(result => {
        const shown = current();
        if (result.kind === 'ok') {
          if (shown) {
            open(null);
            onRenamed?.(name);
          }
          toast('positive', t('policy.updated', {name}));
        }
        const refused = editProblem(result, [], t);
        if (!refused) return;
        if (shown)
          setProblem(prev => ({id: (prev?.id ?? 0) + 1, text: noticeText(refused, t), kind: refused.kind, lines: refused.lines, backend: refused.backend}));
        else toast(...editToast(refused));
      });
    }
  };
}
