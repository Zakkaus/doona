import {beforeAll, expect, it, vi} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import type {ReactNode} from 'react';
import {preloadEditor, SourceCard} from './SourceCard';
import type {SourceCardProps} from './useConfigPage';
import type {DiagnosticRow} from '../shared/diagnosticRows';

const names = vi.hoisted(() => () => ({groups: [], upstreams: []}));
const state = vi.hoisted(() => ({diagnostics: {} as Record<string, unknown>, restart: [] as unknown[]}));
const editor = vi.hoisted(() => ({props: undefined as {names?: unknown} | undefined}));
vi.mock('../../ui/code/CodeEditor', () => ({
  CodeEditor: (props: {banner: ReactNode; names?: unknown}) => {
    editor.props = props;
    return props.banner;
  }
}));
// The editor loads lazily; once loaded it renders without suspending, so static markup includes it.
beforeAll(() => preloadEditor());
vi.mock('./useConfigPage', () => ({
  useSourceCard: () => ({
    links: [],
    restart: state.restart,
    restartCommand: 'systemctl restart honk-core',
    diagnostics: state.diagnostics,
    marks: [],
    text: '',
    view: {label: 'main'},
    saveButton: {},
    review: {isOpen: false, rows: []},
    note: '',
    names
  })
}));

const row = (id: string, backend: string | null): Partial<DiagnosticRow> => ({
  id,
  tone: 'warn',
  levelText: 'Warning',
  sourceId: 'main',
  line: 1,
  message: id,
  backend,
  action: null
});
const render = (diagnostics: Record<string, unknown>) => {
  state.restart = [];
  state.diagnostics = {caption: 'Draft diagnostics', rows: [], ...diagnostics};
  return renderToStaticMarkup(<SourceCard {...({canValidate: false, source: {id: 'main'}} as SourceCardProps)} />);
};

it('lists nothing but the caption without rows', () => {
  const markup = render({caption: 'No diagnostics'});
  expect(markup).toContain('>No diagnostics<');
  expect(markup).not.toContain('rp-table');
});

it.each([
  ['words that repeat the message', 'Unknown section', 'Unknown section', false],
  ['words beside a translation', 'a', 'first', true],
  ['no backend words', 'a', null, false]
])('shows the backend words under the message once: %s', (_, message, backend, shown) => {
  const markup = render({rows: [row(message, backend)]});
  expect(markup).toContain('Draft diagnostics');
  expect(markup.includes(`<div class="rp-label">${backend}</div>`)).toBe(shown);
});

it('tells a write refused for a restart: the settings, that nothing was written and the command to run', () => {
  state.restart = [
    {key: 'global.log_level', sourceId: 'main', line: null},
    {key: 'dns.bind', sourceId: 'rules', line: 3}
  ];
  const sources = [{id: 'main'}, {id: 'rules', path: '/etc/honk/rules.dae'}];
  const markup = renderToStaticMarkup(<SourceCard {...({canValidate: false, source: {id: 'main'}, sources} as unknown as SourceCardProps)} />);
  expect(markup).toContain('2 項設定需重新啟動');
  expect(markup).toContain('未寫入');
  for (const key of ['global.log_level', 'dns.bind']) expect(markup).toContain(`<code class="rp-code">${key}</code>`);
  expect(markup).toContain('rules.dae:3');
  expect(markup).toContain('systemctl restart honk-core');
  expect(markup).toContain('doona/install#reload-and-restart');
});

it('gives the editor the names to complete after the arrow', () => {
  render({});
  expect(editor.props?.names).toBe(names);
});
