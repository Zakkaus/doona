import {expect, expectLoadFailures, loadCatalogues, mockBackend, test, grantClipboard} from './fixtures';
import {ApiError} from '../src/api/error';
import type {Locator, Page} from '@playwright/test';
import {geodataPreset} from '../src/dae/geodata';
import {translate} from '../src/i18n';
import type {RuntimeSettings} from '../src/api/model';

test.beforeAll(loadCatalogues);
const t = (key: Parameters<typeof translate>[1], params?: Parameters<typeof translate>[2]) => translate('en', key, params, undefined, undefined, 'honk');
const full = geodataPreset('metacubex');
const loyal = geodataPreset('loyalsoldier');
// Serves the mock over the network and records every settings PATCH and geodata update the page sends, in order.
async function traffic(page: Page, options: {faults?: boolean} = {}) {
  const backend = await mockBackend(page, options);
  const sent: string[] = [];
  const bodies: unknown[] = [];
  page.on('request', request => {
    const url = request.url();
    if (request.method() === 'PATCH' && url.endsWith('/runtime/settings')) {
      sent.push('patch');
      bodies.push(request.postDataJSON());
    }
    if (request.method() === 'POST' && url.endsWith('/geodata/update')) sent.push('update');
  });
  return {...backend, sent, bodies};
}
const section = (page: Page) => page.getByRole('region', {name: t('settings.geodata'), exact: true});
const row = (page: Page, label: Parameters<typeof t>[0]) =>
  section(page)
    .locator('.rp-ops-group')
    .filter({has: page.getByText(t(label), {exact: true})});
async function pick(page: Page, label: Parameters<typeof t>[0], option: string, exact = true) {
  await section(page)
    .getByRole('button', {name: t(label)})
    .first()
    .click();
  await page.getByRole('option', {name: option, exact}).click();
}

test('choosing a preset saves it once and then updates once', async ({page}) => {
  const {sent, bodies} = await traffic(page);
  await page.goto('/#/settings');
  const status = row(page, 'settings.geodataStatus');
  await expect(status).toContainText(t('settings.geodataLastUpdated'));
  await expect(section(page)).not.toContainText(t('settings.geodataLastError'));
  await expect(row(page, 'settings.geodataSource')).toContainText(/geosite about/);
  await pick(page, 'settings.geodataSource', t('settings.geodataPreset.loyalsoldier'), false);
  await expect(page.locator('.rp-toast.positive', {hasText: t('settings.geodataUpdated')})).toBeVisible();
  expect(sent).toEqual(['patch', 'update']);
  expect(bodies).toEqual([{geodata: {geosite: {urls: loyal.urls.geosite}, geoip: {urls: loyal.urls.geoip}}}]);
  await expect(section(page).getByRole('button', {name: t('settings.geodataSource')})).toContainText(t('settings.geodataPreset.loyalsoldier'));
  // Update now is idempotent: a double click sends one update.
  await section(page)
    .getByRole('button', {name: t('settings.geodataUpdateNow'), exact: true})
    .dblclick();
  await expect(page.locator('.rp-toast.positive', {hasText: t('settings.geodataUpdated')})).toBeVisible();
  expect(sent).toEqual(['patch', 'update', 'update']);
});

test('a failed update keeps the old files and shows the reason in the status row', async ({page}) => {
  const {sent} = await traffic(page, {faults: true});
  await page.goto('/#/settings');
  await section(page)
    .getByRole('button', {name: t('settings.geodataSource')})
    .first()
    .click();
  // The faults scenario's rules use geosite:category-ads-all, which the lite file lacks; the option says so before it is chosen.
  const option = page.getByRole('option', {name: t('settings.geodataPreset.metacubexLite')});
  await expect(option).toContainText('geosite:category-ads-all');
  await option.click();
  // Choosing it asks first; cancelling stores nothing and keeps the source shown.
  const lite = t('settings.geodataPreset.metacubexLite');
  const dialog = page.getByRole('dialog', {name: t('settings.geodataLackingTitle', {preset: lite})});
  await expect(dialog).toContainText(
    t('settings.geodataLackingHelp', {
      preset: lite,
      codes: 'geosite:category-ads-all, geosite:category-games, geosite:disney, geosite:gfw, geosite:hbo, geosite:netease, geosite:primevideo, geosite:twitch'
    })
  );
  await dialog.getByRole('button', {name: t('ui.cancel'), exact: true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(
    section(page)
      .getByRole('button', {name: t('settings.geodataSource')})
      .first()
  ).toContainText(t('settings.geodataPreset.metacubex'));
  expect(sent).toEqual([]);
  await pick(page, 'settings.geodataSource', lite, false);
  await dialog.getByRole('button', {name: t('settings.geodataSaveUpdate'), exact: true}).click();
  // The toast names the failed stage, not only that the update failed.
  await expect(page.locator('.rp-toast.negative', {hasText: t('ui.backend.assetValidationFailed')})).toBeVisible();
  expect(sent).toEqual(['patch', 'update']);
  // The failure toast copies its error for a bug report, and Settings copies the same entry later.
  await grantClipboard(page);
  const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
  await page
    .locator('.rp-toast.negative')
    .getByRole('button', {name: t('toast.copyError')})
    .click();
  await expect(page.locator('.rp-toast.positive', {hasText: t('toast.copied')})).toBeVisible();
  const [head, entry] = (await clipboard()).split('\n\n');
  expect(head).toMatch(/^doona \S+\nengine .+\npage \/settings$/);
  expect(entry).toMatch(/operation: \S+ geodata_update failed/);
  // Dismiss the notifications before reaching the Settings action underneath them.
  await page
    .locator('.rp-toast.positive', {hasText: t('toast.copied')})
    .getByRole('button', {name: t('ui.close'), exact: true})
    .click();
  await page
    .locator('.rp-toast.negative')
    .getByRole('button', {name: t('ui.close'), exact: true})
    .click();
  await page.getByRole('button', {name: t('settings.copyErrors')}).click();
  expect(await clipboard()).toContain(entry);
  const status = row(page, 'settings.geodataStatus').getByRole('status');
  await expect(status).toContainText(t('settings.geodataLastError'));
  await expect(status).toContainText(t('ui.backend.assetValidationFailed'));
  await expect(status).toHaveClass(/negative/);
  // The files are the ones loaded before.
  await section(page)
    .getByRole('button', {name: t('settings.geodataDetails')})
    .click();
  await expect(section(page).locator('.rp-kv')).toContainText('4.4 MB');
});

test('an update the backend forgot while polling reports an unknown result, not a failure', async ({page}) => {
  const {handlers} = await traffic(page);
  handlers['POST geodata/update'] = async () => ({
    operation_id: 'geodata-lost',
    kind: 'geodata_update',
    status: 'queued',
    href: '/api/v1/operations/geodata-lost',
    retryAfter: 1
  });
  handlers['GET operations/geodata-lost'] = async () => {
    throw new ApiError(404, 'resource_not_found', 'Operation not found');
  };
  await page.goto('/#/settings');
  await section(page)
    .getByRole('button', {name: t('settings.geodataUpdateNow'), exact: true})
    .click();
  await expect(page.locator('.rp-toast.neutral')).toHaveText(new RegExp('^' + t('ui.operationUnknown')));
  await expect(page.locator('.rp-toast.negative')).toHaveCount(0);
  // An unknown outcome is still an error to report, so its neutral toast offers the copy button too.
  await expect(page.locator('.rp-toast.neutral').getByRole('button', {name: t('toast.copyError')})).toBeVisible();
});

test('custom URLs are edited in a dialog, saved once and then updated', async ({page}) => {
  const {sent, bodies} = await traffic(page);
  await page.goto('/#/settings');
  await expect(row(page, 'settings.geodataCustomUrls')).toHaveCount(0);
  await pick(page, 'settings.geodataSource', t('settings.geodataCustom'));
  const dialog = page.getByRole('dialog', {name: t('settings.geodataCustomUrls')});
  // The dialog starts from the chosen preset's links, so a mirror goes in front of them.
  const first = dialog.getByLabel(t('settings.geodataUrlLabel', {kind: 'geosite', n: '1'}), {exact: true});
  await expect(first).toHaveValue(full.urls.geosite[0]);
  await first.fill('https://mirror.example.net/geosite.dat');
  const third = dialog.getByLabel(t('settings.geodataUrlLabel', {kind: 'geosite', n: '3'}), {exact: true});
  await third.fill('ftp://bad');
  await expect(dialog.getByText(t('settings.geodataUrlInvalid'))).toBeVisible();
  const save = dialog.getByRole('button', {name: t('settings.geodataSaveUpdate'), exact: true});
  await expect(save).toBeDisabled();
  await third.fill('');
  // The order is the fallback order: the mirror moves below the jsDelivr link, and the first URL cannot move up.
  const url = (n: string) => t('settings.geodataUrlLabel', {kind: 'geosite', n});
  await expect(dialog.getByRole('button', {name: t('settings.geodataMoveUp', {url: url('1')}), exact: true})).toBeDisabled();
  await dialog.getByRole('button', {name: t('settings.geodataMoveUp', {url: url('2')}), exact: true}).click();
  await expect(first).toHaveValue(full.urls.geosite[1]);
  await dialog.getByRole('button', {name: t('settings.geodataMoveDown', {url: url('1')}), exact: true}).click();
  await dialog.getByRole('button', {name: t('settings.geodataMoveUp', {url: url('2')}), exact: true}).click();
  await save.dblclick();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.rp-toast.positive', {hasText: t('settings.geodataUpdated')})).toBeVisible();
  expect(sent).toEqual(['patch', 'update']);
  expect(bodies).toEqual([{geodata: {geosite: {urls: [full.urls.geosite[1], 'https://mirror.example.net/geosite.dat']}, geoip: {urls: full.urls.geoip}}}]);
  const custom = row(page, 'settings.geodataCustomUrls');
  await expect(custom).toContainText('mirror.example.net');
  await custom.getByRole('button', {name: t('settings.geodataEdit'), exact: true}).click();
  await expect(dialog.getByLabel(url('2'), {exact: true})).toHaveValue('https://mirror.example.net/geosite.dat');
  await dialog.getByRole('button', {name: t('ui.cancel'), exact: true}).click();
  expect(sent).toEqual(['patch', 'update']);
});

test('the custom URLs cannot change while they are saved', async ({page}) => {
  const {api, handlers} = await traffic(page);
  let release: () => void = () => {};
  const held = new Promise<void>(resolve => (release = resolve));
  handlers['PATCH runtime/settings'] = async request => {
    await held;
    return api.patchRuntimeSettings(request.postDataJSON());
  };
  await page.goto('/#/settings');
  await pick(page, 'settings.geodataSource', t('settings.geodataCustom'));
  const dialog = page.getByRole('dialog', {name: t('settings.geodataCustomUrls')});
  const url = (n: string) => t('settings.geodataUrlLabel', {kind: 'geosite', n});
  const first = dialog.getByLabel(url('1'), {exact: true});
  await first.fill('https://mirror.example.net/geosite.dat');
  await dialog.getByRole('button', {name: t('settings.geodataSaveUpdate'), exact: true}).click();
  // The request holds these URLs; an edit now would be dropped when the dialog closes.
  await expect(first).toBeDisabled();
  await expect(dialog.getByRole('button', {name: t('settings.geodataMoveDown', {url: url('1')}), exact: true})).toBeDisabled();
  await expect(dialog.getByRole('button', {name: t('settings.geodataMoveUp', {url: url('2')}), exact: true})).toBeDisabled();
  release();
  await expect(dialog).toHaveCount(0);
});

test('the download route follows the routing rules by default, and a group route saves with its group', async ({page}) => {
  const {sent, bodies} = await traffic(page);
  await page.goto('/#/settings');
  const route = row(page, 'settings.geodataRoute');
  await expect(route.getByRole('button', {name: t('settings.geodataRoute')})).toContainText(t('settings.geodataRouteRouting'));
  await pick(page, 'settings.geodataRoute', t('settings.geodataRouteGroup'));
  // Choosing a group route only asks for the group.
  await expect(route.getByRole('button', {name: t('settings.geodataRouteGroup')}).last()).toBeVisible();
  expect(sent).toEqual([]);
  await route
    .getByRole('button', {name: t('settings.geodataRouteGroup')})
    .last()
    .click();
  await page.getByRole('option', {name: 'proxy', exact: true}).click();
  // The route is not an automatic update setting, and its toast says what was saved.
  await expect(page.locator('.rp-toast.positive', {hasText: t('settings.geodataRouteSaved')})).toBeVisible();
  await expect(page.locator('.rp-toast', {hasText: t('settings.geodataAutoSaved')})).toHaveCount(0);
  expect(bodies).toEqual([{geodata: {download: {route: 'group', group_id: 'proxy'}}}]);
  await pick(page, 'settings.geodataRoute', t('settings.geodataRouteDirect'));
  await expect.poll(() => bodies.length).toBe(2);
  expect(bodies[1]).toEqual({geodata: {download: {route: 'direct'}}});
  await expect(route.getByRole('button', {name: t('settings.geodataRouteGroup')})).toHaveCount(0);
  expect(sent).toEqual(['patch', 'patch']);
  await row(page, 'settings.geodataStatus')
    .getByRole('button', {name: t('settings.geodataReset'), exact: true})
    .click();
  await page
    .getByRole('dialog', {name: t('settings.geodataResetTitle')})
    .getByRole('button', {name: t('settings.geodataReset'), exact: true})
    .click();
  await expect(page.locator('.rp-toast.positive', {hasText: t('settings.geodataResetDone')})).toBeVisible();
  expect(bodies[2]).toEqual({geodata: null});
});

test('a group list that cannot be read says so beside the route group select', async ({page}) => {
  await traffic(page);
  expectLoadFailures(page, /\/api\/v1\/groups$/);
  await page.route('**/api/v1/groups', route =>
    route.fulfill({status: 500, json: {error: {code: 'internal', message: 'boom', details: null}, request_id: 'r1'}})
  );
  await page.goto('/#/settings');
  await pick(page, 'settings.geodataRoute', t('settings.geodataRouteGroup'));
  await expect(section(page).getByRole('button', {name: t('ui.retry'), exact: true})).toBeVisible();
});

test('a backend without groups neither asks for them nor offers a group route', async ({page}) => {
  const {capabilities, requests} = await traffic(page);
  capabilities.resources.groups.available = false;
  await page.goto('/#/settings');
  await section(page)
    .getByRole('button', {name: t('settings.geodataRoute')})
    .first()
    .click();
  await expect(page.getByRole('option', {name: t('settings.geodataRouteDirect'), exact: true})).toBeVisible();
  await expect(page.getByRole('option', {name: t('settings.geodataRouteGroup'), exact: true})).toHaveCount(0);
  expect(requests.filter(request => new URL(request.url()).pathname.endsWith('/api/v1/groups'))).toEqual([]);
});

test('a backend that cannot update on request only stores the sources and says so', async ({page}) => {
  const {sent, capabilities} = await traffic(page);
  capabilities.resources.geodata.can_update = false;
  await page.goto('/#/settings');
  await expect(section(page).getByText(t('settings.geodataSourcesNoteStored'), {exact: true})).toBeVisible();
  await expect(section(page)).not.toContainText(t('settings.geodataSourcesNote'));
  await expect(section(page).getByRole('button', {name: t('settings.geodataUpdateNow'), exact: true})).toHaveCount(0);
  await pick(page, 'settings.geodataSource', t('settings.geodataPreset.loyalsoldier'), false);
  await expect(page.locator('.rp-toast.positive', {hasText: t('settings.geodataSaved')})).toBeVisible();
  await expect(row(page, 'settings.geodataStatus')).not.toContainText(t('settings.geodataUpdating'));
  expect(sent).toEqual(['patch']);
  await pick(page, 'settings.geodataSource', t('settings.geodataCustom'));
  const dialog = page.getByRole('dialog', {name: t('settings.geodataCustomUrls')});
  await expect(dialog.getByRole('button', {name: t('settings.geodataSaveSources'), exact: true})).toBeVisible();
  await expect(dialog.getByRole('button', {name: t('settings.geodataSaveUpdate'), exact: true})).toHaveCount(0);
});

test('a backend without a download route shows no route control', async ({page}) => {
  const {api, handlers} = await mockBackend(page);
  const older = (settings: RuntimeSettings): RuntimeSettings => {
    const {download, ...geodata} = settings.geodata!;
    return {...settings, geodata: geodata as RuntimeSettings['geodata']};
  };
  handlers['GET runtime/settings'] = async () => older(await api.runtimeSettings());
  await page.goto('/#/settings');
  await expect(row(page, 'settings.geodataAutoUpdate')).toBeVisible();
  await expect(row(page, 'settings.geodataRoute')).toHaveCount(0);
});

// The switch's input is hidden behind its painted track, which is what a person presses: a forced click on the input
// reaches nothing in WebKit, while a click on the track toggles it as it does for a person.
const switchTrack = (input: Locator) => input.locator('xpath=ancestor::label[1]');

test('checksum verification is on by default, and turning it off saves and survives a reload', async ({page}) => {
  const {bodies} = await traffic(page);
  await page.goto('/#/settings');
  const verify = row(page, 'settings.geodataVerifyChecksum').getByRole('switch', {name: t('settings.geodataVerifyChecksum')});
  await expect(verify).toBeChecked();
  await expect(row(page, 'settings.geodataVerifyChecksum')).toContainText(t('settings.geodataVerifyChecksumHelp'));
  await switchTrack(verify).click();
  await expect(page.locator('.rp-toast.positive', {hasText: t('settings.geodataVerifyChecksumSaved')})).toBeVisible();
  expect(bodies).toEqual([{geodata: {verify_checksum: false}}]);
  await expect(verify).not.toBeChecked();
  await page.reload();
  await expect(verify).not.toBeChecked();
  await switchTrack(verify).click();
  await expect.poll(() => bodies.length).toBe(2);
  expect(bodies[1]).toEqual({geodata: {verify_checksum: true}});
  await expect(verify).toBeChecked();
});

test('a backend without the checksum setting shows no verify switch', async ({page}) => {
  const {api, handlers} = await mockBackend(page);
  handlers['GET runtime/settings'] = async () => {
    const settings = await api.runtimeSettings();
    const {verify_checksum: _, ...geodata} = settings.geodata!;
    return {...settings, geodata};
  };
  await page.goto('/#/settings');
  await expect(row(page, 'settings.geodataAutoUpdate')).toBeVisible();
  await expect(row(page, 'settings.geodataVerifyChecksum')).toHaveCount(0);
});

test('automatic updates run daily at an hour that saves as it changes, and the schedule shows only while they are on', async ({page}) => {
  const {bodies} = await traffic(page);
  await page.goto('/#/settings');
  const auto = row(page, 'settings.geodataAutoUpdate');
  const hour = auto.getByRole('button', {name: t('settings.geodataDailyHour')});
  await expect(hour).toContainText('03:00');
  await expect(auto).toContainText(t('settings.geodataDailyHelp'));
  await pick(page, 'settings.geodataDailyHour', '05:00');
  await expect.poll(() => bodies).toEqual([{geodata: {auto_update: {cron: '0 5 * * *'}}}]);
  await expect(hour).toContainText('05:00');
  await switchTrack(auto.getByRole('switch', {name: t('settings.geodataAutoUpdate')})).click();
  await expect.poll(() => bodies.length).toBe(2);
  expect(bodies[1]).toEqual({geodata: {auto_update: {enabled: false}}});
  await expect(hour).toHaveCount(0);
});

test('a daily schedule switches to an interval and back to daily at 03:00', async ({page}) => {
  const {bodies} = await traffic(page);
  await page.goto('/#/settings');
  const auto = row(page, 'settings.geodataAutoUpdate');
  await auto.getByRole('button', {name: t('settings.geodataUseInterval')}).click();
  await expect.poll(() => bodies).toEqual([{geodata: {auto_update: {interval_hours: 24}}}]);
  const interval = auto.getByRole('button', {name: t('settings.geodataInterval')});
  await expect(interval).toContainText('1 day');
  await pick(page, 'settings.geodataInterval', '3 days');
  await expect.poll(() => bodies.length).toBe(2);
  expect(bodies[1]).toEqual({geodata: {auto_update: {interval_hours: 72}}});
  await expect(interval).toContainText('3 days');
  await auto.getByRole('button', {name: t('settings.geodataUseDaily')}).click();
  await expect.poll(() => bodies.length).toBe(3);
  expect(bodies[2]).toEqual({geodata: {auto_update: {cron: '0 3 * * *'}}});
  await expect(auto.getByRole('button', {name: t('settings.geodataDailyHour')})).toContainText('03:00');
  await expect(interval).toHaveCount(0);
});

test('another cron expression shows as it is, and only the switch to daily replaces it', async ({page}) => {
  const {api, bodies} = await traffic(page);
  await api.patchRuntimeSettings({geodata: {auto_update: {cron: '30 4 * * 1-5'}}});
  await page.goto('/#/settings');
  const auto = row(page, 'settings.geodataAutoUpdate');
  await expect(auto.locator('.rp-code')).toHaveText('30 4 * * 1-5');
  await expect(auto).toContainText(t('settings.geodataCronCustom'));
  await expect(auto.getByRole('button', {name: t('settings.geodataDailyHour')})).toHaveCount(0);
  expect(bodies).toEqual([]);
  await auto.getByRole('button', {name: t('settings.geodataUseDaily')}).click();
  await expect.poll(() => bodies).toEqual([{geodata: {auto_update: {cron: '0 3 * * *'}}}]);
  await expect(auto.getByRole('button', {name: t('settings.geodataDailyHour')})).toContainText('03:00');
});

test('the details list each asset by host, with the full URL behind it', async ({page}) => {
  await page.goto('/#/settings');
  const details = section(page).getByRole('button', {name: t('settings.geodataDetails')});
  await expect(details).toHaveAttribute('aria-expanded', 'false');
  await details.click();
  const geoip = section(page).locator('.rp-kv > div').filter({hasText: 'geoip'});
  const host = new URL(full.urls.geoip[1]).host;
  await expect(geoip).toContainText(host);
  await expect(geoip).toContainText(t('settings.geodataRouteRouting'));
  await expect(geoip).not.toContainText(full.urls.geoip[1]);
  await page.mouse.move(0, 0);
  await geoip.locator('.v').hover();
  await expect(page.getByRole('tooltip')).toHaveText(full.urls.geoip[1]);
});

test('URLs written from the config file carry a note until the page stores its own', async ({page}) => {
  const {api, handlers} = await mockBackend(page);
  // honk wrote the config file's URLs into its stored settings at startup; the mock reports them until it stores a patch.
  let seeded = true;
  const configured = (settings: RuntimeSettings): RuntimeSettings => ({
    ...settings,
    geodata: {...settings.geodata!, source: 'config', geosite: {urls: ['https://files.example.org/geosite.dat']}, geoip: {urls: full.urls.geoip}}
  });
  handlers['GET runtime/settings'] = async () => (seeded ? configured(await api.runtimeSettings()) : api.runtimeSettings());
  handlers['PATCH runtime/settings'] = async request => {
    const result = await api.patchRuntimeSettings(request.postDataJSON());
    seeded &&= result.geodata!.source !== 'override';
    return seeded ? configured(result) : result;
  };
  await page.goto('/#/settings');
  const note = section(page).getByText(t('settings.geodataConfigSeeded'));
  await expect(note).toBeVisible();
  await expect(row(page, 'settings.geodataCustomUrls')).toContainText('files.example.org');
  await pick(page, 'settings.geodataSource', t('settings.geodataPreset.metacubex'), false);
  await expect(page.locator('.rp-toast.positive', {hasText: t('settings.geodataUpdated')})).toBeVisible();
  await expect(note).toHaveCount(0);
  expect((await api.runtimeSettings()).geodata!.geosite.urls).toEqual(full.urls.geosite);
});

for (const width of [320, 360])
  test(`at ${width}px the custom URL field spans the dialog, and the move buttons sit below it`, async ({page}) => {
    await page.setViewportSize({width, height: 800});
    await mockBackend(page);
    await page.goto('/#/settings');
    await pick(page, 'settings.geodataSource', t('settings.geodataCustom'));
    const dialog = page.getByRole('dialog', {name: t('settings.geodataCustomUrls')});
    const first = dialog.getByLabel(t('settings.geodataUrlLabel', {kind: 'geosite', n: '1'}), {exact: true});
    const {toolbarWidth, wrapWidth, buttonsBelowInput} = await first.evaluate(input => {
      const toolbar = input.closest('.rp-toolbar')!;
      const wrap = input.closest('.rp-input')!;
      const wrapBox = wrap.getBoundingClientRect();
      const buttons = [...toolbar.querySelectorAll('button')];
      return {
        toolbarWidth: toolbar.getBoundingClientRect().width,
        wrapWidth: wrapBox.width,
        buttonsBelowInput: buttons.every(b => b.getBoundingClientRect().top >= wrapBox.bottom - 1)
      };
    });
    // The field fills its own row; the move buttons no longer share it, so they cannot squeeze the field to a sliver.
    expect(wrapWidth).toBeCloseTo(toolbarWidth, 0);
    expect(buttonsBelowInput).toBe(true);
  });

test('without configurable sources the Geodata card keeps its files, config note and one update action', async ({page}) => {
  const {capabilities, sent} = await traffic(page);
  delete capabilities.resources.geodata.configurable_sources;
  await page.goto('/#/settings');
  await expect(page.getByRole('region', {name: t('settings.runtime')})).toBeVisible();
  const geodata = section(page);
  await expect(geodata.getByRole('grid', {name: t('settings.geodata'), exact: true}).getByRole('row')).toHaveCount(3);
  await expect(geodata.getByRole('button', {name: t('settings.geodataSource')})).toHaveCount(0);
  await expect(geodata.getByRole('button', {name: t('settings.geodataReset')})).toHaveCount(0);
  await expect(geodata).toContainText('assets.geodata.geosite');
  await expect(geodata.getByRole('link', {name: t('ov.lim.docsStateDb')})).toBeVisible();
  await expect(geodata.getByRole('link', {name: t('nav.config'), exact: true})).toHaveAttribute('href', /config/);
  const update = geodata.getByRole('button', {name: t('settings.geodataUpdateNow'), exact: true});
  await expect(update).toHaveCount(1);
  await update.click();
  await expect(page.locator('.rp-toast.positive', {hasText: t('settings.geodataUpdated')})).toBeVisible();
  expect(sent).toEqual(['update']);
  await expect(page.locator('#settings-actions')).toHaveCount(0);
});

test('an update running elsewhere shows the update button pending until the backend reports it done', async ({page}) => {
  const {handlers, api} = await traffic(page);
  let running = true;
  handlers['GET geodata'] = async () => ({...(await api.geodata()), updating: running});
  await page.goto('/#/settings');
  const update = section(page).getByRole('button', {name: t('settings.geodataUpdateNow'), exact: true});
  await expect(update).toBeDisabled();
  await expect(section(page)).toContainText(t('settings.geodataUpdating'));
  running = false;
  await expect(update).toBeEnabled({timeout: 15000});
});

test('an update that starts elsewhere while the page is open disables the update button', async ({page}) => {
  const {handlers, api} = await traffic(page);
  let running = false;
  handlers['GET geodata'] = async () => ({...(await api.geodata()), updating: running});
  await page.clock.install();
  await page.goto('/#/settings');
  const update = section(page).getByRole('button', {name: t('settings.geodataUpdateNow'), exact: true});
  await expect(update).toBeEnabled();
  running = true;
  await page.clock.runFor(35000);
  await expect(update).toBeDisabled();
  await expect(section(page)).toContainText(t('settings.geodataUpdating'));
});

test('a failed geodata read stops the update polling and frees the button', async ({page}) => {
  const {handlers, api} = await traffic(page);
  let reads = 0;
  let failing = false;
  handlers['GET geodata'] = async () => {
    reads++;
    if (failing) throw new ApiError(400, 'invalid_request', 'Rejected');
    return {...(await api.geodata()), updating: true};
  };
  await page.clock.install();
  await page.goto('/#/settings');
  const update = section(page).getByRole('button', {name: t('settings.geodataUpdateNow'), exact: true});
  await expect(update).toBeDisabled();
  failing = true;
  await page.clock.runFor(12000);
  await expect(update).toBeEnabled({timeout: 15000});
  const seen = reads;
  await page.clock.runFor(20000);
  expect(reads).toBe(seen);
});
