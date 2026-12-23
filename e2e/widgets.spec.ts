import {test, expect, mockBackend, moreAction, settle, settleFrames, box} from './fixtures';
import {ApiError} from '../src/api/error';
import {defaults, defaultWidget, type Layout, type WidgetId} from '../src/shell/widgets/layout';
import type {Locator, Page} from '@playwright/test';
import {chooseOption, expectStableGallery, pickWidget} from './widget-helpers';

test.use({widgets: true});
// A fresh panel starts collapsed; these tests read its widgets, so each starts from the default layout opened.
const open = (): Layout => ({...defaults(), collapsed: false});
// A test's layout replaces the opened default on the tab's first load; a reload keeps what the page wrote since.
const save = (page: Page, layout: Layout) =>
  page.addInitScript(value => {
    if (sessionStorage.getItem('e2e-widgets')) return;
    sessionStorage.setItem('e2e-widgets', '1');
    localStorage.setItem('doona-widgets', JSON.stringify(value));
  }, layout);
test.beforeEach(({page}) =>
  page.addInitScript(value => {
    if (!localStorage.getItem('doona-widgets')) localStorage.setItem('doona-widgets', JSON.stringify(value));
  }, open())
);
// Wide enough for a segmented control's options to show in a row rather than in its overflow menu.
const wide = {width: 480, height: 640};
const floating = (page: Page) => page.locator('.rp-floating-frame .rp-floating-panel');
const editor = (page: Page) => page.getByRole('dialog', {name: 'Edit widgets', exact: true});
const openEditor = async (page: Page) => {
  await moreAction(page.locator('.rp-widget-header'), 'Edit widgets', 'Panel options');
  await expect(editor(page).locator('.rp-widget-preview .rp-sortable-row').first()).toBeVisible();
};
const expectSelectionClearance = async (page: Page) => {
  const selected = page.locator('.rp-widget-preview .rp-sortable-row[data-selected]');
  // Centred, so a scroll the library's controls left at the dialog's end does not put the row's frame on its edge.
  await selected.evaluate(el => el.scrollIntoView({block: 'center'}));
  const geometry = await selected.evaluate(el => {
    const row = el.getBoundingClientRect();
    const frame = getComputedStyle(el, '::before');
    const scale = Number(getComputedStyle(el.closest('.rp-widget-preview')!).zoom);
    const gap = (-Number.parseFloat(frame.top) - Number.parseFloat(frame.borderTopWidth)) * scale;
    const content = el.querySelector('.rp-widget')!.getBoundingClientRect();
    const edge = {left: row.left - gap, top: row.top - gap, right: row.right + gap, bottom: row.bottom + gap};
    const tools = el.querySelector('.rp-dashboard-tools')!.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(el.querySelector('.rp-widget-label')!);
    const boxes = [...range.getClientRects(), ...[...el.querySelectorAll('figure, .rp-kv')].map(node => node.getBoundingClientRect())];
    const overlap = boxes.some(box => tools.left < box.right && tools.right > box.left && tools.top < box.bottom && tools.bottom > box.top);
    const clipped = [];
    for (let ancestor = el.parentElement; ancestor; ancestor = ancestor.parentElement) {
      if (getComputedStyle(ancestor).overflow === 'visible') continue;
      const box = ancestor.getBoundingClientRect();
      if (edge.left < box.left || edge.right > box.right || edge.top < box.top || edge.bottom > box.bottom) clipped.push(ancestor.className);
    }
    return {gaps: [content.left - edge.left, content.top - edge.top, edge.right - content.right, edge.bottom - content.bottom], overlap, clipped};
  });
  for (const gap of geometry.gaps) expect(gap).toBeGreaterThanOrEqual(8);
  expect(geometry.overlap).toBe(false);
  expect(geometry.clipped).toEqual([]);
};
// A collapsed header's rates: upload on the first line, download on the line under it.
const expectUploadFirst = async (speed: Locator) => {
  const lines = await speed.locator(':scope > span').evaluateAll(spans => spans.map(span => [span.textContent, span.getBoundingClientRect().top] as const));
  expect(lines.map(([text]) => text?.split(' ')[0])).toEqual(['Upload', 'Download']);
  expect(lines[0][1]).toBeLessThan(lines[1][1]);
};
// The preview keeps each widget's title, which names its row and leaves its tools a line, where the panel hides it by
// default: the height the title and its gap take in a preview row, as drawn.
const titleBlock = (section: Locator) =>
  section.evaluate(el => {
    const label = el.querySelector(':scope > .rp-widget-label');
    const zoom = Number(getComputedStyle(el.closest('.rp-widget-preview')!).zoom);
    return label ? label.getBoundingClientRect().height + Number.parseFloat(getComputedStyle(el).rowGap) * zoom : 0;
  });
// The mock's live rates swell with the clock, and a Legend wraps its two rates to a second line by how wide their text is,
// so a panel can be a line shorter or taller than its preview, which draws the same rates from one fixed moment. A fixed
// clock gives both the same text; timers keep running.
const freezeRates = (page: Page) => page.clock.setFixedTime(new Date('2026-01-01T12:00:00Z'));
const expectPanelPreview = async (page: Page) => {
  const preview = page.locator('.rp-widget-preview');
  const live = await box(floating(page));
  const scale = await preview.evaluate(el => Number(getComputedStyle(el).zoom));
  const room = await page.locator('.rp-widget-preview-space').evaluate(el => {
    const style = getComputedStyle(el);
    return el.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
  });
  expect((await box(preview)).width).toBeCloseTo(Math.min(room, live.width), 0);
  expect((await box(preview)).width / scale).toBeCloseTo(live.width, 0);
  const sections = floating(page).locator('.rp-widget[aria-label]');
  // A chart measures its box a frame after the layout changes, so the heights settle by polling.
  const mismatch = async () => {
    let worst = 0;
    for (let i = 0; i < (await sections.count()); i++) {
      const actual = await box(sections.nth(i));
      const section = preview.locator('.rp-widget[aria-label]').nth(i);
      const copy = await box(section);
      const title = (await sections.nth(i).locator('.rp-widget-label').count()) ? 0 : await titleBlock(section);
      worst = Math.max(worst, Math.abs((copy.height - title) / scale - actual.height));
    }
    return worst;
  };
  await expect.poll(mismatch).toBeLessThanOrEqual(2);
};
for (const width of [393, 1440])
  test(`the panel's gallery waits for its samples and then holds every Add button still at ${width}`, async ({page}) => {
    await freezeRates(page);
    await page.setViewportSize({width, height: width === 393 ? 852 : 900});
    await page.goto(width === 393 ? '/#/overview' : '/#/settings');
    // A phone has the panel as a sheet; the editor opens from its menu as it does from the floating panel's.
    const header = width === 393 ? page.locator('.rp-drawer .rp-widget-header, .rp-drawer .rp-dialog > .rp-row') : page.locator('.rp-widget-header');
    if (width === 393) await page.getByRole('button', {name: 'Show widgets', exact: true}).click();
    await expectStableGallery(page, editor(page), () => moreAction(header.first(), 'Edit widgets', 'Panel options'));
  });
test('edits a draft, cancels changes, saves sizes and order, and restores defaults', async ({page}) => {
  await freezeRates(page);
  await page.goto('/#/settings');
  await expect(floating(page).locator('[data-widget-id="subscriptions"]')).toHaveCount(0);
  await openEditor(page);
  await expect(editor(page).locator('.rp-widget-gallery-tile[data-module="subscriptions"]').getByRole('heading', {name: 'Subscriptions'})).toBeVisible();
  await expectPanelPreview(page);
  await pickWidget(page);
  await chooseOption(editor(page).locator('.rp-widget-inspector'), 'Key-value list');
  await editor(page).getByRole('button', {name: 'Cancel', exact: true}).click();
  await page.getByRole('alertdialog').getByRole('button', {name: 'Discard changes', exact: true}).click();
  await expect(floating(page).locator('figure').first()).toBeVisible();
  await openEditor(page);
  await pickWidget(page);
  await editor(page).locator('.rp-widget-inspector').getByRole('radio', {name: 'Large', exact: true}).click();
  await editor(page).locator('.rp-widget-inspector').getByRole('button', {name: 'Move down', exact: true}).click();
  await editor(page).locator('.rp-widget-gallery').getByRole('button', {name: 'Add Recent notices', exact: true}).focus();
  await page.keyboard.press('Enter');
  // A small panel widget shows its value alone, so the gallery adds a small one as a key-value list and offers no view.
  const speed = editor(page).locator('.rp-widget-gallery-tile[data-module="speed"]');
  const view = speed.getByRole('radiogroup', {name: 'Speed Display', exact: true, includeHidden: true});
  await expect(view).toHaveCount(1);
  await chooseOption(speed, 'Small');
  await expect(view).toHaveCount(0);
  await speed.getByRole('button', {name: 'Add Speed', exact: true}).click();
  await expect(speed.getByRole('status')).toHaveText('Added Speed, 2/3 placed');
  const added = editor(page).locator('.rp-widget-preview .rp-module-content').last();
  await expect(added).toHaveAttribute('data-size', 'small');
  await expect(added.locator('.rp-kv')).toBeVisible();
  await expect(added.locator('.rp-compact-chart')).toHaveCount(0);
  await editor(page).getByRole('button', {name: 'Save', exact: true}).click();
  await page.reload();
  await expect(page.locator('[data-widget-id="speed"]')).toHaveAttribute('data-size', 'large');
  await expect(page.locator('[data-widget-id="notices"]')).toBeVisible();
  await expect(page.locator('[data-widget-id]').first()).toHaveAttribute('data-widget-id', 'resources');
  await openEditor(page);
  await editor(page).getByRole('button', {name: 'Restore defaults'}).click();
  await editor(page).getByRole('button', {name: 'Save', exact: true}).click();
  await expect(page.locator('[data-widget-id="notices"]')).toHaveCount(0);
});

test.describe('medium-width widget editor', () => {
  test.use({viewport: {width: 1150, height: 900}, storage: {'doona-lang': 'zh-TW', 'doona-scheme': 'dark'}});
  test('keeps the library, preview and inspector readable beside a resized panel', async ({page}) => {
    await save(page, {
      ...open(),
      size: {width: 640, height: 640},
      items: [
        {id: 'speed', size: 'medium', form: 'sparkline'},
        {id: 'resources', size: 'medium', form: 'kv'},
        {id: 'divider', size: 'medium', form: 'kv'}
      ]
    });
    await freezeRates(page);
    await page.goto('/#/settings');
    await moreAction(page.locator('.rp-widget-header'), '編輯小工具', '面板選項');
    const dialog = page.getByRole('dialog', {name: '編輯小工具', exact: true});
    const library = dialog.locator('.rp-widget-gallery-tile[data-module="speed"]');
    await expect(library.locator('.rp-compact-chart')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await expectPanelPreview(page);
    await pickWidget(page);
    const liveWidth = (await box(floating(page))).width;
    const sectionHeight = (await box(floating(page).locator('.rp-widget').first())).height;
    const labels = dialog.locator('.rp-widget-gallery-item > h3, .rp-widget-inspector h3, .rp-widget-inspector .rp-module-option > .rp-label');
    for (const label of await labels.all()) {
      const geometry = await label.evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return {text: el.textContent, scroll: el.scrollWidth, client: el.clientWidth, lines: new Set([...range.getClientRects()].map(rect => rect.top)).size};
      });
      expect(geometry.scroll, geometry.text!).toBeLessThanOrEqual(geometry.client);
      expect(geometry.lines, geometry.text!).toBe(1);
    }
    expect((await box(library)).width).toBeGreaterThanOrEqual(300);
    expect((await box(dialog.locator('.rp-widget-canvas'))).width).toBeGreaterThanOrEqual(280);
    expect((await box(dialog.locator('.rp-widget-inspector'))).width).toBeGreaterThanOrEqual(240);
    const body = dialog.locator('.rp-dialog-body');
    expect(await body.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    const footer = await box(dialog.locator('.foot'));
    expect((await box(body)).y + (await box(body)).height).toBeLessThanOrEqual(footer.y);
    const frame = library.locator('.rp-widget-gallery-frame');
    expect((await box(frame)).height).toBeCloseTo((await box(frame.locator(':scope > *'))).height, 0);
    const canvas = dialog.locator('.rp-widget-canvas');
    const tracks = await dialog.locator('.rp-widget-editor-grid').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').map(Number.parseFloat));
    expect((await box(canvas)).width).toBeCloseTo(tracks[1], 0);
    const nestedScrollers = await body.evaluate(root =>
      [...root.querySelectorAll<HTMLElement>('*')]
        .filter(el => {
          let count = 0;
          for (let parent: HTMLElement | null = el; parent && root.contains(parent); parent = parent.parentElement) {
            if (/auto|scroll/.test(getComputedStyle(parent).overflowY) && parent.scrollHeight > parent.clientHeight + 1) count++;
          }
          return count > 1;
        })
        .map(el => el.className)
    );
    expect(nestedScrollers, 'At most one vertical scroll container in each column').toEqual([]);
    for (const control of await body.locator('button:not([inert] button), [role="radio"]:not([inert] *)').all()) {
      await control.scrollIntoViewIfNeeded();
      const bounds = await box(control);
      expect(bounds.y + bounds.height, (await control.textContent()) ?? '').toBeLessThanOrEqual(footer.y);
    }
    await expectSelectionClearance(page);
    await expect(dialog.locator('.rp-widget-canvas .rp-widget[aria-label="分隔線"] .rp-widget-label')).toHaveCount(0);
    await page.setViewportSize({width: 390, height: 844});
    const preview = dialog.locator('.rp-widget-preview');
    const space = dialog.locator('.rp-widget-preview-space');
    const room = await space.evaluate(el => {
      const style = getComputedStyle(el);
      return el.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
    });
    await expect.poll(async () => (await box(preview)).width).toBeCloseTo(room, 0);
    const scale = await preview.evaluate(el => Number(getComputedStyle(el).zoom));
    expect(scale).toBeLessThan(1);
    expect(await preview.evaluate(el => (el as HTMLElement).offsetWidth)).toBeCloseTo(liveWidth, 0);
    const first = preview.locator('.rp-widget').first();
    expect(Math.abs(((await box(first)).height - (await titleBlock(first))) / scale - sectionHeight)).toBeLessThanOrEqual(2);
    expect(await body.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await expectSelectionClearance(page);
  });
});
test('group quick switch shares network scope, keeps release and enforces capabilities', async ({page}) => {
  await save(page, {...open(), items: [{id: 'group', form: 'text', size: 'medium', group: 'auto'}], size: wide});
  const backend = await mockBackend(page);
  await page.goto('/#/policies');
  const widget = page.locator('[data-widget-id="group"]');
  const card = page.getByRole('region', {name: 'auto', exact: true});
  await widget.getByRole('radio', {name: 'TCP', exact: true}).click();
  await card.getByRole('button', {name: /^Current/}).click();
  await expect(card.getByRole('radio', {name: 'TCP', exact: true})).toBeChecked();
  await widget.getByRole('button', {name: 'Selected member', exact: true}).click();
  await page.getByRole('menuitemradio', {name: 'us-01', exact: true}).click();
  await expect(widget.getByRole('button', {name: 'Back to automatic'})).toBeVisible();
  const write = backend.requests.find(request => request.method() === 'PUT' && request.url().includes('/selection'));
  expect(write?.postDataJSON()).toEqual({member_id: 'us-01', network: 'tcp'});
  await widget.getByRole('button', {name: 'Back to automatic'}).click();
  await expect(widget.getByRole('button', {name: 'Back to automatic'})).toHaveCount(0);
  backend.capabilities.resources.groups.selection = false;
  await page.reload();
  await expect(widget.getByRole('button', {name: 'Selected member', exact: true})).toBeDisabled();
});

test('validates group identity on the active backend without losing its stored ID', async ({page}) => {
  await save(page, {...open(), items: [{id: 'group', form: 'text', size: 'medium', group: 'absent'}]});
  const backend = await mockBackend(page);
  await page.goto('/#/settings');
  // A stored group the backend lacks falls back to its first manual group without asking for the missing one.
  await expect(page.locator('[data-widget-id="group"]').getByRole('button', {name: /^Selected member/})).toBeVisible();
  expect(backend.requests.some(request => request.url().includes('/groups/absent'))).toBe(false);
});

for (const height of [960, 320])
  test(`the floating mode row at panel height ${height} keeps Apply at the switch's height and the panel's insets even`, async ({page}) => {
    await save(page, {...open(), size: {width: 480, height}});
    await mockBackend(page);
    await page.goto('/#/settings');
    const widget = floating(page).locator('[data-widget-id="exit"]');
    await widget.getByRole('radio', {name: 'Global', exact: true}).click();
    await settle(page);
    const seg = await box(widget.locator('.rp-seg'));
    // Global mode adds the target's row with an Apply of its own; the mode row's is the first.
    const apply = await box(widget.getByRole('button', {name: 'Apply', exact: true}).first());
    expect(Math.abs(apply.height - seg.height)).toBeLessThanOrEqual(0.5);
    // Apply stays on the switch's line and shares its centre.
    expect(Math.abs(apply.y + apply.height / 2 - (seg.y + seg.height / 2))).toBeLessThanOrEqual(0.5);
    // The selected last segment keeps the control's own inset on its top, bottom and end.
    const insets = await widget.locator('.rp-seg').evaluate(el => {
      const track = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const frame = el.querySelector('[data-selected]')!.getBoundingClientRect();
      return {
        padding: [style.paddingTop, style.paddingBottom, style.paddingRight].map(Number.parseFloat),
        actual: [frame.top - track.top, track.bottom - frame.bottom, track.right - frame.right]
      };
    });
    for (const [i, gap] of insets.actual.entries()) expect(Math.abs(gap - insets.padding[i]), `${insets.actual}`).toBeLessThanOrEqual(0.5);
    // Scrolled to its end, the list's last row ends as far from the panel's border as the header starts from it.
    await floating(page)
      .locator('.rp-widget-body')
      .evaluate(el => el.scrollTo(0, el.scrollHeight));
    const edges = await floating(page).evaluate(panel => {
      const border = Number.parseFloat(getComputedStyle(panel).borderTopWidth);
      const outer = panel.getBoundingClientRect();
      const head = panel.querySelector('.rp-widget-header')!.getBoundingClientRect();
      const last = [...panel.querySelectorAll('.rp-widget-cell')].at(-1)!.getBoundingClientRect();
      return {top: head.top - outer.top - border, bottom: outer.bottom - border - last.bottom};
    });
    expect(Math.abs(edges.top - edges.bottom), `${edges.top} ${edges.bottom}`).toBeLessThanOrEqual(0.5);
  });

for (const [name, size, folded] of [
  ['default', undefined, true],
  ['widened', {width: 600, height: 640}, false]
] as const)
  test(`at its ${name} width the floating outbound widget ${folded ? 'folds the choice into its menu' : 'shows the choice whole'} beside Apply`, async ({
    page
  }) => {
    await save(page, {...open(), ...(size && {size})});
    await page.goto('/#/settings');
    const widget = floating(page).locator('[data-widget-id="exit"]');
    const content = await box(widget.locator('.rp-widget'));
    const seg = await box(widget.locator('.rp-segfit'));
    const button = widget.getByRole('button', {name: 'Apply', exact: true});
    const apply = await box(button);
    // The mode's row is a label, the choice and Apply on one line, whatever the panel's width; Apply is as tall as the choice's track.
    if (folded) await expect(widget.locator('.rp-segfit')).toHaveAttribute('data-collapsed', 'true');
    else await expect(widget.locator('.rp-segfit')).not.toHaveAttribute('data-collapsed');
    expect(Math.abs(apply.height - (await box(widget.locator('.rp-seg'))).height)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(apply.y + apply.height / 2 - (seg.y + seg.height / 2))).toBeLessThanOrEqual(0.5);
    expect(Math.abs(apply.x + apply.width - (content.x + content.width))).toBeLessThanOrEqual(0.5);
    expect(apply.x).toBeGreaterThanOrEqual(seg.x + seg.width);
    const natural = await button.evaluate(el => {
      const target = el.closest('.rp-tipwrap') ?? el;
      (target as HTMLElement).style.flex = 'none';
      const width = el.getBoundingClientRect().width;
      (target as HTMLElement).style.flex = '';
      return width;
    });
    expect(Math.abs(apply.width - natural)).toBeLessThanOrEqual(1);
  });

test('panel widget titles stay hidden until the menu shows them and still name each widget', async ({page}) => {
  await page.goto('/#/settings');
  await expect(floating(page).getByRole('region', {name: 'Outbound', exact: true})).toBeVisible();
  await expect(floating(page).locator('.rp-widget-label')).toHaveCount(0);
  await floating(page).getByRole('button', {name: 'Panel options', exact: true}).click();
  const titles = page.getByRole('menuitemcheckbox', {name: 'Show widget titles', exact: true});
  await expect(titles).toHaveAttribute('aria-checked', 'false');
  await titles.click();
  await expect(titles).toHaveAttribute('aria-checked', 'true');
  await expect(floating(page).locator('.rp-widget-label')).toHaveText(['Speed', 'Resources', 'Outbound']);
});

test.describe('phone sheet insets', () => {
  test.use({viewport: {width: 390, height: 844}, hasTouch: true});
  test("the sheet's list ends as far from the bottom edge as its header starts from the top", async ({page}) => {
    await mockBackend(page);
    await page.goto('/#/overview');
    await page.getByRole('button', {name: 'Show widgets', exact: true}).click();
    const sheet = page.locator('.rp-drawer');
    await expect(sheet.locator('.rp-widget-cell').first()).toBeVisible();
    await sheet.locator('.rp-widget-body').evaluate(el => el.scrollTo(0, el.scrollHeight));
    const edges = await sheet.evaluate(el => {
      const outer = el.getBoundingClientRect();
      const head = el.querySelector('.rp-dialog > .rp-row')!.getBoundingClientRect();
      const last = [...el.querySelectorAll('.rp-widget-cell')].at(-1)!.getBoundingClientRect();
      return {top: head.top - outer.top, bottom: outer.bottom - last.bottom};
    });
    expect(Math.abs(edges.top - edges.bottom), `${edges.top} ${edges.bottom}`).toBeLessThanOrEqual(1);
  });
});

test('the editor opens with nothing selected and its preview edge sets the panel width on save', async ({page}) => {
  await freezeRates(page);
  await save(page, {...open(), size: {width: 320, height: 640}});
  await page.goto('/#/settings');
  await openEditor(page);
  await expect(editor(page).locator('.rp-sortable-row[data-selected]')).toHaveCount(0);
  await expect(editor(page).locator('.rp-widget-inspector')).toContainText('Select a widget to edit its settings');
  const preview = editor(page).locator('.rp-widget-preview');
  const width = () => preview.evaluate(el => (el as HTMLElement).offsetWidth);
  const handle = editor(page).getByRole('button', {name: 'Resize panel width', exact: true});
  const drag = async (dx: number) => {
    const scale = await preview.evaluate(el => Number(getComputedStyle(el).zoom));
    const start = await box(handle);
    const at = {x: start.x + start.width / 2, y: start.y + start.height / 2};
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await page.mouse.move(at.x + dx * scale, at.y, {steps: 4});
    await page.mouse.up();
  };
  expect(await width()).toBe(320);
  await drag(40);
  // The pointer's distance is scaled by the preview's zoom, which WebKit rounds to a device pixel: one CSS pixel either way.
  await expect.poll(width).toBeGreaterThanOrEqual(359);
  expect(await width()).toBeLessThanOrEqual(361);
  // Cancel discards the width with the rest of the draft.
  await editor(page).getByRole('button', {name: 'Cancel', exact: true}).click();
  await page.getByRole('alertdialog').getByRole('button', {name: 'Discard changes', exact: true}).click();
  await expect(editor(page)).toHaveCount(0);
  expect((await box(floating(page))).width).toBe(320);
  await openEditor(page);
  expect(await width()).toBe(320);
  // The edge stops at the panel's own limits, and steps by keyboard.
  await drag(-200);
  await expect.poll(width).toBe(200);
  await handle.focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  await expect.poll(width).toBe(296);
  await editor(page).getByRole('button', {name: 'Save', exact: true}).click();
  await expect.poll(async () => (await box(floating(page))).width).toBe(296);
  await page.reload();
  await expect.poll(async () => (await box(floating(page))).width).toBe(296);
  await openEditor(page);
  expect(await width()).toBe(296);
  await expectPanelPreview(page);
});

// The preview's width grip: a visible pill centred on its inline end edge, whose drag changes the preview's width.
const expectWidthGrip = async (page: Page) => {
  const preview = editor(page).locator('.rp-widget-preview');
  const handle = editor(page).getByRole('button', {name: 'Resize panel width', exact: true});
  await expect(handle).toBeVisible();
  const grip = await handle.evaluate(el => {
    const pill = getComputedStyle(el, '::before');
    const scale = Number(getComputedStyle(el.closest('.rp-widget-preview')!).zoom);
    return {width: Number.parseFloat(pill.width) * scale, height: Number.parseFloat(pill.height) * scale, color: pill.backgroundColor};
  });
  expect(grip.width).toBeGreaterThanOrEqual(3);
  expect(grip.height).toBeGreaterThanOrEqual(20);
  expect(grip.color).not.toBe('rgba(0, 0, 0, 0)');
  const [edge, frame] = await Promise.all([box(handle), box(preview)]);
  expect(Math.abs(edge.x + edge.width / 2 - (frame.x + frame.width))).toBeLessThanOrEqual(1);
  return handle;
};
const dragBy = async (page: Page, handle: Locator, dx: number) => {
  const start = await box(handle);
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(start.x + start.width / 2 + dx, start.y + start.height / 2, {steps: 4});
  await page.mouse.up();
};
const storedWidth = (page: Page) => page.evaluate(() => (JSON.parse(localStorage.getItem('doona-widgets') ?? '{}') as Layout).size?.width);

for (const mode of ['floating', 'docked'] as const) {
  test(`the ${mode} panel's editor shows a width grip that resizes the preview, kept on save and dropped on cancel`, async ({page}) => {
    await save(page, {...open(), size: {width: 320, height: 640}, ...(mode === 'docked' && {docked: true})});
    await page.goto('/#/settings');
    if (mode === 'docked') await expect(page.locator('.rp-side-dock')).toBeVisible();
    await openEditor(page);
    const preview = editor(page).locator('.rp-widget-preview');
    const width = () => preview.evaluate(el => (el as HTMLElement).offsetWidth);
    const opened = await width();
    // A docked panel previews at the sidebar's width until its edge sets the width the panel floats at.
    if (mode === 'floating') expect(opened).toBe(320);
    let handle = await expectWidthGrip(page);
    const scale = await preview.evaluate(el => Number(getComputedStyle(el).zoom));
    await dragBy(page, handle, 40 * scale);
    // From a sidebar narrower than a floating panel, the edge starts at the floating panel's least width.
    if (mode === 'floating') {
      // The scaled drag lands within one CSS pixel of 360 in WebKit.
      await expect.poll(width).toBeGreaterThanOrEqual(359);
      expect(await width()).toBeLessThanOrEqual(361);
    } else await expect.poll(width).toBeGreaterThan(Math.max(200, opened));
    const target = await width();
    await editor(page).getByRole('button', {name: 'Cancel', exact: true}).click();
    await page.getByRole('alertdialog').getByRole('button', {name: 'Discard changes', exact: true}).click();
    await expect(editor(page)).toHaveCount(0);
    expect(await storedWidth(page)).toBe(320);
    await openEditor(page);
    expect(await width()).toBe(opened);
    handle = await expectWidthGrip(page);
    await dragBy(page, handle, 40 * scale);
    await expect.poll(width).toBe(target);
    await editor(page).getByRole('button', {name: 'Save', exact: true}).click();
    await expect(editor(page)).toHaveCount(0);
    expect(await storedWidth(page)).toBe(target);
    if (mode === 'floating') await expect.poll(async () => (await box(floating(page))).width).toBe(target);
  });
}

test("the editor's drag handles stay inside their own rows", async ({page}) => {
  await page.goto('/#/settings');
  await openEditor(page);
  const rows = await editor(page)
    .locator('.rp-widget-preview .rp-sortable-row')
    .evaluateAll(elements =>
      elements.map(el => {
        const row = el.getBoundingClientRect();
        const button = el.querySelector('.rp-dashboard-tools [slot="drag"]')!.getBoundingClientRect();
        const glyph = el.querySelector('.rp-dashboard-tools [slot="drag"] svg')!.getBoundingClientRect();
        const tools = getComputedStyle(el.querySelector('.rp-dashboard-tools')!);
        return {
          top: row.top,
          bottom: row.bottom,
          button: [button.top, button.bottom],
          glyph: [glyph.top, glyph.bottom],
          chip: [tools.borderTopWidth, tools.boxShadow]
        };
      })
    );
  expect(rows.length).toBeGreaterThan(1);
  // The dashboard's tool chip is the page's own: an editor row's handle draws no border or shadow over the rows.
  for (const row of rows) expect(row.chip).toEqual(['0px', 'none']);
  // The drawn handle sits in its row's box, which reaches half way into the gap to each neighbour, and its hit area
  // reaches into neither neighbour.
  const gap = rows[1].top - rows[0].bottom;
  for (const [i, row] of rows.entries()) {
    expect(row.glyph[0], `row ${i}`).toBeGreaterThanOrEqual(row.top - gap / 2 - 0.5);
    expect(row.glyph[1], `row ${i}`).toBeLessThanOrEqual(row.bottom + gap / 2 + 0.5);
    if (i) expect(row.button[0], `row ${i}`).toBeGreaterThanOrEqual(rows[i - 1].bottom - 0.5);
    if (i < rows.length - 1) expect(row.button[1], `row ${i}`).toBeLessThanOrEqual(rows[i + 1].top + 0.5);
  }
});

// At 1280px the Activity mode card holds its picker, so the panel's segmented control and the card's picker share one
// mode and one draft.
test.describe('mode writes beside a wide panel', () => {
  test('segmented outbound mode applies once and persists across reload', async ({page}) => {
    await save(page, {...open(), items: [{id: 'exit', form: 'text', size: 'medium'}], size: wide});
    const backend = await mockBackend(page);
    await page.goto('/#/activity');
    const widget = page.locator('[data-widget-id="exit"]');
    await widget.getByRole('radio', {name: 'Direct', exact: true}).click();
    await widget.getByRole('button', {name: 'Apply', exact: true}).click();
    await page.getByRole('alertdialog', {name: 'Apply Direct mode?'}).getByRole('button', {name: 'Apply', exact: true}).click();
    await expect(page.locator('.rp-toast.positive', {hasText: 'reloaded: Direct'})).toBeVisible();
    await expect(page.locator('main [data-instance="exit"]').getByRole('radio', {name: 'Direct', exact: true})).toBeChecked();
    expect(backend.requests.filter(r => r.method() === 'PUT' && r.url().includes('/config/sources/'))).toHaveLength(1);
    await page.reload();
    await expect(widget.getByRole('radio', {name: 'Direct', exact: true})).toBeChecked();
    await expect(widget.getByRole('button', {name: 'Apply', exact: true})).toBeDisabled();
  });

  test('a pending mode write blocks both hosts and a failed write keeps their shared draft', async ({page}) => {
    await save(page, {...open(), items: [{id: 'exit', form: 'text', size: 'medium'}], size: wide});
    const backend = await mockBackend(page);
    let release!: () => void;
    const held = new Promise<void>(resolve => {
      release = resolve;
    });
    backend.handlers['PUT config/sources/src-main'] = async () => {
      await held;
      throw new ApiError(503, 'unavailable', 'Mode storage unavailable');
    };
    await page.goto('/#/activity');
    const widget = page.locator('[data-widget-id="exit"]');
    const request = page.waitForRequest(r => r.method() === 'PUT' && r.url().includes('/config/sources/'));
    await widget.getByRole('radio', {name: 'Direct', exact: true}).click();
    await widget.getByRole('button', {name: 'Apply', exact: true}).click();
    await page.getByRole('alertdialog', {name: 'Apply Direct mode?'}).getByRole('button', {name: 'Apply', exact: true}).click();
    await request;
    await expect(widget.getByRole('radio', {name: 'Direct', exact: true})).toBeDisabled();
    await expect(page.locator('main [data-instance="exit"]').getByRole('radio', {name: 'Direct', exact: true})).toBeDisabled();
    await expect(page.locator('[data-instance="exit"]').getByRole('button', {name: 'Apply', exact: true})).toBeDisabled();
    release();
    await expect(page.locator('.rp-toast.negative', {hasText: 'Mode storage unavailable'})).toBeVisible();
    await expect(widget.getByRole('radio', {name: 'Direct', exact: true})).toBeEnabled();
    await expect(page.locator('main [data-instance="exit"]').getByRole('radio', {name: 'Direct', exact: true})).toBeChecked();
    expect(backend.requests.filter(r => r.method() === 'PUT' && r.url().includes('/config/sources/'))).toHaveLength(1);
    expect((await backend.api.config()).sources.find(source => source.kind === 'main')!.content).not.toContain('-> direct # doona: outbound mode');
  });
});

test('hidden widgets leave their editor unloaded', async ({page}) => {
  await save(page, {...open(), visible: false});
  const chunks: string[] = [];
  await page.route(/\/assets\/(Editors)-[^/]+\.js$/, async route => {
    chunks.push(route.request().url());
    await route.continue();
  });
  await page.goto('/#/settings');
  await expect(page.getByRole('heading', {name: 'Settings', exact: true, level: 1})).toBeVisible();
  await expect(page.getByRole('button', {name: 'Show widgets', exact: true})).toBeVisible();
  expect(chunks).toEqual([]);
});

for (const [lang, resize] of [
  ['en', 'Resize widgets panel'],
  ['zh-TW', '調整小工具面板大小']
]) {
  test.describe(`at the least width in ${lang}`, () => {
    test.use({storage: {'doona-lang': lang}});
    test('the panel resizes down to 200, its mode row fits and Apply stays inside it', async ({page}) => {
      await page.goto('/#/settings');
      expect((await box(floating(page))).width).toBe(280);
      await floating(page).getByRole('button', {name: resize, exact: true}).focus();
      // The chart measures its box after the resize, so the panel settles a frame later.
      const fit = () =>
        floating(page).evaluate(panel => {
          const items = [...panel.querySelectorAll<HTMLElement>('[data-widget-id="exit"] .rp-seg .rp-btn')];
          const tops = new Set(items.map(item => Math.round(item.getBoundingClientRect().top)));
          // The resize hit areas reach past the panel's corners by design, and a folded choice keeps its hidden segments and
          // its form select off the screen; nothing else may leave it.
          const frame = panel.getBoundingClientRect();
          const outside = [...panel.querySelectorAll<HTMLElement>('*')].filter(element => {
            const rect = element.getBoundingClientRect();
            const hidden = getComputedStyle(element).visibility === 'hidden' || element.closest('[aria-hidden="true"]');
            return !element.closest('.rp-panel-resize') && !hidden && rect.width > 0 && (rect.right > frame.right + 0.5 || rect.left < frame.left - 0.5);
          });
          // Narrower content is taller, so the panel grows with it: Apply ends inside the panel.
          const apply = [...panel.querySelectorAll<HTMLElement>('[data-widget-id="exit"] .rp-btn')].find(button => !button.closest('.rp-seg'))!;
          const reach = apply.getBoundingClientRect();
          return {
            items: items.length,
            lines: tops.size,
            applyInside: reach.top >= frame.top && reach.bottom <= frame.bottom + 0.5,
            clipped: items.some(item => item.scrollWidth > item.clientWidth),
            overflow: outside.length > 0
          };
        });
      for (const [presses, width] of [
        [2, 248],
        [4, 200]
      ]) {
        for (let i = 0; i < presses; i++) await page.keyboard.press('ArrowRight');
        await expect.poll(async () => (await box(floating(page))).width).toBe(width);
        await expect.poll(fit).toEqual({items: 3, lines: 1, applyInside: true, clipped: false, overflow: false});
      }
    });
  });
}
test('the anchored panel resizes by keyboard within its limits and keeps the size after a reload', async ({page}) => {
  await freezeRates(page);
  await page.goto('/#/settings');
  const before = await box(floating(page));
  await floating(page).getByRole('button', {name: 'Resize widgets panel', exact: true}).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => (await box(floating(page))).width).toBe(before.width + 48);
  await page.reload();
  await expect.poll(async () => (await box(floating(page))).width).toBe(before.width + 48);
  await openEditor(page);
  await expectPanelPreview(page);
  await editor(page).getByRole('button', {name: 'Cancel', exact: true}).click();
  // The header moves the panel: dragged where its own controls are not, and by arrow keys on its move handle.
  const start = await box(floating(page));
  const name = await box(floating(page).locator('.rp-widget-backend'));
  const actions = await box(floating(page).locator('.rp-widget-actions'));
  const grip = {x: (name.x + name.width + actions.x) / 2, y: actions.y + actions.height / 2};
  await page.mouse.move(grip.x, grip.y);
  await page.mouse.down();
  await page.mouse.move(grip.x - 60, grip.y - 40, {steps: 4});
  await page.mouse.up();
  await expect.poll(async () => (await box(floating(page))).x).toBe(start.x - 60);
  expect((await box(floating(page))).y).toBe(start.y - 40);
  await floating(page).getByRole('button', {name: 'Move panel', exact: true}).focus();
  await page.keyboard.press('ArrowRight');
  await expect(floating(page).getByRole('status')).toHaveText('Panel moved');
  await page.reload();
  await expect.poll(async () => (await box(floating(page))).x).toBe(start.x - 44);
  // Collapsing leaves the header alone, one control high on one row, without the resized body; expanding restores
  // the stored size.
  await floating(page).getByRole('button', {name: 'Resize widgets panel', exact: true}).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp');
  const sized = await box(floating(page));
  // Every header item keeps its place in the panel, and the collapsed panel is the header with one inset all round.
  const items = () =>
    floating(page).evaluate(panel => {
      const origin = panel.getBoundingClientRect();
      return [...panel.querySelectorAll('.rp-widget-header > .rp-widget-backend, .rp-widget-actions > *')]
        .map(item => item.getBoundingClientRect())
        .filter(box => box.width > 0)
        .map(box => [box.left - origin.left, box.top - origin.top, box.width, box.height].map(Math.round));
    });
  const expanded = await items();
  await floating(page).getByRole('button', {name: 'Collapse widgets', exact: true}).click();
  await expect(floating(page).locator('.rp-widget-speed')).toBeVisible();
  await expectUploadFirst(floating(page).locator('.rp-widget-speed'));
  expect(await items()).toEqual(expanded);
  const header = await box(floating(page).locator('.rp-widget-header'));
  const panel = await box(floating(page));
  expect(header.height).toBe(32);
  const insets = [header.x - panel.x, header.y - panel.y, panel.x + panel.width - header.x - header.width, panel.y + panel.height - header.y - header.height];
  for (const inset of insets) expect(Math.abs(inset - insets[0]), `${insets}`).toBeLessThanOrEqual(0.5);
  for (const part of ['.rp-widget-backend', '.rp-widget-speed', '.rp-widget-actions']) {
    const rect = await box(floating(page).locator(part));
    expect(Math.abs(rect.y + rect.height / 2 - (header.y + header.height / 2))).toBeLessThanOrEqual(1);
    expect(rect.x + rect.width, part).toBeLessThanOrEqual(header.x + header.width + 0.5);
  }
  await expect(floating(page).getByRole('button', {name: 'Resize widgets panel', exact: true})).toHaveCount(0);
  await floating(page).getByRole('button', {name: 'Expand widgets', exact: true}).click();
  await expect.poll(async () => (await box(floating(page))).height).toBe(sized.height);
  // Dragging the header opens a dock slot in the sidebar's lower half; only the slot is a drop target. Dropped there,
  // the panel docks as the sidebar's last section, at its foot with the engine and its version as its foot; it stays
  // docked after a reload and floats again from its menu.
  const head = await box(floating(page).locator('.rp-widget-header'));
  const side = page.locator('nav.rp-side');
  const sideBox = await box(side);
  const slot = side.locator('.rp-dock-slot');
  await expect(slot).toBeHidden();
  // The header's free stretch between the backend light and its buttons.
  await page.mouse.move(head.x + head.width / 4, head.y + head.height / 2);
  await page.mouse.down();
  await page.mouse.move(head.x - 40, head.y, {steps: 2});
  await expect(slot).toHaveText('Drop here to dock');
  await expect.poll(async () => (await slot.boundingBox())?.y ?? 0).toBeGreaterThanOrEqual(sideBox.y + sideBox.height * 0.45);
  const target = await box(slot);
  await page.mouse.move(target.x + target.width / 2, target.y + target.height / 2, {steps: 6});
  await expect(slot).toHaveAttribute('data-dock-target', '');
  expect(await side.evaluate(nav => getComputedStyle(nav).outlineStyle)).toBe('none');
  await page.mouse.up();
  const dock = side.locator('.rp-side-dock');
  await expect(side.getByRole('status').last()).toHaveText('Widgets docked in the sidebar');
  await page.reload();
  await expect(dock.locator('.rp-widget-cell').first()).toBeVisible();
  await expect(floating(page)).toHaveCount(0);
  await expect(dock.locator('.rp-version-text')).not.toBeEmpty();
  const foot = await side.evaluate(nav => nav.getBoundingClientRect().bottom - Number.parseFloat(getComputedStyle(nav).paddingBottom));
  const docked = await box(dock);
  expect(Math.abs(docked.y + docked.height - foot)).toBeLessThanOrEqual(1);
  expect(docked.height).toBeLessThanOrEqual(sideBox.height * 0.45);
  const dockHeader = dock.locator('.rp-widget-header');
  const groupHeader = side.locator('.rp-disclosure-trigger').first();
  const groupBox = await box(groupHeader);
  expect(Math.abs((await box(dockHeader)).height - groupBox.height)).toBeLessThanOrEqual(1);
  const groupStart = await groupHeader.evaluate(el => el.getBoundingClientRect().left + Number.parseFloat(getComputedStyle(el).paddingInlineStart));
  await expect(dockHeader.getByRole('heading')).toHaveCount(0);
  expect(Math.abs((await box(dock.locator('.rp-widget').first())).x - groupStart)).toBeLessThanOrEqual(1);
  await expect.poll(() => dock.locator('.rp-widget-body').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  // The section chevron is drawn at S2's small icon size, its stroke thickened to the UI chevron's weight, in the
  // section's secondary text colour; the header's icons share its size and colour, its chevron the same weight.
  const chevron = await box(groupHeader.locator('svg'));
  expect(chevron.width).toBe(16);
  const subtle = await groupHeader.evaluate(el => getComputedStyle(el).color);
  const paint = (icon: Locator) =>
    icon.evaluate(el => {
      const path = getComputedStyle(el.querySelector('path')!);
      return {color: getComputedStyle(el).color, fill: path.fill, stroke: path.stroke, width: path.strokeWidth};
    });
  expect(await paint(groupHeader.locator('svg'))).toEqual({color: subtle, fill: subtle, stroke: subtle, width: '0.7px'});
  for (const icon of await dockHeader.locator('svg').all()) {
    const bounds = await box(icon);
    expect(Math.abs(bounds.width - chevron.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(bounds.height - chevron.height)).toBeLessThanOrEqual(1);
    expect((await paint(icon)).color).toBe(subtle);
  }
  expect(await paint(dock.locator('.rp-widget-collapse > svg'))).toEqual({color: subtle, fill: subtle, stroke: subtle, width: '0.7px'});
  // The undock icon is a line drawing, its 1.5-unit lines thickened by the chevron's 0.7 to the chevron's weight.
  expect(await paint(dock.locator('.rp-widget-undock > svg'))).toEqual({color: subtle, fill: 'none', stroke: subtle, width: '2.2px'});
  const middles = await dockHeader.locator('svg').evaluateAll(icons => icons.map(icon => icon.getBoundingClientRect()).map(r => r.top + r.height / 2));
  expect(middles).toHaveLength(3);
  for (const middle of middles) expect(Math.abs(middle - middles[0])).toBeLessThanOrEqual(0.5);
  const centre = (el: Locator) => box(el).then(b => b.x + b.width / 2);
  expect(Math.abs((await centre(groupHeader.locator('svg'))) - (await centre(dock.locator('.rp-widget-collapse > svg'))))).toBeLessThanOrEqual(1);
  // The group boundary resizes by keyboard and pointer, keeping the height after a reload.
  const resize = dock.getByRole('button', {name: 'Resize widgets panel', exact: true});
  await expect(resize).toHaveCSS('cursor', 'ns-resize');
  await resize.focus();
  for (let i = 0; i < 2; i++) await page.keyboard.press('ArrowDown');
  await expect.poll(async () => Math.round((await box(dock)).height)).toBe(Math.round(docked.height) - 32);
  await page.reload();
  await expect.poll(async () => Math.round((await box(dock)).height)).toBe(Math.round(docked.height) - 32);
  const edge = await box(resize);
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2 + 24, {steps: 4});
  await page.mouse.up();
  await expect.poll(async () => Math.round((await box(dock)).height)).toBe(Math.round(docked.height) - 56);
  await page.reload();
  await expect.poll(async () => Math.round((await box(dock)).height)).toBe(Math.round(docked.height) - 56);
  // Collapsed, the live rates sit on the header's centre line, upload above download.
  await dock.getByRole('button', {name: 'Collapse widgets', exact: true}).click();
  await expect(dock.getByRole('heading', {name: 'Activity widgets', exact: true})).toHaveCount(0);
  const dockSpeed = dock.locator('.rp-widget-speed');
  await expect(dockSpeed).toContainText('Download');
  await expect(dockSpeed.locator('.rp-widget-speed-value')).toHaveCount(2);
  await expect(dockSpeed.locator('svg')).toHaveCount(2);
  await expectUploadFirst(dockSpeed);
  const collapsedHeader = await box(dockHeader);
  const speedBox = await box(dockSpeed);
  expect(Math.abs(speedBox.y + speedBox.height / 2 - (collapsedHeader.y + collapsedHeader.height / 2))).toBeLessThanOrEqual(1);
  expect(Math.abs(speedBox.x - groupStart)).toBeLessThanOrEqual(1);
  await dock.getByRole('button', {name: 'Expand widgets', exact: true}).click();
  const undock = dock.getByRole('button', {name: 'Undock', exact: true});
  await expect(undock).not.toHaveAttribute('aria-pressed');
  await dock.getByRole('button', {name: 'Panel options', exact: true}).click();
  await expect(page.getByRole('menuitem', {name: 'Undock', exact: true})).toHaveCount(0);
  await page.keyboard.press('Escape');
  await undock.click();
  await expect(floating(page).locator('.rp-widget-cell').first()).toBeVisible();
  await expect(dock).toHaveCount(0);
  // A collapsed panel moved to the top edge expands downwards, whole inside the viewport, its chevron pointing down.
  await floating(page).getByRole('button', {name: 'Collapse widgets', exact: true}).click();
  const bar = await box(floating(page).locator('.rp-widget-header'));
  const barGrip = {x: bar.x + bar.width / 2 - 40, y: bar.y + bar.height / 2};
  await page.mouse.move(barGrip.x, barGrip.y);
  await page.mouse.down();
  await page.mouse.move(barGrip.x, 0, {steps: 6});
  await page.mouse.up();
  const top = await box(floating(page));
  await floating(page).getByRole('button', {name: 'Expand widgets', exact: true}).click();
  await expect.poll(async () => (await box(floating(page))).height).toBeGreaterThan(top.height + 100);
  const grown = await box(floating(page));
  expect(grown.y).toBe(top.y);
  expect(grown.y + grown.height).toBeLessThanOrEqual(page.viewportSize()!.height);
  expect(await page.evaluate(() => String(getSelection()))).toBe('');
});

test('the panel starts unpinned and collapsed; expanded and pinned, it stays open and stays pinned', async ({page}) => {
  await page.goto('/#/settings');
  const pin = floating(page).getByRole('button', {name: 'Pin panel', exact: true});
  await expect(pin).toHaveAttribute('aria-pressed', 'false');
  await page.goto('/#/connections');
  await floating(page).getByRole('button', {name: 'Expand widgets', exact: true}).click();
  await pin.click();
  await expect(floating(page).getByRole('button', {name: 'Unpin panel', exact: true})).toHaveAttribute('aria-pressed', 'true');
  await settle(page);
  await page.reload();
  await expect(floating(page).getByRole('button', {name: 'Unpin panel', exact: true})).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/#/settings');
  await expect(floating(page).getByRole('button', {name: 'Collapse widgets', exact: true})).toBeVisible();
});

test('a pinned panel keeps its place and size; unpinned, it moves and resizes again', async ({page}) => {
  await save(page, {...open(), pinned: true});
  await page.goto('/#/settings');
  const panel = floating(page);
  const start = await box(panel);
  const drag = async (from: {x: number; y: number}, dx: number, dy: number) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + dx, from.y + dy, {steps: 4});
    await page.mouse.up();
  };
  const name = await box(panel.locator('.rp-widget-backend'));
  const actions = await box(panel.locator('.rp-widget-actions'));
  const grip = {x: (name.x + name.width + actions.x) / 2, y: actions.y + actions.height / 2};
  // Pinned, the panel has no move or resize handle to drag or focus, and the header and corner stay put.
  await expect(panel.locator('.rp-panel-move, .rp-panel-resize')).toHaveCount(0);
  await drag(grip, -60, -40);
  // Inside the panel's rounded corner, where it takes the press: a point on the very corner belongs to what lies behind.
  const inset = {x: start.x + 12, y: start.y + 12};
  expect(await page.evaluate(({x, y}) => !!document.elementFromPoint(x, y)?.closest('.rp-floating-panel'), inset)).toBe(true);
  await drag(inset, -40, -40);
  await panel.getByRole('button', {name: 'Unpin panel', exact: true}).focus();
  for (const key of ['ArrowLeft', 'ArrowUp']) await page.keyboard.press(key);
  await settleFrames(page);
  expect(await box(panel)).toEqual(start);
  // Unpinned, the same size and place come back with the handles.
  await panel.getByRole('button', {name: 'Unpin panel', exact: true}).click();
  await expect(panel.getByRole('button', {name: 'Move panel', exact: true})).toBeVisible();
  expect(await box(panel)).toEqual(start);
  await drag(grip, -60, -40);
  await expect.poll(async () => (await box(panel)).x).toBe(start.x - 60);
  expect((await box(panel)).y).toBe(start.y - 40);
  await panel.getByRole('button', {name: 'Move panel', exact: true}).focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await box(panel)).x).toBe(start.x - 44);
  const moved = await box(panel);
  const corner = await box(panel.getByRole('button', {name: 'Resize widgets panel', exact: true}));
  await drag({x: corner.x + corner.width / 2, y: corner.y + corner.height / 2}, -40, 0);
  await expect.poll(async () => (await box(panel)).width).toBe(moved.width + 40);
});

test('a panel resized to its least width and collapsed shows both rates whole beside its buttons', async ({page}) => {
  const backend = await mockBackend(page);
  backend.handlers['GET runtime'] = async () => {
    const runtime = await backend.api.runtime();
    return {...runtime, traffic: {...runtime.traffic, rates: {upload_bytes_per_second: '999000000', download_bytes_per_second: '999000000'}}};
  };
  await page.goto('/#/settings');
  const panel = floating(page);
  await panel.getByRole('button', {name: 'Resize widgets panel', exact: true}).focus();
  for (let i = 0; i < 6; i++) await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await box(panel)).width).toBe(200);
  await panel.getByRole('button', {name: 'Collapse widgets', exact: true}).click();
  const values = panel.locator('.rp-widget-speed-value');
  await expect(values).toHaveText(['999 MB/s', '999 MB/s']);
  const fit = await panel.evaluate(el => {
    const actions = el.querySelector('.rp-widget-actions')!.getBoundingClientRect();
    const frame = el.getBoundingClientRect();
    return [...el.querySelectorAll('.rp-widget-speed-value')].map(value => {
      const rect = value.getBoundingClientRect();
      return {whole: value.scrollWidth <= value.clientWidth, clear: rect.right <= actions.left, inside: actions.right <= frame.right};
    });
  });
  expect(fit).toEqual([
    {whole: true, clear: true, inside: true},
    {whole: true, clear: true, inside: true}
  ]);
  // Expanded again, the panel keeps the width the reader set.
  await panel.getByRole('button', {name: 'Expand widgets', exact: true}).click();
  await expect.poll(async () => (await box(panel)).width).toBe(200);
});

test('the default panel draws both rates in one chart without scrolling', async ({page}) => {
  await page.goto('/#/settings');
  const chart = floating(page).locator('.rp-compact-chart');
  await expect(chart.locator('svg .rp-area-curve')).toHaveCount(2);
  await expect(chart.locator('svg')).toHaveCount(1);
  const scrolls = await floating(page).evaluate(el =>
    [el, ...el.querySelectorAll('*')].some(node => /auto|scroll/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight + 1)
  );
  expect(scrolls).toBe(false);
});

test('a rates widget splits its own chart in its settings, and the panel menu no longer offers it', async ({page}) => {
  await save(page, {...open(), items: [defaultWidget('speed'), {...defaultWidget('speed'), instance: 'speed-2'}]});
  await page.goto('/#/settings');
  const charts = (id: string) => floating(page).locator(`[data-widget-id="${id}"] .rp-compact-chart svg`);
  await expect(charts('speed')).toHaveCount(1);
  await expect(charts('speed-2')).toHaveCount(1);
  await floating(page).getByRole('button', {name: 'Panel options', exact: true}).click();
  await expect(page.getByRole('menuitemcheckbox', {name: 'Show widget titles', exact: true})).toBeVisible();
  await expect(page.getByRole('menuitemcheckbox', {name: 'Combine upload and download charts', exact: true})).toHaveCount(0);
  await page.keyboard.press('Escape');
  await openEditor(page);
  await pickWidget(page, 1);
  const combine = editor(page).getByRole('switch', {name: 'Combine upload and download charts', exact: true});
  await expect(combine).toBeChecked();
  await combine.press('Space');
  await expect(combine).not.toBeChecked();
  await editor(page).getByRole('button', {name: 'Save', exact: true}).click();
  await expect(charts('speed-2')).toHaveCount(2);
  await expect(charts('speed')).toHaveCount(1);
  await settle(page);
  await page.reload();
  await expect(charts('speed-2')).toHaveCount(2);
  await expect(charts('speed')).toHaveCount(1);
});

test('a panel saved with the former split opens with its rates widget split', async ({page}) => {
  await save(page, {...open(), splitRates: true} as Layout);
  await page.goto('/#/settings');
  await expect(floating(page).locator('[data-widget-id="speed"] .rp-compact-chart svg')).toHaveCount(2);
});

test.describe('three-column editor at 1440', () => {
  test.use({viewport: {width: 1440, height: 900}});
  test('the preview, the library and the inspector scroll on their own, and the width grip stays whole', async ({page}) => {
    const ids: WidgetId[] = ['speed', 'resources', 'exit', 'notices', 'resources', 'connections', 'exit', 'group'];
    await save(page, {
      ...open(),
      items: [...ids, ...ids]
        .map(id => ({...defaultWidget(id), size: 'large' as const}))
        .map((item, index) => (index < ids.length ? item : {...item, instance: `${item.id}-2`}))
    });
    await page.goto('/#/settings');
    await openEditor(page);
    const dialog = editor(page);
    await expect(dialog.locator('.rp-widget-editor-grid[data-three-columns]')).toBeVisible();
    const body = dialog.locator('.rp-dialog-body');
    expect(await body.evaluate(el => el.scrollHeight <= el.clientHeight)).toBe(true);
    const canvas = dialog.locator('.rp-widget-canvas');
    const gallery = dialog.locator('.rp-widget-gallery');
    const scroll = (column: Locator) => column.evaluate(el => ({top: el.scrollTop, room: el.scrollHeight - el.clientHeight}));
    expect((await scroll(canvas)).room, 'The preview is taller than the dialog').toBeGreaterThan(0);
    expect((await scroll(gallery)).room, 'The library is taller than the dialog').toBeGreaterThan(0);
    await dialog.locator('.rp-widget-preview .rp-sortable-row').last().scrollIntoViewIfNeeded();
    const last = await box(dialog.locator('.rp-widget-preview .rp-sortable-row').last());
    const frame = await box(canvas);
    expect(last.y + last.height, 'The last widget scrolls into view').toBeLessThanOrEqual(frame.y + frame.height);
    expect(last.y).toBeGreaterThanOrEqual(frame.y);
    expect((await scroll(canvas)).top).toBeGreaterThan(0);
    expect((await scroll(gallery)).top, 'The library stays where it was').toBe(0);
    expect(await body.evaluate(el => el.scrollTop)).toBe(0);
    await canvas.evaluate(el => el.scrollTo(0, el.scrollHeight / 2));
    const grip = await box(dialog.getByRole('button', {name: 'Resize panel width', exact: true}));
    const clip = await box(canvas);
    expect(grip.x).toBeGreaterThanOrEqual(clip.x);
    expect(grip.x + grip.width).toBeLessThanOrEqual(clip.x + clip.width);
  });
});

test.describe('header and edge at 1440', () => {
  test.use({viewport: {width: 1440, height: 900}});
  const handle = (page: Page) => page.locator('.rp-edge-handle');
  const options = (page: Page) => floating(page).getByRole('button', {name: 'Panel options', exact: true});
  test('edit stays in the menu, header speeds fit, and the menu sets hiding at an edge', async ({page}) => {
    const backend = await mockBackend(page);
    backend.handlers['GET runtime'] = async () => {
      const runtime = await backend.api.runtime();
      return {...runtime, traffic: {...runtime.traffic, rates: {upload_bytes_per_second: '999000000', download_bytes_per_second: '3500000'}}};
    };
    await page.goto('/#/settings');
    const header = floating(page).locator('.rp-widget-header');
    await expect(header.getByRole('button', {name: 'Edit widgets', exact: true})).toHaveCount(0);
    // The panel's code loads once the backend has let this tab in.
    await expect.poll(() => header.getByRole('button').count()).toBeGreaterThanOrEqual(4);
    const sizes = await header.getByRole('button').evaluateAll(buttons => buttons.map(button => `${button.clientWidth}x${button.clientHeight}`));
    expect(sizes.length).toBeGreaterThanOrEqual(4);
    expect(new Set(sizes).size).toBe(1);
    // Content actions first, then the window controls with collapse last; the tab order is the visual order.
    const order = await header
      .locator('.rp-widget-actions button')
      .evaluateAll(items => items.map(item => [item.getBoundingClientRect().left, item.getAttribute('aria-label')]));
    expect(order.map(([, name]) => name)).toEqual(['Panel options', 'Pin panel', 'Collapse widgets']);
    expect(order.map(([left]) => left)).toEqual(order.map(([left]) => left).sort((a, b) => Number(a) - Number(b)));
    await openEditor(page);
    await editor(page).getByRole('button', {name: 'Cancel', exact: true}).click();
    await expect(editor(page)).toHaveCount(0);
    await header.getByRole('button', {name: 'Collapse widgets', exact: true}).click();
    const speeds = header.locator('.rp-widget-speed-value');
    await expect(speeds).toHaveText(['999 MB/s', '3.5 MB/s']);
    await expect(header.locator('.rp-widget-speed')).toContainText('Download');
    for (const speed of await speeds.all()) expect(await speed.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    // Hiding at an edge applies to an unpinned panel, as the panel starts.
    await options(page).click();
    await expect(page.getByRole('menuitem', {name: 'Edit widgets'})).toBeVisible();
    const edge = page.getByRole('menuitemcheckbox', {name: 'Hide at edge', exact: true});
    await expect(edge).toHaveAttribute('aria-checked', 'false');
    await edge.click();
    await expect(edge).toHaveAttribute('aria-checked', 'true');
    // The open menu keeps the panel out; closed by a click away, the panel hides behind its handle.
    await expect(floating(page)).toBeVisible();
    await page.mouse.click(400, 400);
    await expect(floating(page)).toBeHidden();
    await page.reload();
    await expect(handle(page)).toHaveAttribute('data-edge', 'right');
    await expect(floating(page)).toBeHidden();
  });
  for (const [edge, layout] of [
    ['right', {}],
    ['left', {offset: {x: 5000, y: 300}}],
    ['top', {offset: {x: 560, y: 0, top: true as const}, collapsed: true}],
    ['bottom', {offset: {x: 560, y: 0}, collapsed: true}]
  ] as const)
    test(`a panel near the ${edge} edge hides there behind its handle`, async ({page}) => {
      await save(page, {...open(), pinned: false, ...layout, edge: true});
      await page.goto('/#/settings');
      await expect(handle(page)).toHaveAttribute('data-edge', edge);
      await expect(floating(page)).toBeHidden();
      const tab = await box(handle(page));
      const reach = {right: tab.x + tab.width - 1440, left: tab.x, top: tab.y, bottom: tab.y + tab.height - 900}[edge];
      expect(Math.abs(reach)).toBeLessThanOrEqual(1);
      await expect(handle(page).locator('.rp-light')).toBeVisible();
      await expect(handle(page).locator('.rp-widget-speed')).toContainText('Download');
      const geometry = await handle(page).evaluate((el, side) => {
        const style = getComputedStyle(el);
        const header = el.querySelector('.rp-widget-header')!;
        const content = [...header.children].reduce((width, child) => width + child.getBoundingClientRect().width, 0);
        const corners = {
          left: [style.borderTopLeftRadius, style.borderBottomLeftRadius],
          right: [style.borderTopRightRadius, style.borderBottomRightRadius],
          top: [style.borderTopLeftRadius, style.borderTopRightRadius],
          bottom: [style.borderBottomLeftRadius, style.borderBottomRightRadius]
        };
        return {
          contentWidth:
            content +
            parseFloat(getComputedStyle(header).columnGap) +
            parseFloat(style.paddingLeft) +
            parseFloat(style.paddingRight) +
            parseFloat(style.borderLeftWidth) +
            parseFloat(style.borderRightWidth),
          corners: corners[side],
          border: style.getPropertyValue(`border-${side}-width`)
        };
      }, edge);
      expect(Math.abs(tab.width - geometry.contentWidth)).toBeLessThanOrEqual(2);
      expect(tab.width).toBeLessThan(208 * 0.75);
      // The light and the rates keep the control's padding from the handle's sides, the light the header's gap from the
      // rates, and no rate is cut off.
      const room = await handle(page).evaluate(el => {
        const outer = el.getBoundingClientRect();
        const dot = el.querySelector('.rp-light')!.getBoundingClientRect();
        const icon = el.querySelector('.rp-widget-speed-icon')!.getBoundingClientRect();
        const values = [...el.querySelectorAll<HTMLElement>('.rp-widget-speed-value')];
        const end = Math.max(...values.map(value => value.getBoundingClientRect().right));
        const rates = el.querySelector('.rp-widget-speed')!.getBoundingClientRect();
        return {
          start: dot.left - outer.left,
          end: outer.right - end,
          top: rates.top - outer.top,
          bottom: outer.bottom - rates.bottom,
          gap: icon.left - dot.right,
          whole: values.every(value => value.scrollWidth <= value.clientWidth)
        };
      });
      expect(room.start).toBeGreaterThanOrEqual(12);
      expect(room.end).toBeGreaterThanOrEqual(12);
      // The two rate lines keep the control's block padding above and below them.
      expect(room.top).toBeGreaterThanOrEqual(6);
      expect(room.bottom).toBeGreaterThanOrEqual(6);
      expect(room.gap).toBeCloseTo(20, 0);
      expect(room.whole).toBe(true);
      expect(geometry.corners).toEqual(['0px', '0px']);
      expect(geometry.border).toBe('0px');
    });
  test('the hidden summary is narrower than the docked collapsed row', async ({page}) => {
    await save(page, {...open(), pinned: false, docked: true, collapsed: true, edge: true});
    await page.goto('/#/settings');
    const row = await box(page.locator('.rp-side-dock .rp-widget-header'));
    await page.locator('.rp-side-dock').getByRole('button', {name: 'Undock', exact: true}).click();
    await expect(floating(page)).toBeHidden();
    const summary = await box(handle(page));
    // With the header's spacing and the control's padding, the summary still takes less than the row's width.
    expect(summary.width).toBeLessThan(row.width * 0.8);
    // Its two rate lines take their block padding, so it is never shorter than the row.
    expect(summary.height).toBeGreaterThanOrEqual(row.height - 1);
  });
  test('hover and keyboard focus show the hidden panel; leaving or Escape hides it again', async ({page}) => {
    await save(page, {...open(), pinned: false, edge: true});
    await page.goto('/#/settings');
    await expect(floating(page)).toBeHidden();
    await handle(page).hover();
    await expect(floating(page)).toBeVisible();
    // Out, the panel is the target and its handle is gone.
    await expect(handle(page)).toBeHidden();
    await floating(page).locator('.rp-panel-head').hover();
    await page.mouse.move(400, 400);
    await expect(floating(page)).toBeHidden();
    await expect(handle(page)).toBeVisible();
    // Focus moved while the reader uses the keyboard brings the panel out and into focus.
    await page.keyboard.press('Tab');
    await handle(page).focus();
    await expect(floating(page)).toBeVisible();
    await expect(floating(page).getByRole('button', {name: 'Move panel', exact: true})).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(floating(page)).toBeHidden();
    await expect(handle(page)).toBeFocused();
  });
  test('the summary keeps its edge when the window resizes', async ({page}) => {
    await save(page, {...open(), pinned: false, edge: true});
    await page.goto('/#/settings');
    await expect(handle(page)).toHaveAttribute('data-edge', 'right');
    await page.setViewportSize({width: 1200, height: 800});
    await expect.poll(async () => Math.round((await box(handle(page))).x + (await box(handle(page))).width)).toBe(1200);
    await expect(floating(page)).toBeHidden();
  });
  test('a panel out under the pointer hides once moving to another page collapses it away from the pointer', async ({page}) => {
    await save(page, {...open(), pinned: false, edge: true});
    await page.goto('/#/settings');
    await handle(page).hover();
    const cell = floating(page).locator('.rp-widget-cell').first();
    await cell.hover();
    await page.evaluate(() => (location.hash = '#/overview'));
    await expect(floating(page).locator('.rp-widget-cell')).toHaveCount(0);
    await expect(floating(page)).toBeHidden();
    await expect(handle(page)).toBeVisible();
  });
  test('a drag that carries the pointer outside the panel keeps it out until the drag ends', async ({page}) => {
    await save(page, {...open(), pinned: false, edge: true});
    await page.goto('/#/settings');
    await handle(page).hover();
    // Hovering waits for the panel to finish sliding out, so the press lands on its header.
    await floating(page).locator('.rp-panel-head').hover();
    const head = await box(floating(page).locator('.rp-widget-header'));
    await page.mouse.move(head.x + head.width / 4, head.y + head.height / 2);
    await page.mouse.down();
    // The panel stops at the window's corner while the pointer goes on, past the hide delay.
    await page.mouse.move(1430, 890, {steps: 4});
    const out = await box(floating(page));
    expect(out.x + out.width < 1430 || out.y + out.height < 890).toBe(true);
    await page.waitForTimeout(600);
    await expect(floating(page)).toBeVisible();
    await page.mouse.up();
    await page.mouse.move(400, 400);
    await expect(floating(page)).toBeHidden();
  });
  test('Escape in a text field in the panel stays with the field', async ({page}) => {
    await save(page, {...open(), pinned: false, edge: true});
    await page.goto('/#/settings');
    await handle(page).hover();
    await floating(page).locator('.rp-panel-head').hover();
    await floating(page)
      .locator('.rp-widget-body')
      .evaluate(body => body.append(Object.assign(document.createElement('input'), {ariaLabel: 'Probe'})));
    await floating(page).getByRole('textbox', {name: 'Probe'}).focus();
    await page.keyboard.press('Escape');
    await expect(floating(page)).toBeVisible();
    await floating(page).getByRole('button', {name: 'Move panel', exact: true}).focus();
    await page.keyboard.press('Escape');
    await expect(floating(page)).toBeHidden();
  });
  for (const [name, layout] of [
    ['pinned', {pinned: true}],
    ['docked', {docked: true}]
  ] as const)
    test(`a ${name} panel ignores hiding at an edge`, async ({page}) => {
      await save(page, {...open(), ...layout, edge: true});
      await page.goto('/#/settings');
      await expect(
        page
          .locator(name === 'docked' ? '.rp-side-dock' : '.rp-floating-panel')
          .locator('.rp-widget-cell')
          .first()
      ).toBeVisible();
      await expect(handle(page)).toHaveCount(0);
    });
});

test.describe('edge on touch at 1024', () => {
  test.use({viewport: {width: 1024, height: 768}, hasTouch: true});
  test('a tap on the handle shows the hidden panel and a tap outside hides it', async ({page}) => {
    await save(page, {...open(), pinned: false, edge: true});
    await page.goto('/#/settings');
    const handle = page.locator('.rp-edge-handle');
    await expect(floating(page)).toBeHidden();
    await handle.tap();
    await expect(floating(page)).toBeVisible();
    await expect(handle).toBeHidden();
    // A tap inside the panel keeps it out.
    const head = await box(floating(page).locator('.rp-widget-header'));
    await page.touchscreen.tap(head.x + head.width / 4, head.y + head.height / 2);
    await expect(floating(page)).toBeVisible();
    const main = await box(page.locator('main'));
    await page.touchscreen.tap(main.x + 8, main.y + 8);
    await expect(floating(page)).toBeHidden();
    await expect(handle).toBeVisible();
  });
  test('with a menu open, one tap outside closes the menu and hides the panel', async ({page}) => {
    await save(page, {...open(), pinned: false, edge: true});
    await page.goto('/#/settings');
    const handle = page.locator('.rp-edge-handle');
    await handle.tap();
    await floating(page).getByRole('button', {name: 'Panel options', exact: true}).tap();
    await expect(page.getByRole('menu')).toBeVisible();
    const main = await box(page.locator('main'));
    await page.touchscreen.tap(main.x + 8, main.y + 8);
    await expect(page.getByRole('menu')).toHaveCount(0);
    await expect(floating(page)).toBeHidden();
    await expect(handle).toBeVisible();
  });
});

test('editor previews never rewrite a saved latency group, even without cached groups', async ({page}) => {
  await save(page, {...open(), collapsed: true, items: [{id: 'latency', form: 'kv', size: 'medium', group: 'custom-only'}]});
  await page.goto('/#/settings');
  await openEditor(page);
  await expect(editor(page).locator('.rp-sortable-row')).toHaveCount(1);
  await editor(page).getByRole('button', {name: 'Cancel', exact: true}).click();
  await expect(editor(page)).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('doona-widgets') ?? '{}').items[0].group)).toBe('custom-only');
});

test('a latency group chosen in the panel or on the dashboard survives a reload', async ({page}) => {
  await save(page, {...open(), items: [{id: 'latency', form: 'kv', size: 'medium'}]});
  await page.goto('/#/activity');
  const menu = page.getByRole('menu', {name: 'Groups', exact: true});
  const triggers = [floating(page), page.locator('.rp-dashboard')].map(scope => scope.getByRole('button', {name: /^Groups: /}));
  const chosen: string[] = [];
  for (const [index, trigger] of triggers.entries()) {
    await trigger.click();
    const option = menu.getByRole('menuitemradio').nth(index + 1);
    chosen.push((await option.getAttribute('data-key'))!);
    await option.click();
    await expect(menu).toHaveCount(0);
  }
  await page.reload();
  for (const [index, trigger] of triggers.entries()) {
    await trigger.click();
    await expect(menu.locator(`[data-key="${chosen[index]}"]`)).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
  }
  const stored = await page.evaluate(() => [
    JSON.parse(localStorage.getItem('doona-widgets')!).items[0].group,
    JSON.parse(localStorage.getItem('doona-dashboard')!).items.find((item: {id: string}) => item.id === 'latency').group
  ]);
  expect(stored).toEqual(chosen);
});

const darkTraditional = {
  'doona-lang': 'zh-TW',
  'doona-scheme': 'dark',
  'doona-profiles': JSON.stringify([{id: 'demo', name: 'Demo', api: 'mock', token: ''}]),
  'doona-profile': 'demo'
};

for (const width of [1280, 390]) {
  test.describe(`sidebar widget content box at ${width}`, () => {
    test.use({viewport: {width, height: 1100}, storage: darkTraditional});
    test('aligns embedded content to section text and chevron edges without changing the phone host', async ({page}) => {
      await save(page, {
        ...open(),
        docked: true,
        titles: true,
        items: [...open().items, {id: 'download', size: 'small', form: 'kv'}, {id: 'upload', size: 'small', form: 'kv'}]
      });
      await page.goto('/?scenario=#/activity');
      await page.getByRole('button', {name: '登入', exact: true}).click();
      const side = page.locator('nav.rp-side');
      const dock = side.locator('.rp-side-dock');
      if (width === 390) {
        await expect(side).toBeHidden();
        await expect(dock).toHaveCount(0);
        await page.getByRole('button', {name: '顯示小工具', exact: true}).click();
        const sheet = page.locator('.rp-drawer');
        await expect(sheet.locator('.rp-widget-label').first()).toBeVisible();
        // The sheet is still entering: compare all edges in one frame, not across its moving transform.
        const edges = await sheet
          .locator('.rp-widget-label, .rp-compact-chart, .rp-compact-chart > div:not(.rp-legend), .rp-kv.row > div, .rp-hrule')
          .evaluateAll(items => {
            const content = items[0].getBoundingClientRect();
            return items.map(item => {
              const bounds = item.getBoundingClientRect();
              return [Math.abs(bounds.left - content.left), Math.abs(bounds.right - content.right)];
            });
          });
        for (const edge of edges) for (const gap of edge) expect(gap).toBeLessThanOrEqual(1);
        return;
      }
      await expect(dock.locator('.rp-widget-label').first()).toBeVisible();
      const group = side.getByRole('button', {name: '路由', exact: true});
      const title = await box(group.locator('.rp-disclosure-title'));
      const chevron = await box(group.locator('svg'));
      const left = title.x;
      // The chevron grew about its centre to S2's 16px; content still ends where its former 10px box ended.
      const right = chevron.x + chevron.width / 2 + 5;
      // The expanded header has no title, only its buttons on one line at the inline end: options, undock, collapse.
      await expect(dock.locator('.rp-widget-header').getByRole('heading')).toHaveCount(0);
      const buttons = await dock
        .locator('.rp-widget-header button')
        .evaluateAll(items => items.map(item => ({name: item.getAttribute('aria-label'), rect: item.getBoundingClientRect().toJSON() as DOMRect})));
      expect(buttons.map(({name}) => name)).toEqual(['面板選項', '取消嵌入', '收起小工具']);
      for (const {rect} of buttons) expect(Math.abs(rect.top + rect.height / 2 - (buttons[0].rect.top + buttons[0].rect.height / 2))).toBeLessThanOrEqual(0.5);
      for (const [index, {rect}] of buttons.slice(1).entries()) expect(rect.left).toBeGreaterThanOrEqual(buttons[index].rect.right - 0.5);
      // The rates widget draws both directions in one chart.
      await expect(dock.locator('.rp-compact-chart svg.rp-activity-surface')).toHaveCount(1);
      for (const item of await dock
        .locator(
          '.rp-widget-header, .rp-widget-label, .rp-legend .it, .rp-compact-chart, .rp-compact-chart > div:not(.rp-legend), .rp-compact-chart svg.rp-activity-surface, .rp-kv > div, .rp-hrule, .rp-exit-rows > .rp-widget-row'
        )
        .all()) {
        const bounds = await box(item);
        const name = await item.evaluate(el => `${el.className}: ${el.textContent}`);
        expect(Math.abs(bounds.x - left), name).toBeLessThanOrEqual(1);
        expect(Math.abs(bounds.x + bounds.width - right), name).toBeLessThanOrEqual(1);
      }
      const apply = await box(dock.getByRole('button', {name: '套用', exact: true}));
      const segmented = await box(dock.locator('.rp-segfit'));
      // The mode row is its label, then the choice and Apply at the row's end.
      expect(Math.abs(apply.x + apply.width - right)).toBeLessThanOrEqual(1);
      expect(Math.abs(apply.height - segmented.height)).toBeLessThanOrEqual(0.5);
      for (const value of await dock.locator('.rp-kv .v, .rp-legend b').all()) {
        const bounds = await box(value);
        expect(Math.abs(bounds.x + bounds.width - right), (await value.textContent()) ?? undefined).toBeLessThanOrEqual(1);
        const textRight = await value.evaluate(el => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return range.getBoundingClientRect().right;
        });
        expect(Math.abs(textRight - right), (await value.textContent()) ?? undefined).toBeLessThanOrEqual(1);
      }
      const collapse = await box(dock.locator('.rp-widget-collapse svg'));
      expect(Math.abs(collapse.x + collapse.width / 2 - (chevron.x + chevron.width / 2))).toBeLessThanOrEqual(1);
      const navIcon = await box(side.locator('.rp-nav > svg').first());
      expect(Math.abs((await box(dock.locator('.rp-version .rp-light'))).x - navIcon.x)).toBeLessThanOrEqual(1);
      for (const plot of await dock.locator('.rp-compact-chart svg.rp-activity-surface').all()) {
        const ink = await plot.evaluate(el => {
          const path = el.querySelector('path')!;
          const bounds = path.getBBox();
          return {left: bounds.x, right: bounds.x + bounds.width, width: el.getBoundingClientRect().width};
        });
        expect(Math.abs(ink.left)).toBeLessThanOrEqual(1);
        expect(Math.abs(ink.right - ink.width)).toBeLessThanOrEqual(1);
      }
    });
  });
}

test.describe('sidebar read-only mode', () => {
  test.use({viewport: {width: 1280, height: 1100}, storage: {'doona-lang': 'zh-TW', 'doona-scheme': 'dark'}});
  test('ends the mode row with the explanation trigger at the segmented control height', async ({page}) => {
    const {api, handlers} = await mockBackend(page);
    const config = await api.config();
    for (const source of config.sources) source.writable = false;
    handlers['GET config'] = async () => config;
    await save(page, {...open(), docked: true, titles: true});
    await page.goto('/#/activity');
    const dock = page.locator('.rp-side-dock');
    const trigger = dock.getByRole('button', {name: '檢視唯讀原因', exact: true});
    await expect(trigger).toBeVisible();
    const content = await box(dock.locator('.rp-widget-label').first());
    const segmented = await box(dock.locator('.rp-segfit'));
    const action = await box(trigger);
    // It takes Apply's place at the end of the mode row, after the choice.
    expect(action.x).toBeGreaterThanOrEqual(segmented.x + segmented.width - 0.5);
    expect(Math.abs(action.x + action.width - content.x - content.width)).toBeLessThanOrEqual(1);
    expect(Math.abs(action.height - segmented.height)).toBeLessThanOrEqual(0.5);
    await trigger.click();
    await expect(page.getByRole('dialog', {name: '檢視唯讀原因', exact: true})).toBeVisible();
  });
});

test.describe('phone sheet', () => {
  test.use({viewport: {width: 390, height: 844}, hasTouch: true});
  test('the sheet header carries the backend light and starts at the content inset', async ({page}) => {
    await page.goto('/#/overview');
    await page.getByRole('button', {name: 'Show widgets', exact: true}).click();
    const sheet = page.locator('.rp-drawer');
    await expect(sheet.locator('.rp-widget-cell').first()).toBeVisible();
    await expect(floating(page)).toHaveCount(0);
    const title = sheet.getByRole('heading', {level: 2});
    await expect(title.locator('.rp-light.ok')).toBeVisible();
    const head = await box(title);
    const first = await box(sheet.locator('.rp-widget-cell').first());
    expect(Math.abs(head.x - first.x)).toBeLessThanOrEqual(1);
    const close = await box(sheet.getByRole('button', {name: 'Close', exact: true}));
    expect(Math.abs(head.y + head.height / 2 - (close.y + close.height / 2))).toBeLessThanOrEqual(1);
  });
});
// Tablets float the panel and move it by touch; docking needs the sidebar.
for (const viewport of [
  {width: 768, height: 1024},
  {width: 1024, height: 768}
])
  test.describe(`tablet ${viewport.width}`, () => {
    test.use({viewport, hasTouch: true});
    test('floats the panel and a touch drag on its header moves it', async ({page, browserName}) => {
      test.skip(browserName !== 'chromium', 'dispatches touch drags through the DevTools protocol, which only Chromium offers');
      await page.goto('/#/overview');
      await expect(floating(page).locator('.rp-widget-cell').first()).toBeVisible();
      await expect(page.locator('.rp-drawer')).toHaveCount(0);
      const start = await box(floating(page));
      const head = await box(floating(page).locator('.rp-widget-header'));
      const x = head.x + head.width / 4;
      const y = head.y + head.height / 2;
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{x, y}]});
      for (let step = 1; step <= 4; step++)
        await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: x - 15 * step, y: y - 10 * step}]});
      await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
      await expect.poll(async () => (await box(floating(page))).x).toBeCloseTo(start.x - 60, 0);
      expect((await box(floating(page))).y).toBeCloseTo(start.y - 40, 0);
      await floating(page).getByRole('button', {name: 'Panel options', exact: true}).click();
      await expect(page.getByRole('menuitem', {name: 'Dock in sidebar', exact: true})).toHaveCount(viewport.width >= 1024 ? 1 : 0);
    });
  });

// A short window makes both the links and the docked panel scroll, so each has its scrollbar.
test.describe('sidebar scrollbars at 1280x640', () => {
  test.use({viewport: {width: 1280, height: 640}, storage: darkTraditional});
  test("the scrollbars keep the top bar's inline gap from the links and the panel, and the mode control splits evenly", async ({page}) => {
    await save(page, {...open(), docked: true, titles: true});
    await page.goto('/?scenario=#/activity');
    await page.getByRole('button', {name: '登入', exact: true}).click();
    const side = page.locator('nav.rp-side');
    const dock = side.locator('.rp-side-dock');
    await expect(dock.locator('.rp-widget-label').first()).toBeVisible();
    const segments = await dock.locator('.rp-seg .rp-btn').all();
    expect(segments).toHaveLength(3);
    const widths = [];
    for (const segment of segments) {
      const bounds = await box(segment);
      const text = await segment.evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const rect = range.getBoundingClientRect();
        return rect.left + rect.width / 2;
      });
      expect(Math.abs(text - (bounds.x + bounds.width / 2)), (await segment.textContent()) ?? undefined).toBeLessThanOrEqual(1);
      widths.push(bounds.width);
    }
    expect(Math.max(...widths) - Math.min(...widths)).toBeLessThanOrEqual(1);
    const gap = await page.evaluate(() => {
      const bar = document.querySelector('.rp-top')!;
      const inline = window.innerWidth - bar.lastElementChild!.getBoundingClientRect().right;
      // The scrollbar's inner edge, and the right edge of what the scroller holds.
      const clear = (scroller: HTMLElement, items: Element[]) => {
        const bounds = scroller.getBoundingClientRect();
        const scrolls = scroller.scrollHeight > scroller.clientHeight && scroller.offsetWidth - scroller.clientWidth > 0;
        return {bar: scrolls, gap: bounds.left + scroller.clientWidth - Math.max(...items.map(item => item.getBoundingClientRect().right))};
      };
      const links = document.querySelector<HTMLElement>('.rp-side-links')!;
      const body = document.querySelector<HTMLElement>('.rp-side-dock .rp-widget-body')!;
      return {
        inline,
        links: clear(links, [...links.querySelectorAll('.rp-nav')]),
        // A folded choice keeps its segments hidden and clipped; what shows is what must clear the scrollbar.
        panel: clear(
          body,
          [...body.querySelectorAll('.rp-widget-body-content, .rp-seg, .rp-btn')].filter(item => getComputedStyle(item).visibility !== 'hidden')
        )
      };
    });
    expect(gap.inline).toBeGreaterThan(0);
    expect(gap.links.bar).toBe(true);
    expect(gap.panel.bar).toBe(true);
    expect(gap.links.gap).toBeGreaterThanOrEqual(gap.inline);
    expect(gap.panel.gap).toBeGreaterThanOrEqual(gap.inline);
  });
});

test.describe('small and narrow panel widgets', () => {
  const only = (id: WidgetId, form: string, size: 'small' | 'medium' | 'large') => ({...open(), items: [{...defaultWidget(id), form, size}]}) as Layout;
  // Every name element shows its whole text: no ellipsis, no clipping.
  const truncated = (scope: Locator) =>
    scope
      .locator('.rp-markerplot .row .name, .rp-markerplot .row .name *, .rp-kv .k, .rp-kv .k *')
      .evaluateAll(list => list.filter(el => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1).map(el => el.textContent));
  for (const size of ['small', 'medium', 'large'] as const)
    test(`node latency names stay whole in a ${size} dots widget`, async ({page}) => {
      await save(page, only('nodeLatency', 'dots', size));
      await page.goto('/#/settings');
      const widget = floating(page).locator('[data-widget-id="nodeLatency"]');
      await expect(widget.locator('.rp-markerplot .row, .rp-kv').first()).toBeVisible();
      expect(await truncated(widget)).toEqual([]);
    });
  for (const width of [200, 280])
    test(`lists at panel width ${width} keep every name whole in one column, at every size`, async ({page}) => {
      const items = (
        [
          ['ranking', 'ranked', 'small'],
          ['ranking', 'list', 'medium'],
          ['ranking', 'ranked', 'large'],
          ['subscriptions', 'kv', 'medium'],
          ['resources', 'kv', 'medium'],
          ['policyGroups', 'kv', 'small'],
          ['policyGroups', 'kv', 'large'],
          ['notices', 'kv', 'medium'],
          ['latency', 'kv', 'medium'],
          ['nodeLatency', 'ranked', 'large']
        ] as const
      ).map(([id, form, size], i) => ({...defaultWidget(id), form, size, instance: `${id}-${i}`}));
      await save(page, {...open(), items, size: {width, height: 900}} as Layout);
      await page.goto('/#/settings');
      const body = floating(page).locator('.rp-widget-body');
      await expect(body.locator('[data-module="subscriptions"] .rp-entry').first()).toBeVisible();
      await expect(body.locator('[data-module="ranking"] .rp-bar').first()).toBeVisible();
      for (const id of ['subscriptions', 'resources']) await expect(body.locator(`[data-module="${id}"]`).getByRole('meter')).toHaveCount(1);
      expect(await body.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      const names = await body
        .locator('.rp-kv .k, .rp-kv .k *, .rp-bar .l > *, .rp-meter .l, .rp-meter .v')
        .evaluateAll(list =>
          list
            .filter(el => el.clientWidth > 0 && (el.scrollWidth > el.clientWidth + 1 || getComputedStyle(el).textOverflow === 'ellipsis'))
            .map(el => el.textContent)
        );
      expect(names).toEqual([]);
      const lefts = await body
        .locator('.rp-columns')
        .evaluateAll(lists => lists.map(list => new Set([...list.children].map(row => Math.round(row.getBoundingClientRect().left))).size));
      expect(lefts.every(count => count === 1)).toBe(true);
    });
  for (const width of [200, 280])
    test(`donuts and node latency at panel width ${width} stay inside it with every name whole, at every size`, async ({page}) => {
      const items = (['small', 'medium', 'large'] as const).flatMap(size => [
        {...defaultWidget('outbounds'), form: 'donut', size, instance: `outbounds-${size}`},
        {...defaultWidget('nodeLatency'), form: 'dots', size, instance: `nodeLatency-${size}`}
      ]);
      await save(page, {...open(), items, size: {width, height: 900}} as Layout);
      await page.goto('/#/settings');
      const body = floating(page).locator('.rp-widget-body');
      await expect(body.locator('.rp-donut .r').first()).toBeVisible();
      await expect(body.locator('.rp-markerplot [data-row]').first()).toBeVisible();
      expect(await body.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      expect(await truncated(body)).toEqual([]);
      const cut = await body
        .locator('.rp-donut .r .n')
        .evaluateAll(list =>
          list
            .filter(
              el =>
                el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().right > el.closest('.rp-module-content')!.getBoundingClientRect().right + 1
            )
            .map(el => el.textContent)
        );
      expect(cut).toEqual([]);
      // Each total sits inside its ring's hole on one line, and each legend value and share on one line.
      const split = await body.locator('.rp-donut').evaluateAll(donuts => {
        const text = (el: Element) => {
          const range = document.createRange();
          range.selectNodeContents(el);
          return {width: range.getBoundingClientRect().width, lines: new Set([...range.getClientRects()].map(rect => Math.round(rect.top))).size};
        };
        return donuts.flatMap(donut => {
          const hole = donut.querySelector('.box')!.getBoundingClientRect().width * (44 / 56);
          const center = donut.querySelector('.center')!;
          const total = text(center);
          const values = [...donut.querySelectorAll('.r > span:not(.n)')].filter(el => text(el).lines > 1);
          return [...(total.width > hole || total.lines > 1 ? [center] : []), ...values].map(el => el.textContent);
        });
      });
      expect(split).toEqual([]);
      expect(await body.locator('.rp-donut .lst').evaluateAll(lists => lists.filter(list => list.scrollHeight > list.clientHeight + 1).length)).toBe(0);
    });
  for (const width of [200, 280])
    test(`outbound usage, node availability and DNS latency fill every panel size at width ${width}`, async ({page}) => {
      const items = (
        [
          ['outbounds', 'ranked', 'medium'],
          ['outbounds', 'list', 'large'],
          ['nodeAvailability', 'kv', 'small'],
          ['nodeAvailability', 'kv', 'medium'],
          ['dnsLatency', 'kv', 'small'],
          ['dnsLatency', 'dots', 'medium'],
          ['dnsLatency', 'dots', 'large']
        ] as const
      ).map(([id, form, size], i) => ({...defaultWidget(id), form, size, instance: `${id}-${i}`}));
      await save(page, {...open(), items, size: {width, height: 960}} as Layout);
      await page.goto('/#/settings');
      const body = floating(page).locator('.rp-widget-body');
      const widget = (id: WidgetId, n: number) => body.locator(`[data-module="${id}"]`).nth(n);
      // Every outbound the mock has, with its usage; three node counts from medium; upstream strips only when large.
      await expect(widget('outbounds', 0).locator('.rp-bar .l')).toHaveText(['direct', 'proxy', 'gaming']);
      await expect(widget('outbounds', 1).locator('.rp-kv .k')).toHaveText(['direct', 'proxy', 'gaming', 'auto']);
      await expect(widget('nodeAvailability', 0).locator('.rp-kv > div')).toHaveCount(1);
      await expect(widget('nodeAvailability', 1).locator('.rp-kv > div')).toHaveCount(3);
      await expect(widget('dnsLatency', 0).locator('.rp-kv > div')).toHaveCount(1);
      await expect(widget('dnsLatency', 1).locator('.rp-swarm svg').first()).toBeVisible();
      await expect(widget('dnsLatency', 1).locator('.rp-strip-row')).toHaveCount(0);
      await expect(widget('dnsLatency', 2).locator('.rp-strip-row')).toHaveCount(3);
      expect(await body.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      const overflowing = await body.locator('.rp-module-content').evaluateAll(list => list.filter(el => el.scrollWidth > el.clientWidth).length);
      expect(overflowing).toBe(0);
      const cut = await body
        .locator('.rp-kv .k, .rp-kv .k *, .rp-kv .v, .rp-bar .l > *, .rp-strip-row .name')
        .evaluateAll(list =>
          list
            .filter(el => el.clientWidth > 0 && (el.scrollWidth > el.clientWidth + 1 || getComputedStyle(el).textOverflow === 'ellipsis'))
            .map(el => el.textContent)
        );
      expect(cut).toEqual([]);
    });
  test('the panel gallery offers outbound usage, node availability and DNS latency', async ({page}) => {
    await page.goto('/#/settings');
    await openEditor(page);
    for (const [id, name] of [
      ['outbounds', 'Outbound usage'],
      ['nodeAvailability', 'Node availability'],
      ['dnsLatency', 'DNS latency']
    ])
      await expect(editor(page).locator(`.rp-widget-gallery-tile[data-module="${id}"]`).getByRole('heading', {name, exact: true})).toBeVisible();
  });
  test('a small notices widget takes the whole row of the panel', async ({page}) => {
    await save(page, only('notices', 'kv', 'small'));
    await page.goto('/#/settings');
    const cell = floating(page).locator('[data-widget-id="notices"]');
    await expect(cell.getByRole('listitem').first()).toBeVisible();
    expect(Math.abs((await box(cell)).width - (await box(floating(page).locator('.rp-widget-grid'))).width)).toBeLessThanOrEqual(1);
  });
  for (const [id, size] of [
    ['connectionOutbounds', 'medium'],
    ['outbounds', 'large']
  ] as const)
    test(`a ${size} ${id} donut keeps each legend entry on one line and shows them all`, async ({page}) => {
      await save(page, only(id, 'donut', size));
      await page.goto('/#/settings');
      const legend = floating(page).locator(`[data-widget-id="${id}"] .rp-donut .lst`);
      await expect(legend.locator('.r').first()).toBeVisible();
      const layout = await legend.evaluate(list => ({
        split: [...list.querySelectorAll('.r')].filter(row => {
          const parts = [...row.children].filter(child => child.tagName === 'SPAN').map(child => child.getBoundingClientRect());
          const lines = new Set([...row.querySelector('.n')!.getClientRects()].map(rect => Math.round(rect.top))).size;
          return lines > 1 || parts.some(part => part.top >= parts[0].bottom || part.bottom <= parts[0].top);
        }).length,
        scrolls: list.scrollHeight > list.clientHeight + 1
      }));
      expect(layout).toEqual({split: 0, scrolls: false});
    });
  for (const width of [200, 280])
    test(`charts at panel width ${width} fit the panel at every size`, async ({page}) => {
      const ids = ['speed', 'history', 'resources', 'download', 'connections'] as const;
      const sizes = ['small', 'medium', 'large'] as const;
      const items = ids.flatMap(id => sizes.map(size => ({...defaultWidget(id), form: 'sparkline', size, instance: `${id}-${size}`})));
      await save(page, {...open(), items, size: {width, height: 900}} as Layout);
      await page.goto('/#/settings');
      const body = floating(page).locator('.rp-widget-body');
      await expect(body.locator('.rp-legend').first()).toBeVisible();
      expect(await body.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      const overflow = await body.locator('.rp-legend, .rp-compact-chart').evaluateAll(list => list.filter(el => el.scrollWidth > el.clientWidth + 1).length);
      expect(overflow).toBe(0);
    });
  for (const width of [200, 280])
    test(`bar charts at panel width ${width} keep their axis marks inside the panel`, async ({page}) => {
      const ids = ['speed', 'history', 'connections'] as const;
      const items = ids.map(id => ({...defaultWidget(id), form: 'bars', size: 'medium', instance: id}));
      await save(page, {...open(), items, size: {width, height: 900}} as Layout);
      await page.goto('/#/settings');
      const body = floating(page).locator('.rp-widget-body');
      await expect(body.locator('.rp-bars .marks').first()).toBeVisible();
      expect(await body.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
      const overflow = await body.locator('.rp-bars, .rp-bars .marks').evaluateAll(list => list.filter(el => el.scrollWidth > el.clientWidth + 1).length);
      expect(overflow).toBe(0);
      const shown = await body
        .locator('.rp-bars .marks')
        .first()
        .evaluate(el => [...el.children].filter(mark => getComputedStyle(mark).display !== 'none').length);
      expect(shown).toBe(width === 200 ? 2 : 3);
    });
  test('the panel keeps memory to its readings at medium, charts it from large and never meters a limit it lacks', async ({page}) => {
    const backend = await mockBackend(page);
    let memory = await backend.api.runtimeMemory();
    backend.handlers['GET runtime/memory'] = async () => memory;
    const items = (
      [
        ['sparkline', 'medium'],
        ['sparkline', 'large'],
        ['kv', 'medium']
      ] as const
    ).map(([form, size]) => ({...defaultWidget('resources'), form, size, instance: `memory-${form}-${size}`}));
    await save(page, {...open(), items, size: {width: 280, height: 900}} as Layout);
    await page.goto('/#/settings');
    const body = floating(page).locator('.rp-widget-body');
    const card = (form: string, size: string) => body.locator(`[data-widget-id="memory-${form}-${size}"]`);
    // Medium names resident memory and the cgroup's use against its limit; large leaves both to the chart's legend and keeps the limit.
    await expect(card('sparkline', 'medium').locator('.rp-kv')).toContainText(/cgroup used\s*\S+(?: MB)? \/ \S+ MB/);
    await expect(card('sparkline', 'large').locator('.rp-kv')).toContainText(/cgroup limit\s*\S+ MB/);
    await expect(card('sparkline', 'large').getByText('cgroup used')).toHaveCount(1);
    await expect(card('sparkline', 'large').locator('.rp-compact-chart')).toBeVisible();
    await expect(card('sparkline', 'medium').locator('.rp-compact-chart')).toHaveCount(0);
    await expect(card('kv', 'medium').getByRole('meter')).toHaveCount(1);
    // A zero limit is none to measure against: no meter, and the limit reads as not reported.
    memory = {...memory, cgroup: {...memory.cgroup!, limit_bytes: '0'}};
    await page.reload();
    await expect(card('kv', 'medium').locator('.rp-kv')).toContainText(/cgroup limit\s*Not reported/);
    await expect(card('kv', 'medium').getByRole('meter')).toHaveCount(0);
    await expect(card('sparkline', 'medium').locator('.rp-kv')).not.toContainText('/');
  });
  test('the speed legend keeps one height whatever the live rates read', async ({page}) => {
    // Each rate waits for a runtime poll, one every five seconds.
    test.slow();
    const backend = await mockBackend(page);
    let rates = ['0', '0'];
    backend.handlers['GET runtime'] = async () => {
      const runtime = await backend.api.runtime();
      return {...runtime, traffic: {...runtime.traffic, rates: {download_bytes_per_second: rates[0], upload_bytes_per_second: rates[1]}}};
    };
    await save(page, {...open(), items: [defaultWidget('speed')], size: {width: 296, height: 600}} as Layout);
    await page.goto('/#/settings');
    const widget = floating(page).locator('[data-widget-id="speed"]');
    const values = widget.locator('.rp-legend b');
    const heights = new Set<number>();
    for (const [down, up, shown] of [
      ['0', '0', ['0 B/s', '0 B/s']],
      ['4000000', '312000', ['4 MB/s', '312 KB/s']],
      ['4100000', '339000', ['4.1 MB/s', '339 KB/s']],
      ['999000000', '9900000', ['999 MB/s', '9.9 MB/s']],
      ['999900000', '999', ['1 GB/s', '999 B/s']]
    ] as const) {
      rates = [down, up];
      await expect(values).toHaveText(shown, {timeout: 12000});
      heights.add(Math.round((await box(widget)).height));
    }
    expect([...heights]).toHaveLength(1);
  });
});

// A byte fraction writes a shared unit once, so the docked memory meter keeps its label and value on one row.
for (const [lang, slash] of [
  ['zh-TW', '/'],
  ['zh-CN', '/'],
  ['en', ' / ']
] as const)
  test.describe(`the docked memory meter in ${lang}`, () => {
    test.use({viewport: {width: 1280, height: 900}, storage: {'doona-lang': lang}});
    test('puts its label and its value on one row at the default dock width', async ({page}) => {
      await save(page, {...open(), docked: true, items: [{...defaultWidget('resources'), form: 'kv', size: 'medium'}]});
      await page.goto('/#/settings');
      const meter = page.locator('.rp-side-dock').getByRole('meter');
      await expect(meter.locator('.v')).toHaveText(new RegExp(`^\\S+${slash}\\S+ MB$`));
      const [label, value] = await Promise.all([box(meter.locator('.l')), box(meter.locator('.v'))]);
      const lineHeight = await meter.locator('.l').evaluate(el => Number.parseFloat(getComputedStyle(el).lineHeight));
      expect(label.height).toBeLessThanOrEqual(lineHeight + 0.5);
      expect(Math.abs(label.y - value.y)).toBeLessThanOrEqual(0.5);
    });
  });

test('the panel editor stays open when the layout cannot be stored', async ({page}) => {
  await page.goto('/#/settings');
  await openEditor(page);
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key === 'doona-widgets') throw new DOMException('full', 'QuotaExceededError');
      write.call(this, key, value);
    };
  });
  await editor(page).getByRole('button', {name: 'Save', exact: true}).click();
  await expect(page.getByText("Couldn't save the layout: browser storage is unavailable.")).toBeVisible();
  await expect(editor(page)).toBeVisible();
});
