import {expect, it, vi} from 'vitest';
import {capabilities} from '../../../mock/fixtures/capabilities';
import {createMockApi} from '../src/demo/createMockApi';
import {readMain} from '../src/api';
import {validateContent} from '../src/config';

it('sends only the main file when the whole configuration is over the request limit', async () => {
  const api = await createMockApi({isolated: true});
  const main = await readMain(api);
  const config = await api.config();
  const include = {...main, id: 'large', kind: 'include' as const, path: '/etc/honk/large.dae', content: `# ${'x'.repeat(70_000)}`};
  api.config = async () => ({...config, sources: [main, include]});
  const validate = vi.spyOn(api, 'validateConfig');
  await validateContent({api, capabilities, address: 'test'}, main, `${main.content}\n# edited`);
  expect(validate.mock.calls[0][0].sources.map(source => source.id)).toEqual([main.id]);
});
