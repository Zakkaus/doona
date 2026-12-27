import {beforeEach, expect, it, vi} from 'vitest';
import {capabilities, version} from '../../../mock/fixtures';
import {createMockApi} from '../../../mock';
import type {EffectiveConfig, ConfigValidationResult} from '../../api/model';
import {hookHarness} from '../../store/testHelpers';
import {useLinked} from '../../ui/hooks';
import {useConfigPage, useSourceCard, type ConfigEditor, type SourceCardProps} from './useConfigPage';

vi.mock('react', async original => ({...(await original<typeof import('react')>()), ...hookHarness.hooks}));
vi.mock('../../store', () => ({
  useCapabilities: () => ({data: capabilities}),
  useConfig: () => ({data: config, refetch: vi.fn()}),
  useConfigEditor: () => editor,
  useVersion: () => ({data: version}),
  useRules: () => ({}),
  useDnsRules: () => ({}),
  useGroups: () => ({})
}));
vi.mock('../../store/config', () => ({useCompleteness: () => () => complete}));
vi.mock('../../shell/draft', () => ({useDraftGuard: () => ({clear: vi.fn(), revision: 0})}));
vi.mock('./useBackgroundValidation', () => ({useBackgroundValidation: vi.fn()}));
vi.mock('../../ui/ui', () => ({toast: vi.fn(), toastFailure: vi.fn(), useLinked, isMac: false}));
vi.mock('../../i18n', async original => {
  const actual = await original<typeof import('../../i18n')>();
  return {
    ...actual,
    useLang: () => 'en',
    useT: () => (key: Parameters<typeof actual.translate>[1], params: Parameters<typeof actual.translate>[2]) => actual.translate('en', key, params)
  };
});

let config: EffectiveConfig;
let validation: ConfigValidationResult;
let complete: boolean | undefined;
let props: SourceCardProps;
const editor: ConfigEditor = {busy: null, error: null, errorSource: null, diagnostics: null, cancel: vi.fn(), validate: vi.fn(), apply: vi.fn()};
const read = () => hookHarness.render(() => useSourceCard(props));
// Where the shown diagnostics come from: the accepted configuration, a check of the file or the draft, or a draft not yet checked.
const provenance = () => {
  const {caption} = read().diagnostics;
  return caption === 'Current draft has not been validated.' ? 'pending' : caption.startsWith('Diagnostics kept') ? 'accepted' : caption;
};
beforeEach(async () => {
  hookHarness.reset();
  const api = createMockApi();
  config = await api.config();
  validation = await api.validateConfig({sources: [{id: config.sources[0].id, content: config.sources[0].content}], mode: 'full'});
  complete = true;
  Object.assign(editor, {busy: null, error: null, errorSource: null, diagnostics: null});
  vi.mocked(editor.validate)
    .mockReset()
    .mockResolvedValue({...validation, valid: true, diagnostics: []});
  vi.mocked(editor.apply).mockReset().mockResolvedValue({});
  props = {
    source: config.sources[0],
    sources: config.sources,
    open: vi.fn(),
    diagnostics: config.diagnostics,
    canValidate: true,
    canWrite: true,
    readOnly: null,
    isComplete: () => complete,
    editor,
    focusLine: null,
    generation: config.generation_id,
    focusDiagnostics: false,
    reportErrors: vi.fn()
  };
});

it('completes after -> with the groups and DNS upstreams of every source, this one as edited', () => {
  const upstreams = (text: string) => `dns {\n  upstream {\n    ${text}\n  }\n}\n`;
  props.sources = [
    {...props.source, content: upstreams("saved: 'udp://1.1.1.1:53'")},
    {...config.sources[1], content: upstreams("elsewhere: 'udp://1.0.0.1:53'\n    'quoted': 'tcp://9.9.9.9:53'")}
  ];
  props.source = props.sources[0];
  read().change(upstreams("edited: 'udp://8.8.8.8:53'"));
  const {upstreams: found} = read().names();
  expect(found.map(item => item.written)).toEqual(['edited', 'elsewhere', "'quoted'"]);
  expect(found.map(item => item.name)).toEqual(['edited', 'elsewhere', 'quoted']);
});

it.each(['writable', 'read-only', 'pending', 'redacted', 'busy', 'conflict'])('guards source application when %s', async state => {
  if (state === 'read-only') props.canWrite = false;
  if (state === 'pending') complete = undefined;
  if (state === 'redacted') complete = false;
  read().change(props.source.content + '\n# draft');
  if (state === 'busy') editor.busy = 'validate';
  if (state === 'conflict') props.source = {...props.source, content_sha256: 'changed'};
  const m = read();
  expect(m.writable).toBe(!['read-only', 'pending', 'redacted'].includes(state));
  expect(m.saveButton.disabled).toBe(state !== 'writable');
  await m.save();
  expect(editor.apply).toHaveBeenCalledTimes(state === 'writable' ? 1 : 0);
  if (state === 'read-only') {
    await m.validate();
    expect(editor.validate).toHaveBeenCalledOnce();
  }
});

it('lists the changes before writing, and writes what it listed only once confirmed', async () => {
  const text = props.source.content + '\n# draft';
  read().change(text);
  read().requestSave();
  expect(read().review.isOpen).toBe(true);
  expect(read().review.rows).toContainEqual({kind: 'add', text: '# draft'});
  read().review.onCancel();
  expect(read().review.isOpen).toBe(false);
  expect(read().text).toBe(text);
  expect(editor.apply).not.toHaveBeenCalled();
  read().requestSave();
  read().review.onConfirm();
  expect(editor.apply).toHaveBeenCalledExactlyOnceWith(props.source, text);
  expect(read().review.isOpen).toBe(false);
});

it.each(['draft', 'disk'])('writes nothing stale when the %s changes under the listed changes', state => {
  read().change(props.source.content + '\n# draft');
  read().requestSave();
  read();
  if (state === 'draft') read().change(props.source.content + '\n# another draft');
  else props.source = {...props.source, content_sha256: 'changed'};
  const m = read();
  expect(m.review.isOpen).toBe(state === 'disk');
  expect(m.saveButton.disabled).toBe(state === 'disk');
  m.review.onConfirm();
  expect(editor.apply).not.toHaveBeenCalled();
});

it('keeps cross-source rejection rows without marking or jumping the edited file', async () => {
  const other = {...config.diagnostics[0], level: 'error' as const, source_id: config.sources[1].id, line: 2};
  editor.errorSource = props.source.id;
  editor.diagnostics = [other];
  expect(read().diagnostics.rows[0]).toMatchObject({sourceId: other.source_id, where: 'rules.dae:2'});
  expect(read().marks).toEqual([]);
  vi.mocked(editor.validate).mockResolvedValue({...validation, valid: false, diagnostics: [other]});
  await read().validate();
  expect(read().focus).toBeNull();
});

it.each(['http', 'checked'])('lists the settings of a write refused for needing a restart (%s), and clears them with the draft', async path => {
  const restart = {
    ...config.diagnostics[0],
    level: 'error' as const,
    code: 'restart-required',
    line: null,
    message: 'Changing global.log_level requires restarting honk'
  };
  const diagnostics = [restart, {...restart, message: 'Changing dns.bind requires restarting honk'}, {...restart, code: 'unknown_key'}];
  read().change(props.source.content + '\n# draft');
  expect(read().restart).toEqual([]);
  if (path === 'http') {
    editor.errorSource = props.source.id;
    editor.diagnostics = diagnostics;
  } else {
    vi.mocked(editor.apply).mockResolvedValue({diagnostics});
    await read().save();
  }
  expect(read().restart.map(item => item.key)).toEqual(['global.log_level', 'dns.bind']);
  read().cancel();
  expect(read().restart).toEqual([]);
});

it('retains accepted diagnostics and a legacy focus request before redacted text is checked', () => {
  config.sources[0].content = '<redacted>';
  complete = undefined;
  const page = hookHarness.render(() => useConfigPage({query: 'tab=validate&source=src-main&line=5', go: vi.fn()}));
  expect(page.tab).toBe('source');
  expect(page.sourceProps).toMatchObject({focusDiagnostics: true, focusLine: 5, diagnostics: expect.arrayContaining(config.diagnostics)});
  hookHarness.reset();
  props = page.sourceProps!;
  expect(provenance()).toBe('accepted');
  expect(read().diagnostics.rows).toHaveLength(config.diagnostics.length + config['x-honk']!.compatibility!.total_count);
});

it('restores accepted provenance after cancel and after a generation change', async () => {
  props.diagnostics = [{level: 'warning', source_id: props.source.id, line: 1, column: 1, span: null, code: 'invalid', message: 'Accepted'}];
  const draftError = {...props.diagnostics[0], level: 'error' as const};
  read().change(props.source.content + '\n# draft');
  expect(provenance()).toBe('pending');
  vi.mocked(editor.validate).mockResolvedValue({...validation, valid: false, diagnostics: [draftError]});
  await read().validate();
  expect(provenance()).toBe('Current draft diagnostics');
  read().cancel();
  expect(read().dirty).toBe(false);
  expect(provenance()).toBe('accepted');
  expect(read().diagnostics.rows).toHaveLength(1);
  await read().validate();
  expect(provenance()).toBe('Current config file diagnostics');
  props.generation = 'next';
  read();
  expect(provenance()).toBe('accepted');
});

it.each([true, false])('validates and saves a raw edit of a form-owned value (accepted: %s)', async accepted => {
  props.diagnostics = [{level: 'warning', source_id: props.source.id, line: 1, column: 1, span: null, code: 'invalid', message: 'Accepted'}];
  const text = props.source.content.replace('tproxy_port: 12345', 'tproxy_port: 23456');
  const rejection = {...config.diagnostics[0], level: 'error' as const, source_id: props.source.id};
  if (!accepted) {
    vi.mocked(editor.validate).mockResolvedValue({...validation, valid: false, diagnostics: [rejection]});
    vi.mocked(editor.apply).mockResolvedValue({diagnostics: [rejection]});
  }
  read().change(text);
  expect(read().links.some(link => link.label === 'tproxy_port')).toBe(true);
  expect(read().text).toBe(text);
  expect(provenance()).toBe('pending');
  expect(await read().validate()).toBe(accepted);
  expect(editor.validate).toHaveBeenCalledWith({
    sources: expect.arrayContaining([expect.objectContaining({id: props.source.id, content: text})]),
    mode: 'full'
  });
  expect(provenance()).toBe(accepted ? 'No diagnostics' : 'Current draft diagnostics');
  await read().save();
  expect(editor.apply).toHaveBeenCalledWith(props.source, text);
  expect(read().dirty).toBe(!accepted);
  expect(provenance()).toBe(accepted ? 'accepted' : 'Current draft diagnostics');
});

it('lists errors first, jumps within the source and keeps the rows while an edit is being checked', async () => {
  expect(read().diagnostics).toMatchObject({rows: [], caption: 'No diagnostics'});
  read().change(props.source.content + '\n# draft');
  expect(read().diagnostics).toMatchObject({rows: [], caption: 'Current draft has not been validated.'});
  const error = {level: 'error' as const, source_id: props.source.id, line: 3, column: 1, span: null, code: 'invalid', message: 'Bad'};
  const other = {...error, source_id: config.sources[1].id, line: 2};
  vi.mocked(editor.validate).mockResolvedValue({...validation, valid: false, diagnostics: [{...error, level: 'warning', line: 4}, error, other]});
  await read().validate();
  expect(read().diagnostics.caption).toBe('Current draft diagnostics');
  expect(read().diagnostics.rows.map(row => row.level)).toEqual(['error', 'error', 'warning']);
  const before = read().focusKey;
  read().diagnostics.go(read().diagnostics.rows.find(row => row.action === 'jump')!);
  expect(read()).toMatchObject({focus: 3});
  expect(read().focusKey).not.toBe(before);
  read().diagnostics.go(read().diagnostics.rows.find(row => row.action === 'open')!);
  expect(props.open).toHaveBeenCalledWith(other.source_id, 2);
  read().change(props.source.content + '\n# draft again');
  expect(read().diagnostics.rows).toHaveLength(3);
  expect(read().marks).toEqual([]);
  props.canValidate = false;
  expect(read().diagnostics.rows).toEqual([]);
});

it('counts the accepted errors on the source tab', () => {
  config.diagnostics = [{level: 'error', source_id: 'src-main', line: 1, column: 1, span: null, code: 'invalid', message: 'Bad'}];
  const page = hookHarness.render(() => useConfigPage({query: 'tab=modules', go: vi.fn()}));
  expect(page.tabs.find(item => item.id === 'source')?.label).toBe('Config files (1)');
});

it('counts repeats of one warning once, as the list shows them', () => {
  const warning = {level: 'warning' as const, source_id: 'src-main', line: 1, column: 1, span: null, code: 'duplicate-subscription-entry', message: 'Dup'};
  const listed = config['x-honk']!.compatibility!.total_count;
  config.diagnostics = [warning, warning, warning, {...warning, line: 2}];
  const page = hookHarness.render(() => useConfigPage({query: '', go: vi.fn()}));
  expect(page.summaryText).toBe(`${listed + 2} warnings`);
});

it('reports the shown errors for the tab and clears them on unmount', async () => {
  const error = {level: 'error' as const, source_id: props.source.id, line: 3, column: 1, span: null, code: 'invalid', message: 'Bad'};
  read().change(props.source.content + '\n# draft');
  vi.mocked(editor.validate).mockResolvedValue({...validation, valid: false, diagnostics: [error, {...error, line: 4}]});
  await read().validate();
  read();
  hookHarness.runEffects();
  expect(props.reportErrors).toHaveBeenLastCalledWith(2);
  hookHarness.unmount();
  expect(props.reportErrors).toHaveBeenLastCalledWith(null);
  hookHarness.reset();
  const page = () => hookHarness.render(() => useConfigPage({query: 'tab=source', go: vi.fn()}));
  page().sourceProps!.reportErrors(3);
  expect(page().tabs.find(item => item.id === 'source')?.label).toBe('Config files (3)');
});
