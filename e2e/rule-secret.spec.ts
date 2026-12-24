import {ApiError} from '../src/api/error';
import {expect, mockBackend, test} from './fixtures';

const rows = (page: import('@playwright/test').Page, name: string) =>
  page.getByRole('region', {name, exact: true}).locator('.rp-table [role=rowgroup]:last-child [role=row][data-key]');

test('rules in a main file that holds the listener secret are written one section at a time', async ({page}) => {
  const {requests} = await mockBackend(page, {secret: true});
  const writes = () => requests.filter(request => request.method() === 'PUT');
  // The last write went to the section's own path and carried that section alone.
  const expectWrite = (count: number, section: 'routing' | 'dns', text: string | RegExp) => {
    expect(writes()).toHaveLength(count);
    const last = writes()[count - 1];
    expect(new URL(last.url()).pathname).toBe(`/api/v1/x-honk/config/sources/src-main/sections/${section}`);
    const {content} = last.postDataJSON();
    expect(content).toMatch(new RegExp(`^${section} \\{\\n[^]*\\n\\}$`));
    expect(content).not.toMatch(/^\w+ \{[^]*^\w+ \{/m);
    expect(content).toMatch(text);
    return content as string;
  };

  await page.goto('/#/rules?tab=list&view=advanced&add=domainSuffix:one.example');
  const list = page.getByRole('tabpanel', {name: 'Routing rules'}).locator('.rp-table [role=rowgroup]:last-child [role=row][data-key]');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', {name: /Outbound$/}).click();
  await page.getByRole('option', {name: 'block', exact: true}).click();
  await dialog.getByRole('button', {name: 'Add rule', exact: true}).click();
  const added = list.filter({hasText: 'one.example'});
  await expect(added).toHaveCount(1);
  expectWrite(1, 'routing', /domain\(suffix: one\.example\) -> block/);

  await expect(dialog).toBeHidden();
  await added.getByRole('button', {name: 'Edit rule', exact: true}).click();
  await dialog.getByRole('textbox', {name: 'Values'}).fill('two.example');
  await dialog.getByRole('button', {name: 'Save', exact: true}).click();
  const edited = list.filter({hasText: 'two.example'});
  await expect(edited).toHaveCount(1);
  expectWrite(2, 'routing', /domain\(suffix: two\.example\) -> block/);

  await expect(dialog).toBeHidden();
  await edited.getByRole('button', {name: 'Remove rule', exact: true}).click();
  await page.getByRole('alertdialog').getByRole('button', {name: 'Remove rule', exact: true}).click();
  await expect(edited).toHaveCount(0);
  expect(expectWrite(3, 'routing', /fallback: proxy/)).not.toContain('two.example');

  await page.goto('/#/rules?tab=dns');
  await page.getByRole('region', {name: 'Request rules', exact: true}).getByRole('button', {name: 'Add rule', exact: true}).click();
  await dialog.getByRole('button', {name: /Match by$/}).click();
  await page.getByRole('option', {name: 'Query type', exact: true}).click();
  await dialog.getByRole('textbox', {name: 'Values'}).fill('AAAA');
  await dialog.getByRole('button', {name: /Action$/}).click();
  await page.getByRole('option', {name: /^reject/}).click();
  await dialog.getByRole('button', {name: 'Add rule', exact: true}).click();
  await expect(rows(page, 'Request rules').filter({hasText: 'qtype(AAAA)'})).toHaveCount(1);
  expectWrite(4, 'dns', /qtype\(AAAA\) -> reject/);
});

test('service rules for both sections of such a file are applied with one write each', async ({page}) => {
  const {api, requests} = await mockBackend(page, {secret: true});
  const main = async () => (await api.config()).sources.find(source => source.id === 'src-main')!;
  // The mock's routing already names Telegram, which the dialog would then skip.
  const {content_sha256} = await main();
  const routing = 'routing {\n  domain(suffix: example.org) -> direct\n  fallback: proxy\n}';
  await api.pollOperation(await api.replaceConfigSection('src-main', 'routing', routing, `"${content_sha256}"`));

  await page.goto('/#/rules?view=simple');
  await page.getByRole('button', {name: 'Add service rules', exact: true}).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Telegram', {exact: true}).click();
  await dialog.getByRole('button', {name: /Outbound$/}).click();
  await page.getByRole('option', {name: 'proxy', exact: true}).click();
  await dialog.getByRole('button', {name: 'Apply', exact: true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.rp-toast.positive', {hasText: '3 rules are in effect'})).toBeVisible();

  const lines = ['domain(geosite:telegram) -> proxy', 'dip(geoip:telegram) -> proxy'];
  const dnsLine = 'qname(geosite: telegram) && qtype(https, svcb) -> reject';
  const writes = requests.filter(request => request.method() === 'PUT');
  expect(writes).toHaveLength(2);
  const sent = new Map(writes.map(request => [new URL(request.url()).pathname, request.postDataJSON().content as string]));
  const path = '/api/v1/x-honk/config/sources/src-main/sections/';
  expect(sent.get(`${path}routing`)).toContain(lines.map(line => `  ${line}\n`).join('') + '  fallback: proxy');
  expect(sent.get(`${path}dns`)).toContain(`${dnsLine}\n      fallback: cloudflare`);
  // The second write starts from the text the first one left.
  const after = (await main()).content;
  for (const line of [...lines, dnsLine]) expect(after).toContain(line);
});

test('service rules left by a refused second section are held', async ({page}) => {
  const {api, requests, handlers} = await mockBackend(page, {secret: true});
  const {content_sha256} = (await api.config()).sources.find(source => source.id === 'src-main')!;
  await api.pollOperation(await api.replaceConfigSection('src-main', 'routing', 'routing {\n  fallback: proxy\n}', `"${content_sha256}"`));
  handlers['PUT x-honk/config/sources/src-main/sections/dns'] = async () => {
    throw new ApiError(403, 'permission_denied', 'The stored section holds a masked value', null, {reason: 'listener_secret_in_content'});
  };
  await page.goto('/#/rules?view=simple&service=add');
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Telegram', {exact: true}).click();
  await dialog.getByRole('button', {name: 'Apply', exact: true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.rp-toast.negative')).toContainText('still held');
  const paths = requests.filter(request => request.method() === 'PUT').map(request => new URL(request.url()).pathname.split('/').at(-1));
  expect(paths).toEqual(['routing', 'dns']);
  await expect(page.getByRole('button', {name: 'Apply 1 rule', exact: true})).toBeVisible();
});
