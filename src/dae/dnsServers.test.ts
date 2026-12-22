import {describe, expect, it} from 'vitest';
import type {ConfigSource} from '../api/model';
import {
  addDnsServer,
  dnsServerTarget,
  dnsServerUses,
  editDnsServer,
  isDnsServerName,
  isDnsServerUrl,
  readDnsServers,
  removeDnsServer,
  writesRequestFallback
} from './dnsServers';

const text = `dns {
  upstream {
    cloudflare: 'tls://1.1.1.1:853' # keep
    'my dns': 'https://dns.example/secret' -> proxy
    plain: udp://223.5.5.5:53 -> direct
  }
  routing {
    request {
      qname(keyword: cloudflare) -> plain
      qname(geosite: cn) -> reject # cloudflare
      fallback: CloudFlare
    }
    response {
      upstream(cloudflare) && !qname(geosite: cn) -> accept
    }
  }
}
`;
const server = (source: string, name: string) => readDnsServers(source).find(item => item.name === name)!;

it('reads each server with its address, outbound and line', () => {
  expect(readDnsServers(text).map(({name, address, outbound, line, editable}) => [name, address, outbound, line, editable])).toEqual([
    ['cloudflare', 'tls://1.1.1.1:853', null, 2, true],
    ['my dns', 'https://dns.example/secret', 'proxy', 3, true],
    ['plain', 'udp://223.5.5.5:53', 'direct', 4, true]
  ]);
});

it('does not offer an entry over two lines, or two on one line, for editing', () => {
  expect(readDnsServers("dns {\n upstream {\n  a: 'udp://1.1.1.1'\n   -> proxy\n  b: 'udp://1.0.0.1'\n }\n}\n").map(item => item.editable)).toEqual([
    false,
    true
  ]);
  expect(readDnsServers("dns { upstream { a: 'udp://1.1.1.1' b: 'udp://1.0.0.1' } }").map(item => item.editable)).toEqual([false]);
});

it.each([
  ['a glued outbound:', 'a: udp://9.9.9.9outbound:direct', 'a', false],
  ['a spaced outbound:', "a: 'udp://9.9.9.9' outbound: direct", 'a', false],
  ['a target of two words', "a: 'udp://9.9.9.9' -> my node", 'a', false],
  ['a key of two words', 'Blue West: udp://9.9.9.9', 'Blue West', false],
  ['a server called outbound', "outbound: 'udp://9.9.9.9'", 'outbound', true]
])('reads %s as its own entry and leaves the one above editable', (_, line, name, editable) => {
  const listed = readDnsServers(`dns {\n upstream {\n  first: 'udp://1.1.1.1'\n  ${line}\n }\n}\n`);
  expect(listed.map(item => [item.name, item.editable])).toEqual([
    ['first', true],
    [name, editable]
  ]);
});

it('keeps the whole line, so a change to the outbound shows', () => {
  expect(server(text, 'my dns').written).toBe("    'my dns': 'https://dns.example/secret' -> proxy");
});

it.each([
  ['routing { request { fallback: a } }', true],
  ['routing { fallback: a }', true],
  ['routing { response { fallback: accept } }', false]
])('finds a request fallback in %s', (routing, written) => {
  expect(writesRequestFallback(`dns { ${routing} }`)).toBe(written);
});

describe('adding', () => {
  const entry = ['ali', 'udp://223.5.5.5:53'] as const;
  it.each([
    ['an empty file', '', "dns {\n  upstream {\n    ali: 'udp://223.5.5.5:53'\n  }\n}\n"],
    ['a file without dns', 'routing {\n}', "routing {\n}\ndns {\n  upstream {\n    ali: 'udp://223.5.5.5:53'\n  }\n}\n"],
    ['a dns block without upstream', 'dns {\n    bind: x\n}\n', "dns {\n    bind: x\n    upstream {\n        ali: 'udp://223.5.5.5:53'\n    }\n}\n"],
    ['an empty upstream block', 'dns {\n  upstream {\n  }\n}\n', "dns {\n  upstream {\n    ali: 'udp://223.5.5.5:53'\n  }\n}\n"],
    ['a block on one line', "dns { upstream { a: 'udp://1.1.1.1' } }\n", "dns { upstream { a: 'udp://1.1.1.1'\n  ali: 'udp://223.5.5.5:53'\n} }\n"],
    ['a file with CRLF', 'dns {\r\n  upstream {\r\n  }\r\n}\r\n', "dns {\r\n  upstream {\r\n    ali: 'udp://223.5.5.5:53'\r\n  }\r\n}\r\n"]
  ])('writes into %s', (_, before, after) => {
    expect(addDnsServer(before, ...entry)).toBe(after);
    expect(server(after, 'ali')).toMatchObject({address: entry[1], editable: true});
  });

  it('picks the file that lists servers, then one with dns, then the main file, and never a read-only one', () => {
    const source = (id: string, content: string, writable = true) => ({id, content, writable, kind: id === 'main' ? 'main' : 'include'}) as ConfigSource;
    const main = source('main', '');
    const dns = source('dns', 'dns {\n}\n');
    const listed = source('listed', text);
    expect(dnsServerTarget([main, dns, listed])).toBe(listed);
    expect(dnsServerTarget([main, dns])).toBe(dns);
    expect(dnsServerTarget([main])).toBe(main);
    expect(dnsServerTarget([main, {...listed, writable: false}])).toBe(main);
    expect(dnsServerTarget([{...main, writable: false}])).toBeUndefined();
  });
});

it('edits only the name and the address', () => {
  expect(editDnsServer(text, server(text, 'cloudflare'), 'cf', 'https://1.1.1.1/dns-query')).toBe(
    text.replace("cloudflare: 'tls://1.1.1.1:853' # keep", "cf: 'https://1.1.1.1/dns-query' # keep")
  );
  expect(editDnsServer(text, server(text, 'my dns'), 'my dns', 'udp://9.9.9.9')).toBe(text.replace('https://dns.example/secret', 'udp://9.9.9.9'));
  expect(editDnsServer(text, server(text, 'plain'), 'ali', 'udp://223.5.5.5:53')).toBe(text.replace('plain: udp', 'ali: udp'));
});

it('removes the line with its comment, or the entry alone where the line holds more', () => {
  expect(removeDnsServer(text, server(text, 'cloudflare'))).toBe(text.replace("    cloudflare: 'tls://1.1.1.1:853' # keep\n", ''));
  const inline = "dns { upstream { a: 'udp://1.1.1.1' } }";
  expect(removeDnsServer(inline, server(inline, 'a'))).toBe('dns { upstream {  } }');
});

it('lists the statements that name a server, not conditions or comments that hold the same word', () => {
  expect(dnsServerUses(text, 'cloudflare')).toEqual([
    {line: 10, statement: 'fallback: CloudFlare'},
    {line: 13, statement: 'upstream(cloudflare) && !qname(geosite: cn) -> accept'}
  ]);
  expect(dnsServerUses(text, 'plain')).toEqual([{line: 8, statement: 'qname(keyword: cloudflare) -> plain'}]);
  expect(dnsServerUses(text, 'my dns')).toEqual([]);
  expect(dnsServerUses('dns { routing { response {\n upstream(Blue West) -> reject\n } } }', 'blue west').map(use => use.line)).toEqual([1]);
  expect(dnsServerUses('dns { resolver {\n smart {\n  upstream: default\n  prefer: off\n }\n } }', 'off')).toEqual([]);
  const flat =
    'dns {\n resolver {\n  smart: fallback(ali, cf) -> ttl(60..)\n }\n node_host {\n  subtag(ali) -> cf\n }\n routing {\n  qtype(TXT)\n   -> ali|>ttl(9)\n }\n}\n';
  expect(dnsServerUses(flat, 'ali').map(use => use.line)).toEqual([2, 9]);
  expect(dnsServerUses(flat, 'cf').map(use => use.line)).toEqual([2, 5]);
});

it('takes the names and addresses honk reads', () => {
  expect(['ali', 'a.b-c_1', 'my dns', 'Reject', ''].map(isDnsServerName)).toEqual([true, true, false, false, false]);
  expect(['tls://1.1.1.1:853', 'h3://dns.example/q', 'http://1.1.1.1', '1.1.1.1', "udp://1.1.1.1'"].map(isDnsServerUrl)).toEqual([
    true,
    true,
    false,
    false,
    false
  ]);
});
