import {expect, it} from 'vitest';
import {capabilities} from '../../mock/fixtures';
import type {ConfigSource} from '../api/model';
import {changedSection, sectionSources} from './sections';

const source = (read_only_reason?: ConfigSource['read_only_reason']) => ({id: 'main', writable: !read_only_reason, read_only_reason}) as ConfigSource;
const {'x-honk': _, ...config} = capabilities.resources.config;

it.each(['listener_secret_source', 'listener_secret_in_content'] as const)('opens a source refused for %s to section edits', reason => {
  expect(sectionSources([source(reason)], capabilities)).toEqual([{id: 'main', writable: true, sectionsOnly: true}]);
});

it('returns every other source unchanged, and all of them without the capability', () => {
  const others = [source(), source('writes_disabled'), source('store_blocked'), {...source(), writable: false}];
  expect(sectionSources(others, capabilities)).toEqual(others);
  const held = [source('listener_secret_source')];
  expect(sectionSources(held, undefined)).toBe(held);
  expect(sectionSources(held, {...capabilities, resources: {...capabilities.resources, config}})).toBe(held);
});

const secret = "experimental { native_api { secret: '<redacted>' } }\n";
const routing = 'routing {\n  fallback: proxy\n}';
const dns = 'dns {\n  upstream {\n  }\n}';
const text = `# mine\n${routing} # rules\n\n${dns}\n${secret}`;
const edited = 'routing {\n  dport(53) -> direct\n  fallback: proxy\n}';

it('finds the section an edit changed and leaves out what surrounds it', () => {
  expect(changedSection(text, text.replace(routing, edited))).toEqual({section: 'routing', content: edited});
  expect(changedSection(text, text.replace('upstream {', "upstream {\n    a: 'udp://1.1.1.1:53'"))).toEqual({
    section: 'dns',
    content: "dns {\n  upstream {\n    a: 'udp://1.1.1.1:53'\n  }\n}"
  });
  const crlf = (value: string) => value.replaceAll('\n', '\r\n');
  expect(changedSection(crlf(text), crlf(text.replace(routing, edited)))).toEqual({section: 'routing', content: crlf(edited)});
});

it('takes a missing section appended at the end only', () => {
  expect(changedSection(secret, `${secret}\n${dns}\n`)).toEqual({section: 'dns', content: dns});
  expect(changedSection(secret, `${dns}\n${secret}`)).toBeNull();
  expect(changedSection(secret, `${secret}\n${routing}\n\n${dns}\n`)).toBeNull();
});

it('refuses an edit of both sections, of anything outside them, and of a section declared twice', () => {
  const changed = text.replace(routing, edited);
  expect(changedSection(text, changed.replace('upstream {', 'routing {\n  }\n  upstream {'))).toBeNull();
  expect(changedSection(text, changed.replace('# mine', '# yours'))).toBeNull();
  expect(changedSection(text, changed.replace('<redacted>', 'other'))).toBeNull();
  expect(changedSection(text + routing, changed + routing)).toBeNull();
});
