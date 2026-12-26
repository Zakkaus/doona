import {test, expect, box, fulfillStream, loadCatalogues, mockBackend, settleFrames} from './fixtures';
import type {Page} from '@playwright/test';
import {translate} from '../src/i18n';
import {expectStableGallery} from './widget-helpers';
const open = (page: Page) => page.getByRole('button', {name: 'Edit dashboard', exact: true}).click();
const tile = (page: Page, id: string) => page.locator(`.rp-dashboard-cell[data-instance="${id}"]`);
const order = (page: Page) => page.locator('.rp-dashboard-cell').evaluateAll(cells => cells.map(cell => (cell as HTMLElement).dataset.instance));
const widths = (page: Page) =>
  page
    .locator('.rp-dashboard-cell')
    .evaluateAll(cells => Object.fromEntries(cells.map(cell => [(cell as HTMLElement).dataset.instance, (cell as HTMLElement).dataset.width])));
const stored = (page: Page) =>
  page.evaluate(() => JSON.parse(localStorage.getItem('doona-dashboard') ?? 'null') as {preset: string; items: {id: string}[]} | null);
const done = (page: Page) => page.getByRole('button', {name: 'Done', exact: true}).click();
const settings = async (page: Page, id: string) => {
  await tile(page, id).getByRole('button', {name: 'Widget settings', exact: true}).click();
  return page.getByRole('dialog');
};
// A segmented choice in the settings, or its picker when the choices do not fit the popover.
const pick = async (page: Page, label: string, option: string) => {
  const dialog = page.getByRole('dialog').first();
  const radio = dialog.getByRole('radio', {name: option, exact: true});
  // A control that does not fit collapses to its picker in the frame after it mounts.
  await settleFrames(page, 1);
  if (await radio.isVisible()) return radio.click();
  await dialog.getByRole('button', {name: new RegExp(`${label}$`)}).click();
  await page.getByRole('option', {name: option, exact: true}).click();
};
// Escape goes to what holds focus, once a picker's popover has closed and handed focus back to the settings.
const close = async (page: Page) => {
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.locator('[role="dialog"]:focus-within')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
};
const edit = async (page: Page) => {
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto('/#/activity');
  await expect(tile(page, 'resources').locator('.rp-card')).toBeVisible();
  await open(page);
  await expect(tile(page, 'resources').locator('.rp-dashboard-tools')).toBeVisible();
};
// Each preset's cards in reading order, as dashboardLayout.ts lays them out.
const presets = {
  overview: [
    'status',
    'latency',
    'download',
    'upload',
    'exit',
    'outbounds',
    'history',
    'usageToday',
    'usageDaily',
    'usageHours',
    'ranking',
    'connections',
    'fastest',
    'subscriptions',
    'notices',
    'resources'
  ],
  status: [
    'status',
    'latency',
    'download',
    'upload',
    'exit',
    'ranking',
    'usageToday',
    'usageDaily',
    'history',
    'usageHours',
    'outbounds',
    'connections',
    'notices',
    'subscriptions',
    'resources',
    'fastest'
  ],
  traffic: [
    'status',
    'download',
    'upload',
    'latency',
    'usageToday',
    'history',
    'usageDaily',
    'usageHours',
    'outbounds',
    'connections',
    'ranking',
    'exit',
    'notices',
    'subscriptions',
    'resources',
    'fastest'
  ],
  node: [
    'status',
    'latency',
    'download',
    'upload',
    'exit',
    'outbounds',
    'fastest',
    'notices',
    'resources',
    'history',
    'usageToday',
    'connections',
    'subscriptions'
  ],
  compact: ['status', 'download', 'upload', 'connections', 'history', 'usageToday', 'usageDaily', 'outbounds'],
  usage: [
    'status',
    'download',
    'upload',
    'connections',
    'usageToday',
    'usageDaily',
    'usageHours',
    'ranking',
    'outbounds',
    'history',
    'subscriptions',
    'resources'
  ]
};

test('a first visit lays the overview preset on a 12-column grid, wider cards in twelfths', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto('/#/activity');
  await expect(tile(page, 'resources').locator('.rp-card')).toBeVisible();
  expect(await order(page)).toEqual(presets.overview);
  expect(await widths(page)).toMatchObject({status: '3', latency: '3', exit: '6', usageToday: '6'});
  // The first row holds the status, the current node and both rates; every row ends at the section's end.
  const [status, upload, outbounds] = [await box(tile(page, 'status')), await box(tile(page, 'upload')), await box(tile(page, 'outbounds'))];
  expect(Math.abs(upload.y - status.y)).toBeLessThanOrEqual(2);
  expect(Math.abs(upload.x + upload.width - (outbounds.x + outbounds.width))).toBeLessThanOrEqual(1);
});

test('a card says when the backend does not provide its data, and a card title says when its data was read', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  const backend = await mockBackend(page);
  // A backend without the usage extension, as dae: today's usage has nothing to read.
  (backend.capabilities.extensions!['x-honk'] as {runtime_usage: {available: boolean}}).runtime_usage.available = false;
  // Failures the proxy outbound reports, which the card shows once it has taken a read.
  const outbounds = tile(page, 'outbounds');
  let failed = 37;
  backend.handlers['GET runtime/outbounds'] = async () => {
    const usage = await backend.api.runtimeOutbounds();
    return {...usage, outbounds: usage.outbounds.map(row => (row.name === 'proxy' ? {...row, errors: String(failed)} : row))};
  };
  const taken = async (count: number) => {
    failed = count;
    await expect(outbounds.getByText(`${count} failures`)).toBeVisible({timeout: 15_000});
  };
  // The clock runs until the data time is checked, then stands still so the read times are exact.
  const start = Date.parse('2026-12-15T00:00:00Z');
  await page.clock.install({time: start});
  await page.goto('/#/activity');
  const usage = tile(page, 'usageToday');
  await expect(usage.locator('.rp-card')).toBeVisible();
  await expect(usage.getByText('Not provided by the backend', {exact: true})).toBeVisible();
  // The outbound usage card has read, so its title names when and how often; the words are worked out as it opens.
  await outbounds.scrollIntoViewIfNeeded();
  await expect(outbounds.locator('.rp-skeleton-group')).toHaveCount(0);
  const title = outbounds.locator('.rp-card .rp-h3 [data-tip]');
  await expect(title).toHaveText('Outbound usage');
  const read = () => page.waitForResponse(response => response.url().includes('/api/v1/runtime/outbounds'));
  // Opens the title's tip on a stopped clock, whose hover delay passes only as the clock is moved on by `wait`. The
  // stopped clock holds animation frames too, so the hover does not wait for the title to settle across frames.
  const tip = async (wait: number) => {
    await page.mouse.move(0, 0);
    await title.hover({force: true});
    await page.clock.fastForward(wait);
    return page.getByRole('tooltip');
  };
  const shut = async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('tooltip')).toHaveCount(0);
    await page.mouse.move(0, 0);
  };
  // Right after the card takes a read none is due for five seconds, so stopping the clock a minute on brings exactly one,
  // which answers at that minute: the outbounds read every 5 s. A response alone is too early to stop the clock, since the
  // card plans its next read only once it has taken this one.
  await taken(41);
  failed = 42;
  await page.clock.pauseAt(start + 60_000);
  await taken(42);
  await expect(await tip(1000)).toHaveText('Updated 1 second ago, every 5 sec');
  await shut();
  // Opened again later, the tip works its words out anew.
  await page.clock.fastForward(2000);
  await expect(await tip(1000)).toHaveText('Updated 4 seconds ago, every 5 sec');
  await shut();
  // The next poll answers the same figures at 1:06; the tip takes that read's time.
  const next = read();
  await page.clock.fastForward(2000);
  await next;
  // Nothing on the card shows that it took the same figures, so the tip is opened again until it has.
  await expect(async () => {
    await shut();
    await expect(await tip(1000)).toHaveText('Updated 1 second ago, every 5 sec', {timeout: 500});
  }).toPass({timeout: 15_000});
});

test('the layout control swaps the preset in the draft; Cancel drops it and Done keeps it through a reload', async ({page}) => {
  await edit(page);
  await page.getByRole('radio', {name: 'Traffic first', exact: true}).click();
  await expect.poll(() => order(page)).toEqual(presets.traffic);
  await page.getByRole('button', {name: 'Cancel', exact: true}).click();
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page
    .getByRole('alertdialog')
    .getByRole('button', {name: /discard/i})
    .click();
  await expect.poll(() => order(page)).toEqual(presets.overview);
  expect(await stored(page)).toBeNull();
  await open(page);
  await page.getByRole('radio', {name: 'Nodes first', exact: true}).click();
  await done(page);
  await expect.poll(async () => (await stored(page))?.preset).toBe('node');
  await page.reload();
  await expect.poll(() => order(page)).toEqual(presets.node);
});

test('Restore defaults returns the chosen preset to its cards in the draft only', async ({page}) => {
  await edit(page);
  await page.getByRole('radio', {name: 'Traffic first', exact: true}).click();
  await tile(page, 'download').getByRole('button', {name: 'Remove Download', exact: true}).click();
  await expect(tile(page, 'download')).toHaveCount(0);
  await page.getByRole('button', {name: 'Restore defaults', exact: true}).click();
  await expect.poll(() => order(page)).toEqual(presets.traffic);
  expect(await stored(page)).toBeNull();
});

test('drags a card by its handle into a new place and moves it by keyboard', async ({page}) => {
  await edit(page);
  const handle = tile(page, 'download').locator('[slot="drag"]');
  const target = await box(tile(page, 'upload'));
  const start = await box(handle);
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + 20, start.y + 20, {steps: 4});
  await page.mouse.move(target.x + target.width * 0.85, target.y + target.height / 2, {steps: 12});
  // A drop lands in the slot of the last dragover, so wait for the slot after upload, not for any slot.
  await expect(page.locator('.rp-dashboard-cell[data-instance="upload"] + .rp-canvas-drop[data-drop-target]')).toHaveCount(1);
  await page.mouse.up();
  const moved = presets.overview.filter(id => id !== 'download');
  moved.splice(moved.indexOf('upload') + 1, 0, 'download');
  await expect.poll(() => order(page)).toEqual(moved);
  // The keyboard: Enter picks the card up, an arrow chooses the slot, Enter drops it.
  await tile(page, 'resources').locator('[slot="drag"]').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('.rp-canvas-drop[data-drop-target]')).toHaveCount(1);
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Enter');
  await expect.poll(() => order(page)).not.toEqual(moved);
});

test('one width change moves only that card and is kept in twelfths', async ({page}) => {
  await edit(page);
  const before = await widths(page);
  await settings(page, 'upload');
  await pick(page, 'Width', '1/2');
  await close(page);
  expect(await widths(page)).toEqual({...before, upload: '6'});
  await done(page);
  await page.reload();
  await expect(tile(page, 'upload')).toHaveAttribute('data-width', '6');
});

test('sets width by edge drag and by keys on the edge handle, and keeps it', async ({page}) => {
  await edit(page);
  const upload = tile(page, 'upload');
  await upload.hover();
  const handle = upload.getByRole('slider', {name: 'Resize width', exact: true});
  const start = await box(handle);
  const unit = (await box(page.locator('.rp-dash-section').first())).width / 12;
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + unit * 3, start.y + start.height / 2, {steps: 10});
  await expect(upload).toHaveAttribute('data-resizing', '');
  await page.mouse.up();
  await expect(upload).not.toHaveAttribute('data-resizing');
  const dragged = Number(await upload.getAttribute('data-width'));
  expect(dragged).toBeGreaterThan(3);
  await upload.focus();
  for (let i = 0; i < 5 && !(await handle.evaluate(node => node === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(handle).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => Number(await upload.getAttribute('data-width'))).toBeLessThan(dragged);
  const kept = await upload.getAttribute('data-width');
  await done(page);
  await page.reload();
  await expect(upload).toHaveAttribute('data-width', kept!);
});

test('the gallery adds a card and a removal says so and undoes it in place', async ({page}) => {
  await edit(page);
  await tile(page, 'connections').hover();
  await tile(page, 'connections').getByRole('button', {name: 'Remove Active connections', exact: true}).click();
  await expect(tile(page, 'connections')).toHaveCount(0);
  const notice = page.getByRole('alertdialog').filter({hasText: 'Active connections removed'});
  await expect(notice).toBeVisible();
  await notice.getByRole('button', {name: 'Undo', exact: true}).click();
  await expect.poll(() => order(page)).toEqual(presets.overview);
  await page.getByRole('button', {name: 'Widget gallery', exact: true}).click();
  const gallery = page.getByRole('dialog', {name: 'Widget gallery'});
  // A tile's preview draws as the tile nears the viewport and pushes its Add button down by its height, so the press
  // waits for the preview, or it can land on a button that has moved between pointer down and up.
  const preview = gallery.locator("[data-module='group'] .rp-widget-gallery-frame");
  await preview.scrollIntoViewIfNeeded();
  await expect.poll(async () => (await box(preview)).height).toBeGreaterThan(0);
  await gallery.getByRole('button', {name: 'Add Group quick switch', exact: true}).first().click();
  await page.keyboard.press('Escape');
  await expect(page.locator("[data-module='group']")).toHaveCount(1);
  await done(page);
  await expect.poll(async () => (await stored(page))?.items.map(item => item.id)).toContain('group');
});

for (const width of [393, 1440])
  test(`the gallery waits for its samples and then holds every Add button still at ${width}`, async ({page}) => {
    await edit(page);
    await page.setViewportSize({width, height: width === 393 ? 852 : 900});
    await expectStableGallery(page, page.getByRole('dialog', {name: 'Widget gallery'}), () =>
      page.getByRole('button', {name: 'Widget gallery', exact: true}).click()
    );
  });

// A phone keeps each preset's order: its first row's value tiles two to a row, status first, then the rows after it.
for (const preset of ['overview', 'status', 'traffic', 'node', 'compact', 'usage'] as const)
  test.describe(`the ${preset} preset`, () => {
    test.use({storage: {'doona-dashboard': JSON.stringify({version: 4, preset, items: presets[preset].map(id => ({id}))})}});
    test('a phone lays it out in its order, two value tiles to a row', async ({page}) => {
      await page.setViewportSize({width: 393, height: 852});
      await page.goto('/#/activity');
      await expect(tile(page, 'download').locator('.rp-tile-val')).toBeVisible();
      const cells = () =>
        page.locator('.rp-dashboard-cell').evaluateAll(nodes =>
          nodes.map(cell => {
            const b = cell.getBoundingClientRect();
            return {id: (cell as HTMLElement).dataset.instance!, top: Math.round(b.top), left: Math.round(b.left)};
          })
        );
      // The startup Skeleton draws the overview preset until the dashboard's code is in, so the order is polled.
      await expect.poll(async () => [...(await cells())].sort((a, b) => a.top - b.top || a.left - b.left).map(cell => cell.id)).toEqual(presets[preset]);
      const placed = await cells();
      const [first, second, third, fourth] = presets[preset].slice(0, 4).map(id => placed.find(cell => cell.id === id)!);
      expect(first.top).toBe(second.top);
      expect(third.top).toBe(fourth.top);
      expect(third.top).toBeGreaterThan(first.top);
    });
  });

test.describe('status details link', () => {
  test.use({storage: {'doona-lang': 'zh-TW'}, viewport: {width: 1440, height: 900}});
  test.beforeAll(loadCatalogues);

  test("one feature off is the only link, in the status tile's note", async ({page}) => {
    await page.goto('/#/activity');
    const summary = translate('zh-TW', 'act.limited', {n: 1});
    const links = tile(page, 'status').getByRole('link');
    await expect(links).toHaveCount(1);
    await expect(links).toHaveText(summary);
    await expect(links).toHaveAccessibleName(summary);
    // At 1440px the note fits its quarter: the link whole, in the box the other tiles draw their sparkline in, and the
    // state on the line the other tiles put their value on.
    const note = await tile(page, 'status')
      .locator('.rp-tile-note > .rp-link')
      .evaluate(link => link.scrollWidth <= link.clientWidth);
    expect(note).toBe(true);
    const box = async (cell: string, part: string) =>
      tile(page, cell)
        .locator(part)
        .evaluate(element => {
          const card = element.closest('.rp-card')!.getBoundingClientRect();
          const own = element.getBoundingClientRect();
          return [own.left - card.left, own.right - card.left, own.top - card.top, own.bottom - card.top];
        });
    const [noteBox, sparkBox] = [await box('status', '.rp-tile-note'), await box('download', '.rp-spark')];
    noteBox.forEach((edge, i) => expect(Math.abs(edge - sparkBox[i])).toBeLessThanOrEqual(1));
    const centre = (cell: string) =>
      tile(page, cell)
        .locator('.rp-tile-val .rp-big')
        .evaluate(value => value.getBoundingClientRect().top + value.getBoundingClientRect().height / 2);
    expect(Math.abs((await centre('status')) - (await centre('download')))).toBeLessThanOrEqual(1);
    await links.click();
    await expect(page).toHaveURL(/#\/overview\?card=limits$/);
  });

  test('no features off shows only View details', async ({page}) => {
    const backend = await mockBackend(page);
    backend.capabilities.resources.events.available = true;
    backend.capabilities.resources.flows.recording = 'on';
    const runtime = await backend.api.runtime();
    await page.route('**/api/v1/events', route =>
      fulfillStream(route, [{id: 'ready:0', event: 'stream.ready', data: {instance_id: runtime.instance_id, observed_at: runtime.observed_at}}])
    );
    await page.goto('/#/activity');
    const details = translate('zh-TW', 'act.viewDetails');
    const links = tile(page, 'status').getByRole('link');
    await expect(links).toHaveCount(1);
    await expect(links).toHaveText(details);
    await expect(links).toHaveAccessibleName(details);
    await links.click();
    await expect(page).toHaveURL(/#\/overview$/);
  });

  test('the Settings switch hides the count on the status card and shows it again', async ({page}) => {
    const field = page.locator('[data-setting="limitNotice"]');
    const toggle = field.getByRole('switch', {name: translate('zh-TW', 'settings.limitNotice'), exact: true});
    // The input is hidden under its track, so a click goes to the switch as drawn.
    const flip = () => field.locator('.rp-switch').click();
    const links = tile(page, 'status').getByRole('link');
    await page.goto('/#/activity');
    const limited = translate('zh-TW', 'act.limited', {n: 1});
    await expect(links).toHaveText(limited);
    await page.goto('/#/settings?tab=appearance');
    await expect(toggle).toBeChecked();
    await flip();
    await expect(toggle).not.toBeChecked();
    await page.goto('/#/activity');
    // With the count off the link names the notices, as the status card does when nothing is limited.
    await expect(links).not.toHaveText(limited);
    await page.reload();
    await expect(links).not.toHaveText(limited);
    await page.goto('/#/settings?tab=appearance');
    await expect(toggle).not.toBeChecked();
    await flip();
    await expect(toggle).toBeChecked();
    await page.goto('/#/activity');
    await expect(links).toHaveText(translate('zh-TW', 'act.limited', {n: 1}));
  });
});

test("the offer to replace another tab's layout goes when the draft changes", async ({page}) => {
  await edit(page);
  await page.evaluate(() => localStorage.setItem('doona-dashboard', JSON.stringify({version: 4, preset: 'node', items: []})));
  await tile(page, 'exit')
    .getByRole('button', {name: /^Remove/})
    .click();
  await done(page);
  const replace = page.getByRole('button', {name: 'Replace it', exact: true});
  await expect(replace).toBeVisible();
  await tile(page, 'upload')
    .getByRole('button', {name: /^Remove/})
    .click();
  await expect(replace).toHaveCount(0);
  await done(page);
  await replace.click();
  await expect(page.getByRole('button', {name: 'Done', exact: true})).toHaveCount(0);
  const ids = (await stored(page))!.items.map(item => item.id);
  expect(ids).not.toContain('exit');
  expect(ids).not.toContain('upload');
});

test("another tab's layout shows on return to Activity", async ({page}) => {
  await mockBackend(page);
  await page.goto('/#/activity');
  // The live legend, not the cell alone, which the startup Skeleton draws too.
  await expect(tile(page, 'history').locator('.rp-legend').first()).toBeVisible();
  await page.goto('/#/settings');
  // Activity is kept hidden, with the cards it showed.
  await expect(tile(page, 'history')).toBeHidden();
  const other = await page.context().newPage();
  await other.route('**/other-tab', route => route.fulfill({contentType: 'text/html', body: ''}));
  await other.goto('/other-tab');
  const heard = await page.evaluateHandle(() => ({event: new Promise<void>(done => addEventListener('storage', () => done(), {once: true}))}));
  await other.evaluate(() => localStorage.setItem('doona-dashboard', JSON.stringify({version: 4, preset: 'overview', items: [{id: 'latency'}]})));
  await heard.evaluate(({event}) => event);
  await page.goto('/#/activity');
  await expect(tile(page, 'latency')).toBeVisible();
  await expect(tile(page, 'history')).toHaveCount(0);
});
