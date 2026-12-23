import type {HonkNodeLinkPreview} from '../src/api/model';

// honk's reading of pasted share links, as far as the demo needs it: the schemes its engine imports, a name from the
// #fragment or else the host, and the skip codes for what it cannot read. Blank lines count toward line numbers only.
const schemes = [
  'socks5',
  'socks4',
  'socks4a',
  'ss',
  'trojan',
  'anytls',
  'vmess',
  'vless',
  'hysteria2',
  'hysteria',
  'hy2',
  'tuic',
  'juicity',
  'wireguard',
  'wg'
];
export function previewLinks(text: string): HonkNodeLinkPreview {
  const importable: HonkNodeLinkPreview['importable'] = [];
  const skipped: HonkNodeLinkPreview['skipped'] = [];
  text.split('\n').forEach((raw, index) => {
    const link = raw.trim();
    if (!link) return;
    const line = index + 1;
    const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(link)?.[1].toLowerCase();
    if (!scheme) skipped.push({line, code: 'config-parse'});
    else if (!schemes.includes(scheme)) skipped.push({line, code: 'unknown-protocol'});
    else if (scheme === 'vless' && /[?&]mode=/.test(link)) skipped.push({line, code: 'removed-vless-mode', field: 'nodes.vless.mode'});
    else if (!/^[a-z][a-z0-9+.-]*:\/\/[^/?#\s]+/i.test(link)) skipped.push({line, code: 'invalid-config-value', field: 'nodes.server'});
    else {
      let name = '';
      try {
        name = decodeURIComponent(link.split('#').slice(1).join('#')).trim();
      } catch {
        /* An undecodable fragment falls back to the host. */
      }
      const host = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/?#]*@)?([^:/?#]+)/i.exec(link)?.[1] ?? scheme;
      importable.push({
        line,
        name: (name || host).slice(0, 128),
        protocol: scheme,
        warnings: /[?&](allowInsecure|insecure)=(1|true)/i.test(link) ? ['insecure_tls'] : []
      });
    }
  });
  return {importable, skipped, importable_count: importable.length, skipped_count: skipped.length, warnings_truncated: false};
}
