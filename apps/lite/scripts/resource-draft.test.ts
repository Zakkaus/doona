import {describe, expect, it} from 'vitest';
import {changeGroupText, groupDraftEntry} from '../src/groupDraft';
const source = `# keep this note
node {
  first: 'anytls://secret@one.example:443#First'
  spare: 'anytls://secret@two.example:443#Spare'
}
subscription {
  feed: 'https://example.net/feed' {
    ua: 'custom-agent'
    interval: 3600s
  }
}
group {
  proxy {
    filter: name(first)
    policy: select
  }
}
`;
describe('orchestration resource drafts', () => {
  it('keeps an untouched group body byte for byte and copies every field', () => {
    const entry = groupDraftEntry(source, 'proxy')!;
    const body = source.slice(entry.open + 1, entry.close);
    expect(changeGroupText(source, [], 'proxy', 'proxy', body, false)).toBe(source);
    const next = changeGroupText(source, [], 'proxy', 'proxy-copy', body, true);
    const copied = groupDraftEntry(next, 'proxy-copy')!;
    expect(next.slice(copied.open + 1, copied.close)).toBe(body);
    expect(next).toContain(source.slice(entry.from, entry.to));
  });
  it('refuses group block escapes, duplicate names and implicit renames', () => {
    expect(() => changeGroupText(source, [], 'proxy', 'proxy', '}\nrouting {\n', false)).toThrow();
    expect(() => changeGroupText(source, [], 'proxy', 'proxy', '\npolicy: select\n', true)).toThrow();
    expect(() => changeGroupText(source, [], 'proxy', 'renamed', '\npolicy: select\n', false)).toThrow();
    expect(() => changeGroupText(source, ['group { proxy-copy {} }'], 'proxy', 'proxy-copy', '\n', true)).toThrow();
  });
});
