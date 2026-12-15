import {panel, editPanel, chooseOption, pickWidget} from './widget-helpers';
import {test, expect, mockBackend, expectLoadFailures, query, uncachedFailure} from './fixtures';
import {defaults, defaultWidget} from '../src/shell/widgets/layout';
import {ApiError} from '../src/api/error';
import {readMode, writeMode} from '../src/dae/outboundMode';

test.use({widgets: true, serviceWorkers: 'block'});

test('a backend without outbound traffic does not ask for it for connection statistics', async ({page}) => {
  const {capabilities, requests} = await mockBackend(page);
  capabilities.resources.runtime_outbounds.available = false;
  await page.addInitScript(value => localStorage.setItem('doona-widgets', JSON.stringify(value)), {
    ...defaults(),
    items: [{...defaultWidget('connectionOutbounds'), form: 'list'}]
  });
  await page.goto('/#/settings');
  await panel(page).getByRole('button', {name: 'Expand widgets', exact: true}).click();
  await expect(panel(page).locator('.rp-kv').first()).toBeVisible();
  expect(requests.filter(request => new URL(request.url()).pathname === '/api/v1/runtime/outbounds')).toEqual([]);
});

test('a dashboard key-value metric two thirds wide or wider lists its statistics beside its readings', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 1000});
  const backend = await mockBackend(page);
  // Alternating rates give the polls a known peak: 1 and 3 MB/s down, whose average moves with the number of polls, and a
  // steady 7 MB/s up, whose peak and average are always 7.
  let polls = 0;
  backend.handlers['GET runtime'] = async () => {
    const runtime = await backend.api.runtime();
    const down = polls++ % 2 ? '3000000' : '1000000';
    return {
      ...runtime,
      traffic: {
        ...runtime.traffic,
        sampled_at: new Date().toISOString(),
        rates: {...runtime.traffic.rates!, download_bytes_per_second: down, upload_bytes_per_second: '7000000'}
      }
    };
  };
  const items = [
    {id: 'speed', form: 'kv', size: 'medium', width: 12},
    {id: 'resources', instance: 'memory', form: 'kv', size: 'medium', width: 8},
    {id: 'resources', instance: 'cpu', form: 'kv', size: 'medium', width: 6}
  ];
  await page.addInitScript(value => localStorage.setItem('doona-dashboard', value), JSON.stringify({version: 4, preset: 'overview', items}));
  await page.goto('/#/activity');
  const cell = (id: string) => page.locator(`.rp-dashboard-cell[data-instance="${id}"]`);
  for (const [id, facts] of [
    ['speed', 4],
    ['memory', 4]
  ] as const) {
    const strip = cell(id).locator('.rp-chart-stats > .rp-facts');
    await expect(strip).toBeVisible();
    await expect(strip.locator('dt')).toHaveCount(facts);
    const readings = await cell(id).locator('.rp-chart-stats > :first-child').boundingBox();
    expect((await strip.boundingBox())!.x).toBeGreaterThanOrEqual(readings!.x + readings!.width);
  }
  // The statistics come from the session's own polls, not the backend's history.
  const facts = cell('speed').locator('.rp-facts');
  await expect(facts.locator('dd').filter({hasText: '—'})).toHaveCount(0);
  await expect(facts.getByText('3 MB/s', {exact: true})).toBeVisible();
  await expect(facts.getByText('7 MB/s', {exact: true})).toHaveCount(2);
  expect(backend.requests.filter(request => /traffic\/history/.test(request.url()))).toHaveLength(0);
  await expect(cell('memory').getByRole('meter')).toBeVisible();
  // Half a row keeps the readings alone.
  await expect(cell('cpu').locator('.rp-kv')).toBeVisible();
  await expect(cell('cpu').locator('.rp-facts')).toHaveCount(0);
});

test('metric forms change the renderer without acquiring history for key-value cards', async ({page}) => {
  const backend = await mockBackend(page);
  await page.addInitScript(
    value => localStorage.setItem('doona-widgets', JSON.stringify({...value, items: [{id: 'speed', size: 'medium', form: 'kv'}]})),
    defaults()
  );
  await page.goto('/#/settings');
  await panel(page).getByRole('button', {name: 'Expand widgets', exact: true}).click();
  await expect(panel(page).locator('.rp-kv')).toBeVisible();
  await expect(panel(page).locator('svg.rp-activity-surface, .rp-compact-chart')).toHaveCount(0);
  expect(backend.requests.filter(request => /traffic\/history/.test(request.url()))).toHaveLength(0);
  await editPanel(page);
  const dialog = page.getByRole('dialog', {name: 'Edit widgets'});
  await pickWidget(page);
  await chooseOption(dialog.locator('.rp-widget-inspector'), 'Sparkline');
  const preview = dialog.locator('.rp-widget-canvas');
  await expect(preview.locator('.rp-compact-chart')).toBeVisible();
  await expect(preview.locator('.rp-kv')).toHaveCount(0);
  // The canvas draws the session's own polls, which a key-value card keeps for its statistics, not gallery samples.
  await expect(preview.locator('.rp-compact-chart svg')).toBeVisible();
  expect(backend.requests.filter(request => /traffic\/history/.test(request.url()))).toHaveLength(0);
  await dialog.getByRole('button', {name: 'Save', exact: true}).click();
  await expect(panel(page).locator('.rp-compact-chart svg').first()).toBeVisible();
});

test('panel mode stages a draft until Apply and writes the chosen mode', async ({page}) => {
  const backend = await mockBackend(page);
  await page.addInitScript(value => localStorage.setItem('doona-widgets', JSON.stringify(value)), {
    ...defaults(),
    items: [defaultWidget('exit')],
    size: {width: 480, height: 640}
  });
  // The page's mode card holds its segmented control whole from 1440px.
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto('/#/activity');
  await panel(page).getByRole('button', {name: 'Expand widgets', exact: true}).click();
  await panel(page).getByRole('radio', {name: 'Direct', exact: true}).click();
  await expect(panel(page).getByRole('button', {name: 'Apply', exact: true})).toBeEnabled();
  await expect(page.locator('main').getByRole('radio', {name: 'Direct', exact: true})).toBeChecked();
  expect(backend.requests.filter(request => request.method() !== 'GET')).toHaveLength(0);
  await panel(page).getByRole('button', {name: 'Apply', exact: true}).click();
  await page.getByRole('alertdialog', {name: 'Apply Direct mode?'}).getByRole('button', {name: 'Apply', exact: true}).click();
  await expect.poll(async () => readMode((await backend.api.config()).sources.find(source => source.kind === 'main')!.content!).mode).toBe('direct');
  await expect(page.locator('main').getByRole('radio', {name: 'Direct', exact: true})).toBeChecked();
});

for (const host of ['panel', 'dashboard'] as const) {
  for (const width of [1280, 390]) {
    test(`the Global outbound row in the ${host} at ${width}px applies without reflow and clears its draft`, async ({page}) => {
      await page.setViewportSize({width, height: 844});
      const backend = await mockBackend(page);
      // Start in Global mode, so the card holds its target row from the first frame.
      const main = (await backend.api.config()).sources.find(source => source.kind === 'main')!;
      const write = await backend.api.replaceConfigSource(main.id, writeMode(main.content!, {mode: 'global', target: 'proxy'}), `"${main.content_sha256}"`);
      await expect.poll(async () => (await backend.api.operation(write.operation_id)).status).toBe('succeeded');
      await page.addInitScript(
        ({host, layout, item}) => localStorage.setItem('doona-widgets', JSON.stringify({...layout, visible: host === 'panel', items: [item]})),
        {host, layout: defaults(), item: defaultWidget('exit')}
      );
      await page.goto(host === 'panel' ? '/#/settings' : '/#/activity');
      if (host === 'panel' && width === 1280) await panel(page).getByRole('button', {name: 'Expand widgets', exact: true}).click();
      if (host === 'panel' && width === 390) await page.getByRole('button', {name: 'Show widgets', exact: true}).click();
      const widget = host === 'panel' ? page.locator('.rp-widget[aria-label="Outbound"]') : page.locator('[data-instance="exit"] .rp-card');
      const row = widget.locator('.rp-widget-row').filter({hasText: 'Global outbound'});
      const label = row.locator('.rp-kv-label');
      const target = row.getByRole('button', {name: 'Global outbound', exact: true});
      const apply = row.getByRole('button', {name: 'Apply', exact: true});
      await expect(target).toBeEnabled();
      await expect(apply).toBeVisible();
      await expect(apply).toBeDisabled();
      await page.evaluate(() => document.fonts.ready);
      const before = (await widget.boundingBox())!;
      // The picker is as wide as its widest outbound, so the line is settled before a draft: the label, the M picker and
      // Apply share one line.
      const line = async () => {
        const boxes = await Promise.all([label, target, apply].map(control => control.boundingBox()));
        const centers = boxes.map(box => box!.y + box!.height / 2);
        expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(2);
        expect(boxes[2]!.height).toBe(boxes[1]!.height);
        expect(boxes[2]!.x).toBeGreaterThanOrEqual(boxes[1]!.x + boxes[1]!.width);
        return boxes;
      };
      const idleBoxes = await line();
      await target.click();
      await page.getByRole('searchbox', {name: 'Filter outbounds', exact: true}).fill('gaming');
      await page.getByRole('menuitemradio', {name: 'gaming', exact: true}).click();
      await expect(target).toContainText('gaming');
      expect(backend.requests.filter(request => request.method() !== 'GET')).toHaveLength(0);
      await expect(apply).toBeEnabled();
      // Another outbound moves nothing: the picker keeps its width and Apply its place.
      expect(await line()).toEqual(idleBoxes);
      expect((await widget.boundingBox())!.height).toBe(before.height);
      await apply.click();
      await page.getByRole('alertdialog', {name: 'Apply Global mode?'}).getByRole('button', {name: 'Apply', exact: true}).click();
      await expect
        .poll(async () => readMode((await backend.api.config()).sources.find(source => source.kind === 'main')!.content!))
        .toEqual({
          mode: 'global',
          target: 'gaming'
        });
      await expect(apply).toBeVisible();
      await expect(apply).toBeDisabled();
      expect(await line()).toEqual(idleBoxes);
      expect((await widget.boundingBox())!.height).toBe(before.height);
      expect(backend.requests.filter(request => request.method() === 'PUT' && request.url().includes('/config/sources/'))).toHaveLength(1);
      if (host === 'panel' && width === 390) {
        await page.getByRole('dialog').getByRole('button', {name: 'Close', exact: true}).click();
      }
      const destination = host === 'panel' ? 'Activity' : 'Settings';
      const navigation = width === 390 ? page.getByRole('navigation', {name: 'Sections'}) : page.locator('.rp-side');
      await navigation.getByRole('link', {name: destination, exact: true}).click();
      if (host === 'dashboard' && width === 390) {
        await page.getByRole('navigation', {name: 'Settings', exact: true}).getByRole('link', {name: 'Settings', exact: true}).click();
      }
      await expect(page.locator('main h1')).toHaveText(destination);
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
    });
  }
}

test('visible panels keep the gallery code unloaded until editing', async ({page}) => {
  const loaded: string[] = [];
  page.on('request', request => loaded.push(request.url()));
  await page.goto('/#/settings');
  await panel(page).getByRole('button', {name: 'Expand widgets', exact: true}).click();
  await expect(panel(page).locator('.rp-widget-cell').first()).toBeVisible();
  expect(loaded.some(url => /Editors/.test(url))).toBe(false);
  await editPanel(page);
  await expect(page.locator('.rp-widget-gallery')).toBeVisible();
  expect(loaded.some(url => /Editors/.test(url))).toBe(true);
});

test('a failed editor chunk keeps the application shell available', async ({page}) => {
  const failed = /Editors-.*\.js/;
  expectLoadFailures(page, failed);
  await page.addInitScript(() => sessionStorage.setItem('doona-stale-reload', String(Date.now())));
  let missing = true;
  await page.route(failed, route => (missing ? route.fulfill({status: 503, headers: uncachedFailure}) : route.continue()));
  await page.goto('/#/settings');
  await panel(page).getByRole('button', {name: 'Expand widgets', exact: true}).click();
  await editPanel(page);
  const reload = page.getByRole('button', {name: 'Reload', exact: true}).first();
  await expect(reload).toBeVisible();
  await expect(page.locator('nav.rp-side')).toBeVisible();
  missing = false;
  await reload.click();
  await expect(panel(page).locator('.rp-widget-cell').first()).toBeVisible();
  await page.locator('.rp-nav[href="#/activity"]').click();
  await expect(page.locator('main h1')).toHaveText('Activity');
});

test('ranking instances retain independent device and domain selections', async ({page}) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('ranking-seeded')) return;
    sessionStorage.setItem('ranking-seeded', '1');
    localStorage.setItem(
      'doona-dashboard',
      JSON.stringify({
        version: 4,
        preset: 'overview',
        items: [
          {id: 'ranking', size: 'medium', form: 'ranked', by: 'domain', width: 6},
          {id: 'ranking', instance: 'second', size: 'medium', form: 'ranked', by: 'dev', width: 6}
        ]
      })
    );
  });
  await page.goto('/#/activity');
  const first = page.locator('[data-instance="ranking"]');
  const second = page.locator('[data-instance="second"]');
  await expect(first.getByRole('radio', {name: 'Domains', exact: true})).toBeChecked();
  await expect(second.getByRole('radio', {name: 'Devices', exact: true})).toBeChecked();
  await first.getByRole('radio', {name: 'Devices', exact: true}).click();
  await second.getByRole('radio', {name: 'Domains', exact: true}).click();
  await page.reload();
  await expect(first.getByRole('radio', {name: 'Devices', exact: true})).toBeChecked();
  await expect(second.getByRole('radio', {name: 'Domains', exact: true})).toBeChecked();
});

test('the panel overlays Activity and Overview and reserves space on Settings', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  for (const route of ['activity', 'overview', 'settings']) {
    await page.goto(`/#/${route}`);
    await expect(page.locator('main h1')).toHaveText(route === 'activity' ? 'Activity' : route === 'overview' ? 'System status' : 'Settings');
    await page.evaluate(() => document.fonts.ready);
    const content = page.locator('.rp-content');
    const before = (await content.boundingBox())!;
    await panel(page).getByRole('button', {name: 'Expand widgets', exact: true}).click();
    await expect(panel(page).locator('.rp-widget-cell').first()).toBeVisible();
    const after = (await content.boundingBox())!;
    if (route === 'settings') expect(after.width).toBeLessThan(before.width);
    else expect(after.width).toBe(before.width);
    await panel(page).getByRole('button', {name: 'Collapse widgets', exact: true}).click();
  }
});

test('the exit card keeps the mode retry when cached nodes fail to refresh with the configuration unread', async ({page}) => {
  const backend = await mockBackend(page);
  let nodesFail = false;
  let configReads = 0;
  backend.handlers['GET nodes'] = async request => {
    if (nodesFail) throw new ApiError(500, 'internal_error', 'Nodes refresh failed');
    return backend.api.nodes(query(request));
  };
  backend.handlers['GET config'] = async () => {
    configReads++;
    throw new ApiError(500, 'internal_error', 'Configuration storage failed');
  };
  await page.clock.install();
  await page.addInitScript(value => localStorage.setItem('doona-dashboard', value), JSON.stringify({version: 4, preset: 'overview', items: [{id: 'exit'}]}));
  await page.goto('/#/activity');
  const card = page.locator('[data-instance="exit"]');
  const row = card.locator('.rp-widget-row').filter({hasText: 'Outbound mode'});
  await expect(row.getByText('Configuration storage failed')).toBeVisible();
  nodesFail = true;
  await page.clock.fastForward(120000);
  await expect(card.getByText('Out of date', {exact: true})).toBeVisible();
  // The nodes failure keeps the card's figures; the mode row still offers its own retry.
  const reads = configReads;
  await row.getByRole('button', {name: 'Retry', exact: true}).click();
  await expect.poll(() => configReads).toBeGreaterThan(reads);
});

test('the exit card shows each family of the exit IP and marks the one that failed with its reason', async ({page}) => {
  const backend = await mockBackend(page);
  backend.handlers['POST x-honk/exit-ip'] = async request => {
    const row = (target: string, ip: string | null, error: string | null) => ({ip, resolved_node_id: null, target, error, socket_error: null});
    return {
      observed_at: new Date().toISOString(),
      target: request.postDataJSON().target,
      ip_version: 'both',
      ipv4: row('https://1.1.1.1/cdn-cgi/trace', '203.0.113.7', null),
      ipv6: row('https://[2606:4700:4700::1111]/cdn-cgi/trace', null, 'timeout')
    };
  };
  await page.addInitScript(value => localStorage.setItem('doona-dashboard', value), JSON.stringify({version: 4, preset: 'overview', items: [{id: 'exit'}]}));
  await page.goto('/#/activity');
  const card = page.locator('[data-instance="exit"]');
  const asked = page.waitForRequest(request => request.method() === 'POST' && request.url().endsWith('/x-honk/exit-ip'));
  await card.getByRole('button', {name: 'Look up', exact: true}).click();
  expect((await asked).postDataJSON()).toMatchObject({ip_version: 'both'});
  await expect(card.getByRole('button', {name: '203.0.113.7', exact: true})).toBeVisible();
  await expect(card.getByText('IPv6', {exact: true})).toBeVisible();
});

test('the exit card offers no exit IP lookup from a backend without it', async ({page}) => {
  const {capabilities, requests} = await mockBackend(page);
  (capabilities.extensions!['x-honk'] as {exit_ip: {available: boolean}}).exit_ip.available = false;
  await page.addInitScript(value => localStorage.setItem('doona-dashboard', value), JSON.stringify({version: 4, preset: 'overview', items: [{id: 'exit'}]}));
  await page.goto('/#/activity');
  const card = page.locator('[data-instance="exit"]');
  await expect(card.locator('.rp-widget-row').filter({hasText: 'Exit IP'})).toBeVisible();
  await expect(card.getByRole('button', {name: 'Look up', exact: true})).toHaveCount(0);
  expect(requests.some(request => request.url().endsWith('/x-honk/exit-ip'))).toBe(false);
});
