import {translate, type Translator} from '../src/i18n';
import {scanConfig} from '../src/dae/text';
import {expect, loadCatalogues, mockBackend, test} from './fixtures';

const t: Translator = (key, params, pluralParam, precision) => translate('en', key, params, pluralParam, precision);
const seen = {name: '10.0.0.7', mac: '00:00:5e:00:53:07'};
test.beforeAll(loadCatalogues);
test.use({viewport: {width: 1280, height: 800}, storage: {'doona-lang': 'en'}});

test('send a seen device and one added by hand direct, in one write, and show both on reopening', async ({page}) => {
  const {api, requests} = await mockBackend(page);
  const main = async () => (await api.config()).sources.find(source => source.kind === 'main')!.content;
  const before = await main();
  await page.goto('/#/rules?view=simple');
  const launch = page.getByRole('button', {name: t('rule.scope.title'), exact: true});
  await launch.click();
  const dialog = page.getByRole('dialog', {name: t('rule.scope.title'), exact: true});
  const apply = dialog.getByRole('button', {name: t('rule.addApply'), exact: true});
  await expect(dialog.getByRole('radio', {name: t('rule.scope.all'), exact: true})).toBeChecked();
  await dialog.getByText(t('rule.scope.except'), {exact: true}).click();
  await expect(apply).toBeDisabled();
  await dialog.getByText(seen.name, {exact: true}).click();
  await expect(dialog.getByRole('checkbox', {name: seen.name, exact: true})).toHaveAccessibleDescription(seen.mac);
  const field = dialog.getByRole('textbox', {name: t('rule.scope.add'), exact: true});
  await field.fill('192.168.9.300');
  await field.press('Enter');
  await expect(dialog.getByText(t('rule.scope.addInvalid'), {exact: true})).toBeVisible();
  await field.fill('192.168.9.0/24');
  await field.press('Enter');
  await expect(dialog.getByRole('checkbox', {name: '192.168.9.0/24', exact: true})).toBeChecked();
  await apply.click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.rp-toast.positive', {hasText: t('rule.scope.applied')})).toBeVisible();
  expect(requests.filter(request => request.method() === 'PUT')).toHaveLength(1);
  const after = await main();
  const lines = `  mac('${seen.mac}') -> direct(must)\n  sip(192.168.9.0/24) -> direct(must)\n`;
  const at = scanConfig(before).blocks.find(block => block.name === 'routing')!.open + 2;
  expect(after).toBe(before.slice(0, at) + lines + before.slice(at));
  await launch.click();
  await expect(dialog.getByRole('radio', {name: t('rule.scope.except'), exact: true})).toBeChecked();
  for (const name of [seen.name, '192.168.9.0/24']) await expect(dialog.getByRole('checkbox', {name, exact: true})).toBeChecked();
  await expect(apply).toBeDisabled();
});

for (const query of ['scope=devices', 'service=add'])
  test(`${query} names the listener secret that makes the rules' file read-only`, async ({page}) => {
    const {capabilities} = await mockBackend(page, {secret: true});
    // A honk that cannot replace one section alone.
    delete capabilities.resources.config['x-honk']!.section_edit;
    await page.goto(`/#/rules?view=simple&${query}`);
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(t('config.secretNote'), {exact: true}).first()).toBeVisible();
    await expect(dialog.getByRole('button', {name: t('rule.addApply'), exact: true})).toBeDisabled();
  });

for (const [name, scopeChanged] of [
  ['another file keeps the choice', false],
  ['the scope itself shows the new one', true]
] as const)
  test(`an outside change to ${name} and writes nothing`, async ({page}) => {
    const {api, requests} = await mockBackend(page);
    await page.goto('/#/rules?view=simple&scope=devices');
    const dialog = page.getByRole('dialog', {name: t('rule.scope.title'), exact: true});
    await dialog.getByText(t('rule.scope.except'), {exact: true}).click();
    await dialog.getByText(seen.name, {exact: true}).click();
    const sources = (await api.config()).sources;
    const target = sources.find(source => (scopeChanged ? source.kind === 'main' : source.id === 'src-rules'))!;
    const at = scopeChanged ? scanConfig(target.content!).blocks.find(block => block.name === 'routing')!.open + 2 : 0;
    const added = scopeChanged ? '  sip(10.0.0.99) -> direct(must)\n' : '# changed\n';
    const edited = target.content!.slice(0, at) + added + target.content!.slice(at);
    await api.pollOperation(await api.replaceConfigSource(target.id, edited, `"${target.content_sha256}"`));
    const apply = dialog.getByRole('button', {name: t('rule.addApply'), exact: true});
    await apply.click();
    await expect(dialog.getByRole('alert').getByText(t('rule.stale'), {exact: true})).toBeVisible();
    expect(requests.filter(request => request.method() === 'PUT')).toHaveLength(0);
    const box = dialog.getByRole('checkbox', {name: seen.name, exact: true});
    if (scopeChanged) {
      await expect(dialog.getByRole('checkbox', {name: '10.0.0.99', exact: true})).toBeChecked();
      await expect(box).not.toBeChecked();
      await expect(apply).toBeDisabled();
    } else {
      await expect(box).toBeChecked();
      await apply.click();
      await expect(dialog).toHaveCount(0);
      expect(requests.filter(request => request.method() === 'PUT')).toHaveLength(1);
    }
  });
