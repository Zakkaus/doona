import {useState} from 'react';
import {useExportDraft} from './ui/exportDraft';
import type {ConfigSource} from '../../../src/api/model';
import {applyContent, LiteError, type Connection} from './api';
import {validateContent} from './config';
import {useTask, type Notice} from './state';
import {useNoticeToast} from './ui';
import {DraftBar} from './ui/DraftBar';
import {useDraftGuard} from './ui/draftGuard';
import {DraftPresence} from './ui/motion/DraftPresence';
import {ReviewDialog} from './ui/ReviewDialog';

type Draft = {source: ConfigSource; content: string; summary: Record<string, string>};
export function stageDraft(previous: Draft | undefined, source: ConfigSource, content: string, key: string, summary: string): Draft | undefined {
  const base = previous?.source ?? source;
  return content === base.content ? undefined : {source: base, content, summary: {...previous?.summary, [key]: summary}};
}

export function useFeatureDraft(
  connection: Connection,
  source: ConfigSource | undefined,
  setBusy: (busy: boolean) => void,
  reload: () => Promise<Notice | void>,
  // For a page that derives the review from the whole change instead of one summary line per staged edit.
  describe: (draft: Draft) => {count: number; summary: string[]; blocked?: string | null} = draft => ({
    count: Object.keys(draft.summary).length,
    summary: Object.values(draft.summary)
  })
) {
  const [draft, setDraft] = useState<Draft>();
  const [reviewing, setReviewing] = useState(false);
  const task = useTask(setBusy);
  const dirty = !!draft && draft.source.content !== draft.content;
  useDraftGuard(dirty, () => setDraft(undefined));
  useExportDraft(draft?.source, dirty, () => draft!.content);
  useNoticeToast(task.notice);
  const stage = (content: string, key: string, summary: string) => {
    if (source) setDraft(previous => stageDraft(previous, source, content, key, summary));
  };
  // Keeps the draft even when the content is back at its base; `base` is the source an edit made elsewhere started from.
  const replace = (content: string, base?: ConfigSource) => {
    if (source) setDraft(previous => ({source: base ?? previous?.source ?? source, content, summary: {}}));
  };
  const described = draft && describe(draft);
  return {
    dirty,
    stage,
    replace,
    draft,
    task,
    busy: task.busy !== null,
    content: draft?.content ?? source?.content ?? '',
    footer: (
      <DraftPresence>
        {dirty && draft ? (
          <DraftBar
            count={described!.count}
            blocked={described!.blocked}
            discard={() => setDraft(undefined)}
            pending={task.busy !== null}
            review={() =>
              void task.run('validate', async () => {
                await validateContent(connection, draft.source, draft.content);
                setReviewing(true);
                return undefined;
              })
            }
          />
        ) : undefined}
      </DraftPresence>
    ),
    review: (
      <ReviewDialog
        open={reviewing}
        close={() => setReviewing(false)}
        pending={task.busy !== null}
        notice={task.notice}
        warning={described?.blocked}
        summary={described?.summary ?? []}
        before={draft?.source.content ?? ''}
        after={draft?.content ?? ''}
        confirm={() =>
          void task.run('apply', async () => {
            if (!draft) return;
            await applyContent(connection, draft.source, draft.content);
            setDraft(undefined);
            try {
              return (await reload()) ?? {key: 'changesSaved'};
            } catch {
              throw new LiteError('writtenNotRead');
            } finally {
              setReviewing(false);
            }
          })
        }
      />
    )
  };
}
