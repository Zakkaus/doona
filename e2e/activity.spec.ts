import {expect, expectLoadFailures, faults, mockBackend, scrollIntoList, setAppearance, settle, test, box, settleFrames, expectTextInside} from './fixtures';
import {createMockApi} from '../mock';
import {test as browserTest, type Page} from '@playwright/test';
import {sha256} from '../src/api/hash';
import {scanConfig} from '../src/dae/text';
import {demoRouting} from '../src/dae/startingRouting';

test('home charts collect memory polls and change the traffic history range', async ({page}) => {
  const api = createMockApi();
  const capabilities = await api.capabilities();
  capabilities.resources.events.available = false;
  // Without a producer-side ring the curve is built from this session's polls.
  capabilities.resources.memory_history = {available: false};
  const responses: Record<string, unknown> = {
    '/version': await api.version(),
    '/capabilities': capabilities,
    '/runtime': await api.runtime(),
    '/runtime/outbounds': await api.runtimeOutbounds(),
    '/connections': await api.connections({detail: 'full', limit: 1000}),
    '/nodes': await api.nodes({limit: 1000}),
    '/groups': await api.groups()
  };
  let memoryPoll = 0;
  await page.clock.install();
  await page.addInitScript(() => {
    localStorage.setItem('doona-api', location.origin);
    // The resources card draws its memory as an area chart; its default form is the key-value list.
    localStorage.setItem('doona-dashboard', JSON.stringify({version: 4, preset: 'overview', items: [{id: 'history'}, {id: 'resources', form: 'area'}]}));
  });
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    if (path === '/runtime/memory') {
      const memory = await api.runtimeMemory();
      memory.observed_at = new Date(Date.parse(memory.observed_at) + memoryPoll++ * 5000).toISOString();
      memory.process = {rss_bytes: String(memoryPoll * 1000000)};
      return route.fulfill({json: memory});
    }
    if (path === '/runtime/traffic/history')
      return route.fulfill({json: await api.trafficHistory({window_seconds: Number(url.searchParams.get('window_seconds'))})});
    await route.fulfill({json: responses[path]});
  });
  const memoryRead = page.waitForEvent('requestfinished', request => new URL(request.url()).pathname === '/api/v1/runtime/memory');
  await page.goto('/#/activity');
  const memory = page.locator('[data-instance=resources]');
  await memory.evaluate(el => el.scrollIntoView({block: 'center'}));
  const traffic = page.getByRole('region', {name: 'Traffic', exact: true});
  await expect(traffic.locator('.rp-activity-surface')).toBeVisible();
  // One sample is not a curve yet; a later poll draws it.
  await expect.poll(() => memoryPoll).toBeGreaterThan(0);
  await memoryRead;
  // The handler counts requests before the browser consumes them. Tick through frames and timers so the first
  // sample can settle and schedule its next poll, rather than jumping past a timer that does not exist yet.
  await page.clock.runFor(5100);
  await expect(memory.locator('.rp-activity-surface')).toBeVisible();
  // The legend reads the latest poll; how many polls ran before the card came into view depends on its place.
  await expect.poll(async () => (await memory.locator('.rp-legend').textContent())?.includes(`Resident memory ${memoryPoll} MB`)).toBe(true);
  await expect(memory.locator('.rp-area-curve').first()).toHaveAttribute('d', /L|C/);
  const memoryCurve = await memory.locator('.rp-area-curve').first().getAttribute('d');
  const request = page.waitForRequest(
    request => request.url().includes('/runtime/traffic/history?') && new URL(request.url()).searchParams.get('window_seconds') === '3600'
  );
  await traffic.getByRole('radio', {name: '1 h', exact: true}).click();
  await request;
  await expect(traffic.locator('.rp-activity-surface')).toBeVisible();
  await expect(memory.locator('.rp-area-curve').first()).toHaveAttribute('d', memoryCurve!);
  await traffic.getByRole('radio', {name: '10 min', exact: true}).click();
  await expect(memory.locator('.rp-area-curve').first()).toHaveAttribute('d', memoryCurve!);
});

test('the traffic figures stay while the runtime read fails, marked out of date until it recovers', async ({page}) => {
  await mockBackend(page);
  const runtime = /\/api\/v1\/runtime$/;
  expectLoadFailures(page, runtime);
  await page.goto('/#/activity');
  const tiles = page.locator('[data-instance=download], [data-instance=upload]');
  const figures = tiles.locator('.rp-big');
  await expect(figures).toHaveCount(2);
  await expect(tiles.getByText('Out of date')).toHaveCount(0);
  // The runtime is polled every five seconds.
  await page.route(runtime, route => route.abort('failed'));
  await expect(page.locator('[data-instance=status]')).toContainText('Out of date', {timeout: 10_000});
  // The figures stay, each tile marked out of date.
  await expect(tiles.getByText('Out of date')).toHaveCount(2);
  await expect(figures.first()).not.toBeEmpty();
  await page.unroute(runtime);
  await expect(page.locator('[data-instance=status]')).not.toContainText('Out of date', {timeout: 10_000});
  await expect(tiles.getByText('Out of date')).toHaveCount(0);
});

test('the traffic card says kernel-forwarded direct traffic is not counted, only while it is left out', async ({page}) => {
  const {api} = await mockBackend(page);
  await page.goto('/#/activity');
  const card = page.locator('.rp-card').filter({has: page.getByRole('heading', {name: 'Traffic', exact: true})});
  await card.getByRole('button', {name: 'About Traffic'}).click();
  await expect(page.getByRole('dialog')).toContainText('Direct connections that the kernel forwards on its own are not counted.');
  await page.keyboard.press('Escape');
  // Observed by eBPF as well, the figures miss nothing.
  await page.route(/\/api\/v1\/runtime$/, async route => {
    const runtime = await api.runtime();
    await route.fulfill({json: {...runtime, traffic: {...runtime.traffic, observed_by: 'mixed'}}});
  });
  await page.reload();
  await expect(card.getByRole('heading', {name: 'Traffic', exact: true})).toBeVisible();
  await expect(card.getByRole('button', {name: 'About Traffic'})).toHaveCount(0);
});

test('the outbound mode is staged and applied as a configuration write with a reload', async ({page}) => {
  // From 1440px the mode card's third holds its segmented control whole; narrower, it holds the picker (see below).
  await page.setViewportSize({width: 1440, height: 900});
  const {api} = await mockBackend(page);
  const source = (await api.config()).sources.find(source => source.kind === 'main')!;
  const ordinary = '  domain(suffix: doubleclick.net) -> block\n';
  const content = source.content!.replace(ordinary, '').replace('  domain(geosite:cn)', ordinary + '  domain(geosite:cn)');
  await api.pollOperation(await api.replaceConfigSource(source.id, content, `"${source.content_sha256}"`));
  await page.goto('/#/activity');
  const mode = page.getByRole('radiogroup', {name: 'Outbound mode'});
  await expect(mode.getByRole('radio', {name: 'Rule', exact: true})).toHaveAttribute('aria-checked', 'true');
  const apply = page.locator('[data-instance="exit"]').getByRole('button', {name: 'Apply', exact: true});
  await expect(apply).toBeDisabled();
  await mode.getByRole('radio', {name: 'Direct', exact: true}).click();
  await expect(apply).toBeEnabled();
  await apply.click();
  // Direct asks first; Rule applies at once.
  await page.getByRole('alertdialog', {name: 'Apply Direct mode?'}).getByRole('button', {name: 'Apply', exact: true}).click();
  await expect(page.locator('.rp-toast.positive', {hasText: 'reloaded: Direct'})).toBeVisible();
  await expect(apply).toBeDisabled();
  // The marked rule is near the source end, outside CodeMirror's initial viewport; the page scrolls the editor.
  const routing = async () => {
    await page.goto('/#/config?tab=source');
    await expect(page.locator('.cm-content')).toBeVisible();
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    return page.locator('.cm-content');
  };
  await expect(await routing()).toContainText("l4proto(tcp, udp) && !dip(geoip:private) && !dip(224.0.0.0/3, 'ff00::/8') -> direct # doona: outbound mode");
  await page.goto('/#/activity');
  await expect(mode.getByRole('radio', {name: 'Direct', exact: true})).toHaveAttribute('aria-checked', 'true');
  await mode.getByRole('radio', {name: 'Rule', exact: true}).click();
  await apply.click();
  await expect(page.locator('.rp-toast.positive', {hasText: 'reloaded: Rule'})).toBeVisible();
  await expect(await routing()).not.toContainText('doona: outbound mode');
});

// On a phone the outbound card is too narrow for its segmented control beside Apply, so the control is its picker,
// on the same line and staging the same choice.
test('applying a mode keeps the Apply button that the pending announcement names', async ({page}) => {
  await page.setViewportSize({width: 390, height: 900});
  await page.goto('/#/activity');
  const card = page.locator('[data-instance="exit"]');
  const apply = card.getByRole('button', {name: 'Apply', exact: true});
  await expect(page.getByRole('radiogroup', {name: 'Outbound mode'})).toHaveCount(0);
  await card.locator('.rp-segpick').getByRole('button').click();
  await page.getByRole('option', {name: 'Direct', exact: true}).click();
  await expect(card.locator('.rp-segpick')).toContainText('Direct');
  const id = await apply.getAttribute('id');
  await apply.click();
  await page.getByRole('alertdialog', {name: 'Apply Direct mode?'}).getByRole('button', {name: 'Apply', exact: true}).click();
  await expect(page.locator('.rp-toast.positive', {hasText: 'reloaded: Direct'})).toBeVisible();
  await expect(apply).toBeDisabled();
  // React Aria announces the pending state by pointing at the button; a remounted button leaves it naming nothing.
  await expect(apply).toHaveAttribute('id', id!);
  // The first announcement lands 100 ms after React Aria creates its live region, so wait for it.
  const named = () =>
    page
      .locator('[data-live-announcer] [role=img]')
      .evaluateAll(els => els.map(el => document.getElementById(el.getAttribute('aria-labelledby') ?? '')?.textContent ?? ''));
  await expect.poll(named).toContain('Apply');
  expect((await named()).every(text => text === 'Apply')).toBe(true);
});

test('read-only main configuration keeps the current mode and explains the write restriction', async ({page}) => {
  // The status beside the mode is wider than Apply, so the segmented control shows whole only where the outbound card is
  // wide enough for its label, the choice and the status on one row.
  await page.setViewportSize({width: 1440, height: 900});
  const api = createMockApi();
  const capabilities = await api.capabilities();
  capabilities.resources.events.available = false;
  const config = await api.config();
  const main = config.sources.find(source => source.kind === 'main')!;
  main.content = main.content!.replace('\nrouting {\n', '\nrouting {\n  l4proto(tcp, udp) -> proxy # doona: outbound mode\n');
  main.content_sha256 = await sha256(main.content);
  for (const source of config.sources) source.writable = false;
  const responses: Record<string, unknown> = {
    '/version': await api.version(),
    '/capabilities': capabilities,
    '/runtime': await api.runtime(),
    '/runtime/memory': await api.runtimeMemory(),
    '/runtime/memory/history': await api.memoryHistory(),
    '/runtime/outbounds': await api.runtimeOutbounds(),
    '/runtime/traffic/history': await api.trafficHistory(),
    '/connections': await api.connections({detail: 'full', limit: 1000}),
    '/nodes': await api.nodes({limit: 1000}),
    '/groups': await api.groups(),
    '/config': config
  };
  await page.addInitScript(() => localStorage.setItem('doona-api', location.origin));
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    await route.fulfill({json: responses[path]});
  });
  await page.goto('/#/activity');
  await expect(page.locator('.rp-version')).toBeVisible();
  const mode = page.getByRole('radiogroup', {name: 'Outbound mode'});
  await expect(mode.getByRole('radio', {name: 'Global', exact: true})).toHaveAttribute('aria-checked', 'true');
  await expect(mode.getByRole('radio', {name: 'Global', exact: true})).toBeDisabled();
  await expect(page.getByRole('button', {name: 'Global outbound', exact: true})).toBeDisabled();
  await expect(page.getByRole('button', {name: 'Global outbound', exact: true})).toContainText('proxy');
  await page.getByRole('button', {name: 'Why is the mode read-only?'}).click();
  await expect(page.getByRole('dialog', {name: 'Why is the mode read-only?'})).toContainText('honk requires configuration writes');
  await expect(page.getByRole('link', {name: 'Read-only config files'})).toHaveAttribute('href', 'https://daeuniverse.org/doona/troubleshooting#read-only');
  await expect(page.getByRole('button', {name: 'Apply', exact: true})).toHaveCount(0);
  // The disabled Global target used to say why it is disabled; it carries no description now.
  await expect(page.getByRole('button', {name: 'Global outbound', exact: true})).toHaveAccessibleDescription('Read-only');
});

test('the compact group menu selects by keyboard and returns focus to its trigger', async ({page}) => {
  const backend = await mockBackend(page);
  backend.handlers['GET groups'] = async () => (await backend.api.groups()).slice(0, 4);
  await page.goto('/#/activity');
  const trigger = page.getByRole('button', {name: /^Groups: /});
  await trigger.focus();
  await page.keyboard.press('ArrowDown');
  const menu = page.getByRole('menu', {name: 'Groups', exact: true});
  const last = menu.getByRole('menuitemradio').last();
  const name = await last.getAttribute('data-key');
  expect(name).not.toBeNull();
  await expect(menu.getByRole('menuitemradio')).toHaveCount(5);
  await expect(page.getByRole('searchbox', {name: 'Groups'})).toHaveCount(0);
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(menu).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('doona-dashboard')!).items.find((item: {id: string}) => item.id === 'latency').group)).toBe(
    name
  );
  await expect(trigger).toBeFocused();
});

test('the latency card follows the busiest group, remembers a choice and resolves its active node', async ({page}) => {
  // Keep the ranking card in the viewport so its shared connection poll runs.
  await page.setViewportSize({width: 1280, height: 3000});
  const backend = await mockBackend(page);
  backend.capabilities.resources.events.available = false;
  const outbounds = await backend.api.runtimeOutbounds();
  let groups = (await backend.api.groups()).filter(group => ['proxy', 'auto', 'gaming', 'backup'].includes(group.name));
  groups[1].selection.tcp_member_id = 'sg-01';
  groups[0].selection.tcp_member_id = groups[1].id;
  let busiest = 'proxy';
  let reads = 0;
  backend.handlers['GET groups'] = async () => groups;
  // Automatic follows the group the runtime counts the most active connections on.
  backend.handlers['GET runtime/outbounds'] = async () => {
    reads++;
    return {...outbounds, outbounds: outbounds.outbounds.map(outbound => ({...outbound, active_connections: outbound.name === busiest ? 9 : 0}))};
  };
  // A saved node choice belongs to the old picker and must be ignored.
  await page.addInitScript(() => localStorage.setItem('doona-activity-node', 'jp-01'));
  await page.clock.install();
  await page.goto('/#/activity');
  const trigger = page.getByRole('button', {name: /^Groups: /});
  const menu = page.getByRole('menu', {name: 'Groups', exact: true});
  const tile = page.locator('[data-instance=latency]');
  await expect(trigger).toHaveText('sg-01');
  await expect(trigger).toHaveAccessibleName('Groups: sg-01');
  await expect(tile.locator('.rp-tile-val')).toHaveText('63 ms');
  expect(reads).toBe(1);
  busiest = 'gaming';
  await page.clock.fastForward(30100);
  await expect(trigger).toHaveText('hk-02');
  await expect(tile).toContainText('hk-02');
  await expect(tile.locator('.rp-tile-val')).toHaveText('91 ms');
  expect(reads).toBe(2);
  await trigger.click();
  const follow = menu.getByRole('menuitemradio', {name: 'Automatic', exact: true});
  await expect(menu.getByRole('menuitemradio').first()).toHaveText('Automatic');
  await expect(follow).toHaveAttribute('aria-checked', 'true');
  await expect(menu.locator('p, .rp-menu-note, .desc')).toHaveCount(0);
  await expect(menu.getByRole('menuitemradio')).toHaveText(['Automatic', ...groups.map(group => group.name)]);
  await expect(menu.locator('[aria-checked="true"]')).toHaveCount(1);
  await menu.locator('[data-key="proxy"]').click();
  await expect(trigger).toHaveText('sg-01');
  await expect(trigger).toHaveAccessibleName('Groups: sg-01');
  const latencyGroup = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('doona-dashboard')!).items.find((item: {id: string}) => item.id === 'latency').group);
  expect(await latencyGroup()).toBe('proxy');
  groups[1].selection.tcp_member_id = 'hk-01';
  await page.clock.fastForward(30100);
  await expect(trigger).toHaveText('hk-01');
  await expect(trigger).toHaveAccessibleName('Groups: hk-01');
  await expect(tile.locator('.rp-tile-val')).toHaveText('84 ms');
  await page.reload();
  await expect(trigger).toHaveText('hk-01');
  await expect(trigger).toHaveAccessibleName('Groups: hk-01');
  await trigger.click();
  await expect(menu.locator('[data-key="proxy"]')).toHaveAttribute('aria-checked', 'true');
  await expect(menu.locator('[aria-checked="true"]')).toHaveCount(1);
  await follow.click();
  await expect(trigger).toHaveText('hk-02');
  await expect(tile).toContainText('hk-02');
  // Following traffic is saved as the card's choice and survives a reload.
  await expect.poll(latencyGroup).toBeFalsy();
  await page.reload();
  await expect(trigger).toHaveText('hk-02');
  await trigger.click();
  await menu.locator('[data-key="proxy"]').click();
  const originalGroups = groups;
  groups = groups.filter(group => group.name !== 'proxy');
  await page.reload();
  await expect(trigger).toHaveText('hk-02');
  await expect(tile).toContainText('hk-02');
  await trigger.click();
  await expect(follow).toHaveAttribute('aria-checked', 'true');
  // A saved group that no longer exists is cleared from the layout.
  await expect.poll(latencyGroup).toBeFalsy();
  await follow.click();
  groups = originalGroups;
  await page.clock.fastForward(30100);
  await expect(trigger).toHaveText('hk-02');
  await expect(tile).toContainText('hk-02');
  expect(backend.requests.every(request => request.method() === 'GET')).toBe(true);
});

test('group latency shares connection demand and manual choices stop following traffic', async ({page}) => {
  const backend = await mockBackend(page);
  backend.capabilities.resources.events.available = false;
  let reads = 0;
  backend.handlers['GET connections'] = async () => {
    reads++;
    return backend.api.connections({detail: 'full', limit: 1000});
  };
  await page.setViewportSize({width: 390, height: 600});
  await page.clock.install();
  await page.goto('/#/activity');
  const ranking = page.locator('[data-instance=ranking]');
  // The cards below the fold lay out after the first frames, so the scroll repeats until the ranking card is on screen.
  const reveal = () =>
    expect(async () => {
      await ranking.evaluate(el => el.scrollIntoView({block: 'center'}));
      await page.clock.runFor(100);
      await expect(ranking).toHaveAttribute('data-visible', 'true', {timeout: 500});
    }).toPass();
  await reveal();
  await expect(ranking.getByRole('link').first()).toBeVisible();
  await page.clock.runFor(100);
  // Returning from off screen can refresh the list before the timed poll.
  const initialReads = reads;
  await reveal();
  await expect(ranking.getByRole('link').first()).toBeVisible();
  await page.clock.runFor(100);
  await page.clock.fastForward(20100);
  await expect.poll(() => reads).toBeGreaterThan(initialReads);
  const trigger = page.getByRole('button', {name: /^Groups: /});
  await page.setViewportSize({width: 390, height: 480});
  await page.getByRole('heading', {name: 'Activity', exact: true}).evaluate(el => el.scrollIntoView({block: 'start'}));
  await expect.poll(async () => (await box(ranking)).y).toBeGreaterThan(1000);
  await page.clock.runFor(100);
  await page.clock.fastForward(1000);
  // The latency card sits near the top and follows the runtime's counters now, so only the ranking card, the one connection read here, leaves the screen.
  for (const id of ['ranking']) {
    await expect(page.locator(`.rp-dashboard-cell[data-module="${id}"]`)).toHaveAttribute('data-visible', 'false');
  }
  await page.clock.runFor(100);
  const pausedReads = reads;
  await page.clock.fastForward(40100);
  await page.clock.runFor(100);
  expect(reads).toBe(pausedReads);
  await trigger.click();
  await page.getByRole('menuitemradio').filter({hasText: 'proxy'}).click();
  await page.clock.runFor(100);
  const manuallyChosenReads = reads;
  await page.clock.fastForward(40100);
  await page.clock.runFor(100);
  expect(reads).toBe(manuallyChosenReads);
  await reveal();
  await page.clock.fastForward(20100);
  await expect.poll(() => reads).toBeGreaterThan(pausedReads);
});

test('the latency tile of a healthy node has no status light', async ({page}) => {
  await page.goto('/#/activity');
  const tile = page.locator('[data-instance=latency]');
  await expect(tile.getByRole('link')).toHaveAccessibleName(/^[^→]+: \d/);
  await expect(tile.locator('.rp-light')).toHaveCount(0);
});

test('the latency tile names an active node that is unavailable and keeps its size', async ({page}) => {
  // Narrow tiles stack the value over the line, so the light has to fill the line's place.
  await page.setViewportSize({width: 390, height: 900});
  const backend = await mockBackend(page, {faults: true});
  const groups = await backend.api.groups();
  groups.find(group => group.name === 'gaming')!.selection.tcp_member_id = 'jp-01';
  backend.handlers['GET groups'] = async () => groups;
  await page.goto('/#/activity');
  const tile = page.locator('[data-instance=latency]');
  // The value link appears once the nodes have loaded; before that the tile shows its placeholder.
  await expect(tile.getByRole('link')).toHaveAccessibleName(/^[^→]+: \d/);
  await expect(tile.locator('.rp-light')).toHaveCount(0);
  const height = (await box(tile)).height;
  await page.getByRole('button', {name: /^Groups: /}).click();
  await page.getByRole('searchbox', {name: 'Groups', exact: true}).fill('gaming');
  const jp = page.getByRole('menuitemradio').filter({hasText: 'gaming'});
  await scrollIntoList(jp);
  await jp.click();
  await expect(tile.locator('.rp-light')).toHaveText('Unavailable');
  expect((await box(tile)).height).toBe(height);
  // The light takes the line's place: each row keeps one height, and the tiles keep their sizes without lines. Tops are
  // read from the section's top, since the status card above may wrap its line by its own width.
  const sizes = () =>
    page
      .locator('.rp-dashboard-cell:is([data-instance=status], [data-instance=latency], [data-instance=download], [data-instance=upload])')
      .evaluateAll(tiles =>
        tiles.map(tile => [Math.round(tile.getBoundingClientRect().top - tile.parentElement!.getBoundingClientRect().top), tile.getBoundingClientRect().height])
      );
  const lit = await sizes();
  for (const [top] of lit) expect(new Set(lit.filter(other => other[0] === top).map(other => other[1])).size, 'one height per row').toBe(1);
  await page.evaluate(() => localStorage.setItem('doona-sparklines', 'off'));
  await page.reload();
  await expect(tile.locator('.rp-light')).toHaveText('Unavailable');
  await expect(page.locator('.rp-dashboard-cell:is([data-instance=latency], [data-instance=download], [data-instance=upload]) .rp-spark')).toHaveCount(0);
  expect(await sizes(), 'the same sizes without lines').toEqual(lit);
});

test('the latency card explains automatic selection from its info button', async ({page}) => {
  await page.goto('/#/activity');
  const help = page.locator('.rp-latency').getByRole('button', {name: 'About Latency', exact: true});
  await help.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', {name: 'Latency', exact: true});
  await expect(dialog).toContainText('By default, this card follows the group with the most connections; choosing a group changes only this card.');
  await page.keyboard.press('Escape');
  await expect(help).toBeFocused();
  await expect(dialog).toHaveCount(0);
});

test('notices hide housekeeping and stream lifecycle events while the Events page retains them', async ({page}) => {
  await page.clock.install();
  await page.goto('/#/activity');
  const notices = page.locator('[data-instance=notices]');
  await notices.evaluate(el => el.scrollIntoView({block: 'center'}));
  await expect(notices.getByRole('listitem').filter({hasText: 'Configuration activated'})).toHaveCount(1);
  await expect(notices.getByRole('listitem').filter({hasText: 'Stream ready'})).toHaveCount(0);
  await page.clock.fastForward(10100);
  await expect(notices.getByRole('listitem').filter({hasText: /runtime\.updated|flow\.updated/})).toHaveCount(0);
  await page.goto('/#/events');
  await expect(page.getByRole('gridcell', {name: 'Stream ready', exact: true})).toBeVisible();
  await page.getByRole('button', {name: /^Exclude runtime updates \(\d+\) Kind$/}).click();
  await page.getByRole('option', {name: 'Runtime updated', exact: true}).click();
  await page.clock.fastForward(5100);
  await expect(page.getByRole('row').filter({hasText: 'Runtime updated'}).first()).toContainText('/api/v1/runtime');
});

test.describe(() => {
  test.use({storage: faults});
  test('mock notices include distinct operations and the recording gap, not routine overflow', async ({page}) => {
    await page.setViewportSize({width: 1440, height: 900});
    await page.goto('/#/activity');
    for (const lang of ['zh-TW', 'en']) {
      for (const scheme of ['light', 'dark']) {
        await setAppearance(page, lang, scheme);
        await settle(page);
        await page.reload();
        const notices = page.locator('[data-instance=notices]');
        await notices.evaluate(el => el.scrollIntoView({block: 'center'}));
        await expect(notices.getByRole('listitem')).toHaveCount(4);
        await expect(notices.locator('.rp-light.warn')).toHaveCount(1);
        if (lang === 'en') {
          await expect(notices.getByRole('listitem').filter({hasText: 'Configuration activated'})).toHaveCount(1);
          await expect(notices.getByRole('listitem').filter({hasText: 'Operation updated'})).toHaveCount(2);
          await expect(notices.getByRole('listitem').filter({hasText: 'Flow records lost'})).toHaveCount(1);
          await expect(notices.getByRole('listitem').filter({hasText: 'records reached the retention limit'})).toHaveCount(0);
        }
      }
    }
  });
});

test.describe(() => {
  test.use({storage: faults});
  test('notice summaries start at one edge however wide their labels are', async ({page}) => {
    await page.addInitScript(() => localStorage.setItem('doona-lang', 'en'));
    // A phone's card is about as narrow as the card gets.
    for (const width of [390, 1440]) {
      await page.setViewportSize({width, height: 900});
      await page.goto('/#/activity');
      const notices = page.locator('[data-instance=notices]');
      await notices.evaluate(el => el.scrollIntoView({block: 'center'}));
      await expect(notices.locator('.rp-light.warn')).toHaveText('Warning');
      const edges = await notices.locator('[role=listitem] .rp-note').evaluateAll(notes => notes.map(note => note.getBoundingClientRect().left));
      expect(edges.length).toBeGreaterThan(1);
      expect(new Set(edges).size).toBe(1);
      // A label lines up with its summary's first line, also when the summary wraps.
      const offsets = await notices.locator('[role=listitem]').evaluateAll(items =>
        items.map(item => {
          const label = item.querySelector('.rp-light')!.getBoundingClientRect();
          const note = item.querySelector('.rp-note')!;
          const line = parseFloat(getComputedStyle(note).lineHeight);
          return Math.abs(label.top + label.height / 2 - (note.getBoundingClientRect().top + line / 2));
        })
      );
      for (const offset of offsets) expect(offset).toBeLessThan(4);
    }
  });
});

test('housekeeping cannot evict notices while the page is hidden', async ({page}) => {
  await page.clock.install();
  await page.goto('/#/activity');
  const notices = page.locator('[data-instance=notices]');
  await notices.evaluate(el => el.scrollIntoView({block: 'center'}));
  const activated = notices.getByRole('listitem').filter({hasText: 'Configuration activated'});
  await expect(activated).toHaveCount(1);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {configurable: true, value: true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.runFor(1000100);
  await expect(activated).toHaveCount(1);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {configurable: true, value: false});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(activated).toHaveCount(1);
});

// The live window is two minutes of ten-second history, so a traffic curve drawn from it has a dozen points across the plot.
async function expectLiveCurves(page: Page) {
  const curves = page.locator(':is([data-module=download], [data-module=upload]) .rp-spark .rp-area-curve');
  await expect(curves).toHaveCount(2);
  for (const curve of await curves.all()) await expect.poll(() => curve.evaluate(pointCount)).toBeGreaterThanOrEqual(10);
  const traffic = page.getByRole('region', {name: 'Traffic', exact: true});
  const area = traffic.locator('.rp-area-curve').first();
  await expect.poll(() => area.evaluate(pointCount)).toBeGreaterThanOrEqual(10);
  // The curve spans the window rather than bunching at its newest edge.
  const plot = await traffic.locator('.rp-area-grid').first().boundingBox();
  const drawn = await area.boundingBox();
  expect(drawn!.width).toBeGreaterThan(plot!.width * 0.8);
}
const pointCount = (path: Element) => (path.getAttribute('d')?.match(/[MLC]/g) ?? []).length;
// A sparkline waits for its second sample: whatever is drawn has at least two points, and a lone sample leaves no dot.
async function expectNoLoneSample(page: Page) {
  await expect(page.locator('.rp-spark circle')).toHaveCount(0);
  for (const curve of await page.locator('.rp-spark .rp-area-curve').all()) expect(await curve.evaluate(pointCount)).toBeGreaterThanOrEqual(2);
}

test('the live curves keep their window after the page was hidden', async ({page}) => {
  await page.clock.install();
  await page.goto('/#/activity');
  await expectLiveCurves(page);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {configurable: true, value: true});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.runFor(600000);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', {configurable: true, value: false});
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.clock.runFor(1000);
  await expectLiveCurves(page);
});

test('the live curves are drawn when the page opens after the session has run a while', async ({page}) => {
  await page.clock.install();
  await page.goto('/#/overview');
  await expect(page.getByRole('heading', {level: 1})).toBeVisible();
  await page.clock.runFor(600000);
  await page.goto('/#/activity');
  await page.clock.runFor(1000);
  await expectLiveCurves(page);
});

for (const width of [390, 1440]) {
  test.describe(`${width}px metric tiles`, () => {
    test.use({viewport: {width, height: 900}});
    test('keep a readable sparkline and equal heights in each row, and their heights without sparklines', async ({page}) => {
      const tilesOf = ':is([data-instance=latency], [data-instance=download], [data-instance=upload]) > .rp-card';
      await page.clock.install();
      await page.goto('/#/activity');
      await expectNoLoneSample(page);
      // CPU and latency draw the session's own polls; the node list comes every 30 seconds.
      await page.clock.runFor(1000);
      await expectNoLoneSample(page);
      await page.clock.runFor(60000);
      await expect(page.locator(`${tilesOf} .rp-spark svg`)).toHaveCount(3);
      const measure = () =>
        page.locator(tilesOf).evaluateAll(elements =>
          elements.map(tile => {
            const box = tile.getBoundingClientRect();
            const style = getComputedStyle(tile);
            const inset =
              parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) + parseFloat(style.borderLeftWidth) + parseFloat(style.borderRightWidth);
            const value = tile.querySelector('.rp-big')!.getBoundingClientRect();
            const spark = tile.querySelector('.rp-spark')?.getBoundingClientRect();
            // A sparkline beside the value takes the body's room less the widest value and the gap (dashboard.css, cards-dashboard.css).
            const length = (name: string) => {
              const probe = document.body.appendChild(document.createElement('i'));
              probe.style.width = `var(${name})`;
              const width = probe.getBoundingClientRect().width;
              probe.remove();
              return width;
            };
            const short = tile.closest('.rp-dashboard-cell')?.getAttribute('data-height') === 'short';
            const room = tile.querySelector('.rp-tile-body')!.clientWidth - length('--rp-tile-value') - length(short ? '--rp-space-2' : '--rp-space-3');
            return {
              room,
              label: tile.querySelector('.rp-tile-head')!.textContent,
              head: tile.querySelector('.rp-tile-head')!.getBoundingClientRect().height,
              line: tile.querySelector('.rp-tile-body')!.getBoundingClientRect().top - box.top,
              top: Math.round(box.top),
              height: box.height,
              content: box.width - inset,
              spark: spark && {width: spark.width, height: spark.height, beside: spark.left >= value.right, below: spark.top >= value.bottom}
            };
          })
        );
      const tiles = await measure();
      // The latency tile keeps its picker on the caption's line, so its header and value line match the others'.
      const [download, latency] = ['Download', 'Current node'].map(label => tiles.find(tile => tile.label!.startsWith(label))!);
      expect([latency.head, latency.line], 'latency header and value line').toEqual([download.head, download.line]);
      // One plot height; under the value every plot spans the tile, beside it each fills the room up to the same cap.
      expect(new Set(tiles.map(tile => tile.spark!.height)).size, 'plot heights').toBe(1);
      expect(new Set(tiles.filter(tile => tile.spark!.below).map(tile => Math.round(tile.spark!.width))).size, 'stacked plot widths').toBeLessThanOrEqual(1);
      for (const tile of tiles.filter(tile => !tile.spark!.below)) expect(tile.spark!.width, `${tile.label}: plot width`).toBeLessThanOrEqual(tile.room + 0.5);
      for (const tile of tiles) {
        const row = tiles.filter(other => other.top === tile.top);
        for (const other of row) expect(other.height, `${tile.label} and ${other.label} share a row`).toBeCloseTo(tile.height, 0);
        if (!tile.spark) continue;
        // A tile narrower than the value and a 64px line stacks them (cards-dashboard.css).
        if (tile.content < 174) {
          expect(tile.spark.below, `${tile.label}: sparkline under the value`).toBe(true);
          expect(tile.spark.width, `${tile.label}: sparkline width`).toBeGreaterThanOrEqual(tile.content * 0.6);
        } else expect(tile.spark.beside, `${tile.label}: sparkline beside the value`).toBe(true);
      }
      await page.evaluate(() => localStorage.setItem('doona-sparklines', 'off'));
      await page.reload();
      await expect(page.locator(`${tilesOf} .rp-big`)).toHaveCount(3);
      await expect(page.locator(`${tilesOf} .rp-spark`)).toHaveCount(0);
      expect((await measure()).map(tile => [tile.top, tile.height])).toEqual(tiles.map(tile => [tile.top, tile.height]));
    });
  });
}

test('the latency sparkline restarts when the tile picks another group', async ({page}) => {
  const {api} = await mockBackend(page);
  // The line is the session's own readings only for a backend that keeps no node samples.
  await page.route(/\/api\/v1\/nodes\/[^/?]+$/, async route => {
    const node = await api.node(decodeURIComponent(new URL(route.request().url()).pathname.split('/').pop()!));
    await route.fulfill({json: {...node, health: node.health.map(row => ({...row, history: undefined}))}});
  });
  await page.clock.install({time: new Date('2026-09-16T00:00:00Z')});
  await page.goto('/#/activity');
  await expect(page.locator('.rp-latency .rp-tile-val .rp-big')).toHaveText(/ms/);
  // Hold time between reads: a menu can pause and resume the tile, and events can bring a read forward.
  await expect(async () => page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 50))).toPass();
  const curve = page.locator('.rp-latency .rp-spark .rp-area-curve');
  // A read answers after the clock has moved on, so a slow machine needs further steps of time, each a read, to draw the line.
  const advanceToPoints = async () => {
    await page.clock.runFor(31000);
    return (await curve.count()) ? curve.evaluate(pointCount) : 0;
  };
  await expect.poll(advanceToPoints, {timeout: 20000}).toBeGreaterThanOrEqual(3);
  await page.locator('.rp-latency .rp-select').click();
  const group = page.getByRole('menuitemradio', {name: 'proxy', exact: true});
  // The virtual menu restores pointer events on a timer after scrolling; let it run while picking.
  await page.clock.resume();
  await scrollIntoList(group);
  await group.click();
  await expect(page.getByRole('menu')).toBeHidden();
  await expect(async () => page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 50))).toPass();
  // One sample is no line; the box stays.
  await expect(curve).toHaveCount(0);
  await expectNoLoneSample(page);
  await expect(page.locator('.rp-latency .rp-spark')).toBeVisible();
  await expect.poll(advanceToPoints, {timeout: 20000}).toBeGreaterThanOrEqual(2);
});

// The picker stays inside the tile; phones keep two tiles per row and truncate long node names.
for (const [width, lang] of [
  [320, 'en'],
  [320, 'zh-TW'],
  [360, 'en'],
  [360, 'zh-TW'],
  [390, 'zh-CN'],
  [1440, 'en']
] as const)
  test.describe(`${width}px ${lang} metric strip`, () => {
    test.use({viewport: {width, height: 800}, storage: {'doona-lang': lang}});
    test('keeps two tiles to a row and the group picker inside its tile', async ({page}) => {
      const backend = await mockBackend(page);
      backend.handlers['GET nodes'] = async () => {
        const result = await backend.api.nodes({limit: 1000});
        return {...result, nodes: result.nodes.map(node => ({...node, name: `${node.name}-relay-through-a-long-provider-name`}))};
      };
      const groups = await backend.api.groups();
      backend.handlers['GET groups'] = async () => groups.map(group => ({...group, name: `${group.name}-a-long-policy-group-name`}));
      // The clock holds the trigger's own close timer, set when the pointer left the text, until focus has come back.
      if (width === 1440) await page.clock.install();
      await page.goto('/#/activity');
      const trigger = page.locator('.rp-latency .rp-select');
      await trigger.click();
      await page.getByRole('menuitemradio', {name: 'proxy-a-long-policy-group-name', exact: true}).click();
      // A slow round trip makes the target a past time, so the pause is tried again.
      if (width === 1440) await expect(async () => page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 50))).toPass();
      const tile = page.locator('[data-instance="latency"] .rp-card').first();
      const picker = tile.locator('.rp-tile-head .rp-select');
      await expect(picker).toContainText('-relay-through-a-long-provider-name');
      const tops = await page.locator('.rp-dashboard-cell[data-hold="tile"]').evaluateAll(tiles => tiles.map(el => Math.round(el.getBoundingClientRect().top)));
      const rows = [...new Set(tops)].map(top => tops.filter(other => other === top).length);
      // The preset places the tiles; a phone never fits more than two to a row, and keeps two side by side where it can.
      if (width < 600) expect(rows.every(count => count <= 2) && rows.includes(2), `tiles per row: ${rows.join(', ')}`).toBe(true);
      const {edge, left, start, parts, name, gap, height, chevron, control} = await tile.evaluate(el => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        const button = el.querySelector('.rp-tile-head .rp-select')!;
        const text = button.querySelector<HTMLElement>('.rp-truncate:last-child');
        return {
          edge: box.right - parseFloat(style.paddingInlineEnd),
          left: box.left + parseFloat(style.paddingInlineStart),
          start: button.getBoundingClientRect().left,
          parts: [button, button.querySelector('svg')!].map(part => part.getBoundingClientRect().right),
          name: text && {full: text.scrollWidth, shown: text.clientWidth, overflow: getComputedStyle(text).textOverflow},
          gap: getComputedStyle(button).gap,
          height: button.getBoundingClientRect().height,
          chevron: button.querySelector('svg')!.getBoundingClientRect().width,
          control: parseFloat(getComputedStyle(button).getPropertyValue('--rp-control'))
        };
      });
      expect(start).toBeGreaterThanOrEqual(left - 0.5);
      for (const right of parts) expect(right).toBeLessThanOrEqual(edge + 0.5);
      expect(name, 'the name is ellipsised').not.toBeNull();
      expect(name!.full).toBeGreaterThan(name!.shown);
      expect(name!.overflow).toBe('ellipsis');
      expect(gap).toBe('4px');
      expect(height).toBe(control);
      expect(chevron).toBe(20);
      if (width === 1440) {
        await expect(picker.locator('.rp-truncate')).toHaveAttribute('data-tip');
        const tip = page.getByRole('tooltip').filter({hasText: (await picker.textContent())!});
        await picker.focus();
        await page.keyboard.press('Tab');
        await page.keyboard.press('Shift+Tab');
        await page.clock.runFor(700);
        await expect(tip).toBeVisible();
        // A tip that is closing stays in the DOM, marked, until its exit ends.
        await expect(tip).not.toHaveAttribute('data-exiting');
        await page.clock.resume();
        await page.keyboard.press('Tab');
        await expect(tip).toBeHidden();
        await page.keyboard.press('Shift+Tab');
      }
      await picker.click();
      await expect(page.getByRole('menuitemradio', {name: 'proxy-a-long-policy-group-name', exact: true})).toBeVisible();
      await expect(page.getByRole('menu')).not.toContainText('-relay-through-a-long-provider-name');
    });
  });

async function mockManyGroups(page: Page) {
  const backend = await mockBackend(page);
  const base = (await backend.api.groups())[0];
  backend.handlers['GET groups'] = async () => Array.from({length: 40}, (_, i) => ({...base, id: `group-${i}`, name: `group-${i}`}));
}

test.describe('many outbounds', () => {
  test.use({storage: {'doona-mock-big': '3000'}});

  test('the outbound usage legend scrolls instead of growing the card', async ({page}) => {
    // A narrow card puts the legend under the ring, and its largest size lists eight outbounds (contentLimit), more than six one-line rows.
    await page.addInitScript(
      value => localStorage.setItem('doona-dashboard', value),
      JSON.stringify({version: 4, preset: 'overview', items: [{id: 'outbounds', form: 'donut', size: 'large', width: 3}]})
    );
    await page.goto('/#/activity');
    const legend = page.locator('[data-module=outbounds] .rp-donut .lst');
    await expect(legend.locator('.r')).toHaveCount(8);
    expect(
      await legend.evaluate(el => {
        const style = getComputedStyle(el);
        const height = el.getBoundingClientRect().height + parseFloat(style.marginTop) + parseFloat(style.marginBottom);
        return el.scrollHeight > el.clientHeight && height <= 170;
      })
    ).toBe(true);
  });

  test.describe('without the service worker', () => {
    // Request interception does not see what a service worker fetches.
    test.use({serviceWorkers: 'block'});
    test('the group search loads on intent and keeps the menu size while it arrives', async ({page}) => {
      await mockManyGroups(page);
      // The idle warm-up loads other pages that import the search list, which would fetch it before the hover.
      await page.addInitScript(() => {
        window.requestIdleCallback = () => 0;
      });
      const chunk = /\/SearchList-[\w-]+\.js$/;
      let fetched = 0;
      let release = () => {};
      const arrived = new Promise<void>(resolve => (release = resolve));
      await page.route(chunk, async route => {
        fetched++;
        await arrived;
        await route.continue();
      });
      await page.goto('/#/activity');
      const trigger = page.getByRole('button', {name: /^Groups: /});
      await expect(trigger).toBeVisible();
      expect(fetched).toBe(0);
      await trigger.hover();
      await expect.poll(() => fetched).toBe(1);
      await trigger.click();
      const popover = page.locator('.rp-popover');
      await expect(popover.locator('.rp-menu-pending')).toBeVisible();
      // The popover drifts 4px as it enters; measure where it settles, not a frame of the entrance.
      await popover.evaluate(el => Promise.all(el.getAnimations({subtree: true}).map(animation => animation.finished)));
      const pending = await popover.boundingBox();
      release();
      await expect(page.getByRole('searchbox', {name: 'Groups'})).toBeFocused();
      expect(await popover.boundingBox()).toEqual(pending);
    });
  });

  test('the group menu searches and selects the filtered group by keyboard', async ({page}) => {
    await mockManyGroups(page);
    await page.goto('/#/activity');
    const trigger = page.getByRole('button', {name: /^Groups: /});
    await trigger.click();
    const menu = page.getByRole('menu', {name: 'Groups', exact: true});
    const search = page.getByRole('searchbox', {name: 'Groups'});
    await expect(search).toBeFocused();
    await expect(menu.getByRole('menuitemradio').first()).toHaveText('Automatic');
    expect(await menu.getByRole('menuitemradio').count()).toBeLessThan(41);
    await menu.evaluate(el => el.scrollTo(0, el.scrollHeight));
    const target = menu.getByRole('menuitemradio').last();
    const name = await target.getAttribute('data-key');
    expect(name).not.toBeNull();
    await search.fill(name!);
    await expect(menu.getByRole('menuitemradio')).toHaveCount(1);
    await expect(menu.locator('.desc')).toHaveCount(0);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(menu).toHaveCount(0);
    expect(
      await page.evaluate(() => JSON.parse(localStorage.getItem('doona-dashboard')!).items.find((item: {id: string}) => item.id === 'latency').group)
    ).toBe(name);
    await expect(trigger).toBeFocused();
    await trigger.click();
    // The virtual list renders the selected row only once the filter narrows it into view.
    await search.fill(name!);
    await expect(menu.getByRole('menuitemradio', {name: new RegExp(name!)})).toHaveAttribute('aria-checked', 'true');
    await expect(menu.locator('.desc')).toHaveCount(0);
    await expect(menu.locator('[aria-checked="true"]')).toHaveCount(1);
    await expect(trigger).toHaveText('hk-01');
    await expect(trigger).toHaveAccessibleName('Groups: hk-01');
    await page.keyboard.press('Escape');
    await expect(search).toHaveValue('');
    await page.keyboard.press('Escape');
    await expect(trigger).toBeFocused();
  });
});

test('an engine whose configuration syntax doona does not write shows no mode and takes no change', async ({page}) => {
  // The status beside the mode is wider than Apply, so the segmented control shows whole only where the outbound card is
  // wide enough for its label, the choice and the status on one row.
  await page.setViewportSize({width: 1440, height: 900});
  const {api, handlers, requests} = await mockBackend(page);
  const main = (await api.config()).sources.find(source => source.kind === 'main')!;
  const marked = main.content!.replace('\nrouting {\n', '\nrouting {\n  l4proto(tcp, udp) -> proxy # doona: outbound mode\n');
  await api.pollOperation(await api.replaceConfigSource(main.id, marked, `"${main.content_sha256}"`));
  const version = await api.version();
  handlers['GET version'] = async () => ({...version, engine: {...version.engine, name: 'other'}});
  await page.goto('/#/activity');
  await expect(page.locator('.rp-version')).toBeVisible();
  const mode = page.getByRole('radiogroup', {name: 'Outbound mode', includeHidden: true});
  await expect(page.getByText('Not provided by this backend', {exact: true}).first()).toBeVisible();
  // The status takes the row's room, so the choice folds into its picker, which is disabled; its segments stay in the page.
  await expect(page.locator('[data-instance="exit"]').getByRole('button', {name: 'Outbound mode', exact: true})).toBeDisabled();
  for (const name of ['Rule', 'Direct', 'Global']) {
    await expect(mode.getByRole('radio', {name, exact: true, includeHidden: true})).toBeDisabled();
    await expect(mode.getByRole('radio', {name, exact: true, includeHidden: true})).not.toBeChecked();
  }
  await expect(page.getByRole('button', {name: 'Apply', exact: true})).toHaveCount(0);
  expect(requests.filter(request => request.method() !== 'GET')).toEqual([]);
});

test('the mode card waits for the version before saying the mode is not provided', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  const {api, handlers} = await mockBackend(page);
  const version = await api.version();
  let answer = () => {};
  const held = new Promise<void>(resolve => (answer = resolve));
  handlers['GET version'] = async () => {
    await held;
    return version;
  };
  await page.goto('/#/activity');
  // While the engine is unknown the card looks as it does before the configuration arrives.
  await expect(page.getByRole('button', {name: 'Why is the mode read-only?'})).toBeVisible();
  await expect(page.getByText('Not provided by this backend', {exact: true})).toHaveCount(0);
  answer();
  await expect(page.getByRole('radiogroup', {name: 'Outbound mode'}).getByRole('radio', {name: 'Rule', exact: true})).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByText('Not provided by this backend', {exact: true})).toHaveCount(0);
});

test('staged mode changes require discard before navigation', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto('/#/activity');
  const mode = page.getByRole('radiogroup', {name: 'Outbound mode'});
  await mode.getByRole('radio', {name: 'Direct', exact: true}).click();
  await page.locator('.rp-nav[href="#/overview"]').click();
  const dialog = page.getByRole('alertdialog', {name: 'Discard changes not applied?'});
  await dialog.getByRole('button', {name: 'Cancel', exact: true}).click();
  await expect(mode.getByRole('radio', {name: 'Direct', exact: true})).toHaveAttribute('aria-checked', 'true');
  await page.locator('.rp-nav[href="#/overview"]').click();
  await dialog.getByRole('button', {name: 'Discard changes', exact: true}).click();
  await expect(page).toHaveURL(/#\/overview$/);
  await page.locator('.rp-nav[href="#/activity"]').click();
  await expect(mode.getByRole('radio', {name: 'Rule', exact: true})).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[data-instance="exit"]').getByRole('button', {name: 'Apply', exact: true})).toBeDisabled();
});

test('local traffic renders without history and latency falls back to a node without groups', async ({page}) => {
  const api = createMockApi({faults: true});
  const capabilities = await api.capabilities();
  for (const resource of Object.values(capabilities.resources)) resource.available = false;
  capabilities.resources.nodes.available = true;
  capabilities.resources.runtime.available = true;
  const nodes = await api.nodes({limit: 1000});
  const healthy = nodes.nodes.find(node => node.name === 'hk-01')!;
  const unavailable = nodes.nodes.find(node => node.name === 'jp-01')!;
  nodes.nodes = [
    {...healthy, id: 'a/hk', name: 'HK', subscription_tag: 'provider-a'},
    {...unavailable, id: 'b/hk', name: 'HK', subscription_tag: 'provider-b'}
  ];
  const responses: Record<string, unknown> = {'/capabilities': capabilities, '/version': await api.version(), '/nodes': nodes};
  await page.addInitScript(() => localStorage.setItem('doona-api', location.origin));
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === '/runtime') {
      const runtime = await api.runtime();
      runtime.traffic.sampled_at = new Date().toISOString();
      return route.fulfill({json: runtime});
    }
    return route.fulfill({json: responses[path]});
  });
  await page.goto('/#/activity');
  await expect(page.getByRole('region', {name: 'Traffic', exact: true}).locator('.rp-activity-surface')).toBeVisible();
  const trigger = page.getByRole('button', {name: /^Groups: /});
  const card = trigger.locator('xpath=ancestor::*[contains(@class,"rp-card")][1]');
  await expect(trigger).toHaveText('HK');
  await expect(card.locator('.rp-tile-val .rp-big')).toContainText('ms');
  await trigger.click();
  await expect(page.getByRole('menuitemradio')).toHaveCount(1);
  await expect(page.getByRole('menuitemradio')).toHaveText('Automatic');
});

browserTest('configuration read failures are shown instead of write restrictions', async ({page}) => {
  const api = createMockApi();
  const capabilities = await api.capabilities();
  for (const [key, resource] of Object.entries(capabilities.resources)) if (key !== 'config') resource.available = false;
  const responses: Record<string, unknown> = {'/capabilities': capabilities, '/version': await api.version(), '/runtime': await api.runtime()};
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('doona-api', location.origin);
    localStorage.setItem('doona-lang', 'en');
  });
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (path === '/config')
      return route.fulfill({status: 500, json: {error: {code: 'internal_error', message: 'Configuration storage failed'}, request_id: 'config-read'}});
    return route.fulfill({json: responses[path]});
  });
  await page.goto('/#/activity');
  const row = page.locator('main .rp-widget-row').filter({hasText: 'Outbound mode'});
  await expect(row.getByText('Configuration storage failed')).toBeVisible();
  await expect(row.getByRole('button', {name: 'Retry', exact: true})).toBeVisible();
  await expect(page.getByText('Needs a writable main configuration', {exact: true})).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('optional runtime does not block independent activity sections or poll an unsupported endpoint', async ({page}) => {
  const {capabilities, requests} = await mockBackend(page);
  capabilities.resources.runtime.available = false;
  await page.clock.install();
  // The resources card draws its memory as an area chart; its default form is the key-value list.
  await page.addInitScript(
    value => localStorage.setItem('doona-dashboard', value),
    JSON.stringify({version: 4, preset: 'overview', items: [{id: 'latency'}, {id: 'outbounds'}, {id: 'resources', form: 'area'}]})
  );
  await page.goto('/#/activity');
  await expect(page.getByRole('button', {name: /^Groups: /})).toBeVisible();
  await page.locator('[data-instance=resources]').evaluate(el => el.scrollIntoView({block: 'center'}));
  await page.clock.runFor(100);
  await expect(page.locator('[data-instance=resources] .rp-activity-surface')).toBeVisible();
  await expect(page.getByRole('heading', {name: 'Outbound usage', exact: true})).toBeVisible();
  await page.clock.fastForward(10100);
  expect(requests.filter(request => new URL(request.url()).pathname === '/api/v1/runtime')).toEqual([]);
});

test('interleaved mandatory rules reject mode changes without writing configuration', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  const {api, handlers, requests} = await mockBackend(page);
  const config = await api.config();
  const source = config.sources.find(source => source.kind === 'main')!;
  source.content = 'routing {\n  domain(example.com) -> proxy\n  pname(system) -> direct(must)\n  fallback: proxy\n}\n';
  source.content_sha256 = await sha256(source.content);
  handlers['GET config'] = async () => config;
  await page.goto('/#/activity');
  await page.getByRole('radiogroup', {name: 'Outbound mode'}).getByRole('radio', {name: 'Direct', exact: true}).click();
  await page.locator('[data-instance="exit"]').getByRole('button', {name: 'Apply', exact: true}).click();
  await page.getByRole('alertdialog', {name: 'Apply Direct mode?'}).getByRole('button', {name: 'Apply', exact: true}).click();
  const toast = page.locator('.rp-toast.negative');
  await expect(toast).toContainText('Move the must rules to the top of the routing block');
  // The rule in the way is named on its own line.
  await expect(toast).toContainText('domain(example.com) -> proxy');
  expect(requests.filter(request => request.method() === 'PUT')).toEqual([]);
});

test('the demo switches the outbound mode and back while preserving mandatory rules', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  const {api} = await mockBackend(page);
  const main = (await api.config()).sources.find(source => source.kind === 'main')!;
  const block = scanConfig(main.content!).blocks.find(block => block.name === 'routing')!;
  const content = main.content!.slice(0, block.from) + demoRouting + main.content!.slice(block.to);
  await api.pollOperation(await api.replaceConfigSource(main.id, content, `"${main.content_sha256}"`));
  await page.goto('/#/activity');
  const modes = page.getByRole('radiogroup', {name: 'Outbound mode'});
  await modes.getByRole('radio', {name: 'Direct', exact: true}).click();
  await page.locator('[data-instance="exit"]').getByRole('button', {name: 'Apply', exact: true}).click();
  await page.getByRole('alertdialog', {name: 'Apply Direct mode?'}).getByRole('button', {name: 'Apply', exact: true}).click();
  await expect(page.locator('.rp-toast.positive')).toContainText('reloaded: Direct');
  await expect(page.locator('.rp-toast.negative')).toHaveCount(0);
  // The catch-all is a real rule of the new generation, right after the must rules.
  await page.goto('/#/rules?tab=list&view=advanced');
  const rules = page.locator('.rp-table [role=rowgroup]:last-child [role=row][data-key]');
  await expect(rules.nth(0)).toContainText('pname(NetworkManager, systemd-resolved) && l4proto(udp) && dport(53)');
  await expect(rules.nth(0)).toContainText('direct');
  await expect(rules.nth(0).getByText('must', {exact: true})).toBeVisible();
  await expect(rules.nth(1)).toContainText('dip(geoip: private)');
  await expect(rules.nth(1)).toContainText('direct');
  await expect(rules.nth(1).getByText('must', {exact: true})).toBeVisible();
  await expect(rules.nth(2)).toContainText('l4proto(tcp, udp)');
  await expect(rules.nth(2)).toContainText('direct');
  await page.goto('/#/activity');
  await expect(modes.getByRole('radio', {name: 'Direct', exact: true})).toBeChecked();
  await modes.getByRole('radio', {name: 'Rule', exact: true}).click();
  await page.locator('[data-instance="exit"]').getByRole('button', {name: 'Apply', exact: true}).click();
  await expect(page.locator('.rp-toast.positive').filter({hasText: 'reloaded: Rule'})).toBeVisible();
  await expect(modes.getByRole('radio', {name: 'Rule', exact: true})).toBeChecked();
});

test.describe(() => {
  test.use({storage: faults});
  test('the status card reports a degraded datapath as the Overview header does', async ({page}) => {
    await page.goto('/#/activity');
    const status = page.locator('[data-instance=status] .rp-light');
    await expect(status).toHaveText('Running, datapath degraded');
    await expect(status).toHaveClass(/\bwarn\b/);
  });
});

test('the active connections tile opens the connection list', async ({page}) => {
  // The overview draws the connections as a sparkline; the compact preset has the tile.
  await page.addInitScript(
    value => localStorage.setItem('doona-dashboard', value),
    JSON.stringify({version: 4, preset: 'compact', items: ['status', 'download', 'upload', 'connections'].map(id => ({id}))})
  );
  await page.goto('/#/activity');
  await page
    .getByRole('link', {name: /^Active connections/})
    .first()
    .click();
  await expect(page).toHaveURL(/#\/connections\?tab=list$/);
  await expect(page.getByRole('tab', {name: 'List', exact: true})).toHaveAttribute('aria-selected', 'true');
});

test('the download and upload tiles open the connections traffic', async ({page}) => {
  for (const name of ['Download', 'Upload']) {
    await page.goto('/#/activity');
    await page.getByRole('link', {name: new RegExp(`^${name}: `)}).click();
    await expect(page).toHaveURL(/#\/connections\?tab=traffic$/);
    await expect(page.getByRole('tab', {name: 'Traffic', exact: true})).toHaveAttribute('aria-selected', 'true');
  }
});

test('the rankings, outbound usage and latency tile open the connections and node they name', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto('/#/activity');
  const escape = (text: string) => encodeURIComponent(text).replace(/[.[\]()*+?]/g, '\\$&');
  // The list groups rows by default, so it is a tree grid.
  const list = page.getByRole('treegrid', {name: 'Connections'}).or(page.getByRole('grid', {name: 'Connections'}));
  const ranking = page.locator('[data-instance=ranking]');
  // A cell below the fold draws once it scrolls into view.
  await expect(async () => {
    await ranking.evaluate(el => el.scrollIntoView({block: 'center'}));
    await expect(ranking).toHaveAttribute('data-visible', 'true', {timeout: 1000});
  }).toPass();
  const device = ranking.getByRole('link').first();
  const address = (await device.innerText()).trim();
  await device.click();
  // The device reads as its address and is followed by its MAC address.
  await expect(page).toHaveURL(/#\/connections\?mac=[\da-f]{2}(?:%3A[\da-f]{2}){5}$/);
  await expect(page.getByRole('tab', {name: 'List', exact: true})).toHaveAttribute('aria-selected', 'true');
  await expect(list).toContainText(address);
  await page.goBack();
  await ranking.getByRole('radio', {name: 'Domains', exact: true}).click();
  const domain = ranking.getByRole('link').first();
  const name = (await domain.innerText()).trim();
  await domain.click();
  await expect(page).toHaveURL(new RegExp(`#/connections\\?q=${escape(name)}$`));
  await expect(page.getByRole('searchbox', {name: 'Filter', exact: true})).toHaveValue(name);
  await page.goBack();
  const usage = page.locator('[data-instance=outbounds]');
  await usage.getByRole('link', {name: 'proxy', exact: true}).click();
  await expect(page).toHaveURL(/#\/connections\?out=proxy$/);
  // The outbound picker shows the filter the link set.
  await expect(page.getByRole('button', {name: 'proxy Outbound', exact: true})).toBeVisible();
  await page.goBack();
  const tile = page.locator('[data-instance=latency]');
  const node = tile.getByRole('link');
  await expect(node).toHaveAccessibleName(/^[^→]+: /);
  const nodeName = (await node.getAttribute('aria-label'))!.split(':')[0];
  await node.click();
  await expect(page).toHaveURL(new RegExp(`#/nodes\\?provider=[^&]+&q=${escape(nodeName)}$`));
  await expect(page.getByRole('searchbox', {name: 'Search nodes', exact: true})).toHaveValue(nodeName);
});

test('the getting-started card says what is missing to route through a proxy until it is added', async ({page}) => {
  const backend = await mockBackend(page);
  const config = await backend.api.config();
  // Every top-level routing block goes; the DNS routing nested in dns stays.
  const unrouted = {
    ...config,
    sources: config.sources.map(source => {
      if (!source.content) return source;
      const blocks = scanConfig(source.content).blocks.filter(block => block.name === 'routing');
      const content = blocks.reduceRight((text, block) => text.slice(0, block.from) + text.slice(block.to), source.content);
      return {...source, content};
    })
  };
  backend.handlers['GET config'] = async () => unrouted;
  backend.handlers['GET providers'] = async () => ({providers: [], next_cursor: null});
  backend.handlers['GET nodes'] = async () => ({observed_at: new Date().toISOString(), nodes: [], next_cursor: null});
  await page.goto('/#/activity');
  // The getting-started card names what is missing, and drops its actions once the backend has both.
  const card = page.getByRole('region', {name: 'Getting started', exact: true});
  const subscriptions = card.getByRole('listitem').filter({hasText: 'Add a subscription or nodes'});
  const routing = card.getByRole('listitem').filter({hasText: 'Choose routing rules'});
  await expect(subscriptions.getByRole('link')).toHaveAttribute('href', '#/nodes?add=subscription');
  await routing.getByRole('link', {name: 'Choose rules', exact: true}).click();
  await expect(page).toHaveURL(/#\/rules\?view=simple$/);
  await expect(page.getByRole('radiogroup', {name: 'Routing mode'})).toBeVisible();
  delete backend.handlers['GET config'];
  delete backend.handlers['GET providers'];
  delete backend.handlers['GET nodes'];
  await page.goto('/#/activity');
  await settle(page);
  await page.reload();
  // The card leaves once its reads are in and both steps are done; wait for that before its actions can count as gone.
  await expect.poll(() => page.evaluate(() => localStorage.getItem('doona-getting-started'))).toBe('complete');
  await expect(card).toHaveCount(0);
  await expect(page.getByRole('link', {name: 'Choose rules', exact: true})).toHaveCount(0);
  await expect(page.getByRole('link', {name: 'Add subscription', exact: true})).toHaveCount(0);
});

test('the latency picker shows the resolved node on a phone', async ({page}) => {
  await page.addInitScript(() => {
    localStorage.setItem('doona-lang', 'zh-CN');
    localStorage.setItem('doona-country-flags', 'off');
  });
  await page.setViewportSize({width: 390, height: 900});
  await page.goto('/#/activity');
  const picker = page.locator('.rp-latency .rp-select');
  await expect(picker).toContainText('hk-01');
  await expect(picker).toHaveAccessibleName('组：hk-01');
  // A phone tile hides the caption from view, so the picker on its line keeps room for the name; the caption still names the tile.
  expect(await picker.locator('.rp-truncate').evaluate(el => el.getBoundingClientRect().width)).toBeGreaterThan(0);
  expect(await page.locator('.rp-latency').ariaSnapshot()).toMatch(/region "当前节点"/);
  // The hidden caption is no tab stop: a title tooltip moves to the icon.
  await expect(page.locator('.rp-latency .rp-tile-caption')).not.toHaveAttribute('tabindex', '0');
  const icon = await page.locator('.rp-latency .rp-tile-head > :is(svg, .rp-tile-icon)').boundingBox();
  const controls = await page.locator('.rp-latency .rp-tile-controls').boundingBox();
  expect(controls!.y).toBeLessThan(icon!.y + icon!.height);
});

for (const [lang, scheme, width] of [
  ['en', 'light', 1440],
  ['zh-TW', 'dark', 1440],
  ['zh-CN', 'light', 390]
] as const)
  test.describe(`${lang} ${scheme} latency geometry`, () => {
    test.use({viewport: {width, height: 900}, storage: {'doona-lang': lang, 'doona-scheme': scheme, 'doona-country-flags': 'off'}});
    test('keeps the title above the value and the controls inside the card', async ({page}) => {
      await page.goto('/#/activity');
      const card = page.locator('.rp-latency');
      const picker = card.locator('.rp-select');
      const value = card.locator('.rp-tile-val .rp-big');
      // A phone tile shows the clock icon in the caption's place.
      const title = card.locator(width < 600 ? '.rp-tile-head > :is(svg, .rp-tile-icon)' : '.rp-tile-caption');
      await expect(picker).toHaveText('hk-01');
      await expect(value).toHaveText('84 ms');
      await page.evaluate(() => document.fonts.ready);
      await settleFrames(page);
      const [titleBox, triggerBox, valueBox] = await Promise.all([box(title), box(picker), box(value)]);
      expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(triggerBox.x);
      expect(titleBox.y + titleBox.height).toBeLessThanOrEqual(valueBox.y);
      expect(triggerBox.y + triggerBox.height).toBeLessThanOrEqual(valueBox.y);
      expect(await value.evaluate(el => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(
        await picker.evaluate(el => parseFloat(getComputedStyle(el).fontSize))
      );
      for (const element of width < 600 ? [picker, value] : [title, picker, value]) {
        await expectTextInside(element);
        expect(
          await element.evaluate(el => {
            const card = el.closest('.rp-latency')!.getBoundingClientRect();
            const own = el.getBoundingClientRect();
            return own.left >= card.left && own.right <= card.right && own.top >= card.top && own.bottom <= card.bottom;
          })
        ).toBe(true);
      }
    });
  });

test('the latency menu contains only Automatic and group names with one checked choice', async ({page}) => {
  const backend = await mockBackend(page);
  backend.handlers['GET groups'] = async () => (await backend.api.groups()).filter(group => ['proxy', 'auto', 'gaming', 'backup'].includes(group.name));
  await page.goto('/#/activity');
  await page.getByRole('button', {name: /^Groups: /}).click();
  const menu = page.getByRole('menu', {name: 'Groups', exact: true});
  await expect(page.locator('.rp-latency .rp-select')).toHaveAccessibleName('Groups: hk-01');
  await expect(menu).toHaveAccessibleName('Groups');
  await expect(menu.getByRole('menuitemradio')).toHaveText(['Automatic', 'proxy', 'auto', 'gaming', 'backup']);
  await expect(menu.locator('p, .rp-menu-note, .desc')).toHaveCount(0);
  await expect(menu.locator('[aria-checked="true"]')).toHaveCount(1);
  await expect(menu.getByRole('menuitemradio', {name: 'Automatic', exact: true})).toHaveAttribute('aria-checked', 'true');
});

// The traffic chart at every width: a plot for download over one for upload, one height each, every axis label inside
// the plot's box, a value gutter as wide as its widest label and the gap, time labels apart from each other and under
// the lower plot only, readable secondary text, and no ring on the plot under a pointer or after a click. The legend is
// one line of each series' swatch, name and live value from the card's text inset, and the plots take the card down to
// its padding. Hovering either plot guides across both and tips a table: the time over each series' current value,
// peak and average, the last two of which the chart's description also carries.
for (const [width, scheme] of [
  [1440, 'dark'],
  [1440, 'light'],
  [390, 'dark']
] as const)
  test.describe(`traffic chart ${width} ${scheme}`, () => {
    test.use({viewport: {width, height: 900}, storage: {'doona-lang': 'zh-TW', 'doona-scheme': scheme}});
    test('stacks its plots, keeps its labels inside and apart, tips both series and leaves its plot unringed under a pointer', async ({page}) => {
      await page.goto('/#/activity');
      const card = page.locator('[data-instance="history"] section.rp-card');
      const plot = card.locator('.rp-area-plot > svg');
      await expect(plot).toBeVisible();
      await expect(card.locator('.rp-facts')).toHaveCount(0);
      // Each series' live value, then each one's peak.
      await expect(card.locator('.rp-legend .it')).toHaveCount(4);
      await expect(card.locator('.rp-area-marks')).toHaveCount(2);
      await page.evaluate(() => document.fonts.ready);
      const geometry = await card.evaluate(card => {
        const svg = card.querySelector('.rp-area-plot > svg')!.getBoundingClientRect();
        const contrast = (fore: string, back: string) => {
          const luminance = (colour: string) => {
            const [r, g, b] = colour
              .match(/[\d.]+/g)!
              .map(Number)
              .map(v => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
            return 0.2126 * r + 0.7152 * g + 0.0722 * b;
          };
          const [hi, lo] = [luminance(fore), luminance(back)].sort((a, b) => b - a);
          return (hi + 0.05) / (lo + 0.05);
        };
        const ground = getComputedStyle(card).backgroundColor;
        const labels = [...card.querySelectorAll('.rp-area-tick, .rp-legend .it')];
        const pad = getComputedStyle(card);
        const outer = card.getBoundingClientRect();
        const inner = {
          left: outer.left + parseFloat(pad.borderLeftWidth) + parseFloat(pad.paddingLeft),
          right: outer.right - parseFloat(pad.borderRightWidth) - parseFloat(pad.paddingRight),
          bottom: outer.bottom - parseFloat(pad.borderBottomWidth) - parseFloat(pad.paddingBottom)
        };
        const grid = card.querySelector('.rp-area-grid')!.getBoundingClientRect();
        const values = [...card.querySelectorAll('.rp-area-y-ticks text')].map(text => text.getBoundingClientRect());
        const times = [...card.querySelectorAll('.rp-area-x-ticks text')].map(text => text.getBoundingClientRect()).sort((a, b) => a.left - b.left);
        const entries = [...card.querySelectorAll('.rp-legend .it')].map(entry => entry.getBoundingClientRect());
        const token = (name: string) => parseFloat(getComputedStyle(card).getPropertyValue(name));
        return {
          gaps: {gutter: token('--rp-space-2'), times: token('--rp-space-4')},
          ticks: [...values, ...times].map(box => ({
            above: svg.top - box.top,
            below: box.bottom - svg.bottom,
            start: box.left - svg.left,
            end: svg.right - box.right
          })),
          // Each plot labels at least its top.
          valueLabels: values.length,
          timeGaps: times.slice(1).map((box, i) => box.left - times[i].right),
          gutter: Math.min(...values.map(box => box.left)) - grid.right,
          plotStart: svg.left - inner.left,
          band: inner.bottom - svg.bottom,
          legendLines: new Set(entries.map(entry => Math.round(entry.top))).size,
          legendStart: Math.min(...entries.map(entry => entry.left)) - inner.left,
          legendEnd: Math.max(...entries.map(entry => entry.right)) - inner.right,
          // The swatch, the name, then the live value.
          entries: [...card.querySelectorAll('.rp-legend .it')].map(entry => [...entry.childNodes].map(node => node.nodeName)),
          description: card.querySelector('svg desc')?.textContent,
          labels: labels.map(label => {
            const style = getComputedStyle(label);
            return {size: parseFloat(style.fontSize), ratio: contrast(label.tagName === 'text' ? style.fill : style.color, ground)};
          })
        };
      });
      for (const tick of geometry.ticks) {
        expect(tick.above, 'label above the plot box').toBeLessThanOrEqual(0.5);
        expect(tick.below, 'label below the plot box').toBeLessThanOrEqual(0.5);
        expect(tick.start, 'label before the plot box').toBeGreaterThanOrEqual(-0.5);
        expect(tick.end, 'label past the plot box').toBeGreaterThanOrEqual(-0.5);
      }
      expect(geometry.valueLabels).toBeGreaterThanOrEqual(2);
      for (const gap of geometry.timeGaps) expect(gap, 'time labels apart').toBeGreaterThanOrEqual(geometry.gaps.times);
      expect(geometry.gutter, 'value gutter').toBeGreaterThanOrEqual(geometry.gaps.gutter - 0.5);
      expect(geometry.gutter, 'value gutter').toBeLessThanOrEqual(geometry.gaps.gutter + 1.5);
      expect(Math.abs(geometry.plotStart), 'plot at the text inset').toBeLessThanOrEqual(1);
      expect(Math.abs(geometry.band), 'no band under the plot').toBeLessThanOrEqual(1);
      expect(geometry.legendLines, 'legend lines').toBeLessThanOrEqual(2);
      expect(Math.abs(geometry.legendStart), 'legend at the text inset').toBeLessThanOrEqual(1);
      expect(geometry.legendEnd, 'legend within the card').toBeLessThanOrEqual(1);
      // A peak is not a line of its own, so it has no swatch.
      expect(geometry.entries).toEqual([...Array(2).fill(['I', '#text', '#text', 'B']), ...Array(2).fill(['#text', '#text', 'B'])]);
      expect(geometry.description).toMatch(/^下載峰值：.+下載平均：.+上傳峰值：.+上傳平均：/);
      expect(geometry.labels.length).toBeGreaterThan(4);
      for (const label of geometry.labels) {
        expect(label.size).toBeGreaterThanOrEqual(12);
        expect(label.ratio).toBeGreaterThanOrEqual(4.5);
      }
      // A pointer over the lower plot guides across both and tips both series.
      await plot.scrollIntoViewIfNeeded();
      const area = (await plot.boundingBox())!;
      await page.mouse.move(area.x + area.width / 2, area.y + area.height * 0.6);
      const tip = page.locator('.rp-boundedtip');
      await expect(tip).toBeVisible();
      await expect(tip.locator('thead th')).toHaveText([/\d:\d{2}/, '目前', '峰值', '平均']);
      await expect(tip.locator('tbody th')).toHaveText(['下載', '上傳']);
      for (const row of await tip.locator('tbody tr').all()) await expect(row.locator('td')).toHaveText([/\d/, /\d/, /\d/]);
      const guides = await plot.evaluate(svg => [...svg.querySelectorAll(':scope > path[stroke-dasharray]')].map(path => path.getBoundingClientRect().height));
      expect(guides).toHaveLength(2);
      expect(Math.abs(guides[0] - guides[1]), 'plots of one height').toBeLessThanOrEqual(1);
      const box = area;
      await page.mouse.move(0, 0);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
      await expect(plot).toHaveCSS('outline-style', 'none');
      // A click draws no ring, whether or not the browser focuses the plot on it (WebKit does not focus an SVG).
      await page.mouse.down();
      await page.mouse.up();
      await expect(plot).toHaveCSS('outline-style', 'none');
      // Keyboard focus still draws the ring.
      // Tab into the plot from the control before it: WebKit starts a Tab after a click from the clicked path, so
      // a reverse Tab from the plot itself would not land back on it.
      await card
        .getByRole('button', {name: /更多操作|More actions/})
        .first()
        .focus();
      await page.keyboard.press('Tab');
      await expect(plot).toBeFocused();
      await expect(plot).not.toHaveCSS('outline-style', 'none');
    });
  });
