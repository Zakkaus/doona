import {box, expect, faults, mockBackend, setAppearance, settle, test, moreAction, expectHiddenPagesIdle} from './fixtures';

test.use({viewport: {width: 1440, height: 900}});

test.describe(() => {
  test.use({storage: faults});
  test('a flow opens its trace beside the list and links to its connection', async ({page}) => {
    const {requests} = await mockBackend(page, {faults: true});
    await page.clock.install();
    await page.goto('/#/flows?tab=records');
    const rows = page.locator('.rp-table [role=rowgroup]:last-child [role=row][data-key]');
    await expect(rows.first()).toBeVisible();
    const total = await rows.count();
    expect(total).toBeGreaterThan(1);
    await expect(page.locator('.rp-panel:visible')).toHaveCount(0);
    await expect(page.getByRole('group', {name: 'Observation coverage'})).toContainText('3 dropped records');
    await rows.filter({hasText: 'api.telegram.org'}).first().getByRole('rowheader').click();
    await expect(page).toHaveURL(/#\/flows\?tab=records&id=flow-1$/);
    const panel = page.locator('.rp-panel:visible');
    await expect(panel.getByRole('heading', {name: 'api.telegram.org'})).toBeVisible();
    await expect(panel.getByText('Complete', {exact: true})).toBeVisible();
    expect(await panel.locator('.rp-step').count()).toBeGreaterThan(3);
    await expect(panel.locator('.rp-step').first()).toContainText('Input');
    await panel.getByRole('link', {name: 'View connection', exact: true}).click();
    await expect(page).toHaveURL(/#\/connections\?id=1$/);
    await expect(page.locator('.rp-panel:visible').getByRole('heading', {name: 'api.telegram.org'})).toBeVisible();
    await expectHiddenPagesIdle(page, requests, /\/flows(?:\/|$)/);
    await moreAction(page.locator('.rp-panel:visible'), 'View flow');
    await expect(page).toHaveURL(/#\/flows\?tab=records&id=flow-1$/);
    // The URL changes before the kept connections page hides; do not capture its Close button.
    await page.getByRole('tabpanel', {name: 'Records', exact: true}).getByRole('button', {name: 'Close', exact: true}).click();
    await expect(page).toHaveURL(/#\/flows\?tab=records$/);
    await expect(page.locator('.rp-panel:visible')).toHaveCount(0);
    await page.locator('.rp-nav[href="#/settings"]').click();
    await expect(page.locator('main h1')).toHaveText('Settings');
    await expect(page.locator('.rp-page').filter({visible: false})).not.toHaveCount(0);
    await expectHiddenPagesIdle(page, requests, /\/flows(?:\/|$)/);
  });
});

test('a pinned tree item carries into the records', async ({page}) => {
  await page.goto('/#/flows?tab=map');
  const topology = page.getByRole('region', {name: 'Connection topology', exact: true});
  const rule = topology.locator('[data-stage="rule"]').filter({hasText: 'dip(geoip:private)'});
  // The filter row is there before anything is pinned, so pinning never moves the map.
  const clearButton = page.getByRole('button', {name: 'Clear path filter', exact: true});
  await expect(clearButton).toBeDisabled();
  await expect(page.getByText('Select a path to filter flows', {exact: true})).toBeVisible();
  const restingTop = (await box(topology)).y;
  await rule.click();
  // A rule is pinned by its id, so the address survives a rewording of the expression.
  await expect(page).toHaveURL(/path=rule%3Ar2$/);
  await expect(rule).toHaveAttribute('aria-pressed', 'true');
  const showFlows = page.getByRole('button', {name: /^Show the \d+ flows? on this path$/});
  const matching = Number((await showFlows.innerText()).match(/\d+/)?.[0]);
  // The filter row sits between the tabs and the map, with the clear action at its far end.
  const filterRow = page.locator('.rp-toolbar', {has: showFlows});
  const [tabs, row, card, clear] = await Promise.all([page.getByRole('tablist'), filterRow, topology, clearButton].map(box));
  expect(card.y).toBe(restingTop);
  expect(row.y).toBeGreaterThanOrEqual(tabs.y + tabs.height);
  expect(row.y + row.height).toBeLessThanOrEqual(card.y);
  expect(clear.x + clear.width).toBeGreaterThan(row.x + row.width - 2);
  expect(matching).toBeGreaterThan(0);
  await showFlows.click();
  await expect(page).toHaveURL(/tab=records/);
  const grid = page.getByRole('grid');
  const rows = page.locator('.rp-table [role=rowgroup]:last-child [role=row][data-key]');
  const count = async () => {
    const virtualCount = await grid.getAttribute('aria-rowcount');
    return virtualCount ? Number(virtualCount) - 1 : rows.count();
  };
  await expect.poll(count).toBe(matching);
  await expect(rows.first()).toContainText('dip(geoip:private)');
  const clearPath = page.getByRole('button', {name: 'Clear path filter: Path: dip(geoip:private)', exact: true});
  await expect(clearPath).toHaveText('Path: dip(geoip:private)');
  await clearPath.click();
  await expect(page).not.toHaveURL(/path=/);
  await expect.poll(count).toBeGreaterThan(matching);
  await page.goto('/#/flows');
  await expect(page).toHaveURL(/#\/flows$/);
  await expect(topology).toBeVisible();
});

test('old rules and flows addresses open the flows page on the matching tab', async ({page}) => {
  const tab = (name: string) => page.getByRole('tab', {name, exact: true});
  await page.goto('/#/rules?tab=map&by=client');
  await expect(page).toHaveURL(/#\/flows\?tab=map&by=client$/);
  await expect(tab('Map')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.rp-nav[href="#/flows"]')).toHaveAttribute('aria-current', 'page');
  await page.goto('/#/rules?tab=flows&id=flow-1');
  await expect(page).toHaveURL(/#\/flows\?tab=records&id=flow-1$/);
  await expect(page.locator('.rp-table [aria-selected="true"]')).toHaveAttribute('data-key', 'flow-1');
  await page.goto('/#/rules?path=rule%3Ar2');
  await expect(page).toHaveURL(/#\/flows\?path=rule%3Ar2&tab=map$/);
  await page.goto('/#/flows?connection_id=1');
  await expect(page).toHaveURL(/#\/flows\?connection_id=1&tab=records$/);
  await expect(tab('Records')).toHaveAttribute('aria-selected', 'true');
});

test('a flow opens the add-rule dialog for its target on the flows page', async ({page}) => {
  await page.goto('/#/flows?tab=records');
  const telegram = page.locator('.rp-table [data-key="flow-1"]').getByRole('button', {name: 'Add routing rule for api.telegram.org', exact: true});
  await settle(page);
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await telegram.hover();
  await expect(page.getByRole('tooltip')).toHaveText('Add routing rule for api.telegram.org');
  await telegram.click();
  const dialog = page.getByRole('dialog', {name: 'Add rule', exact: true});
  await expect(dialog.locator('.rp-code')).toContainText('domain(full: api.telegram.org)');
  await dialog.getByRole('button', {name: 'Cancel', exact: true}).click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/#\/flows\?tab=records$/);
  await page.locator('.rp-table [data-key="flow-1"]').getByRole('rowheader').click();
  const panel = page.locator('.rp-panel:visible');
  await expect(panel.getByRole('heading', {name: 'api.telegram.org', exact: true})).toBeVisible();
  await expect(panel.getByRole('button', {name: /Add.*rule/})).toHaveCount(0);
  // A different row uses its own target, not the selected record's.
  await page.locator('.rp-table [data-key="flow-2"]').getByRole('button', {name: 'Add routing rule for cdn.bilibili.com', exact: true}).click();
  await expect(dialog.locator('.rp-code')).toContainText('domain(full: cdn.bilibili.com)');
  await dialog.getByRole('button', {name: 'Cancel', exact: true}).click();
  await expect(panel.getByRole('heading', {name: 'api.telegram.org', exact: true})).toBeVisible();
  await expect(page).toHaveURL(/#\/flows\?tab=records&id=flow-1$/);
  // The rule list still takes a seeded condition from its address.
  await page.goto('/#/rules?tab=list&add=dip:203.0.113.5');
  await expect(page.getByRole('dialog', {name: 'Add rule', exact: true}).locator('.rp-code')).toHaveText('dip(203.0.113.5)');
});

test('a flow without recorded input explains why its row action is disabled', async ({page}) => {
  const {api, handlers} = await mockBackend(page);
  handlers['GET flows'] = async () => {
    const list = await api.flows({detail: 'full', limit: 1000});
    return {...list, flows: list.flows.map(flow => (flow.id === 'flow-1' ? {...flow, input: undefined} : flow))};
  };
  await page.goto('/#/flows?tab=records');
  const add = page.locator('.rp-table [data-key="flow-1"]').getByRole('button', {name: 'Add routing rule for flow-1', exact: true});
  await expect(add).toBeDisabled();
  await expect(add).toHaveAccessibleDescription('This flow has no domain or IP address to match');
  await settle(page);
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(0, 0);
  await add.locator('..').hover();
  await expect(page.getByRole('tooltip')).toHaveText('This flow has no domain or IP address to match');
});

test('filters narrow the list and the connection chip clears its filter', async ({page}) => {
  await page.goto('/#/flows?tab=records');
  const grid = page.getByRole('grid');
  const rows = page.locator('.rp-table [role=rowgroup]:last-child [role=row][data-key]');
  await expect(rows.first()).toBeVisible();
  const total = Number(await grid.getAttribute('aria-rowcount')) - 1;
  await page.getByRole('radio', {name: 'UDP', exact: true}).click();
  await expect(rows.first()).toContainText('UDP');
  expect(Number(await grid.getAttribute('aria-rowcount')) - 1).toBeLessThan(total);
  await page.getByRole('radio', {name: 'All', exact: true}).click();
  await expect(grid).toHaveAttribute('aria-rowcount', String(total + 1));
  await page.goto('/#/flows?tab=records&connection_id=1');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('api.telegram.org');
  await page.getByRole('button', {name: 'Clear connection filter: Connection: 1', exact: true}).click();
  await expect(page).toHaveURL(/#\/flows\?tab=records$/);
  await expect(grid).toHaveAttribute('aria-rowcount', String(total + 1));
});

test.describe('flows unavailable', () => {
  test.use({storage: {'doona-mock-profile': 'base'}});

  test('direct flow link renders without browser errors', async ({page}) => {
    await page.goto('/#/flows');
    await expect(page.locator('.rp-content')).toBeVisible();
    await expect(page.locator('.rp-nav[href="#/flows"]')).toHaveAttribute('data-unavailable', '');
    await expect(page).toHaveURL(/#\/flows$/);
  });
});

test('a flow record links its rule into the rule list', async ({page}) => {
  await page.goto('/#/flows?tab=records');
  const link = page.getByRole('link', {name: /^Open .* in the rule list$/}).first();
  await expect(link).toBeVisible();
  await link.click();
  await expect(page).toHaveURL(/#\/rules\?tab=list&rule=/);
  await expect(page.locator('[role="row"][aria-selected="true"]')).toBeVisible();
});

test('the tree draws every configured rule, follows a hover along its branch and pins by keyboard and pointer', async ({page}) => {
  await page.goto('/#/flows?tab=map');
  const topology = page.getByRole('region', {name: 'Connection topology', exact: true});
  for (const [stage, caption] of [
    ['rule', 'Rule'],
    ['outbound', 'Outbound'],
    ['node', 'Node']
  ]) {
    await expect(topology.locator('.rp-tree-captions').getByText(caption, {exact: true})).toBeVisible();
    await expect(topology.locator(`[data-stage="${stage}"]`).first()).toBeVisible();
  }
  // Every configured rule is drawn, unused ones included, grouped under its outbound.
  const rules = topology.locator('[data-stage="rule"]');
  await expect(rules).toHaveCount(22);
  await expect(rules.filter({hasText: 'domain(geosite:netease)'})).toContainText('0');
  await expect(rules.filter({hasText: 'fallback: proxy'})).toHaveCount(1);
  // Groups nothing routes to are still drawn, with a dashed connector to the node they select.
  await expect(topology.locator('[data-stage="outbound"]').filter({hasText: 'backup'})).toBeVisible();
  const links = topology.locator('.rp-tree-links path');
  expect(await links.count()).toBeGreaterThan(8);
  await expect(topology.locator('.rp-tree-links path[stroke-dasharray]').first()).toBeAttached();
  const item = topology.locator('[data-stage="rule"]').filter({hasText: 'l4proto(udp) && dport(443)'});
  await item.hover();
  await expect(topology.locator('[data-stage="outbound"]').filter({hasText: 'block'})).not.toHaveClass(/dim/);
  await expect(topology.locator('[data-stage="outbound"][data-id="outbound:proxy"]')).toHaveClass(/dim/);
  await expect(topology.locator('.rp-tree-links path[data-state="active"]').first()).toBeAttached();
  await expect(topology.locator('.rp-tree-links path[data-state="dim"]').first()).toBeAttached();
  // A node pins too, and lights the groups and rules that reach it.
  const node = topology.locator('[data-stage="node"]').filter({hasText: 'hk-01'});
  await node.click();
  await expect(page).toHaveURL(/path=node%3Ahk-01/);
  await expect(node).toHaveAttribute('aria-pressed', 'true');
  await expect(topology.locator('[data-stage="outbound"][data-id="outbound:proxy"]')).not.toHaveClass(/dim/);
  await node.press('Escape');
  await expect(page).not.toHaveURL(/path=/);
  await expect(node).toHaveAttribute('aria-pressed', 'false');
  await node.press('Enter');
  await expect(page).toHaveURL(/path=node%3A/);
  await expect(node).toHaveAttribute('aria-pressed', 'true');
  await node.press('Space');
  await expect(page).not.toHaveURL(/path=/);
  await expect(node).toHaveAttribute('aria-pressed', 'false');
  await node.click();
  await expect(node).toHaveAttribute('aria-pressed', 'true');
  await node.click();
  await expect(page).not.toHaveURL(/path=/);
  await expect(node).toHaveAttribute('aria-pressed', 'false');
});

test('the tree waits for the nodes before it draws', async ({page}) => {
  const {api, handlers} = await mockBackend(page);
  let release = () => {};
  const pending = new Promise<void>(resolve => (release = resolve));
  handlers['GET nodes'] = async () => {
    await pending;
    return api.nodes({limit: 1000});
  };
  await page.goto('/#/flows?tab=map');
  const topology = page.getByRole('region', {name: 'Connection topology', exact: true});
  await expect(topology).toBeVisible();
  // Other requests have landed by now; only the nodes are still out.
  await page.waitForTimeout(500);
  await expect(topology.locator('[data-stage="rule"]')).toHaveCount(0);
  release();
  await expect(topology.locator('[data-stage="node"]').first()).toBeVisible();
});

test('the tree can be seen by device, with the toggle in the address and pins carrying over', async ({page}) => {
  await page.goto('/#/flows?tab=map');
  const topology = page.getByRole('region', {name: 'Connection topology', exact: true});
  await page.getByRole('radio', {name: 'By device', exact: true}).click();
  await expect(page).toHaveURL(/by=client/);
  await expect(topology.locator('.rp-tree-captions').getByText('Device', {exact: true})).toBeVisible();
  await expect(topology.locator('[data-stage="rule"]')).toHaveCount(0);
  const device = topology.locator('[data-stage="client"]').filter({hasText: '10.0.0.12'});
  await expect(device).toHaveAttribute('aria-label', /^10\.0\.0\.12, \d+ flows, → /);
  await device.click();
  await expect(page).toHaveURL(/path=client%3A10\.0\.0\.12/);
  await page.getByRole('button', {name: /^Show the \d+ flows on this path$/}).click();
  await expect(page.getByRole('button', {name: 'Clear path filter: Path: 10.0.0.12', exact: true})).toHaveText('Path: 10.0.0.12');
  await page.goBack();
  await expect(page).toHaveURL(/tab=map&by=client&path=client%3A10\.0\.0\.12/);
  await page.getByRole('radio', {name: 'By rule', exact: true}).click();
  await expect(page).not.toHaveURL(/by=|path=/);
  await expect(topology.locator('[data-stage="rule"]').first()).toBeVisible();
});

test.describe(() => {
  test.use({storage: {'doona-device-aliases': JSON.stringify({'00:00:5e:00:53:07': 'Study laptop'})}});
  test('a device the reader named reads as that name on the map and in its pin', async ({page}) => {
    await page.goto('/#/flows?tab=map&by=client');
    const topology = page.getByRole('region', {name: 'Connection topology', exact: true});
    await topology.locator('[data-stage="client"]').filter({hasText: 'Study laptop'}).click();
    await expect(page).toHaveURL(/path=client%3A00%3A00%3A5e%3A00%3A53%3A07/);
    await page.getByRole('button', {name: /^Show the \d+ flows on this path$/}).click();
    await expect(page.getByRole('button', {name: 'Clear path filter: Path: Study laptop', exact: true})).toBeVisible();
  });
});

test.describe('narrow screens', () => {
  test.use({viewport: {width: 390, height: 844}});

  test('the map cues horizontal panning and gives tiles a 36 px target', async ({page}) => {
    await page.goto('/#/flows?tab=map');
    for (const lang of ['zh-TW', 'en']) {
      for (const scheme of ['light', 'dark']) {
        await setAppearance(page, lang, scheme);
        await settle(page);
        await page.reload();
        const map = page.locator('.rp-topology');
        await expect(map.locator('.rp-tree-hint')).toBeVisible();
        await expect(map.locator('.rp-tree-tile').first()).toBeVisible();
        const heights = await map.locator('.rp-tree-tile').evaluateAll(tiles => tiles.map(tile => tile.getBoundingClientRect().height));
        expect(Math.min(...heights), `${lang} ${scheme} tile height`).toBeGreaterThanOrEqual(36);
        expect(await map.locator('.rp-tree').evaluate(tree => tree.scrollWidth > tree.clientWidth)).toBe(true);
      }
    }
  });

  test('the tree keeps its shape and pans inside its card instead of widening the page', async ({page}) => {
    await page.goto('/#/flows?tab=map');
    const topology = page.getByRole('region', {name: 'Connection topology', exact: true});
    await expect(topology.locator('[data-stage="node"]').first()).toBeVisible();
    const box = (await topology.locator('.rp-tree').evaluate(el => ({scroll: el.scrollWidth, client: el.clientWidth})))!;
    expect(box.scroll).toBeGreaterThan(box.client);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // Growing to a desktop width and back keeps the columns where the width says, not where they were.
    await page.setViewportSize({width: 1280, height: 844});
    await expect.poll(() => topology.locator('.rp-tree').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.setViewportSize({width: 390, height: 844});
    await expect.poll(() => topology.locator('.rp-tree').evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
    const tiles = await topology.locator('.rp-tree-tile').evaluateAll(els => els.map(el => el.getBoundingClientRect()));
    const overlaps = tiles.some((a, i) => tiles.some((b, j) => i < j && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
    expect(overlaps).toBe(false);
  });
});

test('the connection topology card is titled like the other chart cards', async ({page}) => {
  await page.goto('/#/flows?tab=map');
  const topology = page.getByRole('region', {name: 'Connection topology', exact: true});
  await expect(topology.getByRole('heading', {level: 2, name: 'Connection topology', exact: true})).toHaveClass(/\brp-h3\b/);
});

test('the flow records open the recording settings', async ({page}) => {
  await page.goto('/#/flows?tab=records');
  await page.getByRole('link', {name: 'Recording settings', exact: true}).click();
  await expect(page).toHaveURL(/#\/settings\?card=runtime$/);
  await expect(page.getByRole('heading', {name: 'Temporary runtime overrides', exact: true})).toBeInViewport();
});

test('the column menu adds how long a flow lasted and how complete its trace is, and its steps show where it dialled', async ({page}) => {
  await page.goto('/#/flows?tab=records');
  const grid = page.getByRole('grid', {name: 'Flow records'});
  const header = (name: string) => grid.locator('[role=columnheader] .rp-th', {hasText: new RegExp(`^${name}$`)});
  await expect(grid.locator('[role=row][data-key]').first()).toBeVisible();
  await expect(header('Duration')).toHaveCount(0);
  await page.getByRole('button', {name: 'Columns', exact: true}).click();
  await page.getByRole('menuitemcheckbox', {name: 'Duration', exact: true}).click();
  await page.getByRole('menuitemcheckbox', {name: 'Trace', exact: true}).click();
  await page.keyboard.press('Escape');
  await expect(header('Duration')).toBeVisible();
  await expect(header('Trace')).toBeVisible();
  await expect(grid.locator('.rp-badge', {hasText: /^Complete$/}).first()).toBeVisible();
  await page.reload();
  await expect(header('Trace')).toBeVisible();
  await page.goto('/#/flows?tab=records&id=flow-1');
  const panel = page.locator('.rp-panel:visible');
  const step = (stage: string) => panel.locator('.rp-step').filter({has: page.locator('.rp-badge', {hasText: new RegExp(`^${stage}$`)})});
  await expect(step('Outbound')).toContainText('Dial IP149.154.167.220');
  await expect(step('Outbound')).toContainText('Server address198.51.100.11:443');
  await expect(step('Outbound')).toContainText('Name resolved atLocal DNS');
  await expect(step('Outbound')).toContainText('Route sourceRule evaluation');
  await expect(step('Outbound')).toContainText('ReasonThe group’s current choice');
  await expect(step('Outbound').getByText('Selected, Available')).toBeHidden();
  await step('Outbound').getByRole('button', {name: 'Candidates (1)'}).click();
  await expect(step('Outbound').getByText('Selected, Available')).toBeVisible();
  await expect(step('DNS')).toContainText('Upstream transportDoH');
  await expect(step('DNS')).toContainText('Carrier transportTCP');
});

test.describe(() => {
  test.use({storage: {'doona-flows-columns': JSON.stringify(['duration'])}});
  test('a retained flow that ended reads its duration', async ({page}) => {
    await page.goto('/#/flows?tab=records&state=closed');
    const grid = page.getByRole('grid', {name: 'Flow records'});
    await expect(grid.getByRole('gridcell', {name: /^\d+ (sec|min)$/}).first()).toBeVisible();
  });
});

test.describe(() => {
  test.use({viewport: {width: 1440, height: 900}, storage: {'doona-flows-columns': JSON.stringify(['duration', 'trace'])}});
  test('records keep one row height with every optional column on', async ({page}) => {
    await page.goto('/#/flows?tab=records');
    const grid = page.getByRole('grid', {name: 'Flow records'});
    await expect(grid.getByRole('columnheader', {name: 'Trace'})).toBeVisible();
    const rows = grid.locator('[role="row"][data-key]');
    await expect(rows.nth(3)).toBeVisible();
    const heights = await rows.evaluateAll(list => list.map(row => Math.round(row.getBoundingClientRect().height)));
    expect(new Set(heights).size).toBe(1);
  });
});
