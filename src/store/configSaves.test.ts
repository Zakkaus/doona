import {beforeEach, expect, it, vi} from 'vitest';
import type {Api} from '../api/api';
import {ApiError} from '../api/error';
import {configOf} from '../api/engines';
import {createMockApi} from '../../mock';
import {version} from '../../mock/fixtures';
import {followSave, saveMove} from './configSaves';

const extension = configOf(version)!;
let api: Api;
const list = () => api.configRevisions(extension);
const names = async () => (await list()).revisions.map(row => row.name);
const write = async (text: string) => {
  const main = (await api.config()).sources.find(source => source.kind === 'main')!;
  await api.pollOperation(await api.replaceConfigSource(main.id, main.content + text, `"${main.content_sha256}"`));
};
const activate = async (revision: number) => api.pollOperation(await api.activateConfigRevision(extension, revision));
beforeEach(async () => {
  api = createMockApi();
  await list();
  await api.renameConfigRevision(extension, 1, 'Home');
});

it('carries the name over several writes and a switch, the same for two tabs at once', async () => {
  await write('# a\n');
  await write('# b\n');
  const seen = await list();
  await Promise.all([followSave(api, extension, seen), followSave(api, extension, seen)]);
  expect(await names()).toEqual(['Home', null, null]);
  expect(await followSave(api, extension, await list())).toBe(false);
  await write('# c\n');
  await activate(3);
  expect(saveMove(await list())).toEqual({from: 3, name: 'Home'});
});

it('gives a plain backup that was switched to, and its edits, no name', async () => {
  await write('# a\n');
  await write('# b\n');
  await followSave(api, extension, await list());
  await activate(2);
  await write('# c\n');
  expect(saveMove(await list(), true)).toBeNull();
});

it('gives an import and its edits no name', async () => {
  await api.pollOperation(await api.importConfig(extension, true));
  expect(saveMove(await list(), true)).toBeNull();
  await write('# a\n');
  expect(saveMove(await list(), true)).toBeNull();
  expect(await names()).toEqual([null, null, 'Home']);
});

it('settles a name left on both revisions the next time', async () => {
  await write('# a\n');
  const rename = api.renameConfigRevision.bind(api);
  vi.spyOn(api, 'renameConfigRevision')
    .mockImplementationOnce(rename)
    .mockRejectedValueOnce(new ApiError(503, 'service_unavailable', 'Unavailable'));
  await expect(followSave(api, extension, await list())).rejects.toThrow();
  expect(await names()).toEqual(['Home', 'Home']);
  await followSave(api, extension, await list());
  expect(await names()).toEqual(['Home', null]);
});

it('leaves an unchanged copy unnamed until it is switched away from', async () => {
  await write('');
  expect(saveMove(await list())).toBeNull();
  expect(saveMove(await list(), true)).toEqual({from: 1, name: 'Home'});
});
