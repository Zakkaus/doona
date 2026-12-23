import {expect, faults, mockBackend, setAppearance, settle, test, box} from './fixtures';
import {ApiError} from '../src/api/error';

test.use({storage: {'doona-lang': 'en'}});

const fact = (scope: import('@playwright/test').Page | import('@playwright/test').Locator, label: string) =>
  scope
    .locator('.rp-facts > div')
    .filter({has: ('page' in scope ? scope.page() : scope).locator('dt', {hasText: new RegExp(`^${label}$`)})})
    .locator('dd');

// The cache card states its figures as plain lines, not as tiles.
const capacity = (scope: import('@playwright/test').Page | import('@playwright/test').Locator) =>
  scope
    .locator('.rp-kv > div')
    .filter({hasText: /^Capacity/})
    .locator('.v');

test('DNS opens on its statistics, with each figure labelled and its sample counted', async ({page}) => {
  await page.goto('/#/dns');
  await expect(page.getByRole('tab', {name: 'Statistics'})).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('heading', {name: 'Cache', exact: true})).toBeVisible();
  await expect(capacity(page)).toHaveText('256');
  await expect(fact(page, 'Median')).toHaveText(/^\d+ ms$/);
  await expect(fact(page, 'P95')).toHaveText(/^[\d,]+ ms$/);
  await expect(fact(page, 'Cache hit rate')).toHaveText(/^\d+%$/);
  await expect(page.getByText(/^Loaded: \d+, uncached: \d+, sent upstream: \d+$/)).toBeVisible();
  const outcomes = page.getByRole('img', {name: /^Outcomes: /});
  for (const label of ['From the cache', 'Answered upstream', 'No such name', 'Failed']) await expect(outcomes).toHaveAccessibleName(new RegExp(label));
  await expect(page.getByRole('img', {name: /^Upstream latency for \d+ lookups$/})).toBeVisible();
  // A link that filters by domain lands on the log itself.
  await page.goto('/#/dns?domain=example.com');
  await expect(page.getByRole('tab', {name: 'Resolution log'})).toHaveAttribute('aria-selected', 'true');
});

test('node latency groups three ways, shortens long groups and shows a tip on hover', async ({page}) => {
  await page.goto('/#/nodes?tab=latency');
  await expect(page.getByRole('tab', {name: 'Latency'})).toHaveAttribute('aria-selected', 'true');
  await expect(fact(page, 'Lowest').locator('.rp-big')).toHaveText(/.+/);
  await expect(fact(page, 'Lowest').locator('.rp-fact-caption')).toHaveText(/^\d+ ms$/);
  await expect(fact(page, 'Highest').locator('.rp-big')).toHaveText(/.+/);
  await expect(fact(page, 'Highest').locator('.rp-fact-caption')).toHaveText(/^\d+ ms$/);
  await expect(fact(page, 'Unavailable')).toHaveText(/^\d+ nodes?$/);
  const plot = page.getByRole('group', {name: 'Node latency'});
  // The mock, like honk, reports both averages: a ring marks the average, a line the range, and the tip keeps every number.
  for (const label of ['Latest latency', 'Average', 'Range', 'Slower than usual']) await expect(plot.getByText(label, {exact: true})).toBeVisible();
  const row = plot.getByRole('img', {name: /^.+, Latest latency: \d+ ms, Moving average: \d+ ms, Average of the last 10: \d+ ms$/}).first();
  await expect(row.locator('.rp-marker.ring')).toBeVisible();
  await row.hover();
  for (const label of ['Moving average', 'Average of the last 10']) await expect(page.locator('.rp-charttip-bounded')).toContainText(label);
  const showAll = plot.getByRole('region', {name: 'auto', exact: true}).getByRole('button', {name: /^Show all \d+$/});
  await expect(showAll).toBeVisible();
  const before = await plot.getByRole('img').count();
  await showAll.click();
  await expect.poll(() => plot.getByRole('img').count()).toBeGreaterThan(before);
  await page.getByRole('radio', {name: 'Protocol'}).click();
  await expect(plot.getByRole('region', {name: 'shadowsocks'})).toBeVisible();
  // By region, each region heads its nodes with their count and median, fastest region first, the unknown one last.
  await page.getByRole('radio', {name: 'Region'}).click();
  const regions = plot.getByRole('region', {name: /: \d+ nodes?, median \d+ ms$/});
  await expect(regions.first()).toBeVisible();
  const medians = await regions.evaluateAll(list => list.map(region => Number(/median (\d+) ms$/.exec(region.getAttribute('aria-label') ?? '')?.[1])));
  expect(medians).toEqual([...medians].sort((a, b) => a - b));
});

test('a long latency group keeps the focus on its node when new data reorders it, and the tip still works', async ({page}) => {
  const backend = await mockBackend(page);
  let fastest: string | null = null;
  backend.handlers['GET nodes'] = async () => {
    const list = await backend.api.nodes({limit: 1000});
    const fast = (node: (typeof list.nodes)[number]) => ({...node, health: node.health.map(h => ({...h, latency_ms: 1, moving_avg_ms: 1, avg10_ms: 1}))});
    return {...list, nodes: list.nodes.map(node => (node.id === fastest ? fast(node) : node))};
  };
  await page.goto('/#/nodes?tab=latency');
  const auto = page.getByRole('group', {name: 'Node latency'}).getByRole('region', {name: 'auto', exact: true});
  await auto.getByRole('button', {name: /^Show all \d+$/}).click();
  // Scroll to the middle of the group, past the rows mounted at first, and Tab onto a row there.
  await auto.evaluate(section => scrollTo(0, section.getBoundingClientRect().top + scrollY + section.getBoundingClientRect().height / 2));
  await expect
    .poll(() => auto.evaluate(section => [...section.querySelectorAll('.row')].filter(row => row.getBoundingClientRect().top > 300).length))
    .toBeGreaterThan(5);
  await auto.evaluate(section => [...section.querySelectorAll<HTMLElement>('.row .name a')].find(link => link.getBoundingClientRect().top > 300)!.focus());
  await page.keyboard.press('Tab');
  const focusedRow = () => page.evaluate(() => document.activeElement?.closest<HTMLElement>('.row')?.dataset.row ?? null);
  const id = await focusedRow();
  const rowIds = await auto.evaluate(section => [...section.querySelectorAll<HTMLElement>('.row[data-row]')].map(row => row.dataset.row));
  expect(rowIds.indexOf(id!)).toBeGreaterThan(0);
  // New data makes that node the fastest, moving its row to the top of the group, far outside the window.
  fastest = id;
  const read = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/api/v1/nodes'));
  await page.evaluate(() => {
    for (const hidden of [true, false]) {
      Object.defineProperty(document, 'hidden', {configurable: true, get: () => hidden});
      document.dispatchEvent(new Event('visibilitychange'));
    }
  });
  await read;
  await expect(auto.locator('.row').first()).toHaveAttribute('data-row', id!);
  await expect.poll(focusedRow).toBe(id);
  const row = auto.locator(`.row[data-row="${id}"]`);
  await row.scrollIntoViewIfNeeded();
  await row.locator('.track').hover();
  await expect(page.locator('.rp-charttip-bounded')).toContainText('Latest latency: 1 ms');
});

test('traffic is the first connections tab, and a point opens its connection in the list', async ({page}) => {
  await page.goto('/#/connections');
  await expect(page.getByRole('tab', {name: 'Traffic'})).toHaveAttribute('aria-selected', 'true');
  await expect(fact(page, 'Heaviest connection').locator('.rp-big')).toHaveText('cdn.bilibili.com');
  await expect(fact(page, 'Heaviest connection').locator('.rp-fact-caption')).toHaveText('direct');
  await expect(fact(page, 'Download')).toHaveText('1.2 GB');
  await expect(page.getByText(/^Connections: \d+(?:, without byte totals: \d+)?$/)).toBeVisible();
  await page.locator('.rp-scatter circle').first().click();
  await expect(page).toHaveURL(/[?&]tab=list/);
  await expect(page).toHaveURL(/[?&]id=/);
  await expect(page.getByRole('tab', {name: 'List'})).toHaveAttribute('aria-selected', 'true');
});

const nodeLatency = (page: import('@playwright/test').Page) => page.getByRole('region', {name: 'Node latency', exact: true});

test('the traffic tab plots every node latency and marks the nodes current connections use', async ({page}) => {
  await page.goto('/#/connections');
  const card = nodeLatency(page);
  await expect(card.getByText(/^Nodes with a latency: \d+, without: \d+$/)).toBeVisible();
  await expect(card.getByText(/^All nodes, P50: \d+ ms, P90: \d+ ms$/)).toBeVisible();
  await expect(card.getByText(/^Nodes in use, weighted by connections, P50: \d+ ms$/)).toBeVisible();
  // One dot per node, not only the three in use.
  const chart = card.getByRole('img', {name: 'Node latency'});
  await expect.poll(() => chart.locator('circle').count()).toBeGreaterThan(3);
  await expect(card.locator('.rp-legend')).toHaveText(/In use 3.*Not in use \d+/);
  const used = chart.locator('circle').filter({visible: true});
  // The tip of a node in use counts its connections; hk-01 carries most of the mock's proxied traffic.
  for (let i = 0, n = await used.count(); i < n; i++) {
    await used.nth(i).hover();
    if (((await page.locator('.rp-charttip-bounded').textContent()) ?? '').startsWith('hk-01')) break;
  }
  await expect(page.locator('.rp-charttip-bounded')).toContainText(/^hk-01.*Connections: \d+$/);
});

test('the weighted median counts the connections whose node has no latency', async ({page}) => {
  const backend = await mockBackend(page);
  backend.handlers['GET nodes'] = async () => {
    const list = await backend.api.nodes({limit: 1000});
    const failed = (node: (typeof list.nodes)[number]) => ({...node, health: node.health.map(h => ({...h, state: 'unavailable' as const, latency_ms: null}))});
    return {...list, nodes: list.nodes.map(node => (node.id === 'hk-02' ? failed(node) : node))};
  };
  await page.goto('/#/connections');
  await expect(nodeLatency(page).getByText(/^Nodes in use, weighted by connections, P50: \d+ ms, connections without a latency: [1-9]\d*$/)).toBeVisible();
});

test('without connection chains the latency card plots every node alike', async ({page}) => {
  const backend = await mockBackend(page);
  backend.handlers['GET connections'] = async () => {
    const list = await backend.api.connections({detail: 'full', limit: 1000});
    return {...list, tcp: list.tcp.map(row => ({...row, chain: []})), udp: list.udp.map(row => ({...row, chain: []}))};
  };
  await page.goto('/#/connections');
  const card = nodeLatency(page);
  await expect(card.getByText(/^All nodes, P50: \d+ ms, P90: \d+ ms$/)).toBeVisible();
  await expect(card.getByText(/weighted/)).toHaveCount(0);
  await expect(card.locator('.rp-legend')).toHaveCount(0);
  await expect.poll(() => card.locator('circle').count()).toBeGreaterThan(3);
});

test('the latency card waits for a latency, and stays out without health samples or a node list', async ({page}) => {
  const backend = await mockBackend(page);
  const nodes = async (health: (node: {health: unknown[]}) => object) => {
    const list = await backend.api.nodes({limit: 1000});
    return {...list, nodes: list.nodes.map(node => ({...node, ...health(node)}))};
  };
  backend.handlers['GET nodes'] = () => nodes(node => ({health: node.health.map(h => ({...(h as object), state: 'unavailable', latency_ms: null}))}));
  await page.goto('/#/connections');
  await expect(nodeLatency(page).getByText('No node has a latency sample yet.', {exact: true})).toBeVisible();
  await expect(nodeLatency(page).locator('.rp-swarm')).toHaveCount(0);
  for (const health of [() => ({health: []}), () => ({health: undefined})]) {
    backend.handlers['GET nodes'] = () => nodes(health);
    const read = page.waitForResponse(response => new URL(response.url()).pathname.endsWith('/api/v1/nodes'));
    await page.reload();
    await read;
    await expect(page.locator('.rp-scatter')).toBeVisible();
    await expect(nodeLatency(page)).toHaveCount(0);
  }
  backend.handlers['GET nodes'] = () => nodes(node => node);
  backend.capabilities.resources.nodes.available = false;
  await page.reload();
  await expect(page.locator('.rp-scatter')).toBeVisible();
  await expect(nodeLatency(page)).toHaveCount(0);
});

test('a failed node read keeps the latency card with the reason and a retry', async ({page}) => {
  const backend = await mockBackend(page);
  let fail = true;
  backend.handlers['GET nodes'] = async () => {
    if (fail) throw new ApiError(500, 'internal', 'Node list failed', null, null, null);
    return backend.api.nodes({limit: 1000});
  };
  await page.goto('/#/connections');
  await expect(page.locator('.rp-scatter')).toBeVisible();
  const alert = nodeLatency(page).getByRole('alert');
  await expect(alert).toBeVisible();
  fail = false;
  await alert.getByRole('button', {name: 'Retry', exact: true}).click();
  await expect(nodeLatency(page).getByRole('alert')).toHaveCount(0);
  await expect(nodeLatency(page).locator('.rp-swarm')).toBeVisible();
});

test.describe(() => {
  test.use({storage: faults});
  test('the log heatmap sits above the list and sets the minimum level from a row', async ({page}) => {
    await page.goto('/#/logs');
    await expect(fact(page, 'Errors')).toHaveText(/^\d+ records?$/);
    await expect(fact(page, 'Most errors').locator('.rp-big')).toHaveText(/^\d\d:\d\d–\d\d:\d\d$/);
    await expect(fact(page, 'Most errors').locator('.rp-fact-caption')).toHaveText(/^\d+ records?$/);
    await page.getByRole('button', {name: 'Show Warning and above'}).click();
    await expect(page.getByRole('group', {name: 'Log activity over time'}).getByText('Info', {exact: true})).toHaveCount(0);
    await expect(page.getByRole('button', {name: /Level$/})).toContainText('Warning');
  });
});

test('the DNS cache card reads usage from one entry and says only what the backend reports', async ({page}) => {
  const backend = await mockBackend(page);
  const card = page.getByRole('region', {name: 'Cache', exact: true});
  await page.goto('/#/dns');
  await expect(capacity(page)).toHaveText('256');
  await expect(card.getByText('Usage', {exact: true})).toBeVisible();
  // The figures stand one under another at every width.
  const viewport = page.viewportSize()!;
  await page.setViewportSize({width: 1000, height: 900});
  const left = await card.locator('.rp-kv > div').evaluateAll(rows => rows.map(row => Math.round(row.getBoundingClientRect().left)));
  expect(left).toHaveLength(3);
  expect(new Set(left).size).toBe(1);
  await page.setViewportSize(viewport);
  // The entry count is the cache's only limit, so no size is stated.
  await expect(card.getByText(/\bsize\b|\bMB\b|\bKB\b/)).toHaveCount(0);
  const listings = backend.requests.filter(request => new URL(request.url()).pathname.endsWith('/dns/cache'));
  // Every read asks for one entry: the card never walks the whole cache, however often it refreshes.
  const limits = listings.map(request => new URL(request.url()).searchParams.get('limit'));
  expect(limits.length).toBeGreaterThan(0);
  expect(new Set(limits)).toEqual(new Set(['1']));
  // A 503 after a reading replaces that reading: the backend no longer reports how full its cache is.
  backend.handlers['GET dns/cache'] = async () => {
    throw new ApiError(503, 'unavailable', 'DNS cache unavailable');
  };
  await page.locator('.rp-top').getByRole('button', {name: 'Refresh', exact: true}).click();
  await expect(card.getByText('The cache listing is temporarily unavailable', {exact: true})).toBeVisible();
  await expect(card.getByText('Usage', {exact: true})).toHaveCount(0);
  await page.reload();
  await expect(card.getByText('The cache listing is temporarily unavailable', {exact: true})).toBeVisible();
  // A backend that predates usage reporting gets no capacity claim.
  backend.handlers['GET dns/cache'] = async () => {
    const {usage: _, ...list} = await backend.api.dnsCache({limit: 1});
    return list;
  };
  await page.reload();
  await expect(card.getByText(/^Entries: \d+, capacity limit: not reported$/)).toBeVisible();
  await expect(card.getByText('Usage', {exact: true})).toHaveCount(0);
  // A backend that cannot read its cache says so for good.
  backend.capabilities.resources.dns_cache.read = false;
  await page.reload();
  await expect(card.getByText('This backend does not provide a cache listing', {exact: true})).toBeVisible();
});

test('the DNS cache card reuses the listing the cache tab just walked', async ({page}) => {
  const backend = await mockBackend(page);
  await page.goto('/#/dns?tab=cache');
  await expect(page.getByRole('tab', {name: 'Cache', exact: true})).toHaveAttribute('aria-selected', 'true');
  const listings = () => backend.requests.filter(request => new URL(request.url()).pathname.endsWith('/dns/cache'));
  await expect.poll(() => listings().length).toBeGreaterThan(0);
  await page.getByRole('tab', {name: 'Statistics', exact: true}).click();
  const card = page.getByRole('region', {name: 'Cache', exact: true});
  await expect(capacity(card)).toHaveText('256');
  expect(listings().map(request => new URL(request.url()).searchParams.get('limit'))).not.toContain('1');
});

for (const count of [0, 4]) {
  test(`with ${count} resolution records the charts wait for more while the cache card still reports`, async ({page}) => {
    const backend = await mockBackend(page);
    const seed = await backend.api.dnsLog();
    backend.handlers['GET dns/log'] = async () => ({...seed, records: seed.records.slice(0, count), next_cursor: null});
    await page.goto('/#/dns');
    const card = page.getByRole('region', {name: 'Cache', exact: true});
    // The first DNS page load can take longer than the default wait on a busy runner.
    await expect(capacity(card)).toHaveText('256', {timeout: 15_000});
    await expect(page.getByText('Too few records to chart yet', {exact: true})).toHaveCount(3);
    await expect(page.locator('.rp-chart-page > .rp-facts')).toHaveCount(0);
  });
}

test('a failed first log read shows once above the charts it feeds while the cache card still reports', async ({page}) => {
  const backend = await mockBackend(page);
  backend.handlers['GET dns/log'] = async () => {
    throw new ApiError(500, 'internal', 'Log unavailable');
  };
  await page.goto('/#/dns');
  const card = page.getByRole('region', {name: 'Cache', exact: true});
  await expect(capacity(card)).toHaveText('256');
  await expect(card.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('alert').filter({hasText: 'Log unavailable'})).toHaveCount(1);
  await expect(page.getByText('Resolution log not loaded', {exact: true})).toHaveCount(3);
});

for (const [served, note] of [
  [20, 'The backend ended this page early: 20 of 25 records'],
  [25, null]
] as const) {
  test(`a log page an older backend refuses is asked for again smaller, ${served} records served`, async ({page}) => {
    const backend = await mockBackend(page);
    const seed = await backend.api.dnsLog();
    const limits: string[] = [];
    backend.handlers['GET dns/log'] = async request => {
      const limit = new URL(request.url()).searchParams.get('limit') ?? '';
      limits.push(limit);
      if (Number(limit) > 25) throw new ApiError(503, 'snapshot_unavailable', 'DNS log response exceeds the projection budget', null, null, 1);
      return {...seed, records: seed.records.slice(0, served), next_cursor: 'older'};
    };
    await page.goto('/#/dns');
    // The strip shows its Skeleton values first; its loaded values follow the served page.
    await expect(page.locator('.rp-chart-page > .rp-facts:not(:has([role=status]))')).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(limits.slice(0, 2)).toEqual(['100', '25']);
    // Measured against the 25 asked for when the page was served, not the 100 that was refused.
    if (note) await expect(page.getByText(note, {exact: true})).toBeVisible();
    else await expect(page.getByText(/^The backend ended this page early/)).toHaveCount(0);
  });
}

test('the latency axis keeps its last label inside the chart on a phone', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  await page.goto('/#/dns');
  const chart = page.getByRole('img', {name: /^Upstream latency for \d+ lookups$/});
  await expect(chart).toBeVisible();
  const overflow = await chart.evaluate(svg => {
    const edge = svg.getBoundingClientRect().right;
    return Math.max(...[...svg.querySelectorAll('text.tick')].map(tick => tick.getBoundingClientRect().right - edge));
  });
  expect(overflow).toBeLessThanOrEqual(0);
});

test('the narrow latency plot keeps its annotations clear of axis labels', async ({page}) => {
  await page.setViewportSize({width: 320, height: 844});
  await page.goto('/#/dns');
  // Network idle can come before the page's own chunks are asked for; a reload then would cancel them.
  const chart = page.locator('.rp-swarm svg').first();
  await expect(chart).toBeVisible();
  for (const lang of ['zh-TW', 'en']) {
    for (const scheme of ['light', 'dark']) {
      await setAppearance(page, lang, scheme);
      await settle(page);
      await page.reload();
      await expect(chart).toBeVisible();
      await expect(chart.locator('.mark line')).toHaveCount(2);
      await expect(chart.locator('.mark text')).toHaveCount(0);
      const overlap = await chart.locator('text.tick').evaluateAll(labels => {
        const boxes = labels.map(label => label.getBoundingClientRect());
        return boxes.some((a, i) => boxes.slice(i + 1).some(b => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
      });
      expect(overlap, `${lang} ${scheme} axis labels`).toBe(false);
    }
  }
});

test('DNS summaries use their card height at 1024 px', async ({page}) => {
  await page.setViewportSize({width: 1024, height: 900});
  await page.goto('/#/dns');
  await expect(page.locator('.rp-waffle')).toBeVisible();
  for (const lang of ['zh-TW', 'en']) {
    for (const scheme of ['light', 'dark']) {
      await setAppearance(page, lang, scheme);
      await settle(page);
      await page.reload();
      await expect(page.locator('.rp-waffle')).toBeVisible();
      const gaps = await page.locator('.rp-chart-page > .rp-g21 > .rp-card:nth-child(2)').evaluateAll(cards =>
        cards.map(card => {
          const last = [...card.children].at(-1)!;
          return card.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom;
        })
      );
      expect(gaps).toHaveLength(2);
      for (const gap of gaps) expect(gap, `${lang} ${scheme} summary gap`).toBeLessThan(40);
    }
  }
});

// Cards that once left half their width, or a third of their height, empty: the outcomes waffle and the cache card beside
// the taller ranking. A short group's member tiles keep the page-wide columns instead (policies.spec.ts).
const filledCards: Array<[string, string, string, (card: import('@playwright/test').Locator) => Promise<unknown>]> = [
  ['dns', 'Outcomes', '.rp-waffle .grid > span, .rp-waffle li', async () => {}],
  ['dns', 'Cache', '.rp-form > *', async () => {}]
];
for (const width of [1440, 390]) {
  test(`cards fill their width and height at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 1000});
    let shown = '';
    for (const [route, name, content, prepare] of filledCards) {
      // Going to the address the page already shows reloads it, which cancels the chunks still loading and logs them.
      if (route !== shown) await page.goto(`/#/${route}`);
      shown = route;
      const card = page.getByRole('region', {name, exact: true});
      await card.scrollIntoViewIfNeeded();
      await prepare(card);
      await expect(card.locator(content).first()).toBeVisible();
      const fill = await card.evaluate((el, content) => {
        const c = el.getBoundingClientRect();
        const boxes = [...el.querySelectorAll(content)].map(x => x.getBoundingClientRect()).filter(b => b.width);
        const ends = [...el.querySelectorAll('*')].filter(x => !x.children.length).map(x => x.getBoundingClientRect().bottom);
        return {width: (Math.max(...boxes.map(b => b.right)) - Math.min(...boxes.map(b => b.left))) / c.width, bottom: c.bottom - Math.max(...ends)};
      }, content);
      expect(fill.width, `${name} width`).toBeGreaterThan(0.85);
      expect(fill.bottom, `${name} space below`).toBeLessThan(80);
    }
  });
}

test('activity draws all six charts without loading a chart vendor', async ({page}) => {
  const requests: string[] = [];
  page.on('request', request => requests.push(request.url()));
  await page.clock.install();
  await page.goto('/#/activity');
  await expect(page.getByRole('application', {name: 'Traffic', exact: true})).toBeVisible();
  expect(requests.filter(url => /vendor-charts/.test(url))).toEqual([]);
  // The latency line draws from its second sample, after the next node list read.
  await page.clock.runFor(61000);
  // Activity's own six; the usage cards and the lists draw no chart in their default forms.
  const own = ['download', 'upload', 'connections', 'latency', 'history', 'outbounds'].map(id => `main [data-module='${id}'] .rp-activity-surface`);
  await expect(page.locator(own.join(', '))).toHaveCount(6);
  const traffic = page.getByRole('region', {name: 'Traffic', exact: true});
  const chart = traffic.getByRole('application');
  // The tip opens over the page, outside the card that clips the chart.
  const overlay = page.locator('body > .rp-charttip-bounded');
  await chart.focus();
  await expect(overlay.getByRole('status')).toBeVisible();
  await page.keyboard.press('Escape');
  // A live update must not reopen a tip dismissed from the keyboard.
  await page.clock.runFor(5100);
  await expect(overlay.getByRole('status')).toBeHidden();
  await page.keyboard.press('ArrowRight');
  await expect(overlay.getByRole('status')).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(overlay.getByRole('status')).toBeVisible();
  // The tip changes on every arrow key, so it waits for the screen reader instead of interrupting it.
  await expect(overlay.getByRole('status')).toHaveAttribute('aria-live', 'polite');
  await page.emulateMedia({reducedMotion: 'no-preference'});
  await expect(overlay).toHaveCSS('transition-duration', '0.4s');
  await page.emulateMedia({reducedMotion: 'reduce'});
  await expect(overlay).toHaveCSS('transition-duration', '0s');
  // Enter pins the sample; the next one's tip compares the two, and Escape unpins first, leaving the tip open.
  await page.keyboard.press('Enter');
  // A vertical line has no width, so Playwright reads it as hidden; its presence is what counts.
  await expect(chart.locator('.rp-area-pin')).not.toHaveCount(0);
  await page.keyboard.press('ArrowRight');
  await expect(overlay.locator('thead th').last()).toHaveText('Change');
  await page.keyboard.press('Escape');
  await expect(chart.locator('.rp-area-pin')).toHaveCount(0);
  await expect(overlay.getByRole('status')).toBeVisible();
  // The keys and the pointer share one tip: Escape closes what either opened, and with nothing shown it passes on, as
  // to a dialog around the chart.
  // The listener is in place before the key goes, whatever the machine's speed.
  const escapePasses = async () => {
    await page.evaluate(() => {
      (window as unknown as {escaped: Promise<boolean>}).escaped = new Promise<boolean>(resolve =>
        document.addEventListener('keydown', event => resolve(event.key === 'Escape'), {once: true})
      );
    });
    return () => page.evaluate(() => (window as unknown as {escaped: Promise<boolean>}).escaped);
  };
  // Over the time axis, inside the chart but outside its plot.
  const box = (await chart.boundingBox())!;
  await chart.hover({position: {x: box.width / 2, y: box.height - 2}});
  await expect(overlay.getByRole('status')).toBeHidden();
  let passed = await escapePasses();
  await page.keyboard.press('Escape');
  expect(await passed()).toBe(true);
  await chart.hover();
  await expect(overlay.getByRole('status')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(overlay.getByRole('status')).toBeHidden();
  passed = await escapePasses();
  await page.keyboard.press('Escape');
  expect(await passed()).toBe(true);
});

for (const lang of ['zh-TW', 'zh-CN']) {
  test.describe(`activity tooltips in ${lang}`, () => {
    test.use({storage: {'doona-lang': lang}});
    test('lists translated series in the legend order', async ({page}) => {
      await page.goto('/#/activity');
      const history = page.locator('[data-module=history]');
      await history.scrollIntoViewIfNeeded();
      await history.getByRole('application').focus();
      const first = (await history
        .locator('.rp-legend .it')
        .first()
        .evaluate(entry => entry.childNodes[1].textContent))!;
      await expect(page.locator('body > .rp-charttip-bounded tbody th').first()).toContainText(new RegExp(`^${first}`));
    });
  });
}

// A tile whose figure reads the hovered sample shows no tip over it: the figure follows the pointer.
test('a sparkline reads the hovered sample into its tile and stays out of the focus order', async ({page}) => {
  await page.goto('/#/activity');
  const tile = page.locator('.rp-card').filter({has: page.locator('.rp-spark'), hasText: 'Download'});
  const spark = tile.locator('.rp-spark svg');
  await spark.hover();
  await expect(spark.locator('circle')).toHaveAttribute('r', '4');
  await expect(spark).not.toHaveAttribute('tabindex');
  await expect(tile.locator('.rp-big')).toHaveText(/^[\d.,]+ [KMGT]?B\/s$/);
  await expect(tile.locator('.rp-charttip-bounded')).toHaveCount(0);
  await page.mouse.move(0, 0);
  await expect(spark.locator('circle')).toHaveCount(0);
});

// The card clips what overflows it, so the tip has to open inwards at both ends of the line. The latency tile's line
// keeps its tip; the rate tiles read the sample into their figure.
for (const [name, storage] of [
  ['on a phone', {}],
  ['mirrored on a phone', {'doona-mirror': 'on'}]
] as const) {
  test.describe(`the sparkline tip ${name}`, () => {
    test.use({storage, viewport: {width: 320, height: 800}});
    test('stays inside its card at both ends', async ({page}) => {
      await page.goto('/#/activity');
      const tile = page.locator('[data-module=latency] > .rp-card');
      const spark = tile.locator('.rp-spark svg');
      await tile.scrollIntoViewIfNeeded();
      await expect(spark).toBeVisible();
      await spark.scrollIntoViewIfNeeded();
      const card = await box(tile);
      const line = await box(spark);
      for (const x of [1, line.width - 1]) {
        await page.mouse.move(line.x + x, line.y + line.height / 2);
        const tip = tile.locator('.rp-charttip-bounded');
        await expect(tip).toBeVisible();
        await expect(async () => {
          const rect = await box(tip.locator('[role=status]'));
          expect(rect.x).toBeGreaterThanOrEqual(card.x);
          expect(rect.y).toBeGreaterThanOrEqual(card.y);
          expect(rect.x + rect.width).toBeLessThanOrEqual(card.x + card.width);
          expect(rect.y + rect.height).toBeLessThanOrEqual(card.y + card.height);
        }).toPass();
      }
    });

    // Font metrics differ between machines, so force a tip wider than the card: it has to wrap, not overflow.
    test('wraps inside its card when wider than it', async ({page}) => {
      await page.goto('/#/activity');
      await page.addStyleTag({content: '.rp-charttip-bounded [role=status] { padding-inline: 48px !important; }'});
      const tile = page.locator('[data-module=latency] > .rp-card');
      const spark = tile.locator('.rp-spark svg');
      await tile.scrollIntoViewIfNeeded();
      await expect(spark).toBeVisible();
      await spark.scrollIntoViewIfNeeded();
      const card = await box(tile);
      const line = await box(spark);
      await page.mouse.move(line.x + line.width - 1, line.y + line.height / 2);
      const tip = tile.locator('.rp-charttip-bounded [role=status]');
      await expect(tip).toBeVisible();
      await expect(async () => {
        const rect = await box(tip);
        expect(rect.x).toBeGreaterThanOrEqual(card.x);
        expect(rect.x + rect.width).toBeLessThanOrEqual(card.x + card.width);
      }).toPass();
    });
  });
}

test('the donut keeps stepping after a refresh leaves fewer slices than the one selected', async ({page}) => {
  const {api, handlers} = await mockBackend(page);
  let shrink = false;
  handlers['GET runtime/outbounds'] = async () => {
    const outbounds = await api.runtimeOutbounds();
    // The first two outbounds carry nothing any more, so their slices leave the ring.
    const idle = outbounds.outbounds.map((row, i) => (i < 2 ? {...row, upload_bytes: '0', download_bytes: '0'} : row));
    return shrink ? {...outbounds, outbounds: idle} : outbounds;
  };
  await page.goto('/#/activity');
  const donut = page.locator('[data-module=outbounds] .rp-donut');
  const chart = donut.getByRole('application');
  await expect(chart).toBeVisible();
  const slices = await donut.locator('path').count();
  await chart.focus();
  for (let i = 1; i < slices; i++) await page.keyboard.press('ArrowRight');
  await expect(donut.locator('.rp-charttip-bounded')).toBeVisible();
  shrink = true;
  await page.keyboard.press('r');
  await expect(donut.locator('path')).toHaveCount(slices - 2);
  await page.keyboard.press('ArrowLeft');
  await expect(donut.locator('.rp-charttip-bounded')).toBeVisible();
  await expect(donut.locator('.rp-charttip-bounded li')).toHaveText(/, \d+%$/);
});

test('the donut tooltip paints above the total in the middle of the ring', async ({page}) => {
  await page.goto('/#/activity');
  const donut = page.locator('[data-module=outbounds] .rp-donut');
  await donut.getByRole('application').focus();
  const tip = donut.locator('.rp-charttip-bounded');
  await expect(tip).toBeVisible();
  // Both ignore the pointer; let them take it for a moment to ask which one is on top where the tip is.
  const top = await donut.evaluate(root => {
    const tip = root.querySelector<HTMLElement>('.rp-charttip-bounded')!;
    const center = root.querySelector<HTMLElement>('.center')!;
    tip.style.pointerEvents = center.style.pointerEvents = 'auto';
    const box = tip.getBoundingClientRect();
    const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    tip.style.pointerEvents = 'none';
    center.style.pointerEvents = '';
    return hit?.closest('.rp-charttip-bounded, .center')?.className;
  });
  expect(top).toBe('rp-charttip-bounded');
});
