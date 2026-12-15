import {expect, it} from 'vitest';
import {previewLinks} from './linkPreview';

it('reads pasted lines as honk does: named by fragment or host, skipped with a fixed code, blank lines only counted', () => {
  const preview = previewLinks(
    'vless://uuid@example.com:443#hk-03\n\nnot a link\nfoo://example.net\nvless://uuid@example.org:443?mode=x\ntrojan://pw@edge.example.com:443'
  );
  expect(preview.importable.map(({line, name, protocol}) => [line, name, protocol])).toEqual([
    [1, 'hk-03', 'vless'],
    [6, 'edge.example.com', 'trojan']
  ]);
  expect(preview.skipped).toEqual([
    {line: 3, code: 'config-parse'},
    {line: 4, code: 'unknown-protocol'},
    {line: 5, code: 'removed-vless-mode', field: 'nodes.vless.mode'}
  ]);
  expect([preview.importable_count, preview.skipped_count]).toEqual([2, 3]);
});
