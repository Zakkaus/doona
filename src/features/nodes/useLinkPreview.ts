import {useEffect, useState} from 'react';
import {getApi} from '../../api/index';
import type {HonkNodeLinkPreview} from '../../api/model';
import {useDebounced} from '../../ui/ui';

// What honk makes of the links pasted into the add dialog, asked once the text has rested: which lines import and which
// are skipped, with nothing written. The answer belongs to the text it was read for, so an edit hides it until the next
// answer; a failed read shows nothing, since the dialog's own checks still stand. `limits` are the backend's, and text
// beyond them is not sent.
export function useLinkPreview(text: string, limits: {max_bytes: number; max_lines: number} | null): HonkNodeLinkPreview | null {
  const rested = useDebounced(text, 400);
  const [held, setHeld] = useState<{text: string; preview: HonkNodeLinkPreview} | null>(null);
  const asked =
    !!limits &&
    rested.trim() !== '' &&
    // honk counts lines without the empty one after a final newline, and bytes of the JSON body.
    rested.replace(/\n$/, '').split('\n').length <= limits.max_lines &&
    new TextEncoder().encode(JSON.stringify({text: rested})).length <= limits.max_bytes;
  useEffect(() => {
    if (!asked) return;
    const controller = new AbortController();
    getApi()
      .previewNodeLinks(rested, controller.signal)
      .then(
        preview => setHeld({text: rested, preview}),
        () => undefined
      );
    return () => controller.abort();
  }, [asked, rested]);
  return asked && held?.text === text && rested === text ? held.preview : null;
}
