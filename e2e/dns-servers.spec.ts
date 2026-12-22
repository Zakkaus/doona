import {expect, mockBackend, test} from './fixtures';

test('a DNS server is added to the configuration and removed, unless a rule names it', async ({page}) => {
  const {api} = await mockBackend(page);
  const content = async () => (await api.config()).sources.find(source => source.id === 'src-main')!.content;
  const before = await content();
  await page.goto('/#/dns?tab=servers');
  const rows = page.locator('.rp-table [role=rowgroup]:last-child [role=row][data-key]');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('tls://1.1.1.1:853');

  await page.getByRole('button', {name: 'Add server', exact: true}).click();
  const dialog = page.getByRole('dialog');
  const add = dialog.getByRole('button', {name: 'Add server', exact: true});
  await dialog.getByRole('textbox', {name: 'Name'}).fill('Cloudflare');
  await dialog.getByRole('textbox', {name: 'Address'}).fill('quic://dns.example:853');
  await expect(add).toBeDisabled();
  await dialog.getByRole('textbox', {name: 'Name'}).fill('example');
  await add.click();
  await expect(page.locator('.rp-toast.positive', {hasText: 'DNS servers saved'})).toBeVisible();
  await expect(rows).toHaveCount(3);
  await expect(rows.last()).toContainText('quic://dns.example:853');
  expect(await content()).toContain("\n    example: 'quic://dns.example:853'\n");

  // A server the rules name stays: the dialog lists the lines and has nothing to confirm.
  const confirm = page.getByRole('alertdialog', {name: /^Remove server/});
  await rows.first().getByRole('button', {name: 'Remove server', exact: true}).click();
  await expect(confirm.getByRole('alert')).toContainText('still used here');
  await expect(confirm).toContainText('fallback: cloudflare');
  await expect(confirm.getByRole('button', {name: 'Remove server', exact: true})).toHaveCount(0);
  await page.keyboard.press('Escape');

  await rows.last().getByRole('button', {name: 'Remove server', exact: true}).click();
  await confirm.getByRole('button', {name: 'Remove server', exact: true}).click();
  await expect(rows).toHaveCount(2);
  expect(await content()).toBe(before);
});
