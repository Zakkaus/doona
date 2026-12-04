import {expect, it} from 'vitest';
import {createMockApi} from '../../../mock';
import {connectionRanking, deviceNames} from '../shared/ranking';

it('groups both transports by source IP or domain, falling back to the destination', async () => {
  const snapshot = await createMockApi().connections();
  const row = snapshot.tcp[0];
  snapshot.tcp = [
    {...row, src: '[2001:db8::1]:80', domain: 'a.example', download_bytes: '100'},
    {...row, src: '10.0.0.1:80', domain: '', dst: '192.0.2.1:443', download_bytes: '50'}
  ];
  snapshot.udp = [{...row, src: '[2001:db8::1]:53', domain: 'a.example', download_bytes: '50'}];
  expect(connectionRanking(snapshot, 'dev')).toEqual([
    {name: '2001:db8::1', label: '2001:db8::1', mac: false, download: 150n, percent: 75},
    {name: '10.0.0.1', label: '10.0.0.1', mac: false, download: 50n, percent: 25}
  ]);
  expect(connectionRanking(snapshot, 'host')).toEqual([
    {name: 'a.example', label: 'a.example', mac: false, download: 150n, percent: 75},
    {name: '192.0.2.1:443', label: '192.0.2.1:443', mac: false, download: 50n, percent: 25}
  ]);
});

it('uses all groups for percentages before taking the top five and keeps exact large counters', async () => {
  const snapshot = await createMockApi().connections();
  const row = snapshot.tcp[0];
  snapshot.tcp = Array.from({length: 6}, (_, i) => ({...row, domain: String(i), download_bytes: '18446744073709551615'}));
  snapshot.udp = [{...row, domain: '', dst: '', download_bytes: null}];
  expect(connectionRanking(snapshot, 'host')).toEqual(
    Array.from({length: 5}, (_, i) => ({name: String(i), label: String(i), mac: false, download: 18446744073709551615n, percent: 16.67}))
  );
});

it('sorts unknown aggregates last and leaves every share unknown when any group is unknown', async () => {
  const snapshot = await createMockApi().connections();
  const row = snapshot.tcp[0];
  snapshot.tcp = [
    {...row, domain: 'unknown', download_bytes: '100'},
    {...row, domain: 'known', download_bytes: '20'}
  ];
  snapshot.udp = [{...row, domain: 'unknown', download_bytes: null}];
  expect(connectionRanking(snapshot, 'host')).toEqual([
    {name: 'known', label: 'known', mac: false, download: 20n, percent: null},
    {name: 'unknown', label: 'unknown', mac: false, download: null, percent: null}
  ]);
  snapshot.tcp = [{...row, domain: 'zero', download_bytes: '0'}];
  snapshot.udp = [];
  expect(connectionRanking(snapshot, 'host')).toEqual([{name: 'zero', label: 'zero', mac: false, download: 0n, percent: 0}]);
  expect(connectionRanking(undefined, 'dev')).toEqual([]);
});

it('labels an unnamed device known by its MAC address with its latest IPv4 address, else its first address', () => {
  const at = (src: string, src_mac: string, started_at: string) => ({src, src_mac, started_at});
  const rows = [
    at('[2001:db8::7]:80', '00:00:5e:00:53:07', '2026-01-01T00:00:03Z'),
    at('10.0.0.7:80', '00:00:5e:00:53:07', '2026-01-01T00:00:02Z'),
    at('10.0.0.8:80', '00:00:5e:00:53:07', '2026-01-01T00:00:01Z'),
    at('[2001:db8::9]:80', '00:00:5e:00:53:09', '2026-01-01T00:00:01Z'),
    at('[2001:db8::10]:80', '00:00:5e:00:53:09', '2026-01-01T00:00:02Z'),
    at('10.0.0.11:80', '00:00:5e:00:53:11', '2026-01-01T00:00:01Z')
  ];
  expect(deviceNames(rows, {'00:00:5e:00:53:11': 'Printer'})).toEqual({
    '00:00:5e:00:53:07': '10.0.0.7',
    '00:00:5e:00:53:09': '2001:db8::9',
    '00:00:5e:00:53:11': 'Printer'
  });
});
