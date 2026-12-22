import type {Locator} from '@playwright/test';
import {
  downloadText,
  expect,
  expectLoadFailures,
  manyDevices,
  mockBackend,
  query,
  test,
  moreAction,
  moreItem,
  box,
  settleFrames,
  tableGeometry
} from './fixtures';
import {createMockApi} from '../mock';
import {ApiError} from '../src/api/error';

// The flat list exercises the virtualizer; grouping (the default) gets its own test below.
// At 1440px the detail opens beside the table and the table keeps its main columns.
test.use({
  viewport: {width: 1440, height: 900},
  storage: {'doona-mock-big': '100', 'doona-connections-view': JSON.stringify({hidden: [], sort: null, group: 'none'})}
});

async function expectRowInView(row: Locator) {
  await expect(row).toBeInViewport();
  await expect
    .poll(() =>
      row.evaluate(element => {
        const rect = element.getBoundingClientRect();
        const grid = element.closest('[role="grid"], [role="treegrid"]')!;
        const header = grid.querySelector('[role="columnheader"]')!.getBoundingClientRect();
        return rect.top >= header.bottom && rect.bottom <= grid.getBoundingClientRect().bottom;
      })
    )
    .toBe(true);
}

test('English Started values fit without truncation', async ({page}) => {
  await page.goto('/#/connections?id=c-0241');
  const row = page.locator('.rp-table [data-key="c-0241"]');
  const started = row.getByRole('gridcell', {name: /minutes ago/}).locator('.cell');
  await expect(started).toContainText('minutes ago');
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const widths = await started.evaluate(element => ({available: element.clientWidth, text: element.scrollWidth}));
  expect(widths.text).toBeLessThanOrEqual(widths.available);
});

for (const lang of ['en', 'zh-TW']) {
  test.describe(`group headings in ${lang}`, () => {
    test.use({storage: {'doona-lang': lang, 'doona-connections-view': JSON.stringify({hidden: [], sort: null, group: 'source'})}});

    test('connection counts fit at phone, tablet and desktop widths', async ({page}) => {
      await page.goto('/#/connections?tab=list');
      const heading = page.locator('.rp-table [role=row][aria-level="1"]').first().getByRole('rowheader').locator('.cell');
      await expect(heading).toHaveText(lang === 'en' ? '10.0.0.12, 2 connections' : '10.0.0.12，2 條連線');
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({width, height: 900});
        await settleFrames(page);
        await expect(heading).toBeVisible();
        await expect
          .poll(() => heading.evaluate(element => element.scrollWidth <= element.clientWidth), {message: `${lang} group heading at ${width}px`})
          .toBe(true);
      }
    });
  });
}

test('a column can be resized with the keyboard', async ({page}) => {
  await page.goto('/#/connections?tab=list');
  const header = page.getByRole('columnheader', {name: 'Target'});
  const resizer = header.getByRole('slider');
  await expect(header).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  // The header re-renders while columns are being fitted; focus is retried until it sticks.
  await expect
    .poll(async () => {
      await resizer.focus();
      return resizer.evaluate(element => element === document.activeElement);
    })
    .toBe(true);
  await page.keyboard.press('Enter');
  const width = () => header.evaluate(element => element.getBoundingClientRect().width);
  const original = await width();
  await page.keyboard.press('ArrowRight');
  await expect.poll(width).toBeGreaterThan(original);
  const expanded = await width();
  await page.keyboard.press('ArrowLeft');
  await expect.poll(width).toBeLessThan(expanded);
});

test('connection selection follows clicks, arrows and Home/End across virtual rows', async ({page}) => {
  await page.goto('/#/connections?tab=list');
  const selected = page.locator('.rp-table [aria-selected="true"]');
  await page.locator('.rp-table [data-key="c-0002"]').click();
  await expect(selected).toHaveAttribute('data-key', 'c-0002');
  await expect(page.locator('.rp-panel .rp-h3')).toHaveText('cdn.bilibili.com');
  await page.keyboard.press('ArrowDown');
  await expect(selected).toHaveAttribute('data-key', 'c-0003');
  await page.keyboard.press('ArrowUp');
  await expect(selected).toHaveAttribute('data-key', 'c-0002');
  await page.keyboard.press('End');
  await expect(selected).toHaveAttribute('aria-rowindex', '1001');
  await expectRowInView(selected);
  await page.keyboard.press('ArrowUp');
  await expect(selected).toHaveAttribute('aria-rowindex', '1000');
  await expectRowInView(selected);
  await page.keyboard.press('Home');
  await expect(selected).toHaveAttribute('data-key', 'c-0001');
  await selected.focus();
  await page.keyboard.press('d');
  await expect(page.locator('.rp-table [role=row]:focus').getByRole('rowheader')).toHaveText('doubleclick.net');
  await page.keyboard.press('Home');
  for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowDown');
  await expect(selected).toHaveAttribute('aria-rowindex', '22');
  await expectRowInView(selected);
  expect(await page.locator('.rp-table [role="row"]').count()).toBeLessThan(60);
});

// From a control inside a cell, such as the tip on cut text, React Aria keeps Home and End inside the row. DataTable's
// tree mode, which the connection list always uses, sends them to the first and last rows as on a focused row.
test('Home and End move between rows from a control inside a cell', async ({page}) => {
  await page.goto('/#/connections?tab=list');
  const grid = page.getByRole('grid', {name: 'Connections'});
  const focusedRow = grid.locator('[role=row]:focus');
  const inCell = grid.locator(':is([role=rowheader], [role=gridcell]) :focus');
  const cell = grid.locator('[data-key="c-0002"]').getByRole('gridcell').nth(1);
  await cell.click();
  await expect(grid.locator('[data-key="c-0002"]')).toHaveAttribute('aria-selected', 'true');
  await cell.locator('.rp-truncate').focus();
  await expect(inCell).toHaveCount(1);
  await page.keyboard.press('End');
  await expect(focusedRow).toHaveAttribute('aria-rowindex', '1001');
  await page.keyboard.press('ArrowRight');
  await expect(inCell).toHaveCount(1);
  await page.keyboard.press('Home');
  await expect(focusedRow).toHaveAttribute('data-key', 'c-0001');
});

test('connection filtering narrows the collection and renders an empty result', async ({page}) => {
  await page.goto('/#/connections?tab=list');
  const grid = page.getByRole('grid', {name: 'Connections'});
  const filter = page.locator('.rp-toolbar input');
  await expect(grid).toHaveAttribute('aria-rowcount', '1001');
  await filter.fill('api.telegram.org');
  await expect(grid).toHaveAttribute('aria-rowcount', '151');
  await expect(grid.getByRole('rowheader').first()).toHaveText('api.telegram.org');
  await expect(grid.getByRole('rowheader').filter({hasNotText: 'api.telegram.org'})).toHaveCount(0);
  expect(await page.locator('.rp-table [role="row"]').count()).toBeLessThan(60);
  await filter.fill('no-such-connection.invalid');
  await expect(page.locator('.rp-table .rp-empty')).toBeVisible();
  await expect(grid).toHaveAttribute('aria-rowcount', '1');
  await filter.fill('');
  await expect(grid).toHaveAttribute('aria-rowcount', '1001');
  expect(await page.locator('.rp-table [role="row"]').count()).toBeLessThan(60);
});

test('activating a checked source or rule removes that filter', async ({page}) => {
  await page.goto('/#/connections?tab=list');
  const pick = page.getByRole('button', {name: 'Select', exact: true});
  const grid = page.getByRole('grid', {name: 'Connections'});
  await expect(grid).toHaveAttribute('aria-rowcount', '1001');
  await pick.click();
  const source = page.getByRole('menuitemradio').first();
  const sourceName = await source.locator('.rp-il').innerText();
  await source.click();
  await expect(page).toHaveURL(/mac=/);
  await pick.click();
  const selectedSource = page.getByRole('menuitemradio').filter({hasText: sourceName});
  await expect(selectedSource).toHaveAttribute('aria-checked', 'true');
  await selectedSource.click();
  await expect(page.locator('.rp-toolbar input')).toHaveValue('');
  await expect(grid).toHaveAttribute('aria-rowcount', '1001');
  // Forty devices come before the rules, so the rules are reached through the menu's filter field.
  await pick.click();
  await page.getByRole('searchbox', {name: 'Filter', exact: true}).fill('domain(');
  const rule = page.getByRole('menuitemradio').filter({hasText: 'domain('}).first();
  const ruleName = await rule.locator('.rp-il').innerText();
  await rule.click();
  await expect(page).toHaveURL(/rule=/);
  await pick.click();
  await page.getByRole('searchbox', {name: 'Filter', exact: true}).fill(ruleName);
  const selectedRule = page.getByRole('menuitemradio').filter({hasText: ruleName});
  await expect(selectedRule).toHaveAttribute('aria-checked', 'true');
  await selectedRule.click();
  await expect(page).not.toHaveURL(/rule=/);
  await expect(grid).toHaveAttribute('aria-rowcount', '1001');
});

test('the traffic chart says kernel-forwarded direct traffic is not counted, only while it is left out', async ({page}) => {
  const {api} = await mockBackend(page);
  await page.goto('/#/connections?tab=traffic');
  const card = page.locator('.rp-card').filter({has: page.getByRole('heading', {name: 'Traffic per connection', exact: true})});
  await card.getByRole('button', {name: 'About Traffic per connection'}).click();
  await expect(page.getByRole('dialog')).toContainText('Direct connections that the kernel forwards on its own are not counted.');
  await page.keyboard.press('Escape');
  await page.route(/\/api\/v1\/runtime$/, async route => {
    const runtime = await api.runtime();
    await route.fulfill({json: {...runtime, traffic: {...runtime.traffic, observed_by: 'mixed'}}});
  });
  await page.reload();
  await expect(card.getByRole('heading', {name: 'Traffic per connection', exact: true})).toBeVisible();
  await expect(card.getByRole('button', {name: 'About Traffic per connection'})).toHaveCount(0);
});

test('the first load holds placeholder rows at the row height, and the rows take their place without a jump', async ({page}) => {
  await mockBackend(page);
  let release = () => {};
  const held = new Promise<void>(resolve => (release = resolve));
  await page.route('**/api/v1/connections?*', async route => {
    await held;
    await route.fallback();
  });
  await page.emulateMedia({reducedMotion: 'no-preference'});
  await page.goto('/#/connections?tab=list');
  const skeleton = page.locator('.rp-table-skeleton');
  await expect(skeleton.getByRole('status')).toHaveText('Loading…');
  await expect(skeleton.locator('.rp-skeleton-text').first()).toHaveCSS('animation-name', 'rp-skeleton');
  await expect(page.locator('.rp-table [role="columnheader"]').first()).toBeVisible();
  const before = await tableGeometry(page);
  // The placeholder fills the body: one row more would not fit.
  const columns = await page.locator('.rp-table [role="columnheader"]').count();
  const rows = (await skeleton.locator('[aria-hidden] > span').count()) / columns;
  expect(before.header + 37 + rows * before.row).toBeLessThanOrEqual(before.height);
  expect(before.header + 37 + (rows + 1) * before.row).toBeGreaterThan(before.height);
  release();
  await expect(page.locator('.rp-table [role="row"][data-key]').first()).toBeVisible();
  await expect(skeleton).toHaveCount(0);
  const after = await tableGeometry(page);
  expect(Math.abs(after.row - before.row)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(1);
  expect(Math.abs(after.height - before.height)).toBeLessThanOrEqual(1);
});

test('connection selection survives a runtime poll', async ({page}) => {
  await page.clock.install();
  await page.goto('/#/connections?tab=list');
  const selected = page.locator('.rp-table [aria-selected="true"]');
  await page.locator('.rp-table [data-key="c-0002"]').click();
  const ageCell = selected.getByRole('gridcell', {name: /ago/});
  const age = await ageCell.textContent();
  await page.clock.fastForward(6000);
  await expect(selected).toHaveAttribute('data-key', 'c-0002');
  await expect(ageCell).not.toHaveText(age!);
  await expect(page.locator('.rp-panel .rp-h3')).toHaveText('cdn.bilibili.com');
});

test('connection deep links reveal selected rows, including same-route query changes', async ({page}) => {
  await page.goto('/#/connections?id=c-0500');
  const selected = page.locator('.rp-table [aria-selected="true"]');
  await expect(selected).toHaveAttribute('data-key', 'c-0500');
  await expectRowInView(selected);
  await expect(page.locator('.rp-panel .rp-h3')).toHaveText('doubleclick.net');
  await page.evaluate(() => {
    location.hash = '#/connections?id=c-0001';
  });
  await expect(selected).toHaveAttribute('data-key', 'c-0001');
  await expectRowInView(selected);
});

test('1000 connections keep the DOM bounded at the top, middle and bottom', async ({page}) => {
  await page.goto('/#/connections?tab=list');
  const grid = page.getByRole('grid', {name: 'Connections'});
  await expect(grid).toHaveAttribute('aria-rowcount', '1001');
  await expect(page.locator('.rp-toolbar .rp-badge')).toHaveText('The connection list is truncated; only some records are shown.');
  for (const [fraction, key] of [
    [0, 'c-0001'],
    [0.5, 'c-0667'],
    [1, 'c-0400']
  ] as const) {
    await grid.evaluate((element, fraction) => {
      element.scrollTop = (element.scrollHeight - element.clientHeight) * fraction;
    }, fraction);
    await expect(page.locator(`.rp-table [data-key="${key}"]`)).toBeInViewport();
    expect(await page.locator('.rp-table [role="row"]').count()).toBeLessThan(60);
  }
});

test('column visibility, sorting and grouping persist without expanding the virtual DOM', async ({page}) => {
  await page.goto('/#/connections?tab=list');
  const grid = page.getByRole('grid', {name: 'Connections'}).or(page.getByRole('treegrid', {name: 'Connections'}));
  await page.getByRole('button', {name: 'Columns', exact: true}).click();
  await page.getByRole('menuitemcheckbox', {name: 'Rule', exact: true}).click();
  await expect(page.getByRole('menuitemcheckbox', {name: 'Rule', exact: true})).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('Escape');
  await expect(grid.getByRole('columnheader', {name: 'Rule', exact: true})).toHaveCount(0);
  const target = grid.getByRole('columnheader', {name: 'Target'});
  await target.click();
  await expect(target).toHaveAttribute('aria-sort', 'ascending');
  await expect(grid.getByRole('rowheader').first()).toHaveText('1.1.1.1:53');
  await target.click();
  await expect(target).toHaveAttribute('aria-sort', 'descending');
  await expect(grid.getByRole('rowheader').first()).toHaveText('doubleclick.net');
  await page.getByRole('button', {name: 'Group by'}).click();
  await page.getByRole('option', {name: 'Outbound', exact: true}).click();
  await expect(grid.locator('[role=row][aria-level="1"]').first()).toContainText('block');
  await grid.locator('[role=row][aria-level="2"]').first().click();
  await expect(grid.locator('[aria-selected=true]')).toHaveAttribute('aria-level', '2');
  await page.reload();
  await expect(target).toHaveAttribute('aria-sort', 'descending');
  await expect(grid.getByRole('columnheader', {name: 'Rule', exact: true})).toHaveCount(0);
  await expect(grid.locator('[role=row][aria-level="1"]').first()).toBeVisible();
  for (const fraction of [0, 0.5, 1]) {
    await grid.evaluate((element, fraction) => {
      element.scrollTop = (element.scrollHeight - element.clientHeight) * fraction;
    }, fraction);
    await expect(grid.locator('[role=row][aria-level="2"]').first()).toBeAttached();
    expect(await grid.getByRole('row').count()).toBeLessThan(60);
  }
  await page.getByRole('button', {name: 'Group by'}).click();
  await page.getByRole('option', {name: 'By device', exact: true}).click();
  await grid.evaluate(element => {
    element.scrollTop = 0;
  });
  await expect(grid.locator('[role=row][aria-level="1"]').first()).toContainText('10.0.0.');
});

test('group slots take focus but never the selection across virtual keyboard navigation', async ({page}) => {
  await page.goto('/#/connections?tab=list');
  await page.getByRole('button', {name: 'Group by'}).click();
  await page.getByRole('option', {name: 'By device', exact: true}).click();
  const grid = page.getByRole('treegrid', {name: 'Connections'});
  const groups = grid.locator('[role=row][aria-level="1"]');
  const selected = grid.locator('[aria-selected="true"]');
  await expect(grid).toHaveAttribute('aria-rowcount', '1005');
  const expander = groups.first().locator('.rp-expand');
  await expect(expander).toHaveCSS('margin-inline-start', '0px');
  expect(await expander.evaluate(el => el.getBoundingClientRect().left >= el.closest('[role=rowheader]')!.getBoundingClientRect().left)).toBe(true);
  await expect(groups.first()).toHaveAttribute('aria-expanded', 'true');
  await groups.first().click({force: true});
  await expect(selected).toHaveCount(0);
  await grid.locator('[data-key="c-0001"]').getByRole('rowheader').click();
  await page.keyboard.press('ArrowLeft');
  await expect(groups.first()).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('End');
  await expect(selected).toHaveAttribute('data-key', 'c-0400');
  await expectRowInView(selected);
  // Home focuses the first group, which keeps the selection where it was; the next row down takes it.
  await page.keyboard.press('Home');
  await expect(groups.first()).toBeFocused();
  await expect(page).toHaveURL(/[?&]id=c-0400/);
  await page.keyboard.press('ArrowDown');
  await expect(selected).toHaveAttribute('data-key', 'c-0001');
  await page.evaluate(() => {
    location.hash = '#/connections?id=c-0002';
  });
  await expect(selected).toHaveAttribute('data-key', 'c-0002');
  await expectRowInView(selected);
  await selected.focus();
  await expect(selected).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(grid.locator('[role=row][aria-level="1"]:focus-within')).toHaveCount(1);
  await expect(selected).toHaveAttribute('data-key', 'c-0002');
  await page.keyboard.press('ArrowUp');
  await expect(selected).toHaveAttribute('data-key', 'c-0397');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(selected).toHaveAttribute('data-key', 'c-0002');
  await expect(grid.locator('[role=row][aria-level="1"]:not([aria-expanded="true"])')).toHaveCount(0);
  await expect(grid.locator('[role=rowheader]:not(:has(> .cell)), [role=gridcell]:not(:has(> .cell))')).toHaveCount(0);
  expect(await grid.getByRole('row').count()).toBeLessThan(60);
});

test.describe('short connection lists', () => {
  test.use({storage: {'doona-connections-view': JSON.stringify({hidden: ['dst'], sort: null, group: 'none'})}});

  test('virtualizes immediately and keeps first-visible sizing and type-ahead', async ({page}) => {
    await page.goto('/#/connections?tab=list');
    const grid = page.getByRole('grid', {name: 'Connections'});
    await expect(grid).toHaveAttribute('aria-rowcount', '55');
    expect(await grid.evaluate(element => element.tagName)).toBe('DIV');
    const source = grid.getByRole('columnheader', {name: 'Device'});
    const node = grid.getByRole('columnheader', {name: 'Node'});
    await expect(source).toBeVisible();
    // Columns are whole pixels, so the ratio of two flexible columns is only as exact as a pixel of rounding.
    await expect.poll(async () => (await box(source)).width / (await box(node)).width).toBeCloseTo(128 / 120, 1);
    await expect(grid.locator('[data-key="1"]').getByRole('rowheader')).toHaveText('10.0.0.12');
    await grid.locator('[data-key="1"]').focus();
    await page.keyboard.press('d');
    await expect(grid.locator('[role=row]:focus')).toHaveAttribute('data-key', '4');
    await expect(grid.locator('[role=rowheader]:not(:has(> .cell)), [role=gridcell]:not(:has(> .cell))')).toHaveCount(0);
  });
});

test.describe('folding groups', () => {
  test.use({storage: {'doona-mock-big': '100'}});

  test('collapse all holds across polls, one group reopens, and a new grouping starts expanded', async ({page}) => {
    await page.clock.install();
    await page.goto('/#/connections?tab=list');
    const grid = page.getByRole('treegrid', {name: 'Connections'});
    const groups = grid.locator('[role=row][aria-level="1"]');
    const children = grid.locator('[role=row][aria-level="2"]');
    await expect(children.first()).toBeVisible();
    await page.getByRole('button', {name: 'Collapse all', exact: true}).click();
    await expect(children).toHaveCount(0);
    // The virtual height holds only the group rows, which fit without scrolling.
    await expect.poll(() => grid.evaluate(element => element.scrollHeight - element.clientHeight)).toBeLessThanOrEqual(0);
    await page.clock.fastForward(6000);
    await expect(groups.first()).toHaveAttribute('aria-expanded', 'false');
    await expect(children).toHaveCount(0);
    await groups.first().getByRole('button', {name: 'Expand'}).click();
    await expect(groups.first()).toHaveAttribute('aria-expanded', 'true');
    await expect(children.first()).toBeVisible();
    await expect(grid.locator('[role=row][aria-level="1"][aria-expanded="true"]')).toHaveCount(1);
    // ArrowLeft on a focused group row folds it again, as in any tree grid.
    await page.keyboard.press('ArrowLeft');
    await expect(groups.first()).toHaveAttribute('aria-expanded', 'false');
    await expect(children).toHaveCount(0);
    await page.getByRole('button', {name: 'Expand all', exact: true}).click();
    await expect(grid.locator('[role=row][aria-level="1"][aria-expanded="false"]')).toHaveCount(0);
    await page.getByRole('button', {name: 'Collapse all', exact: true}).click();
    await page.getByRole('button', {name: 'Group by'}).click();
    await page.getByRole('option', {name: 'Outbound', exact: true}).click();
    await expect(groups.first()).toHaveAttribute('aria-expanded', 'true');
    await expect(children.first()).toBeVisible();
    await expect(page.getByRole('button', {name: 'Collapse all', exact: true})).toBeVisible();
    await page.getByRole('button', {name: 'Group by'}).click();
    await page.getByRole('option', {name: 'None', exact: true}).click();
    await expect(page.getByRole('button', {name: 'Collapse all', exact: true})).toHaveCount(0);
  });
});

test.describe('a folded group', () => {
  test.use({storage: {'doona-connections-view': JSON.stringify({hidden: [], sort: null, group: 'source'})}});

  test('a connection opened by its id unfolds its group once', async ({page}) => {
    await page.clock.install();
    await page.goto('/#/connections?tab=list');
    const grid = page.getByRole('treegrid', {name: 'Connections'});
    const first = grid.locator('[role=row][aria-level="2"]').first();
    await expect(first).toBeVisible();
    const id = (await first.getAttribute('data-key'))!;
    const row = grid.locator(`[data-key="${id}"]`);
    await page.getByRole('button', {name: 'Collapse all', exact: true}).click();
    await expect(row).toHaveCount(0);
    await page.evaluate(id => (location.hash = `#/connections?tab=list&id=${id}`), id);
    await expect(row).toBeVisible();
    await expect(page.locator('.rp-panel')).toBeVisible();
    // Folding that group again holds while the connection stays open.
    const group = grid.locator('[role=row][aria-level="1"][aria-expanded="true"]');
    await expect(group).toHaveCount(1);
    await group.getByRole('button', {name: 'Collapse'}).click();
    await expect(row).toHaveCount(0);
    await page.clock.fastForward(6000);
    await expect(row).toHaveCount(0);
  });
});

test('a detail panel leaves Escape to an alert dialog above it', async ({page}) => {
  await page.goto('/#/connections?tab=list');
  await page.locator('.rp-table [data-key="c-0002"]').click();
  const panel = page.locator('.rp-panel');
  await expect(panel.locator('.rp-h3')).toHaveText('cdn.bilibili.com');
  // A locked dialog lets Escape through to the window, where the panel listens.
  await page.evaluate(() => {
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'alertdialog');
    dialog.append(document.createElement('button'));
    document.body.append(dialog);
    dialog.querySelector('button')!.focus();
  });
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/[?&]id=c-0002/);
  await page.evaluate(() => document.querySelector('[role="alertdialog"]')!.remove());
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

test.describe('default view', () => {
  test.use({storage: {'doona-mock-big': '100'}, viewport: {width: 1024, height: 768}});

  test('groups by client with counts and opens the selection beside the table', async ({page}) => {
    await page.goto('/#/connections?tab=list');
    const grid = page.getByRole('treegrid', {name: 'Connections'});
    const groups = grid.locator('[role=row][aria-level="1"]');
    await expect(groups.first()).toContainText('10.0.0.');
    await expect(groups.first()).toContainText('active');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const target = grid.locator('[role=row][aria-level="2"]').first().getByRole('rowheader').locator('.cell');
    await target.click();
    await expect(page).toHaveURL(/#\/connections\?tab=list&id=c-\d+$/);
    const drawer = page.getByRole('dialog');
    await expect(drawer.getByRole('heading', {level: 2})).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await expect(page).toHaveURL(/#\/connections\?tab=list$/);
    await page.setViewportSize({width: 1440, height: 900});
    await target.click();
    await expect(page).toHaveURL(/#\/connections\?tab=list&id=c-\d+$/);
    await expect(page.locator('.rp-panel').getByRole('heading', {level: 2})).toBeVisible();
    await moreAction(page.locator('.rp-panel'), 'Only this device');
    await expect(page).toHaveURL(/src=10\.0\.0\.\d+/);
    await expect(groups).toHaveCount(1);
  });
});

test('closing a connection removes it from the list and clears the selection', async ({page}) => {
  await page.goto('/#/connections?id=c-0001');
  const panel = page.locator('.rp-panel');
  await expect(panel.getByRole('heading', {name: 'api.telegram.org'})).toBeVisible();
  await moreAction(panel, 'Close connection');
  await expect(page.locator('.rp-toast.positive')).toContainText('Closed api.telegram.org');
  await expect(page).toHaveURL(/#\/connections\?tab=list$/);
  await expect(page.locator('.rp-table [data-key="c-0001"]')).toHaveCount(0);
  // A kernel-forwarded connection has no userspace transport to cancel, so Close says why before it is pressed.
  await page.goto('/#/connections?id=c-0002');
  const reason =
    'The backend has no userspace transfer to interrupt, so this connection cannot be closed. Connections the kernel forwards directly are of this kind.';
  const close = await moreItem(panel, 'Close connection');
  await expect(close).toBeDisabled();
  await expect(close).toContainText(reason);
  await expect(page.locator('.rp-table [data-key="c-0002"]')).toHaveCount(1);
});

test('a connection opened while another closes stays selected', async ({page}) => {
  const {api, handlers} = await mockBackend(page);
  const [closed, opened] = (await api.connections({detail: 'full', limit: 1000})).tcp;
  let release = () => {};
  const pending = new Promise<void>(resolve => (release = resolve));
  handlers[`DELETE connections/${closed.id}`] = async () => {
    await pending;
    return api.closeConnection(closed.id);
  };
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto(`/#/connections?id=${encodeURIComponent(closed.id)}`);
  const panel = page.locator('.rp-panel');
  await expect(panel.getByRole('heading', {level: 2})).toBeVisible();
  await moreAction(panel, 'Close connection');
  await page.locator(`.rp-table [data-key="${opened.id}"]`).click();
  await expect(page).toHaveURL(new RegExp(`[?&]id=${encodeURIComponent(opened.id)}(&|$)`));
  release();
  await expect(page.locator('.rp-toast.positive')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`[?&]id=${encodeURIComponent(opened.id)}(&|$)`));
  await expect(panel.getByRole('heading', {level: 2})).toBeVisible();
});

test('phone details retain routing diagnostics and omit unsupported flow actions', async ({page}) => {
  const {api, capabilities} = await mockBackend(page);
  capabilities.resources.flows.available = false;
  const connections = await api.connections({detail: 'full', limit: 1000});
  const row = connections.tcp.find(row => row.rule_expression && row.chain.length)!;
  await page.setViewportSize({width: 390, height: 844});
  await page.goto(`/#/connections?id=${encodeURIComponent(row.id)}`);
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByText('Chain', {exact: true})).toBeVisible();
  await expect(drawer.getByText(row.rule_expression!, {exact: true})).toBeVisible();
  await expect(drawer.getByRole('link', {name: `Open ${row.rule_expression!} in the rule list`, exact: true})).toHaveAttribute(
    'href',
    '#/rules?tab=list&rule=' + encodeURIComponent(row.rule_id!)
  );
  await drawer.getByRole('button', {name: 'More actions', exact: true}).click();
  const menu = page.getByRole('menu', {name: 'More actions'});
  await expect(menu.getByRole('menuitem', {name: 'Trace this connection', exact: true})).toBeVisible();
  await expect(menu.getByRole('menuitem', {name: 'View flow', exact: true})).toHaveCount(0);
});

test('the connection More menu opens with Enter and gives focus back on Escape', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  await page.goto('/#/connections?id=c-0001');
  const panel = page.locator('.rp-panel');
  const more = panel.getByRole('button', {name: 'More actions', exact: true});
  await more.focus();
  await page.keyboard.press('Enter');
  const menu = page.getByRole('menu', {name: 'More actions'});
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('menuitem').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await expect(more).toBeFocused();
});

test('the connection list exports the filtered rows as CSV', async ({page}) => {
  await page.goto('/#/connections?tab=list');
  await page.locator('.rp-toolbar input').fill('api.telegram.org');
  // The filter applies through a deferred value; export only once the list shows the 150 matches and its header.
  const grid = page.getByRole('grid', {name: 'Connections'}).or(page.getByRole('treegrid', {name: 'Connections'}));
  await expect(grid).toHaveAttribute('aria-rowcount', '151');
  const download = page.waitForEvent('download');
  await page.getByRole('button', {name: 'Export CSV', exact: true}).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^connections-.*\.csv$/);
  const body = await downloadText(file);
  const lines = body.trim().split('\n');
  expect(lines[0]).toBe('id,target,domain,source,network,state,outbound,chain,rule,upload_bytes,download_bytes,started_at');
  expect(lines.length).toBe(151);
  expect(lines.slice(1).every(line => line.includes('api.telegram.org'))).toBe(true);
});

test('connection filters live in the URL and survive a reload', async ({page}) => {
  await page.goto('/#/connections?tab=list');
  await page.getByRole('radio', {name: 'UDP', exact: true}).click();
  await expect(page).toHaveURL(/network=udp/);
  await page.reload();
  // A narrow row folds the segmented control into a picker and hides its radios, which keep the choice either way.
  await expect(page).toHaveURL(/network=udp/);
  await expect(page.getByRole('radio', {name: 'UDP', exact: true, includeHidden: true})).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', {name: 'Clear filters', exact: true}).click();
  await expect(page).not.toHaveURL(/network=/);
});

test('the Select menu lists every device and rule and filters them once the list is long', async ({page}) => {
  await manyDevices(page);
  await page.goto('/#/connections?tab=list');
  await page.getByRole('button', {name: 'Select', exact: true}).click();
  const menu = page.getByRole('menu');
  const search = page.getByRole('searchbox', {name: 'Filter devices and rules'});
  await expect(search).toBeFocused();
  // The quietest device ranks below the first twelve, so only the search reaches it.
  await search.fill('10.0.0.49');
  await expect(menu.getByRole('menuitemradio')).toHaveCount(1);
  await menu.getByRole('menuitemradio', {name: /^10\.0\.0\.49/}).click();
  await expect(page).toHaveURL(/src=10\.0\.0\.49/);
});

test('the outbound filter is searchable', async ({page}) => {
  await page.goto('/#/connections?tab=list');
  await page.getByRole('button', {name: /All outbounds/}).click();
  const search = page.getByRole('searchbox', {name: 'Filter outbounds'});
  await expect(search).toBeFocused();
  await search.fill('dire');
  await expect(page.getByRole('option', {name: 'All outbounds'})).toHaveCount(0);
  await page.getByRole('option', {name: /^direct/i}).click();
  await expect(page).toHaveURL(/out=direct/);
});

test('close all with a rule filter closes the listed rows only', async ({page}) => {
  await page.goto('/#/connections?tab=list');
  const grid = page.getByRole('grid', {name: 'Connections'}).or(page.getByRole('treegrid', {name: 'Connections'}));
  const listed = async () => Number(await grid.getAttribute('aria-rowcount')) - 1;
  await expect.poll(listed).toBeGreaterThan(0);
  const total = await listed();
  await page.getByRole('button', {name: 'Select', exact: true}).click();
  await page.getByRole('searchbox', {name: 'Filter', exact: true}).fill('telegram');
  // The telegram rule routes through a proxy group, so its connections are userspace-observed and closable.
  await page.getByRole('menu').getByRole('menuitemradio').filter({hasText: 'telegram'}).first().click();
  await expect(page).toHaveURL(/rule=/);
  await expect.poll(listed).toBeLessThan(total);
  const shown = await listed();
  expect(shown).toBeGreaterThan(0);
  await page.getByRole('button', {name: 'Close all', exact: true}).click();
  await page.getByRole('alertdialog').getByRole('button', {name: 'Close all', exact: true}).click();
  const toast = page.locator('.rp-toast');
  await expect(toast).toContainText(/Closed \d+, skipped \d+/);
  const [, closed, skipped] = /Closed (\d+), skipped (\d+)/.exec((await toast.textContent()) ?? '')!.map(Number);
  expect(closed).toBeGreaterThan(0);
  expect(closed + skipped).toBe(shown);
  // The page lists at most 1000 rows, so the unfiltered count can only bound what was closed.
  await page.getByRole('button', {name: 'Clear filters', exact: true}).click();
  await expect(page).not.toHaveURL(/rule=/);
  await expect.poll(listed).toBeGreaterThanOrEqual(total - closed);
});

test('a linked filter clears when the address loses it', async ({page}) => {
  await page.goto('/#/connections?q=hk-01');
  const filter = page.getByRole('searchbox', {name: 'Filter', exact: true});
  await expect(filter).toHaveValue('hk-01');
  await page.goto('/#/connections?tab=list');
  await expect(filter).toHaveValue('');
});

test('general IP search matches destinations while explicit source links constrain clients', async ({page}) => {
  const api = createMockApi();
  const capabilities = await api.capabilities();
  capabilities.resources.events.available = false;
  const list = await api.connections({detail: 'full', limit: 1000});
  list.tcp = [{...list.tcp[0], id: 'destination', src: '10.0.0.12:1234', dst: '198.51.100.42:443'}];
  list.udp = [];
  list.truncated = false;
  const responses: Record<string, unknown> = {
    '/capabilities': capabilities,
    '/version': await api.version(),
    '/runtime': await api.runtime(),
    '/groups': await api.groups(),
    '/nodes': await api.nodes({limit: 1000})
  };
  const sources: Array<string | null> = [];
  await page.addInitScript(() => localStorage.setItem('doona-api', location.origin));
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace('/api/v1', '');
    if (path === '/connections') {
      const src = url.searchParams.get('src');
      sources.push(src);
      return route.fulfill({json: {...list, tcp: src && src !== '10.0.0.12' ? [] : list.tcp}});
    }
    return route.fulfill({json: responses[path]});
  });
  await page.goto('/#/connections?tab=list');
  const field = page.getByRole('searchbox', {name: 'Filter', exact: true});
  await field.fill('198.51.100.42');
  await expect(page.getByRole('button', {name: 'Close all', exact: true})).toBeEnabled();
  await expect(page.locator('[data-key="destination"]')).toBeVisible();
  expect(sources).not.toContain('198.51.100.42');
  await page.goto('/#/connections?src=10.0.0.7');
  await expect(page.locator('.rp-table .rp-empty')).toBeVisible();
  expect(sources).toContain('10.0.0.7');
});

test('close confirmation freezes listed IDs above the bulk limit and excludes new arrivals', async ({page}) => {
  const api = createMockApi();
  const capabilities = await api.capabilities();
  capabilities.resources.events.available = false;
  capabilities.resources.connections.max_bulk_close = 1;
  const list = await api.connections({detail: 'full', limit: 1000});
  list.tcp = [
    {...list.tcp[0], id: 'first'},
    {...list.tcp[0], id: 'second'}
  ];
  list.udp = [];
  list.truncated = false;
  const responses: Record<string, unknown> = {
    '/capabilities': capabilities,
    '/version': await api.version(),
    '/runtime': await api.runtime(),
    '/groups': await api.groups(),
    '/nodes': await api.nodes({limit: 1000})
  };
  const deleted: string[] = [];
  await page.clock.install();
  await page.addInitScript(() => localStorage.setItem('doona-api', location.origin));
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (route.request().method() === 'DELETE') {
      const id = path.slice('/connections/'.length);
      deleted.push(id);
      list.tcp = list.tcp.filter(row => row.id !== id);
      return route.fulfill({status: 204});
    }
    return route.fulfill({json: path === '/connections' ? list : responses[path]});
  });
  await page.goto('/#/connections?tab=list');
  await expect(page.getByRole('grid', {name: 'Connections'})).toHaveAttribute('aria-rowcount', '3');
  await page.getByRole('button', {name: 'Close all', exact: true}).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('2 listed connections one by one');
  list.tcp.push({...list.tcp[0], id: 'later'});
  await page.clock.fastForward(5100);
  await expect(page.getByRole('grid', {name: 'Connections', includeHidden: true})).toHaveAttribute('aria-rowcount', '4');
  await expect(dialog).toContainText('2 listed connections one by one');
  await dialog.getByRole('button', {name: 'Close all', exact: true}).click();
  await expect(page.locator('.rp-toast.positive')).toContainText('Closed 2, skipped 0');
  expect(deleted).toEqual(['first', 'second']);
  await expect(page.locator('[data-key="later"]')).toBeVisible();
});

test('close all reports skipped connections as information, as Settings does', async ({page}) => {
  const api = createMockApi();
  const capabilities = await api.capabilities();
  capabilities.resources.events.available = false;
  capabilities.resources.connections.max_bulk_close = 1;
  const list = await api.connections({detail: 'full', limit: 1000});
  list.tcp = [
    {...list.tcp[0], id: 'first'},
    {...list.tcp[0], id: 'gone'}
  ];
  list.udp = [];
  list.truncated = false;
  const responses: Record<string, unknown> = {
    '/capabilities': capabilities,
    '/version': await api.version(),
    '/runtime': await api.runtime(),
    '/groups': await api.groups(),
    '/nodes': await api.nodes({limit: 1000})
  };
  await page.addInitScript(() => localStorage.setItem('doona-api', location.origin));
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname.replace('/api/v1', '');
    if (route.request().method() === 'DELETE') {
      if (path.endsWith('/gone')) return route.fulfill({status: 404, json: {error: {code: 'resource_not_found', message: 'Gone'}, request_id: 'e2e'}});
      list.tcp = list.tcp.filter(row => row.id !== 'first');
      return route.fulfill({status: 204});
    }
    return route.fulfill({json: path === '/connections' ? list : responses[path]});
  });
  expectLoadFailures(page, /\/connections\/gone$/);
  await page.goto('/#/connections?tab=list');
  await page.getByRole('button', {name: 'Close all', exact: true}).click();
  await page.getByRole('alertdialog').getByRole('button', {name: 'Close all', exact: true}).click();
  await expect(page.locator('.rp-toast.info')).toContainText('Closed 1, skipped 1');
});

test('a hidden tab keeps its detail drawer closed when the window narrows', async ({page}) => {
  await page.goto('/#/connections?tab=list');
  await page.locator('.rp-table [data-key="c-0002"]').click();
  await expect(page.locator('.rp-panel .rp-h3')).toHaveText('cdn.bilibili.com');
  await page.getByRole('tab', {name: 'Traffic', exact: true}).click();
  await page.setViewportSize({width: 600, height: 900});
  await expect(page.locator('.rp-drawer')).toHaveCount(0);
  await page.getByRole('tab', {name: 'List', exact: true}).click();
  await expect(page.locator('.rp-drawer .rp-h3')).toHaveText('cdn.bilibili.com');
});

test('clearing the filter that opened the table keeps the table open', async ({page}) => {
  await page.goto('/#/connections?q=no-such-connection');
  await expect(page.getByRole('grid').first()).toBeVisible();
  await page.getByRole('button', {name: 'Clear filters', exact: true}).first().click();
  await expect(page).toHaveURL(/#\/connections\?tab=list$/);
  await expect(page.getByRole('grid').first()).toBeVisible();
});

test('an empty connection list keeps its message in view on a narrow screen', async ({page}) => {
  const {api, handlers} = await mockBackend(page);
  handlers['GET connections'] = async () => ({...(await api.connections({detail: 'full', limit: 1000})), tcp: [], udp: [], truncated: false});
  await page.setViewportSize({width: 360, height: 800});
  await page.goto('/#/connections?tab=list');
  // Inside the same sticky wrapper DataTable uses, so a table wider than the screen cannot carry it out of view.
  const message = page.locator('.rp-table-empty').getByText('No matching connections', {exact: true});
  await expect(message).toBeVisible();
  const rect = await box(message);
  expect(rect.x).toBeGreaterThanOrEqual(0);
  expect(rect.x + rect.width).toBeLessThanOrEqual(360);
});

test('plain connection cells truncate with a tooltip like other tables', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('doona-connections-view', JSON.stringify({hidden: [], sort: null, group: 'none'})));
  await page.setViewportSize({width: 1600, height: 1000});
  await page.goto('/#/connections?tab=list');
  const grid = page.getByRole('grid', {name: 'Connections'});
  await expect(grid.locator('[role="row"][data-key]').first()).toBeVisible();
  const headers = await grid.getByRole('columnheader').allTextContents();
  const row = grid.locator('[role="row"][data-key]').first().locator('[role="rowheader"], [role="gridcell"]');
  for (const column of ['State', 'Download']) {
    const index = headers.findIndex(text => text.trim() === column);
    expect(index, column).toBeGreaterThanOrEqual(0);
    await expect(row.nth(index).locator('.rp-truncate')).toHaveCount(1);
  }
});

test.describe('with motion', () => {
  test.use({reducedMotion: 'no-preference'});
  test('a kept tab brings its open detail back without the entrance', async ({page}) => {
    await page.goto('/#/connections?tab=list');
    await page.locator('.rp-table [data-key="c-0002"]').click();
    await expect(page.locator('.rp-panel .rp-h3')).toHaveText('cdn.bilibili.com');
    await page.getByRole('tab', {name: 'Traffic', exact: true}).click();
    await page.setViewportSize({width: 600, height: 900});
    await page.getByRole('tab', {name: 'List', exact: true}).click();
    await expect(page.locator('.rp-drawer .rp-h3')).toHaveText('cdn.bilibili.com');
    const running = await page.evaluate(() => document.getAnimations().filter(a => (a.effect as KeyframeEffect).target?.closest?.('.rp-underlay')).length);
    expect(running).toBe(0);
  });
});

test('a failed connection read is shown on both tabs with a retry', async ({page}) => {
  const backend = await mockBackend(page);
  let fail = true;
  backend.handlers['GET connections'] = async request => {
    if (fail) throw new ApiError(503, 'unavailable', 'Connection table unavailable');
    return backend.api.connections(query(request));
  };
  await page.goto('/#/connections');
  await expect(page.getByRole('tab', {name: 'Traffic', exact: true})).toHaveAttribute('aria-selected', 'true');
  const alert = page.getByRole('alert').filter({hasText: 'Connection table unavailable'});
  await expect(alert).toBeVisible();
  await page.getByRole('tab', {name: 'List', exact: true}).click();
  await expect(alert).toBeVisible();
  fail = false;
  await alert.getByRole('button', {name: 'Retry'}).click();
  await expect(alert).toHaveCount(0);
});

test('a filtered list leaves the Traffic tab reporting its own failed read', async ({page}) => {
  const backend = await mockBackend(page);
  backend.handlers['GET connections'] = async request => {
    if (new URL(request.url()).searchParams.get('type') === 'all') throw new ApiError(503, 'unavailable', 'Connection table unavailable');
    return backend.api.connections(query(request));
  };
  await page.goto('/#/connections?tab=traffic&network=tcp');
  await expect(page.getByRole('alert').filter({hasText: 'Connection table unavailable'})).toBeVisible();
});

test('Back leaves the details instead of stepping through the rows selected', async ({page}) => {
  await page.goto('/#/connections?tab=list');
  const selected = page.locator('.rp-table [aria-selected="true"]');
  await page.locator('.rp-table [data-key="c-0002"]').click();
  await page.keyboard.press('ArrowDown');
  await expect(selected).toHaveAttribute('data-key', 'c-0003');
  await page.goBack();
  await expect(page.locator('.rp-panel')).toHaveCount(0);
  await expect(page).toHaveURL(/#\/connections\?tab=list$/);
});

test('only public destination addresses open the IP site picker without background requests', async ({page}) => {
  const {api, handlers} = await mockBackend(page);
  const list = await api.connections({detail: 'full', limit: 1000});
  const row = list.tcp[0];
  const external: string[] = [];
  page.on('request', request => {
    if (['ipinfo.io', 'ipapi.is', 'ip-api.com', 'bgp.he.net'].includes(new URL(request.url()).hostname)) external.push(request.url());
  });
  for (const [dst, address, ip] of [
    ['192.0.2.1:443', '192.0.2.1:443', '192.0.2.1'],
    ['[2001:0DB8:0:0::1]:443', '[2001:0DB8:0:0::1]:443', '2001:db8::1'],
    ['10.0.0.1:443', '10.0.0.1:443', '10.0.0.1'],
    [undefined, null, null]
  ]) {
    handlers['GET connections'] = async () => ({...list, tcp: [{...row, dst: dst ?? undefined}], udp: [], truncated: false});
    await page.goto(`/#/connections?id=${row.id}`);
    await page.reload();
    const panel = page.locator('.rp-panel');
    await expect(panel).toBeVisible();
    const destination = panel.locator('.rp-kv > div').filter({has: page.locator('.k', {hasText: /^Target address$/})});
    // A connection without a destination has no row for it.
    if (dst) await expect(destination).toContainText(dst);
    else await expect(destination).toHaveCount(0);
    expect(external).toEqual([]);
    if (address && ip) {
      await destination.getByRole('button', {name: address, exact: true}).click();
      // Every address opens its menu; only a public one offers the lookup sites.
      const menu = page.getByRole('menu').filter({has: page.getByRole('menuitem', {name: 'Copy address'})});
      await expect(menu).toBeVisible();
      if (ip === '10.0.0.1') {
        await expect(menu.getByRole('menuitem', {name: 'ipinfo.io', exact: true})).toHaveCount(0);
        await expect(menu).not.toContainText('Look up');
        await page.keyboard.press('Escape');
        continue;
      }
      for (const [name, href] of [
        ['ipinfo.io', `https://ipinfo.io/${ip}`],
        ['ipapi.is', `https://ipapi.is/?q=${ip}`],
        ['ip-api.com', `https://ip-api.com/#${ip}`],
        ['bgp.he.net', `https://bgp.he.net/ip/${ip}`]
      ]) {
        const link = menu.getByRole('menuitem', {name, exact: true});
        await expect(link).toHaveAttribute('href', href);
        await expect(link).toHaveAttribute('target', '_blank');
        await expect(link).toHaveAttribute('rel', /noreferrer/);
      }
      await page.keyboard.press('Escape');
      await expect(menu).toHaveCount(0);
      await expect(destination.getByRole('button', {name: address, exact: true})).toBeFocused();
    } else await expect(destination.getByRole('button')).toHaveCount(0);
  }
  expect(external).toEqual([]);
});

test.describe('upload columns and owner', () => {
  test.use({storage: {'doona-connections-view': JSON.stringify({sort: null, group: 'none'})}});

  test('the upload columns are picked from the column menu, and the detail names a local owner', async ({page}) => {
    const {api} = await mockBackend(page);
    const list = await api.connections({detail: 'full', limit: 1000});
    const owned = list.tcp.find(row => row.owner_uid === 0)!;
    await page.goto('/#/connections?tab=list');
    const grid = page.getByRole('grid', {name: 'Connections'});
    await expect(grid.locator('[role=columnheader] .rp-th', {hasText: /^Upload$/})).toHaveCount(0);
    await page.getByRole('button', {name: 'Columns', exact: true}).click();
    await page.getByRole('menuitemcheckbox', {name: 'Upload', exact: true}).click();
    await page.getByRole('menuitemcheckbox', {name: 'Upload rate', exact: true}).click();
    await expect(page.getByRole('menuitemcheckbox', {name: 'Upload rate', exact: true})).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');
    // At this width the rates give way first, as the download rate does.
    await expect(grid.locator('[role=columnheader] .rp-th', {hasText: /^Upload$/})).toBeVisible();
    await page.goto(`/#/connections?tab=list&id=${owned.id}`);
    const panel = page.locator('.rp-panel:visible');
    await expect(panel.locator('dt', {hasText: /^Owner UID$/})).toBeVisible();
    await expect(panel.locator('dt', {hasText: /^Owner UID$/}).locator('+ dd')).toHaveText('0');
    await page.goto('/#/connections?tab=list&id=1');
    await expect(panel.getByRole('heading', {name: 'api.telegram.org'})).toBeVisible();
    await expect(panel.locator('dt', {hasText: /^Owner UID$/})).toHaveCount(0);
  });
});

test.describe(() => {
  test.use({viewport: {width: 1920, height: 900}, storage: {'doona-connections-view': JSON.stringify({hidden: [], sort: null, group: 'none'})}});
  test('rows keep one height with every optional column on', async ({page}) => {
    await page.goto('/#/connections?tab=list');
    const grid = page.getByRole('grid', {name: 'Connections'});
    await expect(grid.locator('[role=columnheader] .rp-th', {hasText: /^Upload$/})).toBeVisible();
    const rows = grid.locator('[role="row"][data-key]');
    await expect(rows.nth(3)).toBeVisible();
    const heights = await rows.evaluateAll(list => list.map(row => Math.round(row.getBoundingClientRect().height)));
    expect(new Set(heights).size).toBe(1);
  });
});
