import {expect, it} from 'vitest';
import {deviceLiteral, type DeviceScope} from './deviceScope';
import {readDeviceScope, writeDeviceScope} from './deviceScopeEdit';

const mac = '00:00:5e:00:53:07';
const other = '00:00:5e:00:53:20';
const file = (...rules: string[]) =>
  `global {\n  log_level: info # (\n}\n\nrouting {\n${rules.map(rule => `  ${rule}\n`).join('')}  # Work\n  domain(suffix: example.org)->direct # keep\n  fallback: proxy\n}\n`;
const all: DeviceScope = {mode: 'all', devices: []};

it.each<[string, DeviceScope, string[]]>([
  ['except, both kinds', {mode: 'except', devices: ['10.0.0.9', mac, '10.1.0.0/16', other]}, [`mac('${mac}', '${other}')`, 'sip(10.0.0.9, 10.1.0.0/16)']],
  ['except, MAC only', {mode: 'except', devices: [mac]}, [`mac('${mac}')`]],
  ['only, both kinds', {mode: 'only', devices: ['2001:db8::7', mac]}, [`!mac('${mac}') && !sip('2001:db8::7')`]],
  ['only, IP only', {mode: 'only', devices: ['10.0.0.9']}, ['!sip(10.0.0.9)']]
])('writes, reads back and removes a scope: %s', (_, scope, conditions) => {
  const text = file();
  const written = writeDeviceScope(text, scope)!;
  expect(written).toBe(file(...conditions.map(condition => `${condition} -> direct(must)`)));
  const read = readDeviceScope(written)!;
  expect({mode: read.mode, devices: [...read.devices].sort()}).toEqual({mode: scope.mode, devices: [...scope.devices].sort()});
  expect(writeDeviceScope(written, all)).toBe(text);
});

it('replaces a scope and leaves the rest of the text as it is', () => {
  const before = file(`mac(${mac}) -> direct(must) # TV`, '# Phones', 'sip(10.0.0.9/32) -> direct(must)');
  expect(writeDeviceScope(before, {mode: 'except', devices: [mac, other]})).toBe(file(`mac('${mac}', '${other}') -> direct(must) # TV`, '# Phones'));
  expect(writeDeviceScope(before, {mode: 'except', devices: [mac, '10.0.0.9']})).toBe(before);
  expect(writeDeviceScope(before, {mode: 'only', devices: [mac]})).toBe(file(`!mac('${mac}') -> direct(must)`, '# Phones'));
  const crlf = file().replaceAll('\n', '\r\n');
  expect(writeDeviceScope(crlf, {mode: 'only', devices: [mac]})).toBe(file(`!mac('${mac}') -> direct(must)`).replaceAll('\n', '\r\n'));
});

it.each([
  `mac(${mac}) && !sip(10.0.0.9) -> direct(must)`,
  `mac(${mac}) && dport(443) -> direct(must)`,
  `mac(${mac}) -> direct`,
  `mac(${mac}) -> proxy`,
  'sip(geoip: private) -> direct(must)'
])("leaves the reader's own rule alone and goes before it: %s", rule => {
  expect(readDeviceScope(file(rule))).toMatchObject(all);
  expect(writeDeviceScope(file(rule), {mode: 'only', devices: ['10.0.0.9']})).toBe(file('!sip(10.0.0.9) -> direct(must)', rule));
  expect(writeDeviceScope(file(rule), all)).toBe(file(rule));
});

it('has no place in a file without a routing rule on its own line', () => {
  for (const text of ['', 'routing {\n}\n', 'routing { fallback: direct }']) expect(writeDeviceScope(text, {mode: 'only', devices: [mac]})).toBeNull();
});

it('reads a device as a MAC address, an IP address or a CIDR range', () => {
  expect(['00-00-5E-00-53-07', ' 10.0.0.9 ', '10.0.0.9/32', '10.0.0.0/8', '2001:DB8::/32'].map(deviceLiteral)).toEqual([
    mac,
    '10.0.0.9',
    '10.0.0.9',
    '10.0.0.0/8',
    '2001:db8::/32'
  ]);
  for (const text of ['', 'tv', '10.0.0', '10.0.0.0/33', '10.0.0.0/', `${mac}/24`, '10.0.0.0/8/8']) expect(deviceLiteral(text)).toBeUndefined();
});
