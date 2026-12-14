import {translate, type Translator} from '../src/i18n';
import type {Page} from '@playwright/test';
import {allGroupNames} from '../src/dae/sources';
import {writeTemplate} from '../src/dae/setup';
import {scanConfig} from '../src/dae/text';
import legacy from '../src/dae/templates.legacy.json' with {type: 'json'};
import {box, expect, expectLoadFailures, test, mockBackend, loadCatalogues} from './fixtures';
import {chooseOption} from './widget-helpers';

const templateShots = (globalThis as {process?: {env: Record<string, string | undefined>}}).process?.env.DOONA_TEMPLATE_SHOTS;
const t: Translator = (key, params) => translate('en', key, params);
test.beforeAll(loadCatalogues);

test.use({viewport: {width: 1440, height: 1000}});

// The demo backend served over HTTP, so a spec can change its files as another client would.
async function backend(page: Page, lang = 'en') {
  const {api, capabilities} = await mockBackend(page);
  await page.addInitScript(l => localStorage.setItem('doona-lang', l), lang);
  const main = async () => (await api.config()).sources.find(source => source.kind === 'main')!;
  // Writes the main file as another client would and waits for the reload to take it in.
  const write = async (change: (text: string) => string) => {
    const source = await main();
    const next = change(source.content!);
    await api.replaceConfigSource(source.id, next, `"${source.content_sha256}"`);
    await expect.poll(async () => (await main()).content).toBe(next);
  };
  return {api, capabilities, main, write};
}
const oneFile = (text: string) => {
  const block = scanConfig(text).blocks.find(block => block.name === 'routing')!;
  return text.slice(0, block.from) + 'routing {\n  domain(geosite:telegram) -> proxy\n  fallback: proxy\n}' + text.slice(block.to);
};
const noDns = (text: string) => {
  const block = scanConfig(text).blocks.find(item => item.name === 'dns')!;
  return text.slice(0, block.from) + text.slice(block.to);
};
const modes = (page: Page) => page.getByRole('radiogroup', {name: 'Routing mode'});
// The input is visually hidden inside its label, as in S2, so a person presses the label.
const choose = async (page: Page, name: string) => {
  await modes(page).getByText(name, {exact: true}).click();
  await expect(modes(page).getByRole('radio', {name})).toBeChecked();
};
const applyButton = (page: Page) => page.getByRole('region', {name: 'Routing mode'}).getByRole('button', {name: 'Apply', exact: true});
const optionImpacts = (page: Page) =>
  page
    .getByRole('dialog')
    .locator('p')
    .filter({
      hasText: /^(?:Ad blocking is (?:on|off)\.|QUIC blocking is (?:on|off)\.|NetworkManager traffic (?:stays direct|follows the routing rules)\.)$/
    });

test('the demo detects the regions template and its default options without applying it', async ({page}) => {
  await backend(page);
  await page.goto('/#/rules');
  await expect(modes(page).getByRole('radio', {name: 'Groups by service and region', exact: true})).toBeChecked();
  await expect(page.getByRole('switch', {name: 'Block ads', exact: true})).not.toBeChecked();
  await expect(page.getByRole('switch', {name: 'Block QUIC', exact: true})).toBeChecked();
  await expect(page.getByRole('switch', {name: 'Keep NetworkManager direct', exact: true})).toBeChecked();
  await expect(applyButton(page)).toBeDisabled();
});

test('routing templates apply without the rules API and retain the distribution view', async ({page}) => {
  const {api, capabilities, requests} = await mockBackend(page);
  capabilities.resources.rules.available = false;
  await page.goto('/#/rules');
  await choose(page, 'Bypass mainland China');
  await applyButton(page).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', {name: 'Apply', exact: true}).click();
  await expect(dialog).toHaveCount(0);
  const main = (await api.config()).sources.find(source => source.kind === 'main')!;
  expect(main.content).toContain('domain(geosite:cn) -> direct');
  await expect(modes(page).getByRole('radio', {name: 'Bypass mainland China', exact: true})).toBeChecked();
  await page.getByRole('radiogroup', {name: 'Rules view'}).getByRole('radio', {name: 'Advanced', exact: true}).click();
  await expect(page.locator('.rp-table')).toBeVisible();
  expect(requests.filter(request => new URL(request.url()).pathname.endsWith('/rules'))).toEqual([]);
});

const refusal = [
  {source_id: 'src-main', line: 42, column: 7, span: null, level: 'error', code: 'honk-dns-routing', message: 'unknown upstream "alidns"'},
  {source_id: 'src-rules', line: 3, column: 1, span: null, level: 'error', code: 'honk-rule', message: 'unknown group "proxy2"'},
  {
    source_id: 'src-rules',
    line: null,
    column: null,
    span: null,
    level: 'error',
    code: 'unknown-dns-upstream',
    message: 'DNS routing references an undeclared upstream'
  },
  {source_id: 'src-main', line: 3, column: 1, span: null, level: 'warning', code: 'legacy-config-warning', message: 'setting was removed'}
];
for (const side of ['check', 'write'] as const)
  test(`a template refused by the ${side} stays in its dialog with each error and its place, and writes nothing`, async ({page}) => {
    const {main, write} = await backend(page);
    await write(text => noDns(oneFile(text)));
    const before = (await main()).content;
    if (side === 'check')
      await page.route('**/api/v1/config/validate', route =>
        route.fulfill({json: {valid: false, diagnostics: refusal, generation_id: 'g', validated_at: new Date().toISOString()}})
      );
    else
      await page.route('**/api/v1/config/sources/*', route =>
        route.request().method() === 'PUT'
          ? route.fulfill({
              status: 422,
              json: {error: {code: 'unsupported_value', message: 'Invalid configuration', details: {diagnostics: refusal}}, request_id: 'r'}
            })
          : route.fallback()
      );
    // The refused write is the answer the case is about, not a browser error.
    if (side === 'write') expectLoadFailures(page, /\/api\/v1\/config\/sources\//);
    await page.goto('/#/rules?tab=list&view=simple');
    await choose(page, 'Bypass mainland China');
    await applyButton(page).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('checkbox', {name: 'Also add DNS routing'})).toBeChecked();
    await dialog.getByRole('button', {name: 'Apply', exact: true}).click();
    const alert = dialog.getByRole('alert');
    await expect(alert).toContainText('Validation found 3 errors');
    await expect(alert).toContainText('Line 42: ');
    await expect(alert).toContainText('unknown upstream "alidns"');
    await expect(alert).toContainText('rules.dae line 3: ');
    await expect(alert).toContainText('rules.dae: ');
    await expect(alert).toContainText('DNS routing references an undeclared upstream');
    await expect(alert).not.toContainText('setting was removed');
    await expect(alert).toBeFocused();
    await expect(page.locator('.rp-toast')).toHaveCount(0);
    expect((await main()).content).toBe(before);
    // The errors describe the write that was refused: another choice, or closing the dialog, clears them.
    await dialog.getByText('Also add DNS routing', {exact: true}).click();
    await expect(alert).toHaveCount(0);
    await dialog.getByRole('button', {name: 'Apply', exact: true}).click();
    await expect(alert).toBeVisible();
    await dialog.getByRole('button', {name: 'Cancel', exact: true}).click();
    await expect(dialog).toHaveCount(0);
    await applyButton(page).click();
    await expect(dialog.getByRole('button', {name: 'Apply', exact: true})).toBeVisible();
    await expect(alert).toHaveCount(0);
  });

// honk's answer when the rules need a geodata file the device lacks: one diagnostic that names neither the file nor the setting.
const offlineMessage = 'required offline configuration dependency is unavailable';
const offlineRefusal = [
  {source_id: 'src-main', line: null, column: null, span: null, level: 'error', code: 'missing-offline-dependency', message: offlineMessage}
];
type Loaded = Partial<Record<'geosite' | 'geoip', 'empty' | 'ok'>>;
// honk lists and updates only the geodata files it has loaded, and cannot update with none loaded; an empty file stays
// listed with size 0 until an update replaces it. Every validation is refused for the missing file, and each POST to
// geodata/update waits for `release` when one is held.
async function offline(page: Page, loaded: Loaded, {hold = false} = {}) {
  const {api, capabilities} = await backend(page);
  const kinds = Object.keys(loaded) as (keyof Loaded)[];
  Object.assign(capabilities.resources.geodata, {assets: kinds, can_update: kinds.length > 0});
  const updates: string[] = [];
  await page.route('**/api/v1/config/validate', route =>
    route.fulfill({json: {valid: false, diagnostics: offlineRefusal, generation_id: 'g', validated_at: new Date().toISOString()}})
  );
  await page.route('**/api/v1/geodata', async route => {
    const read = await api.geodata();
    const assets = read.assets
      .filter(asset => asset.kind in loaded)
      .map(asset => (loaded[asset.kind as keyof Loaded] === 'empty' && !updates.length ? {...asset, size_bytes: '0'} : asset));
    await route.fulfill({json: {...read, assets}});
  });
  let release = () => {};
  const held = new Promise<void>(resolve => (release = resolve));
  await page.route('**/api/v1/geodata/update', async route => {
    updates.push(route.request().url());
    if (hold) await held;
    await route.fallback();
  });
  const dialog = page.getByRole('dialog');
  const refuse = async () => {
    await choose(page, 'Bypass mainland China');
    await applyButton(page).click();
    await dialog.getByRole('button', {name: 'Apply', exact: true}).click();
    await expect(dialog.getByRole('alert')).toContainText('A file the configuration needs was not found.');
  };
  return {dialog, alert: dialog.getByRole('alert'), updates, release, refuse};
}
const download = (page: Page) => page.getByRole('dialog').getByRole('alert').getByRole('button', {name: 'Download geodata', exact: true});
const updated = (page: Page) => page.locator('.rp-toast.positive', {hasText: 'Geodata updated and reloaded'});

for (const [loaded, files] of [
  [{geoip: 'ok'}, 'geosite.dat'],
  [{}, 'geosite.dat, geoip.dat']
] as const)
  test(`a template needing geodata honk never loaded (${files}) names it and links to the install docs, without a download`, async ({page}) => {
    const {alert, updates, refuse} = await offline(page, loaded);
    await page.goto('/#/rules?tab=list&view=simple');
    await refuse();
    await expect(alert).toContainText(`Missing or unusable: ${files}.`);
    const docs = alert.getByRole('link', {name: 'How to install geodata'});
    await expect(docs).toHaveAttribute('href', /\/doona\/troubleshooting#offline-dependency$/);
    await expect(download(page)).toHaveCount(0);
    // The backend's words stay under Details for a bug report.
    const backendWords = alert.getByText(offlineMessage, {exact: true});
    await expect(backendWords).toBeHidden();
    await alert.getByRole('button', {name: 'Details', exact: true}).click();
    await expect(backendWords).toBeVisible();
    expect(updates).toHaveLength(0);
  });

test('a loaded geodata file left empty is repaired in place, and Apply is offered again', async ({page}) => {
  const {dialog, alert, updates, refuse} = await offline(page, {geosite: 'empty', geoip: 'ok'});
  await page.goto('/#/rules?tab=list&view=simple');
  await refuse();
  await expect(alert).toContainText('Missing or unusable: geosite.dat.');
  await expect(alert.getByRole('link')).toHaveCount(0);
  await download(page).click();
  await expect(updated(page)).toBeVisible();
  expect(updates).toHaveLength(1);
  // The errors described the write before the download, so the dialog offers Apply again without them.
  await expect(alert).toHaveCount(0);
  await expect(dialog.getByRole('button', {name: 'Apply', exact: true})).toBeEnabled();
});

test('a download finishing after the dialog was closed and opened again leaves the new refusal', async ({page}) => {
  const {dialog, alert, release, refuse} = await offline(page, {geosite: 'empty', geoip: 'ok'}, {hold: true});
  await page.goto('/#/rules?tab=list&view=simple');
  await refuse();
  await download(page).click();
  await expect(download(page)).toHaveAttribute('data-pending');
  await dialog.getByRole('button', {name: 'Cancel', exact: true}).click();
  await expect(dialog).toHaveCount(0);
  await applyButton(page).click();
  await dialog.getByRole('button', {name: 'Apply', exact: true}).click();
  await expect(alert).toBeVisible();
  release();
  await expect(updated(page)).toBeVisible();
  await expect(alert).toBeVisible();
});

test('a geodata update started in Settings shows the repair busy, and its result toasts once', async ({page}) => {
  const {release, refuse, updates} = await offline(page, {geosite: 'empty', geoip: 'ok'}, {hold: true});
  await page.goto('/#/settings');
  await page.getByRole('region', {name: 'Geodata', exact: true}).getByRole('button', {name: 'Update now', exact: true}).click();
  await expect.poll(() => updates.length).toBe(1);
  await page.evaluate(() => (location.hash = '#/rules?tab=list&view=simple'));
  await refuse();
  await expect(download(page)).toHaveAttribute('data-pending');
  release();
  await expect(updated(page)).toHaveCount(1);
  await expect(download(page)).not.toHaveAttribute('data-pending');
  expect(updates).toHaveLength(1);
});

test('ads are off by default and switching them alone can be applied in both directions', async ({page}) => {
  const {main, write} = await backend(page);
  await write(oneFile);
  await page.goto('/#/rules?tab=list&view=simple');
  const ads = page.getByRole('switch', {name: 'Block ads', exact: true});
  await expect(ads).not.toBeChecked();
  await choose(page, 'Bypass mainland China');
  await applyButton(page).click();
  const dialog = page.getByRole('dialog');
  await expect(optionImpacts(page)).toHaveCount(0);
  await dialog.getByRole('button', {name: 'Apply', exact: true}).click();
  await expect(dialog).toHaveCount(0);
  expect((await main()).content).not.toContain('domain(geosite:category-ads-all) -> block');
  await expect(applyButton(page)).toBeDisabled();
  for (const enabled of [true, false]) {
    await ads.focus();
    await ads.press('Space');
    await expect(ads).toBeChecked({checked: enabled});
    await expect(applyButton(page)).toBeEnabled();
    await applyButton(page).click();
    await expect(dialog).toContainText(enabled ? 'Ad blocking is on.' : 'Ad blocking is off.');
    await dialog.getByRole('button', {name: 'Apply', exact: true}).click();
    await expect(dialog).toHaveCount(0);
    expect((await main()).content!.includes('domain(geosite:category-ads-all) -> block')).toBe(enabled);
    await expect(applyButton(page)).toBeDisabled();
    await page.reload();
    await expect(ads).toBeChecked({checked: enabled});
    await expect(modes(page).getByRole('radio', {name: 'Bypass mainland China', exact: true})).toBeChecked();
  }
});

for (const option of [
  {name: 'Block ads', initial: false, line: 'domain(geosite:category-ads-all) -> block', on: 'Ad blocking is on.', off: 'Ad blocking is off.'},
  {name: 'Block QUIC', initial: true, line: 'l4proto(udp) && dport(443) -> block', on: 'QUIC blocking is on.', off: 'QUIC blocking is off.'},
  {
    name: 'Keep NetworkManager direct',
    initial: true,
    line: 'pname(NetworkManager) -> direct',
    on: 'NetworkManager traffic stays direct.',
    off: 'NetworkManager traffic follows the routing rules.'
  }
])
  test(`${option.name} alone changes Global proxy routing and is restored after applying`, async ({page}) => {
    const {main, write} = await backend(page);
    await write(text => writeTemplate(oneFile(text), 'global', [], {t}));
    await page.goto('/#/rules?tab=list&view=simple');
    const control = page.getByRole('switch', {name: option.name, exact: true});
    await expect(control).toBeChecked({checked: option.initial});
    await expect(applyButton(page)).toBeDisabled();
    for (const enabled of [!option.initial, option.initial]) {
      await control.focus();
      await control.press('Space');
      await expect(applyButton(page)).toBeEnabled();
      await applyButton(page).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toContainText(enabled ? option.on : option.off);
      await dialog.getByRole('button', {name: 'Apply', exact: true}).click();
      await expect(dialog).toHaveCount(0);
      expect((await main()).content!.includes(option.line)).toBe(enabled);
      await expect(applyButton(page)).toBeDisabled();
      await page.reload();
      await expect(control).toBeChecked({checked: enabled});
      await expect(modes(page).getByRole('radio', {name: 'Global proxy', exact: true})).toBeChecked();
    }
  });

test('all changed options appear in the apply impact and restore together', async ({page}) => {
  const {write} = await backend(page);
  await write(text => writeTemplate(oneFile(text), 'bypass', [], {t}));
  await page.goto('/#/rules?tab=list&view=simple');
  for (const name of ['Block ads', 'Block QUIC', 'Keep NetworkManager direct']) {
    const control = page.getByRole('switch', {name, exact: true});
    await control.focus();
    await control.press('Space');
  }
  await choose(page, 'Global proxy');
  await applyButton(page).click();
  const dialog = page.getByRole('dialog');
  for (const text of ['Ad blocking is on.', 'QUIC blocking is off.', 'NetworkManager traffic follows the routing rules.'])
    await expect(dialog).toContainText(text);
  await expect(optionImpacts(page)).toHaveCount(3);
  await dialog.getByRole('button', {name: 'Apply', exact: true}).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('switch', {name: 'Block ads', exact: true})).toBeChecked();
  for (const name of ['Block QUIC', 'Keep NetworkManager direct']) await expect(page.getByRole('switch', {name, exact: true})).not.toBeChecked();
  await expect(applyButton(page)).toBeDisabled();
});

test('changing templates lists only options changed from the detected routing', async ({page}) => {
  const {write} = await backend(page);
  await write(() => 'group { proxy {} }\n' + legacy.global);
  await page.goto('/#/rules?tab=list&view=simple');
  await choose(page, 'Bypass mainland China');
  await applyButton(page).click();
  const dialog = page.getByRole('dialog');
  await expect(optionImpacts(page)).toHaveCount(0);
  await dialog.getByRole('button', {name: 'Cancel', exact: true}).click();
  const ads = page.getByRole('switch', {name: 'Block ads', exact: true});
  await ads.focus();
  await ads.press('Space');
  await applyButton(page).click();
  await expect(optionImpacts(page)).toHaveText(['Ad blocking is on.']);
});

for (const variant of [
  {lang: 'en', scheme: 'light', width: 1280, height: 1000, more: 'More templates'},
  {lang: 'zh-TW', scheme: 'dark', width: 1280, height: 1000, more: '更多範本'},
  {lang: 'zh-CN', scheme: 'light', width: 390, height: 844, more: '更多模板'},
  {lang: 'en', scheme: 'light', width: 390, height: 844, more: 'More templates'},
  {lang: 'zh-TW', scheme: 'dark', width: 390, height: 844, more: '更多範本'}
] as const)
  test(`template switches share their size and left edge and help follows the first line in ${variant.lang} at ${variant.width}`, async ({page}) => {
    await page.setViewportSize({width: variant.width, height: variant.height});
    await backend(page, variant.lang);
    await page.addInitScript(scheme => localStorage.setItem('doona-scheme', scheme), variant.scheme);
    await page.goto('/#/rules?tab=list&view=simple');
    const more = page.getByRole('button', {name: variant.more, exact: true});
    if ((await more.getAttribute('aria-expanded')) !== 'true') await more.click();
    const switches = page.locator('.rp-switch');
    await expect(switches).toHaveCount(3);
    const tracks = switches.locator('.track');
    const boxes = await Promise.all([0, 1, 2].map(index => box(tracks.nth(index))));
    for (const measured of boxes.slice(1)) {
      expect(measured.x).toBe(boxes[0].x);
      expect(measured.width).toBe(boxes[0].width);
      expect(measured.height).toBe(boxes[0].height);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(variant.width);
    await page.evaluate(() => document.fonts.ready);
    const helpRows = page.locator('.rp-radios .rp-radio-option');
    await expect(helpRows).toHaveCount(4);
    for (const row of await helpRows.all()) {
      const title = await row
        .locator('.rp-radio-text > span')
        .first()
        .evaluate(element => {
          const range = document.createRange();
          range.selectNodeContents(element);
          const rect = range.getBoundingClientRect();
          const line = element.getBoundingClientRect();
          return {x: rect.x, y: line.y, width: rect.width, height: line.height};
        });
      const help = await box(row.getByRole('button'));
      const gap = await row.getByRole('button').evaluate(element => parseFloat(getComputedStyle(element).marginInlineStart));
      expect(Math.abs(help.x - (title.x + title.width) - gap)).toBeLessThanOrEqual(1);
      expect(Math.abs(help.y + help.height / 2 - (title.y + title.height / 2))).toBeLessThanOrEqual(1);
      await expect(row.locator('label button')).toHaveCount(0);
      const selected = page.locator('.rp-radios input:checked');
      const value = await selected.inputValue();
      const description = row.locator('.rp-radio-text > .rp-label');
      expect((await box(description)).x).toBeCloseTo(title.x, 0);
      const descriptionGap = await row.evaluate(element => parseFloat(getComputedStyle(element).rowGap));
      expect((await box(description)).y - title.y - title.height).toBeCloseTo(descriptionGap, 0);
      await row.getByRole('button').click();
      const explanation = page.getByRole('dialog', {
        name: await row.locator('.rp-radio-text > span').first().innerText(),
        exact: true
      });
      await expect(explanation).toBeVisible();
      await expect(selected).toHaveValue(value);
      await page.keyboard.press('Escape');
      await expect(explanation).toHaveCount(0);
      await expect(row.getByRole('button')).toBeFocused();
      await description.click();
      await expect(row.getByRole('radio')).toBeChecked();
    }
    if (variant.width === 390)
      expect(
        await page.locator('.rp-radios .rp-radio-option .rp-label').evaluateAll(items =>
          items.some(item => {
            const description = document.createRange();
            description.selectNodeContents(item);
            const title = document.createRange();
            title.selectNodeContents(item.previousElementSibling!);
            return description.getBoundingClientRect().width > title.getBoundingClientRect().width;
          })
        )
      ).toBe(true);
    if (templateShots) {
      await page.setViewportSize({width: variant.width, height: variant.width === 390 ? 1800 : 1300});
      await page.screenshot({
        path: `${templateShots}/templates-after-${variant.width === 390 ? 'phone' : 'desktop'}-${variant.lang}-${variant.scheme}-list.png`,
        fullPage: true
      });
    }
  });

test('legacy routing selects its template with ad blocking on', async ({page}) => {
  const {write} = await backend(page);
  await write(() => 'group { proxy { filter: name(hk-01) policy: min_moving_avg } }\n' + legacy.bypass);
  await page.goto('/#/rules?tab=list&view=simple');
  await expect(modes(page).getByRole('radio', {name: 'Bypass mainland China', exact: true})).toBeChecked();
  await expect(page.getByRole('switch', {name: 'Block ads', exact: true})).toBeChecked();
  for (const name of ['Block QUIC', 'Keep NetworkManager direct']) await expect(page.getByRole('switch', {name, exact: true})).toBeChecked();
  await expect(applyButton(page)).toBeDisabled();
});

test('a template replaces the routing of the one file that holds it', async ({page}) => {
  const {main, write} = await backend(page);
  await write(oneFile);
  await page.goto('/#/rules?tab=list&view=simple');
  // Custom routing selects no mode, and says what applying one replaces.
  await expect(page.getByRole('status')).toContainText('The current rules match no mode. Applying a mode writes its top-level routing to config.dae.');
  await expect(modes(page).getByRole('radio', {checked: true})).toHaveCount(0);
  await expect(applyButton(page)).toBeDisabled();
  await choose(page, 'Bypass mainland China');
  await applyButton(page).click();
  const dialog = page.getByRole('dialog', {name: 'Apply Bypass mainland China?'});
  await expect(dialog).toContainText(
    "Writes the mode's top-level routing to config.dae, replacing the existing top-level routing, and adds missing groups. Existing DNS routing and the other files stay as they are."
  );
  // The configuration has a dns block, so the DNS split is not offered.
  await expect(dialog.getByRole('checkbox')).toHaveCount(0);
  // The impact: nothing new, the file's first group kept, and only the changed stretch of the file.
  await expect(dialog.getByRole('region', {name: 'Groups to create'})).toContainText('No new groups.');
  await expect(dialog.getByRole('region', {name: 'Existing groups used'})).toContainText('proxy');
  const diff = dialog.getByRole('region', {name: 'Changes to config.dae'});
  await expect(diff).toBeHidden();
  // Content that fits needs no dividers.
  await expect(dialog.locator('.rp-dialog-body')).not.toHaveAttribute('data-overflow');
  await dialog.getByRole('button', {name: 'Changes to config.dae'}).click();
  await expect(diff.locator('[data-kind="add"]', {hasText: 'dip(geoip:cn) -> direct'})).toHaveCount(1);
  await expect(diff.locator('[data-kind="del"]', {hasText: 'domain(geosite:telegram) -> proxy'})).toHaveCount(1);
  await expect(diff).not.toContainText('tproxy_port');
  // At phone width a long line wraps inside the panel rather than scrolling it sideways.
  await page.setViewportSize({width: 320, height: 800});
  await expect.poll(() => diff.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  await page.setViewportSize({width: 1440, height: 1000});
  await dialog.getByRole('button', {name: 'Apply', exact: true}).click();
  await expect(page.locator('.rp-toast.positive')).toContainText('Applied Bypass mainland China to config.dae');
  await expect(dialog).toHaveCount(0);
  const saved = (await main()).content!;
  expect(saved).toContain('dip(geoip:cn) -> direct');
  expect(saved).toContain('fallback: proxy');
  // DNS routing is nested and stays.
  expect(saved).toContain('qname(geosite: cn) -> alidns');
  expect(saved).not.toContain('domain(geosite:telegram) -> proxy');
  await expect(modes(page).getByRole('radio', {name: 'Bypass mainland China'})).toBeChecked();
  await expect(applyButton(page)).toBeDisabled();
  // The rules are read again with the file, so the table holds them at once though no event stream announces them.
  await page.getByRole('radiogroup', {name: 'Rules view'}).getByText('Advanced', {exact: true}).click();
  const table = page.getByRole('tabpanel', {name: 'Routing rules'}).locator('.rp-table');
  await expect(table).toContainText('dip(geoip:cn)');
  await expect(table).not.toContainText('geosite:telegram');
});

test('the routing list opens on the simple view for template and custom routing, and a link to a rule on the table', async ({page}) => {
  const {api, write} = await backend(page);
  const table = page.getByRole('tabpanel', {name: 'Routing rules'}).locator('.rp-table');
  await write(oneFile);
  await page.goto('/#/rules?tab=list');
  await expect(modes(page)).toBeVisible();
  await expect(modes(page).getByRole('radio', {checked: true})).toHaveCount(0);
  await expect(table).toHaveCount(0);
  const defined = allGroupNames((await api.config()).sources);
  await write(text => writeTemplate(text, 'bypass', defined, {t}));
  // Only the hash changes, so a reload reads the file written behind the page's back.
  await page.goto('/#/rules');
  await page.reload();
  await expect(modes(page).getByRole('radio', {name: 'Bypass mainland China'})).toBeChecked();
  // A link to one rule, as search and Connections make, lands on the table with the rule selected.
  const rule = (await api.rules()).rules[0].rule_id;
  await page.goto(`/#/rules?tab=list&rule=${rule}`);
  await expect(table).toBeVisible();
  await expect(modes(page)).toHaveCount(0);
  await page.goto('/#/rules?view=advanced');
  await expect(table).toBeVisible();
});

test('custom routing disables the options until a mode is chosen', async ({page}) => {
  const {write} = await backend(page);
  await write(oneFile);
  await page.goto('/#/rules?tab=list&view=simple');
  const options = ['Block ads', 'Block QUIC', 'Keep NetworkManager direct'].map(name => page.getByRole('switch', {name, exact: true}));
  const note = page.getByText(t('rule.template.optionsNeedMode'), {exact: true});
  await expect(modes(page).getByRole('radio', {checked: true})).toHaveCount(0);
  await expect(note).toBeVisible();
  for (const option of options) {
    await expect(option).toBeDisabled();
    await expect(option).toHaveAccessibleDescription(new RegExp(t('rule.template.optionsNeedMode')));
  }
  await expect(applyButton(page)).toBeDisabled();
  await choose(page, 'Bypass mainland China');
  await expect(note).toHaveCount(0);
  for (const option of options) await expect(option).toBeEnabled();
  await expect(applyButton(page)).toBeEnabled();
  const ads = options[0];
  await ads.focus();
  await ads.press('Space');
  await expect(ads).toBeChecked();
  await expect(applyButton(page)).toBeEnabled();
});

test('without a dns block the dialog offers the DNS split, checked, and writes it only while checked', async ({page}) => {
  const {main, write} = await backend(page);
  await write(text => noDns(oneFile(text)));
  await page.goto('/#/rules?tab=list&view=simple');
  await choose(page, 'Bypass mainland China');
  await applyButton(page).click();
  const dialog = page.getByRole('dialog', {name: 'Apply Bypass mainland China?'});
  const split = dialog.getByRole('checkbox', {name: 'Also add DNS routing'});
  await expect(split).toBeChecked();
  await dialog.getByRole('button', {name: 'Changes to config.dae'}).click();
  const diff = dialog.getByRole('region', {name: 'Changes to config.dae'});
  await expect(diff.locator('[data-kind="add"]', {hasText: 'qname(geosite:cn) -> alidns'})).toHaveCount(1);
  await dialog.getByText('Also add DNS routing', {exact: true}).click();
  await expect(split).not.toBeChecked();
  await expect(diff.locator('[data-kind="add"]', {hasText: 'alidns'})).toHaveCount(0);
  await dialog.getByText('Also add DNS routing', {exact: true}).click();
  // Validation is held, so the checkbox can be tried while the write runs: it keeps the choice the write holds.
  let release = () => {};
  const held = new Promise<void>(resolve => (release = resolve));
  await page.route('**/api/v1/config/validate', async route => {
    await held;
    await route.fallback();
  });
  await dialog.getByRole('button', {name: 'Apply', exact: true}).click();
  await expect(split).toBeDisabled();
  await dialog.getByText('Also add DNS routing', {exact: true}).click({force: true});
  await expect(split).toBeChecked();
  await expect(diff.locator('[data-kind="add"]', {hasText: 'qname(geosite:cn) -> alidns'})).toHaveCount(1);
  release();
  await expect(dialog).toHaveCount(0);
  const saved = (await main()).content!;
  expect(saved).toContain("alidns: 'udp://223.5.5.5:53'");
  expect(saved).toContain('qname(geosite:cn) -> alidns');
});

test('the detected mode is selected, and the arrow keys move the selection through the visible modes', async ({page}) => {
  const {api, write} = await backend(page);
  const defined = allGroupNames((await api.config()).sources);
  await write(text => writeTemplate(oneFile(text), 'single', defined, {t}));
  await page.goto('/#/rules?tab=list&view=simple');
  // A detected preset under More templates opens it, so the selection is in view.
  const single = modes(page).getByRole('radio', {name: 'Single proxy group'});
  await expect(single).toBeChecked();
  await expect(single).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
  await expect(applyButton(page)).toBeDisabled();
  await page.getByRole('button', {name: 'More templates'}).click();
  await expect(single).toBeHidden();
  // With More templates closed, the arrows cycle through the three plain modes only.
  const bypass = modes(page).getByRole('radio', {name: 'Bypass mainland China'});
  await bypass.focus();
  await page.keyboard.press('Space');
  await expect(bypass).toBeChecked();
  await expect(applyButton(page)).toBeEnabled();
  await page.keyboard.press('ArrowDown');
  await expect(modes(page).getByRole('radio', {name: 'GFW list only'})).toBeChecked();
  await page.keyboard.press('ArrowDown');
  await expect(modes(page).getByRole('radio', {name: 'Global proxy'})).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(bypass).toBeChecked();
  await page.keyboard.press('ArrowUp');
  await expect(modes(page).getByRole('radio', {name: 'Global proxy'})).toBeChecked();
  // Open, the presets under it join the same group.
  await page.getByRole('button', {name: 'More templates'}).click();
  await modes(page).getByRole('radio', {name: 'Global proxy'}).focus();
  await page.keyboard.press('ArrowDown');
  await expect(single).toBeChecked();
  await expect(applyButton(page)).toBeDisabled();
  await page.keyboard.press('Tab');
  const help = page.getByRole('button', {name: t('ui.helpFor', {name: 'Single proxy group'}), exact: true});
  await expect(help).toBeFocused();
  await page.keyboard.press('Enter');
  const explanation = page.getByRole('dialog', {name: 'Single proxy group', exact: true});
  await expect(explanation).toBeVisible();
  await expect(single).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(explanation).toHaveCount(0);
  await expect(help).toBeFocused();
  await expect(single).toBeChecked();
  await expect(applyButton(page)).toBeDisabled();
});

test('applying a template removes routing includes and keeps the included file', async ({page}) => {
  const {api, main, write} = await backend(page);
  await write(text =>
    oneFile(text).replace('  rules.dae\n', '').replace('routing {\n  domain(geosite:telegram)', 'routing {\n  include rules.dae\n  domain(geosite:telegram)')
  );
  const included = (await api.config()).sources.find(source => source.id === 'src-rules')!;
  await page.goto('/#/rules?tab=list&view=simple');
  await choose(page, 'Global proxy');
  await applyButton(page).click();
  const dialog = page.getByRole('dialog', {name: 'Apply Global proxy?'});
  const removed = dialog.getByRole('region', {name: 'Rule files no longer included'});
  await expect(removed.locator('code')).toHaveText('rules.dae');
  await expect(removed).toContainText('The files are kept on disk, but their rules no longer apply.');
  await dialog.getByRole('button', {name: 'Changes to config.dae'}).click();
  await expect(dialog.locator('[data-kind="del"]', {hasText: 'include rules.dae'})).toHaveCount(1);
  await dialog.getByRole('button', {name: 'Apply', exact: true}).click();
  await expect(page.locator('.rp-toast.positive')).toContainText('Applied Global proxy to config.dae');
  expect((await main()).content).not.toContain('include rules.dae');
  expect((await api.config()).sources.find(source => source.id === included.id)?.content).toBe(included.content);
});

test('routing spread over several files is refused and nothing is written', async ({page}) => {
  const {api} = await backend(page);
  let writes = 0;
  page.on('request', request => {
    if (request.method() !== 'GET') writes++;
  });
  const config = await api.config();
  for (const source of config.sources) {
    if (source.kind === 'main') source.content = oneFile(source.content!);
    if (source.id === 'src-rules') source.content = 'routing {\n  fallback: direct\n}\n';
  }
  await page.route('**/api/v1/config', route => route.fulfill({json: config}));
  await page.goto('/#/rules?tab=list&view=simple');
  await expect(applyButton(page)).toHaveAccessibleDescription(/^Routing rules are spread over several files\./);
  await choose(page, 'Global proxy');
  await expect(applyButton(page)).toBeDisabled();
  expect(writes).toBe(0);
});

test('a file changed on disk after the dialog opened is refused rather than overwritten', async ({page}) => {
  const {main, write} = await backend(page);
  await write(oneFile);
  await page.goto('/#/rules?tab=list&view=simple');
  await choose(page, 'GFW list only');
  await applyButton(page).click();
  const dialog = page.getByRole('dialog', {name: 'Apply GFW list only?'});
  await expect(dialog).toBeVisible();
  await write(text => '# concurrent edit\n' + text);
  const refused = page.waitForResponse(response => response.request().method() === 'PUT' && response.status() === 412);
  await dialog.getByRole('button', {name: 'Apply', exact: true}).click();
  await refused;
  await expect(page.locator('.rp-toast.negative')).toBeVisible();
  const saved = (await main()).content!;
  expect(saved).toContain('# concurrent edit');
  expect(saved).not.toContain('domain(geosite:gfw)');
});

test('on a phone the dialog content scrolls between a title and a footer that stay put', async ({page}) => {
  const {write} = await backend(page);
  await write(oneFile);
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/#/rules?tab=list&view=simple');
  await page.getByRole('button', {name: 'More templates'}).click();
  await choose(page, 'Groups by service and region');
  await applyButton(page).click();
  const dialog = page.getByRole('dialog', {name: 'Apply Groups by service and region?'});
  await dialog.getByRole('button', {name: 'Changes to config.dae'}).click();
  const body = dialog.locator('.rp-dialog-body');
  const apply = dialog.getByRole('button', {name: 'Apply', exact: true});
  const title = dialog.getByRole('heading', {name: 'Apply Groups by service and region?'});
  await expect.poll(() => body.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
  await expect(body).toHaveAttribute('data-overflow', 'true');
  // The body is the only vertical scroller: the diff grows with its lines.
  const diff = dialog.getByRole('region', {name: 'Changes to config.dae'});
  expect(await diff.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  const before = {apply: await box(apply), title: await box(title)};
  expect(before.apply.y + before.apply.height).toBeLessThanOrEqual(844);
  await body.evaluate(el => el.scrollTo(0, el.scrollHeight));
  await expect.poll(() => body.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
  expect(await box(apply)).toEqual(before.apply);
  expect(await box(title)).toEqual(before.title);
  // Nothing in the dialog widens the page.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test('the view switch ends the toolbar row beside the rule count, in the same place in both views', async ({page}) => {
  await backend(page);
  await page.goto('/#/rules?tab=list&view=simple');
  // The segmented control folds into a picker where the row is narrow, so the box is that of its wrapper in either form.
  const views = page.locator('.rp-segfit', {has: page.getByRole('radiogroup', {name: 'Rules view', includeHidden: true})});
  const simple = await box(views);
  const caption = await box(page.locator('.rp-toolbar > .rp-label').first());
  expect(Math.abs(simple.y + simple.height / 2 - (caption.y + caption.height / 2))).toBeLessThan(4);
  await chooseOption(page.locator('.rp-content'), 'Advanced');
  await expect(page.getByRole('button', {name: 'Add rule'})).toBeVisible();
  expect(await box(views)).toEqual(simple);
});

test('the template list uses doona names and homebound creates its mainland group', async ({page}) => {
  const {main, write} = await backend(page);
  await write(oneFile);
  await page.goto('/#/rules?tab=list&view=simple');
  await page.getByRole('button', {name: 'More templates'}).click();
  for (const name of ['Single proxy group', 'Groups by service', 'Groups by service and region', 'Back to mainland China'])
    await expect(modes(page).getByRole('radio', {name, exact: true})).toBeVisible();
  await choose(page, 'Back to mainland China');
  await applyButton(page).click();
  const dialog = page.getByRole('dialog', {name: 'Apply Back to mainland China?'});
  await expect(dialog.getByRole('region', {name: 'Groups to create'})).toContainText('cn');
  await expect(dialog.getByRole('region', {name: 'Groups to create'})).toContainText('Mainland China');
  await dialog.getByRole('button', {name: 'Apply', exact: true}).click();
  await expect(dialog).toHaveCount(0);
  const saved = (await main()).content!;
  expect(saved).toContain('# 🇨🇳 Mainland China\n  cn {');
  expect(saved).toContain('domain(geosite:cn) -> cn');
  expect(saved).toContain('dip(geoip:cn) -> cn');
  expect(saved).toContain('fallback: direct');
  await expect(modes(page).getByRole('radio', {name: 'Back to mainland China'})).toBeChecked();
  await expect(applyButton(page)).toBeDisabled();
});

for (const variant of [
  {lang: 'zh-CN', more: '更多模板', names: ['单一代理组', '按服务分组', '按服务与地区分组', '回国'], apply: '应用', group: '回国节点'},
  {lang: 'zh-TW', more: '更多範本', names: ['單一代理群組', '按服務分組', '按服務與地區分組', '回國'], apply: '套用', group: '回國節點'}
])
  test(`template names and generated group labels follow ${variant.lang}`, async ({page}) => {
    const {main, write} = await backend(page, variant.lang);
    await write(oneFile);
    await page.goto('/#/rules?tab=list&view=simple');
    await expect(page.getByRole('switch', {name: variant.lang === 'zh-CN' ? '屏蔽广告' : '封鎖廣告', exact: true})).not.toBeChecked();
    await page.getByRole('button', {name: variant.more}).click();
    for (const name of variant.names) await expect(page.getByRole('radio', {name, exact: true})).toBeVisible();
    const radio = page.getByRole('radio', {name: variant.names[3], exact: true});
    await page.getByRole('radiogroup').filter({has: radio}).getByText(variant.names[3], {exact: true}).click();
    await expect(radio).toBeChecked();
    await page.getByRole('button', {name: variant.apply, exact: true}).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(variant.group);
    await dialog.getByRole('button', {name: variant.apply, exact: true}).click();
    await expect(dialog).toHaveCount(0);
    expect((await main()).content).toContain(`# 🇨🇳 ${variant.group}\n  cn {`);
  });

for (const destination of ['DNS rules', 'Policies']) {
  test(`template selection guards leaving for ${destination}`, async ({page}) => {
    await backend(page);
    await page.goto('/#/rules?tab=list&view=simple');
    await choose(page, 'Global proxy');
    if (destination === 'DNS rules') await page.getByRole('tab', {name: destination, exact: true}).click();
    else await page.locator('nav').getByRole('link', {name: destination, exact: true}).click();
    const discard = page.getByRole('alertdialog');
    await expect(discard).toBeVisible();
    await discard.getByRole('button', {name: 'Cancel', exact: true}).click();
    await expect(modes(page).getByRole('radio', {name: 'Global proxy', exact: true})).toBeChecked();
  });
}
