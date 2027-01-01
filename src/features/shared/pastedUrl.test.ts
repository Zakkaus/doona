import {expect, it} from 'vitest';
import {urlTarget} from './pastedUrl';

it.each([
  ['https://example.com/', 'example.com', '443'],
  [' http://example.com/a?b=c#d ', 'example.com', '80'],
  ['https://user:pass@example.com:8443/a', 'example.com', '8443'],
  ['http://192.0.2.1:8080/', '192.0.2.1', '8080'],
  ['https://[2001:db8::1]/', '2001:db8::1', '443'],
  ['wss://example.com:443/socket', 'example.com', '443'],
  ['ssh://example.com', 'example.com', '']
])('takes the host and port out of %j', (text, host, port) => {
  expect(urlTarget(text)).toEqual({host, port});
});

it.each(['example.com', 'example.com:8443', '2001:db8::1', 'https://', 'file:///etc/hosts', ''])('leaves %j alone', text => {
  expect(urlTarget(text)).toBeNull();
});
