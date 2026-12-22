import {useEffect, useMemo, useState} from 'react';
import type {DnsCacheList} from '../../api/model';
import type {Key} from '../../i18n';
import {dnsMatcher, type MatchKind} from './match';

type Entries = DnsCacheList['entries'];

export function useCacheMatches(entries: Entries | undefined, pattern: {kind: MatchKind; text: string}, type: string) {
  const candidates = useMemo(() => (entries ?? []).filter(entry => type === 'all' || entry.type === type), [entries, type]);
  const asynchronous = pattern.kind === 'regex' && !!pattern.text.trim();
  const [completed, setCompleted] = useState<{
    candidates: Entries;
    pattern: typeof pattern;
    matches: Entries;
    error?: Key;
  } | null>(null);
  useEffect(() => {
    if (!asynchronous) return;
    const worker = new Worker(new URL('./match.worker.ts', import.meta.url), {type: 'module'});
    let active = true;
    let timer: number | undefined;
    const finish = (indices: number[] | null, error?: Key) => {
      if (!active) return;
      active = false;
      clearTimeout(timer);
      worker.terminate();
      setCompleted({
        candidates,
        pattern,
        matches: indices?.map(index => candidates[index]) ?? [],
        error: error ?? (indices === null ? 'dns.invalidRegex' : undefined)
      });
    };
    worker.onmessage = (event: MessageEvent<'ready' | number[] | null>) => {
      if (!active) return;
      if (event.data === 'ready') {
        // Bound execution, not the time spent downloading and starting the worker.
        timer = window.setTimeout(() => finish([], 'dns.regexTimeout'), 1000);
        worker.postMessage({text: pattern.text, names: candidates.map(entry => entry.domain)});
      } else finish(event.data);
    };
    worker.onerror = event => {
      event.preventDefault();
      finish([], 'dns.matchFailed');
    };
    return () => {
      active = false;
      clearTimeout(timer);
      worker.terminate();
    };
  }, [asynchronous, candidates, pattern]);
  const synchronous = useMemo(() => {
    if (asynchronous) return null;
    const matcher = dnsMatcher(pattern.kind, pattern.text);
    return {matches: matcher ? candidates.filter(entry => matcher(entry.domain)) : [], error: matcher ? undefined : ('dns.invalidName' as const)};
  }, [asynchronous, candidates, pattern]);
  // Old results cannot enable deletion after the pattern, type or cache listing changes.
  const current = completed?.candidates === candidates && completed.pattern === pattern;
  const {matches, error, pending} = synchronous
    ? {...synchronous, pending: false}
    : {matches: current ? completed.matches : [], error: current ? completed.error : undefined, pending: !current};
  // The table keeps the last matches of a listing until the next are found; null before there are any.
  const [last, setLast] = useState<Entries | null>(null);
  const shown = !entries ? null : pending ? last : matches;
  if (shown !== last) setLast(shown);
  return {matches, shown, error, pending};
}
