import {describe, expect, it} from 'vitest';
import {createMockApi} from '../../../mock';
import {ApiError, LocalError} from '../../api/error';
import {translate, type Translator} from '../../i18n';
import type {ConfigSource} from '../../api/model';
import type {PendingRule} from '../../store';
import {byFile, editProblem, editToast, failureToast, insertRules, nextSection, partialFailure, pendingView, refusalDetails, ruleFailure} from './pending';
const t: Translator = (key, params, pluralParam, precision) => translate('en', key, params, pluralParam, precision, 'honk');

async function held() {
  const api = createMockApi();
  const [{rules}, {sources}, dns] = await Promise.all([api.rules(), api.config(), api.dnsRules()]);
  const included = rules.find(rule => rule.rule_id === 'r7')!;
  included.source = {...included.source!, source_id: 'src-rules'};
  const rule = (id: number, before: string, condition: string): PendingRule => {
    const anchor = rules.find(rule => rule.rule_id === before)!;
    return {list: 'routing', id, condition, outbound: 'proxy', must: false, before: anchor, sourceId: anchor.source!.source_id};
  };
  return {rules, sources, dns, rule};
}

it('writes every held rule of a file in one text, each before its rule and in the order held', async () => {
  const {sources, rule} = await held();
  const main = sources.find(source => source.id === 'src-main')!;
  const text = insertRules(sources, main, [rule(2, 'r5', 'dip(1.1.1.1)'), rule(1, 'r5', 'domain(full: a.example)'), rule(3, 'r1', 'domain(full: b.example)')])!;
  const lines = text.split('\n');
  const at = (needle: string) => lines.findIndex(line => line.includes(needle));
  expect(at('domain(full: b.example) -> proxy')).toBe(at('pname(NetworkManager') - 1);
  expect(at('domain(full: a.example) -> proxy')).toBe(at('domain(geosite:telegram)') - 2);
  expect(at('dip(1.1.1.1) -> proxy')).toBe(at('domain(geosite:telegram)') - 1);
  expect(lines).toHaveLength(main.content!.split('\n').length + 3);
  // A rule that is no longer on its line stops the whole file.
  expect(
    insertRules(sources, {...main, content: main.content!.replace('domain(geosite:telegram)', 'domain(geosite: moved)')}, [rule(1, 'r5', 'dip(1.1.1.1)')])
  ).toBeNull();
});

it('writes routing and DNS rules held for one file together, each before its rule', async () => {
  const {sources, dns, rule} = await held();
  const main = sources.find(source => source.id === 'src-main')!;
  const fallback = dns.request.find(rule => rule.kind === 'fallback')!;
  const answer = dns.response.find(rule => rule.expression.startsWith('ip(geoip: private)'))!;
  const request: PendingRule = {
    list: 'request',
    id: 2,
    condition: 'qname(full: a.example)',
    outbound: 'reject',
    must: false,
    before: fallback,
    sourceId: 'src-main'
  };
  const response: PendingRule = {...request, list: 'response', id: 3, condition: 'ip(1.2.3.4)', outbound: 'accept', before: answer};
  const lines = insertRules(sources, main, [rule(1, 'r5', 'dip(1.1.1.1)'), request, response])!.split('\n');
  const at = (needle: string) => lines.findIndex(line => line.includes(needle));
  expect(lines[at('fallback: cloudflare') - 1]).toBe('      qname(full: a.example) -> reject');
  expect(lines[at('ip(geoip: private) && !qname') - 1]).toBe('      ip(1.2.3.4) -> accept');
  expect(at('dip(1.1.1.1) -> proxy')).toBe(at('domain(geosite:telegram)') - 1);
  // A DNS rule whose line changed since it was held stops the file, as a routing rule does.
  const moved = {...main, content: main.content!.replace('ip(geoip: private) &&', 'ip(geoip: moved) &&')};
  expect(insertRules([moved], moved, [response])).toBeNull();
});

it('takes one section of a file at a time, the lower one first and one that names no line last', async () => {
  const {dns, rule} = await held();
  const routing = rule(1, 'r5', 'dip(1.1.1.1)');
  const fallback = dns.request.find(rule => rule.kind === 'fallback')!;
  const request = (line: number): PendingRule => ({
    list: 'request',
    id: 2,
    condition: 'qname(full: a.example)',
    outbound: 'reject',
    must: false,
    before: {...fallback, source: {...fallback.source!, line}},
    sourceId: 'src-main'
  });
  const line = (routing.before as {source: {line: number}}).source.line;
  const below = request(line + 100);
  expect(nextSection([routing, below])).toEqual([below]);
  const above = request(line - 1);
  expect(nextSection([above, routing])).toEqual([routing]);
  const unlined: PendingRule = {...above, list: 'response', id: 3, before: null};
  expect(nextSection([unlined, routing])).toEqual([routing]);
  expect(nextSection([unlined])).toEqual([unlined]);
});

it('opens one block for every rule held for the end of a DNS list the text lacks, in the file it was held for', () => {
  const content = 'dns {\n  routing {\n    request {\n      fallback: asis\n    }\n  }\n}\nrouting {\n  fallback: direct\n}\n';
  const source = {id: 'dns', path: '/etc/honk/dns.dae', content, writable: true} as ConfigSource;
  const end = (id: number, condition: string): PendingRule => ({
    list: 'response',
    id,
    condition,
    outbound: 'reject',
    must: false,
    before: null,
    sourceId: 'dns'
  });
  expect(insertRules([source], source, [end(4, 'ip(10.0.0.2)'), end(3, 'ip(10.0.0.1)')])).toBe(
    'dns {\n  routing {\n    request {\n      fallback: asis\n    }\n    response {\n      ip(10.0.0.1) -> reject\n      ip(10.0.0.2) -> reject\n    }\n  }\n}\nrouting {\n  fallback: direct\n}\n'
  );
  // Once the block exists the next rule goes at its end, not into a second block.
  const written = insertRules([source], source, [end(3, 'ip(10.0.0.1)')])!;
  expect(insertRules([{...source, content: written}], {...source, content: written}, [end(5, 'ip(10.0.0.3)')])).toContain(
    '    response {\n      ip(10.0.0.1) -> reject\n      ip(10.0.0.3) -> reject\n    }\n'
  );
  // The list's end now in another file, or in two, is not a place to write to.
  const other = {...source, id: 'other'};
  expect(insertRules([{...source, content: 'routing {\n  fallback: direct\n}\n'}, other], source, [end(3, 'ip(10.0.0.1)')])).toBeNull();
  expect(insertRules([source, other], source, [end(3, 'ip(10.0.0.1)')])).toBeNull();
});

it('writes rules held for a flat DNS list into it, and refuses them once their place is gone', () => {
  const flat = (body: string) => `dns {\n  routing {\n${body}  }\n}\n`;
  const source = (body: string) => ({id: 'dns', path: '/etc/honk/dns.dae', content: flat(body), writable: true}) as ConfigSource;
  const row = (index: number, kind: 'rule' | 'fallback', expression: string) => ({
    rule_id: `routing:${index}`,
    index,
    kind,
    expression,
    target: '[]',
    source: {file: 'dns.dae', source_id: 'dns', line: 3 + index, column: 5}
  });
  const rule = {condition: 'qname(full: a.example)', outbound: 'reject', must: false, sourceId: 'dns'};
  const write = (body: string, ...rules: PendingRule[]) => insertRules([source(body)], source(body), rules);
  const first = '    qtype(A) -> local\n';
  const fallback = '    fallback: local\n';
  const added = '    qname(full: a.example) -> reject\n';
  const before: PendingRule = {...rule, id: 1, list: 'dnsRouting', before: row(1, 'fallback', 'fallback: local')};
  expect(write(first + fallback, before)).toBe(flat(first + added + fallback));
  expect(write(fallback, before)).toBeNull();
  const last: PendingRule = {...rule, id: 2, list: 'dnsRouting', before: null, last: row(0, 'rule', 'qtype(A) -> local')};
  expect(write(first, last, {...last, id: 3, outbound: 'local'})).toBe(flat(first + added + added.replace('reject', 'local')));
  expect(write(first + '    qtype(AAAA) -> local\n', last)).toBeNull();
  expect(write(first + fallback, last)).toBeNull();
  // A rule held for the end of the request list has no place once the list is flat.
  expect(write(first, {...rule, id: 4, list: 'request', before: null})).toBeNull();
  const shown = pendingView([before, last], 'dnsRouting', null, [], t)!;
  expect(shown.rows.map(({line, position}) => [line, position])).toEqual([
    ['qname(full: a.example) -> reject', 'Last, before the fallback'],
    ['qname(full: a.example) -> reject', 'Last']
  ]);
});

it('groups held rules by file and says so only when there is more than one', async () => {
  const {rule} = await held();
  const one = [rule(1, 'r5', 'dip(1.1.1.1)'), rule(2, 'r1', 'dip(2.2.2.2)')];
  expect(byFile(one)).toHaveLength(1);
  expect(pendingView(one, 'routing', null, [], t)).toMatchObject({
    title: 'Pending: 2',
    files: null,
    rows: [{line: 'dip(1.1.1.1) -> proxy', position: 'Before rule 8'}, {}]
  });
  const two = [...one, rule(3, 'r7', 'dip(3.3.3.3)')];
  expect(byFile(two).map(group => group.map(rule => rule.id))).toEqual([[1, 2], [3]]);
  expect(pendingView(two, 'routing', null, [], t)!.files).toBe('Writes 2 files');
  expect(pendingView([], 'routing', null, [], t)).toBeNull();
  // Each list shows its own rules and counts the others, which an apply writes too.
  const dns: PendingRule = {list: 'response', id: 4, condition: 'ip(1.2.3.4/32)', outbound: 'reject', must: false, before: null, sourceId: 'src-main'};
  const {sources} = await createMockApi().config();
  expect(pendingView([...one, dns], 'response', null, sources, t)).toMatchObject({
    title: 'Pending: 1',
    elsewhere: '2 more held in other lists; applying writes them too',
    rows: [{line: 'ip(1.2.3.4/32) -> reject', position: 'Last'}]
  });
  // A list with no block of its own gets one when the rule is written.
  const unlisted = sources.map(source => ({...source, content: source.content?.replace(/ {4}response \{\n[\s\S]*? {4}\}\n/, '')}));
  expect(pendingView([dns], 'response', null, unlisted, t)!.rows[0].position).toBe('New response block, as its first rule');
  expect(pendingView([...one, dns], 'routing', null, sources, t)!.elsewhere).toBe('1 more held in another list; applying writes it too');
  expect(pendingView([dns], 'request', null, sources, t)).toBeNull();
});

it('pluralizes held rule and written file counts independently', () => {
  expect(translate('en', 'rule.applyFiles', {rules: t('rule.applyPending', {n: 3}), files: 1}, 'files')).toBe('Apply 3 rules; writes 1 file');
  expect(translate('en', 'rule.applyFiles', {rules: t('rule.applyPending', {n: 1}), files: 2}, 'files')).toBe('Apply 1 rule; writes 2 files');
});

it('keeps the backend words an explained diagnostic leaves out, through a partial failure', async () => {
  const {sources} = await createMockApi().config();
  const raw = 'offline dependency /etc/dae/geosite.dat: No such file or directory';
  const missing = {level: 'error' as const, source_id: 'src-main', line: null, column: null, span: null, code: 'missing-offline-dependency', message: raw};
  const failure = ruleFailure(null, [missing], sources, t);
  expect(failure.lines.join()).not.toContain(raw);
  expect(failure.backend).toEqual([raw]);
  expect(partialFailure(failure, 1, 1, t).backend).toEqual([raw]);
  expect(ruleFailure(null, [{...missing, code: 'unknown-outbound'}], sources, t)).not.toHaveProperty('backend');
});

it('explains a refused write with its diagnostics, restart-only settings or the failure itself', async () => {
  const {sources} = await createMockApi().config();
  const diagnostic = {level: 'error' as const, source_id: 'src-main', line: 44, column: 3, span: null, code: 'unknown-outbound', message: 'no group nope'};
  expect(ruleFailure(null, [diagnostic], sources, t)).toEqual({
    text: 'Validation found 1 error; nothing written',
    lines: ['config.dae line 44: Backend message: no group nope']
  });
  expect(ruleFailure(null, [{...diagnostic, code: 'unsupported_value'}], sources, t).lines).toEqual(['config.dae line 44: Unsupported value: no group nope']);
  const restart = new ApiError(422, 'validation_failed', 'invalid', undefined, {
    diagnostics: [{...diagnostic, line: null, code: 'restart-required', message: 'global.tproxy_port'}]
  });
  expect(ruleFailure(restart, null, sources, t).text).toContain('1 setting takes effect only after a restart');
  // honk names the write's own source for a restart-required setting, so a setting the files never state is one honk
  // turned off at startup: the write is refused over an edit the user did not make.
  const absent = new ApiError(422, 'validation_failed', 'invalid', undefined, {
    diagnostics: [{...diagnostic, line: null, code: 'restart-required', message: 'Changing global.nfqueue_enable requires restarting honk'}]
  });
  expect(ruleFailure(absent, null, sources, t).text).toBe(
    'The setting honk refuses the write over is not in the configuration. State it there and restart honk once.'
  );
  expect(ruleFailure(new Error('offline'), null, sources, t)).toEqual({text: 'Could not write the configuration: offline', lines: []});
  const refused = ruleFailure(new ApiError(503, 'backend_unavailable', 'Try later', 'rule-17'), null, sources, t);
  expect(refused.text).toContain('request_id: rule-17');
  expect(refused.toastText).not.toContain('request_id');
  expect(refused.requestId).toBe('rule-17');
  expect(partialFailure(refused, 1, 2, t).requestId).toBe('rule-17');
});

const diagnostics = [{level: 'error' as const, source_id: 'src-main', line: 44, column: 3, span: null, code: 'unknown-outbound', message: 'no group nope'}];
it.each([
  ['422 with diagnostics', new ApiError(422, 'validation_failed', 'invalid', null, {diagnostics}), {diagnostics}],
  ['422 with null details', new ApiError(422, 'validation_failed', 'invalid', null, null), {}],
  ['422 with empty details', new ApiError(422, 'validation_failed', 'invalid', null, {}), {}],
  ['500', new ApiError(500, 'internal', 'failed', null, {diagnostics: []}), null],
  ['plain Error', new Error('offline'), null]
])('reads refusal details for %s', (_, error, expected) => {
  expect(refusalDetails(error)).toEqual(expected);
});

it('does not count errors a refusal did not report', async () => {
  const {sources} = await createMockApi().config();
  const warning = {level: 'warning' as const, source_id: 'src-main', line: 44, column: 3, span: null, code: 'unused', message: 'unused'};
  expect(ruleFailure(null, [warning], sources, t).text).toBe('Validation did not pass; nothing written');
});

it('says what an apply wrote before a later file failed, and what is still held', () => {
  const failure = {text: 'Validation found 1 error; nothing written', lines: ['rules.dae line 7: x']};
  expect(partialFailure(failure, 0, 1, t)).toEqual(failure);
  expect(partialFailure(failure, 2, 1, t)).toEqual({
    text: '2 rules written; 1 still held',
    lines: ['Validation found 1 error; nothing written', 'rules.dae line 7: x']
  });
});

it.each([
  ['an unknown outcome', new LocalError('ui.operationUnknown'), 'neutral'],
  ['a written file that did not apply', new LocalError('ui.writtenNotApplied'), 'negative'],
  ['a refusal', new ApiError(503, 'backend_unavailable', 'Try later'), 'negative']
] as const)('toasts %s with the kind its notice has', async (_, error, kind) => {
  const {sources} = await createMockApi().config();
  const failure = ruleFailure(error, null, sources, t);
  expect(failureToast(failure)[0]).toBe(kind);
  // Rules still held make a partial apply a failure; with none left it keeps the last file's kind.
  expect(failureToast(partialFailure(failure, 1, 1, t))[0]).toBe('negative');
  expect(failureToast(partialFailure(failure, 1, 0, t))[0]).toBe(kind);
});

describe('the problem of an edit that did not land', () => {
  const line = {level: 'error' as const, source_id: 'src-main', line: 7, column: 3, span: null, code: 'unsupported_value', message: 'filter: bad term'};
  const warning = {...line, level: 'warning' as const, line: 9, code: 'unused', message: 'unused'};
  const refused = (details: unknown) => new ApiError(422, 'validation_failed', 'Configuration validation failed', 'req-9', details);

  it('lists the lines a preflight or a write refused, with the same summary and lines as the rules panel', async () => {
    const {sources} = await createMockApi().config();
    const lines = ['config.dae line 7: Unsupported value: filter: bad term', 'config.dae line 9: Backend message: unused'];
    const invalid = editProblem({kind: 'invalid', diagnostics: [line, warning]}, sources, t);
    expect(invalid).toEqual({kind: 'negative', text: 'Validation found 1 error; nothing written', lines});
    const write = refused({diagnostics: [line, warning]});
    expect(editProblem({kind: 'failed', error: write}, sources, t)).toEqual({
      kind: 'negative',
      text: 'Validation found 1 error; nothing written',
      lines,
      requestId: 'req-9',
      error: write
    });
  });

  it.each([
    ['422 without details', refused(null)],
    ['422 with no lines', refused({diagnostics: []})],
    ['network failure', new Error('offline')]
  ])('reads a %s as the failure itself', async (_, error) => {
    const {sources} = await createMockApi().config();
    const problem = editProblem({kind: 'failed', error}, sources, t);
    expect(problem).toMatchObject({kind: 'negative', text: 'Could not write the configuration'});
    expect(problem).not.toHaveProperty('lines');
    expect(problem?.detail).toBeTruthy();
  });

  it('keeps the neutral and own summaries of the failures that are not refusals, and says nothing for a write or a cancel', async () => {
    const {sources} = await createMockApi().config();
    // An unknown outcome is not a failure, so it gets neither the failure summary nor the failure tone.
    expect(editProblem({kind: 'failed', error: new LocalError('ui.operationUnknown')}, sources, t)).toMatchObject({
      kind: 'neutral',
      text: t('ui.operationUnknown')
    });
    // A file written but not applied is not a failed write, so it does not get the write-failure summary.
    expect(editProblem({kind: 'failed', error: new LocalError('ui.writtenNotApplied')}, sources, t)).toMatchObject({
      kind: 'negative',
      text: t('ui.writtenNotApplied')
    });
    expect(editProblem({kind: 'ok'}, sources, t)).toBeNull();
    expect(editProblem({kind: 'cancelled'}, sources, t)).toBeNull();
  });

  it('offers the lines as the detail of a toast, and the failure otherwise', () => {
    expect(editToast({kind: 'negative', text: 'Refused', lines: ['a line 1: x', 'b line 2: y'], requestId: 'r'})).toEqual([
      'negative',
      'Refused',
      {detail: 'a line 1: x\nb line 2: y', requestId: 'r', error: undefined}
    ]);
    expect(editToast({kind: 'negative', text: 'Could not write', detail: 'offline'})[2].detail).toBe('offline');
  });
});
