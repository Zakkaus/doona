import {expect, it} from 'vitest';
import type {HonkNodeLinkPreview} from '../../api/model';
import {translate, type Translator} from '../../i18n';
import {previewLines} from './previewLines';

const t: Translator = (key, params) => translate('en', key, params);

const preview = {
  importable_count: 2,
  skipped_count: 2,
  warnings_truncated: false,
  importable: [
    {line: 4, name: 'hk-03', protocol: 'vless', warnings: []},
    {line: 1, name: 'sg-01', protocol: 'trojan', warnings: ['insecure_tls']}
  ],
  skipped: [
    {line: 2, code: 'config-parse'},
    {line: 3, code: 'invalid-config-value', field: 'nodes.server'}
  ]
} as HonkNodeLinkPreview;

it('lists every line in the order pasted, an imported one with its warnings and a skipped one with its reason', () => {
  expect(previewLines(preview, t).map(({line, name, protocol, imports, text}) => [line, name, protocol, imports, text])).toEqual([
    [1, 'sg-01', 'trojan', true, 'Will import (insecure_tls)'],
    [2, '—', '—', false, 'Link cannot be read'],
    [3, '—', '—', false, 'Invalid value (nodes.server)'],
    [4, 'hk-03', 'vless', true, 'Will import']
  ]);
});

it('shows a skip code from a newer backend as sent', () => {
  const skipped = [
    {line: 1, code: 'new-code'},
    {line: 2, code: 'new-code', field: 'nodes.server'}
  ];
  const newer = {...preview, importable: [], skipped} as unknown as HonkNodeLinkPreview;
  expect(previewLines(newer, t).map(line => line.text)).toEqual(['new-code', 'new-code (nodes.server)']);
});
