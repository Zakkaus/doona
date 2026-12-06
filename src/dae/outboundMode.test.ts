import {LocalError} from '../api/error';
import {expect, it} from 'vitest';
import {modeRuleLines, readMode, sameMode, writeMode} from './outboundMode';

// The line doona writes; older releases wrote it without the LAN and multicast exclusions.
const line = (target: string) => `l4proto(tcp, udp) && !dip(geoip:private) && !dip(224.0.0.0/3, 'ff00::/8') -> ${target} # doona: outbound mode`;

const config = `global {
    log_level: info
}

dns {
    routing {
        request {
            fallback: lab
        }
    }
}

routing {
    dip(geoip:private) -> direct(must)
    pname(NetworkManager) -> direct(must) # keep
    domain(geosite:cn) -> direct
    fallback: proxy
}
`;

it('reads the configuration as rule mode until a marked rule is present', () => {
  expect(readMode(config)).toEqual({mode: 'rule'});
  expect(readMode(writeMode(config, {mode: 'direct'}))).toEqual({mode: 'direct'});
  expect(readMode(writeMode(config, {mode: 'global', target: 'proxy'}))).toEqual({mode: 'global', target: 'proxy'});
});

it('inserts the catch-all after the last must rule and replaces or removes it cleanly', () => {
  const direct = writeMode(config, {mode: 'direct'});
  expect(direct.split('\n')[15]).toBe(`    ${line('direct')}`);
  expect(direct.split('\n')[14]).toContain('(must) # keep');
  // The dns section's own routing block is not the one.
  expect(direct.split('\n').slice(4, 11).join('\n')).not.toContain('doona');
  const global = writeMode(direct, {mode: 'global', target: 'proxy'});
  expect(global.match(/doona: outbound mode/g)).toHaveLength(1);
  expect(global).toContain(line('proxy'));
  expect(writeMode(global, {mode: 'rule'})).toBe(config);
});

it('goes to the top of a routing section without must rules and refuses a text without one', () => {
  const plain = 'routing {\n  fallback: direct\n}\n';
  expect(writeMode(plain, {mode: 'direct'})).toBe(`routing {\n  ${line('direct')}\n  fallback: direct\n}\n`);
  expect(() => writeMode('global {}\n', {mode: 'direct'})).toThrow(LocalError);
});

it('compares modes by target only for global', () => {
  expect(sameMode({mode: 'global', target: 'a'}, {mode: 'global', target: 'b'})).toBe(false);
  expect(sameMode({mode: 'direct'}, {mode: 'direct'})).toBe(true);
  expect(sameMode({mode: 'rule'}, {mode: 'direct'})).toBe(false);
});

it('ignores quoted and nested routing text and supports a single-line routing section', () => {
  const source = `node { n: 'https://example.org/{#}' }
dns { routing { request {
  l4proto(tcp, udp) -> nested # doona: outbound mode
} } }
routing { fallback: proxy }
`;
  expect(readMode(source)).toEqual({mode: 'rule'});
  const written = writeMode(source, {mode: 'direct'});
  expect(written).toContain(source.slice(0, source.lastIndexOf('routing {')));
  expect(written).toContain(`routing {\n    ${line('direct')}\n fallback: proxy }`);
  expect(readMode(written)).toEqual({mode: 'direct'});
  expect(writeMode(written, {mode: 'rule'})).toContain('l4proto(tcp, udp) -> nested # doona: outbound mode');
});

it('places mode before ordinary conditions named must but after outbound must modifiers', () => {
  const source = 'routing {\n  pname(system) -> direct(must)\n  domain(example.org) -> proxy\n  domain(must) -> proxy\n  fallback: proxy\n}\n';
  const next = writeMode(source, {mode: 'direct'});
  expect(next.indexOf('doona: outbound mode')).toBeGreaterThan(next.indexOf('direct(must)'));
  expect(next.indexOf('doona: outbound mode')).toBeLessThan(next.indexOf('domain(example.org)'));
  expect(next.indexOf('doona: outbound mode')).toBeLessThan(next.indexOf('domain(must)'));
});

it('refuses an override when ordinary rules precede mandatory exceptions', () => {
  const source = 'routing {\n  domain(example.com) -> proxy\n  pname(system) -> direct(must)\n  fallback: proxy\n}\n';
  expect(() => writeMode(source, {mode: 'direct'})).toThrow('act.modeInterleaved');
  expect(() => writeMode(source, {mode: 'global', target: 'proxy'})).toThrow('act.modeInterleaved');
  expect(writeMode(source, {mode: 'rule'})).toBe(source);
});

it('names the first ordinary rule ahead of a must rule, or the text on the line of a must rule', () => {
  const refusal = (source: string) => {
    try {
      writeMode(source, {mode: 'direct'});
    } catch (error) {
      return error;
    }
  };
  const interleaved = 'routing {\n  domain(a.example) -> proxy  \n  domain(b.example) -> block\n  pname(system) -> direct(must)\n  fallback: proxy\n}\n';
  expect(refusal(interleaved)).toMatchObject({key: 'act.modeInterleaved', detail: 'domain(a.example) -> proxy'});
  const shared = 'routing {\n  pname(system) -> direct(must) domain(a.example) -> proxy\n  fallback: proxy\n}\n';
  expect(refusal(shared)).toMatchObject({key: 'act.modeInterleaved', detail: 'pname(system) -> direct(must) domain(a.example) -> proxy'});
});

it('finds a hand-edited marked line by its marker and replaces it rather than adding a second', () => {
  const edited = 'routing {\n  l4proto(udp,tcp)  ->   proxy   # doona: outbound mode\n  fallback: direct\n}\n';
  expect(readMode(edited)).toEqual({mode: 'global', target: 'proxy'});
  const direct = writeMode(edited, {mode: 'direct'});
  expect(direct.match(/doona: outbound mode/g)).toHaveLength(1);
  expect(direct).not.toContain('proxy');
  expect(writeMode(edited, {mode: 'rule'})).toBe('routing {\n  fallback: direct\n}\n');
});

it('rewrites an old-format marked line as one line in the current format', () => {
  const old = 'routing {\n  l4proto(tcp, udp) -> proxy # doona: outbound mode\n  fallback: direct\n}\n';
  expect(writeMode(old, {mode: 'direct'})).toBe(`routing {\n  ${line('direct')}\n  fallback: direct\n}\n`);
});

it('identifies only the top-level rules owned by the mode editor', () => {
  const text = `routing {
  l4proto(tcp, udp) -> direct # doona: outbound mode
  fallback: direct
}
dns {
 routing {
  request {
   qname(example.com) -> asis # doona: outbound mode
  }
 }
}
`;
  expect(modeRuleLines(text)).toEqual([2]);
  expect(modeRuleLines('routing { l4proto(tcp) -> direct # doona: outbound mode\n}')).toEqual([]);
});
