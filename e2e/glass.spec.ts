import type {Page} from '@playwright/test';
import {expect, paletteBoxes, test, mockBackend, expectHiddenPagesIdle, fulfillStream, settleFrames} from './fixtures';

const flavours = ['clear', 'frosted', 'tinted'] as const;
// Clear, labelled Glass, draws the sidebar and the bar's capsules as glass of their own; Frosted and Tinted share one chrome sheet.
const floats = (flavour: (typeof flavours)[number]) => flavour === 'clear';

// The page's own cards: the startup screen and a loading page draw inert skeleton cards in the same classes.
const pageCard = '.rp-card:not([inert] *)';

// The opaque check reads rgb() as alpha 1 and rgba() by its last channel.
const surface = (page: Page, selector: string, pseudo?: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((element, pseudo) => {
      const style = getComputedStyle(element, pseudo);
      const alpha = style.backgroundColor.startsWith('rgba(') ? Number(style.backgroundColor.match(/,\s*([\d.]+)\)$/)?.[1]) : 1;
      return {filter: style.backdropFilter, alpha};
    }, pseudo);

test('the palette menu offers the three Glass materials in order, and Settings has no material switch', async ({page}) => {
  await page.goto('/#/settings');
  await page.locator('.rp-top').getByRole('button', {name: 'Palette', exact: true}).click();
  await expect(page.getByRole('menuitemradio', {name: /^(Glass|Frosted|Tinted)/})).toContainText(['Glass', 'Frosted', 'Tinted']);
  await page.getByRole('menuitemradio', {name: /^Frosted/}).click();
  await expect(page.locator('html')).toHaveAttribute('data-flavour', 'frosted');
  const card = page.getByRole('region', {name: 'Appearance', exact: true});
  await expect((await paletteBoxes(page)).getByRole('option', {name: 'Glass Frosted'})).toHaveAttribute('aria-selected', 'true');
  await expect(card.getByRole('radiogroup', {name: /material/i})).toHaveCount(0);
});

// Glass kept its material in doona-glass before each material was a palette; the first paint moves it once.
test('a stored frosted Glass material becomes the frosted palette', async ({page}) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('migrated')) return;
    sessionStorage.setItem('migrated', '1');
    localStorage.setItem('doona-palette', 'glass/glass');
    localStorage.setItem('doona-glass', 'frosted');
  });
  await page.goto('/#/activity');
  await expect(page.locator('html')).toHaveAttribute('data-flavour', 'frosted');
  expect(await page.evaluate(() => [localStorage.getItem('doona-palette'), localStorage.getItem('doona-glass')])).toEqual(['glass/frosted', null]);
  // The first-paint script sets the palette before the app's modules load; reloading while WebKit is still fetching
  // them interrupts the reload and fails those imports, so the page starts fully first.
  await expect(page.locator(pageCard).first()).toBeVisible();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-flavour', 'frosted');
});

for (const flavour of flavours)
  test(`${flavour} frosts the chrome, cards and menus as its material says`, async ({page}) => {
    await page.addInitScript(value => localStorage.setItem('doona-palette', `glass/${value}`), flavour);
    await page.goto('/#/nodes?provider=harbor');
    await expect(page.locator(pageCard).first()).toBeVisible();
    const chrome = floats(flavour) ? await surface(page, '.rp-side', '::before') : await surface(page, '.rp-shell', '::after');
    // A card's material is its ::before.
    const card = await surface(page, pageCard, '::before');
    if (flavour === 'tinted') {
      expect(chrome.filter).toBe('none');
      expect(card.filter).toBe('none');
      expect(card.alpha).toBeGreaterThanOrEqual(0.85);
    } else {
      expect(chrome.filter).toContain('blur');
      expect(card.filter).toContain('blur');
      expect(card.alpha).toBeLessThan(0.7);
    }
    await page.getByRole('button', {name: /Group$/}).click();
    await expect(page.locator('.rp-popover').first()).toBeVisible();
    expect((await surface(page, '.rp-popover')).filter === 'none').toBe(flavour === 'tinted');
    await page.goto('/#/dns?tab=log&domain=doona-no-match.invalid');
    await expect(page.locator('.rp-table-empty .rp-empty')).toBeVisible();
    expect((await surface(page, '.rp-table-empty')).alpha).toBe(0);
    expect((await surface(page, '.rp-table [role="columnheader"]')).alpha).toBeGreaterThan(0);
  });

// Nothing is drawn round a card's edge: no rim layer over the backdrop, and no border, inset shadow or gradient, any of
// which would sit inside its overflow clip and read as a ring. The Glass card is blur and fill alone. Tinted has no
// backdrop-filter.
for (const flavour of flavours)
  test(`${flavour} draws no line round its card edge`, async ({page}) => {
    await page.addInitScript(value => localStorage.setItem('doona-palette', `glass/${value}`), flavour);
    await page.goto('/#/activity');
    await expect(page.locator(pageCard).first()).toBeVisible();
    const edge = await page
      .locator('.rp-card')
      .first()
      .evaluate(element => {
        const style = getComputedStyle(element);
        const material = getComputedStyle(element, '::before');
        return {
          // The material reaches the border box, so no band of bare backdrop opens at the edge.
          material: [material.top, material.left, material.right, material.bottom],
          filter: material.backdropFilter,
          after: getComputedStyle(element, '::after').backdropFilter,
          shadow: style.boxShadow,
          image: style.backgroundImage,
          border: style.borderTopWidth
        };
      });
    expect(edge.shadow).not.toContain('inset');
    expect(edge.image).not.toMatch(/gradient\(/);
    expect(edge.border).toBe('0px');
    expect(edge.material).toEqual(['0px', '0px', '0px', '0px']);
    expect(edge.after).toBe('none');
    if (flavour === 'tinted') expect(edge.filter).toBe('none');
    else expect(edge.filter).toContain('blur');
    expect(edge.filter).not.toContain('url(');
  });

// The phone's bottom bar takes the chrome's material: blurred where the material blurs, near solid where it does not.
for (const flavour of flavours)
  test(`${flavour} gives the phone's bottom bar the chrome's material`, async ({page}) => {
    await page.setViewportSize({width: 393, height: 659});
    await page.addInitScript(value => localStorage.setItem('doona-palette', `glass/${value}`), flavour);
    await page.goto('/#/policies');
    await expect(page.locator('.rp-hubbar')).toBeVisible();
    const bar = await surface(page, '.rp-hubbar');
    if (flavour === 'tinted') expect(bar.alpha).toBeGreaterThanOrEqual(0.9);
    else expect(bar.filter).toContain('blur');
    // The lower half thickens towards the solid chrome, where the blur fades at the viewport's edge.
    expect(await page.locator('.rp-hubbar').evaluate(element => getComputedStyle(element).backgroundImage)).toContain('linear-gradient(');
  });

test.describe('glass quiet toggles', () => {
  test.use({
    widgets: true,
    storage: {'doona-widgets': JSON.stringify({version: 4, items: [{id: 'speed', form: 'kv', size: 'medium'}], visible: true, collapsed: true, pinned: false})}
  });
  for (const flavour of flavours)
    test(`${flavour} keeps the selected pin and widgets buttons visibly distinct, including under the pointer`, async ({page}) => {
      await page.addInitScript(value => localStorage.setItem('doona-palette', `glass/${value}`), flavour);
      await page.goto('/#/activity');
      await expect(page.locator(pageCard).first()).toBeVisible();
      const pin = page.locator('.rp-floating-panel').getByRole('button', {name: /^(Pin|Unpin) panel$/});
      await expect(pin).toHaveAttribute('aria-pressed', 'false');
      await page.mouse.move(0, 0);
      const idle = await pin.evaluate(element => getComputedStyle(element).backgroundColor);
      const widgets = page.locator('.rp-top').getByRole('button', {name: 'Hide widgets', exact: true});
      await expect(widgets).toBeVisible();
      const selected = await widgets.evaluate(element => getComputedStyle(element).backgroundColor);
      expect(selected).not.toBe(idle);
      await pin.click();
      await expect(pin).toHaveAttribute('aria-pressed', 'true');
      await expect(pin).toHaveCSS('background-color', selected);
      await page.mouse.move(0, 0);
      await expect(pin).toHaveCSS('background-color', selected);
      await pin.hover();
      await expect(pin).toHaveCSS('background-color', selected);
      await pin.press('Space');
      await expect(pin).toHaveAttribute('aria-pressed', 'false');
      await page.mouse.move(0, 0);
      await expect(pin).toHaveCSS('background-color', idle);
    });
});

// Glass floats its chrome as the cards' glass, with no sheet behind the content, so cards float on the wallpaper; the
// content keeps the boxes it has over Frosted's sheet. The top bar draws no material: the search field and the icon
// group are capsules of the cards' fill and blur, and the sidebar is a card.
test('glass floats the top bar capsules and the sidebar as the card glass', async ({page}) => {
  const boxes = async (flavour: string) => {
    await page.evaluate(value => localStorage.setItem('doona-palette', `glass/${value}`), flavour);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-flavour', flavour);
    await expect(page.locator(pageCard).first()).toBeVisible();
    // Dashboard sections pack their cards in the frame after they mount.
    await settleFrames(page);
    return page.locator(pageCard).evaluateAll(cards => cards.slice(0, 8).map(card => JSON.stringify(card.getBoundingClientRect())));
  };
  await page.goto('/#/activity');
  // Activity must finish startup before the first palette reload.
  await expect(page.locator(pageCard).first()).toBeVisible();
  const frosted = await boxes('frosted');
  expect(await boxes('clear')).toEqual(frosted);
  const main = await page.locator('.rp-main').evaluate(element => {
    const style = getComputedStyle(element);
    return {filter: style.backdropFilter, background: style.backgroundColor};
  });
  expect(main).toEqual({filter: 'none', background: 'rgba(0, 0, 0, 0)'});
  const bar = await page
    .locator('.rp-top')
    .evaluate(element =>
      [getComputedStyle(element), getComputedStyle(element, '::before')].map(style => ({filter: style.backdropFilter, background: style.backgroundColor}))
    );
  expect(bar).toEqual([
    {filter: 'none', background: 'rgba(0, 0, 0, 0)'},
    {filter: 'none', background: 'rgba(0, 0, 0, 0)'}
  ]);
  const fill = (selector: string) =>
    page
      .locator(selector)
      .first()
      .evaluate(element => getComputedStyle(element, '::before').backgroundColor);
  const card = await fill('.rp-content .rp-card');
  const cardFilter = (await surface(page, `.rp-content ${pageCard}`, '::before')).filter;
  for (const selector of ['.rp-search', '.rp-actions']) {
    expect(await fill(selector), selector).toBe(card);
    expect((await surface(page, selector, '::before')).filter, selector).toMatch(/^blur\(/);
  }
  expect(await fill('.rp-side')).toBe(card);
  expect((await surface(page, '.rp-side', '::before')).filter).toBe(cardFilter);
  // The scroll edge under the bar shows only once the page has scrolled.
  const edge = () => page.locator('.rp-shell').evaluate(element => getComputedStyle(element, '::after').visibility);
  expect(await edge()).toBe('hidden');
  expect((await surface(page, '.rp-shell', '::after')).filter).toMatch(/^blur\(/);
  await page.evaluate(() => window.scrollTo(0, 300));
  await expect.poll(edge).toBe('visible');
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(edge).toBe('hidden');
});

test.describe('glass controls and tables', () => {
  test.use({widgets: true, storage: {'doona-palette': 'glass/clear'}});
  test('blurs controls and tables on the wallpaper once, and a table inside a card not again', async ({page}) => {
    await page.goto('/#/logs');
    await expect(page.locator('.rp-main .rp-selectbtn').first()).toBeVisible();
    for (const selector of ['.rp-main .rp-selectbtn', '.rp-main .rp-input', '.rp-table[data-flow]'])
      expect((await surface(page, selector)).filter, selector).toMatch(/^blur\(/);
    await page.goto('/#/overview');
    await expect(page.locator('.rp-card .rp-table')).toBeVisible();
    expect((await surface(page, '.rp-card .rp-table')).filter).toBe('none');
  });
});

// Router UIs such as LuCI embed doona in an iframe with rounded corners. Chrome then dropped the chrome sheet's concave
// clip and blurred the whole content box away, while hit testing still found the page under it.
test.describe('embedded in a rounded iframe', () => {
  test.use({storage: {'doona-palette': 'glass/clear', 'doona-scheme': 'light'}});
  test('glass leaves the page title painted', async ({page}) => {
    await page.setViewportSize({width: 1240, height: 700});
    await page.route('**/embed.html', route =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><style>body{margin:0}iframe{display:block;width:1180px;height:650px;border:1px solid #ccc;border-radius:4px}</style><iframe src="/#/activity"></iframe>'
      })
    );
    await page.goto('/embed.html');
    const title = page.frameLocator('iframe').getByRole('heading', {level: 1});
    await expect(title).toHaveText('Activity');
    // The darkest pixel of the title's box as the screen shows it, whatever covers the heading: ink when painted, the
    // pale sheet when covered.
    const shot = await title.screenshot();
    const darkest = await page.evaluate(
      async src => {
        const image = new Image();
        image.src = src;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext('2d')!;
        context.drawImage(image, 0, 0);
        const {data} = context.getImageData(0, 0, image.width, image.height);
        let min = 255;
        for (let i = 0; i < data.length; i += 4) min = Math.min(min, 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]);
        return min;
      },
      `data:image/png;base64,${shot.toString('base64')}`
    );
    expect(darkest).toBeLessThan(100);
  });
});

// Reduce Transparency and Increase Contrast turn every material solid. Playwright cannot emulate the first media
// feature, so the Chromium DevTools protocol sets both.
test.describe('reduce transparency and increase contrast', () => {
  test.skip(({browserName}) => browserName !== 'chromium', 'the media features are emulated through CDP');
  for (const feature of ['prefers-reduced-transparency', 'prefers-contrast'])
    for (const flavour of flavours)
      test(`${feature} makes ${flavour} solid`, async ({page}) => {
        await page.addInitScript(value => localStorage.setItem('doona-palette', `glass/${value}`), flavour);
        const cdp = await page.context().newCDPSession(page);
        await cdp.send('Emulation.setEmulatedMedia', {features: [{name: feature, value: feature === 'prefers-contrast' ? 'more' : 'reduce'}]});
        await page.goto('/#/nodes?provider=harbor');
        await expect(page.locator(pageCard).first()).toBeVisible();
        const opaque = {filter: 'none', alpha: 1};
        // The sidebar and top bar sit on the shell's chrome sheet; in Glass the sidebar and the bar's capsules are glass of their own.
        if (floats(flavour))
          for (const selector of ['.rp-side', '.rp-search', '.rp-actions']) expect(await surface(page, selector, '::before')).toMatchObject(opaque);
        else expect(await surface(page, '.rp-shell', '::after')).toMatchObject(opaque);
        expect(await surface(page, pageCard, '::before')).toMatchObject(opaque);
        // The card's edge is a solid border.
        expect(
          await page
            .locator('.rp-card')
            .first()
            .evaluate(element => getComputedStyle(element).borderTopWidth)
        ).toBe('1px');
        await page.getByRole('button', {name: /Group$/}).click();
        await expect(page.locator('.rp-popover').first()).toBeVisible();
        expect(await surface(page, '.rp-popover')).toMatchObject(opaque);
        if (flavour === 'clear') {
          await page.goto('/#/logs');
          await expect(page.locator('.rp-table[data-flow]')).toBeVisible();
          expect(await surface(page, '.rp-table[data-flow]')).toMatchObject(opaque);
        }
      });
});

test('a retained Glass log page holds no panel and stops reconnecting its stream', async ({page}) => {
  await page.addInitScript(() => localStorage.setItem('doona-palette', 'glass/clear'));
  const {api, requests} = await mockBackend(page);
  const runtime = await api.runtime();
  await page.route('**/api/v1/logs?*', route => {
    requests.push(route.request());
    return fulfillStream(route, [
      {id: 'ready:0', event: 'stream.ready', data: {instance_id: runtime.instance_id, observed_at: runtime.observed_at}},
      {id: 'log:1', event: 'log', data: {ts: runtime.observed_at, level: 'info', target: 'honk::dns', message: 'DNS answered', fields: null}}
    ]);
  });
  await page.clock.install();
  await page.goto('/#/logs');
  await expect(page.getByRole('rowheader').first()).toBeVisible();
  await page.locator('.rp-nav[href="#/settings"]').click();
  await expect(page.locator('main h1')).toHaveText('Settings');
  await expect(page.locator('.rp-page').filter({visible: false})).not.toHaveCount(0);
  await expectHiddenPagesIdle(page, requests, /\/logs$/);
});
