import {renderToStaticMarkup} from 'react-dom/server';
import {expect, it} from 'vitest';
import {capabilities as demo, version} from '../../../mock/fixtures';
import type {Capabilities, RecorderState} from '../../api/model';
import {translate, type Translator} from '../../i18n';
import {docsHref} from './docs';
import type {Resource} from './limitCauses';
import {MissingLine} from './MissingData';
import {missingData} from './missing';

const t: Translator = (key, params) => translate('en', key, params);
const other = {engine: {...version.engine, name: 'other'}};
function look(
  id: Resource,
  change: (resources: Capabilities['resources']) => void,
  recorder?: RecorderState,
  backend: {engine: typeof version.engine} = version
) {
  const capabilities = structuredClone(demo);
  capabilities.resources.flows.recording = 'on';
  change(capabilities.resources);
  return missingData(id, {capabilities, version: backend, recording: recorder && {[id]: recorder}}, t, 'en');
}
const settings = {href: '#/settings?card=runtime', text: 'Recording settings'};

it('names the setting of a recorder the configuration turns off', () => {
  const missing = look('dns_log', resources => (resources.dns_log.available = false))!;
  expect(missing).toMatchObject({
    text: 'DNS log: turned off in the configuration',
    help: {label: 'How to turn on', links: [{href: docsHref('en', 'req-dns-log')}]}
  });
  expect(missing.help!.snippet).toContain('record_dns_log: true');
  const html = renderToStaticMarkup(<MissingLine missing={missing} />);
  expect(html).toContain('DNS log: turned off in the configuration');
  expect(html.match(/<button/g)).toHaveLength(1);
});

it('links Settings for a recorder set to Off there, with or without a reason from the engine', () => {
  const off = {allowed: true, mode: 'off', active: false} as const;
  const expected = {cause: 'mode-off', text: 'DNS log: turned off in Settings', link: settings} as const;
  expect(look('dns_log', () => {}, off)).toEqual(expected);
  expect(look('dns_log', () => {}, off, other)).toEqual(expected);
  expect(renderToStaticMarkup(<MissingLine inline missing={expected} />)).toContain('href="#/settings?card=runtime"');
});

it('explains flows recorded on demand', () => {
  expect(look('flows', resources => (resources.flows.recording = 'auto'))).toMatchObject({
    text: 'Flow records: recorded only while viewed',
    help: {label: 'How to turn on', text: t('ov.lim.flowsIdle'), links: [settings, {href: docsHref('en', 'req-flows')}]}
  });
});

it('says a feature is not in this version and links the version requirements', () => {
  expect(look('events', resources => (resources.events.available = false))).toEqual({
    cause: 'build-lacks',
    text: 'Events: not in this version',
    link: {href: docsHref('en', 'honk-version'), text: t('ov.lim.docsVersion'), external: true}
  });
});

it('says a service or the configuration is not up right now', () => {
  expect(look('probes', resources => (resources.probes.available = false))?.text).toMatch(/^Latency probes: .* is starting or stopping\.$/);
  expect(look('config', resources => (resources.config.available = false))).toMatchObject({
    text: 'The configuration cannot be read',
    help: {label: 'Possible causes', text: t('ov.lim.configMissing')}
  });
});

it('gives nothing for a feature that is on, or without a reason', () => {
  expect(look('dns_log', () => {}, {allowed: true, mode: 'auto', active: false})).toBeUndefined();
  expect(look('connections', () => {})).toBeUndefined();
  expect(look('dns_log', resources => (resources.dns_log.available = false), undefined, other)).toBeUndefined();
});
