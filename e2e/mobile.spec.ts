import type {Page} from '@playwright/test';
import {hubs} from '../src/shell/routes';
import {demoRouting, demoRoutingInclude} from '../src/dae/startingRouting';
import {expect, isLive, mockBackend, routes, scrollTableToEnd, settle, test, box, loadingState} from './fixtures';

test.use({viewport: {width: 390, height: 844}});

const bar = (page: Page) => page.getByRole('navigation', {name: 'Sections'});

test('each hub opens its first page, then the page last seen in it', async ({page}) => {
  await page.goto('/#/activity');
  await expect(bar(page).getByRole('link', {name: 'Activity'})).toHaveAttribute('aria-current', 'page');
  await bar(page).getByRole('link', {name: 'Monitor'}).click();
  await expect(page).toHaveURL(/#\/connections$/);
  await page.locator('.rp-hubnav').getByText('Logs', {exact: true}).click();
  await expect(page).toHaveURL(/#\/logs$/);
  await expect(bar(page).getByRole('link', {name: 'Monitor'})).toHaveAttribute('aria-current', 'page');
  await bar(page).getByRole('link', {name: 'Routing'}).click();
  await expect(page).toHaveURL(/#\/policies$/);
  await expect(bar(page).locator('[aria-current]')).toHaveCount(1);
  await bar(page).getByRole('link', {name: 'Monitor'}).click();
  await expect(page).toHaveURL(/#\/logs$/);
  // The memory lasts the session, through a reload.
  await settle(page);
  await page.reload();
  await bar(page).getByRole('link', {name: 'Activity'}).click();
  await expect(page).toHaveURL(/#\/activity$/);
  for (const box of await bar(page)
    .getByRole('link')
    .evaluateAll(links => links.map(link => link.getBoundingClientRect())))
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
});

test.describe('every page is at most two taps away: its hub, then its page', () => {
  for (const [index, hub] of hubs.entries()) {
    for (const route of hub.pages) {
      test(route, async ({page}) => {
        await page.goto(`/#/${index ? 'activity' : 'settings'}`);
        await bar(page).getByRole('link').nth(index).click();
        const pages = page.locator('.rp-hubnav');
        await expect(pages.locator('[aria-current="page"]')).toHaveAttribute('href', `#/${hub.pages[0]}`);
        if (route !== hub.pages[0]) await pages.locator(`[href="#/${route}"]`).click();
        await expect(page).toHaveURL(new RegExp(`#/${route}$`));
        await expect(pages.locator('[aria-current="page"]')).toHaveText((await page.locator(`.rp-side .rp-nav[href="#/${route}"]`).textContent())!);
      });
    }
  }
});

test('the open hub lists its pages as links, the current one marked', async ({page}) => {
  await page.goto('/#/dns');
  const pages = page.getByRole('navigation', {name: 'Monitor'});
  await expect(pages.getByRole('link')).toHaveText(['Connections', 'Routing log', 'DNS', 'Logs', 'Events']);
  await expect(pages.getByRole('radio')).toHaveCount(0);
  await expect(pages.locator('[aria-current]')).toHaveCount(1);
  await expect(pages.getByRole('link', {name: 'DNS'})).toHaveAttribute('aria-current', 'page');
  await pages.getByRole('link', {name: 'Events'}).click();
  await expect(page).toHaveURL(/#\/events$/);
  await expect(pages.getByRole('link', {name: 'Events'})).toHaveAttribute('aria-current', 'page');
});

// A link in the heading row wraps under the title on a phone, so one that came with the page's code or the capabilities
// would push the page links down and a tap on them would miss.
test.describe('the page links under a heading with a link', () => {
  // A service worker would fetch the held chunk past the route.
  test.use({viewport: {width: 360, height: 844}, serviceWorkers: 'block'});
  test.skip(isLive, 'a live backend may offer no DNS rules');
  for (const [path, chunk, name] of [
    ['dns', 'Dns', 'DNS rules'],
    ['rules?tab=dns', 'Rules', 'DNS statistics']
  ]) {
    const staysPut = async (page: Page, release: () => void) => {
      const links = page.locator('.rp-hubnav:not([inert])');
      const loaded = page.locator('.rp-content .rp-page');
      await expect(links).toBeVisible();
      await expect(page.getByRole('link', {name, exact: true})).toBeVisible();
      const before = (await links.boundingBox())!.y;
      await expect(loaded).toHaveCount(0);
      release();
      await expect(loaded).toBeVisible();
      await expect(page.getByRole('link', {name, exact: true})).toBeVisible();
      expect((await links.boundingBox())!.y).toBe(before);
    };
    test(`stay in place on ${path} when the page's code arrives`, async ({page}) => {
      let release = () => {};
      const held = new Promise<void>(resolve => (release = resolve));
      const asked = page.waitForRequest(new RegExp(`/assets/${chunk}-[^/]*\\.js$`));
      await page.route(new RegExp(`/assets/${chunk}-[^/]*\\.js$`), async route => {
        await held;
        await route.continue();
      });
      await page.goto(`/#/${path}`);
      await asked;
      await staysPut(page, release);
    });
    test(`stay in place on ${path} when the capabilities arrive`, async ({page}) => {
      await page.goto(`/?slow=2000#/${path}`);
      await staysPut(page, () => {});
    });
  }
  test('the heading link of the page it led to does not take over its focus', async ({page}) => {
    await page.goto('/#/dns');
    await page.getByRole('link', {name: 'DNS rules', exact: true}).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('link', {name: 'DNS statistics', exact: true})).toBeVisible();
    await expect(page.getByRole('link', {name: 'DNS statistics', exact: true})).not.toBeFocused();
  });
});

test('another page opens at its top, while a change within the page keeps the scroll position', async ({page}) => {
  if (!isLive) {
    const backend = await mockBackend(page);
    backend.handlers['GET config'] = async () => {
      await new Promise(resolve => setTimeout(resolve, 800));
      const config = await backend.api.config();
      return {
        ...config,
        sources: config.sources.map(source =>
          source.kind === 'main' ? {...source, content: demoRouting} : source.id === 'src-rules' ? {...source, content: demoRoutingInclude} : source
        )
      };
    };
  }
  await page.goto('/#/activity');
  // The page's own reads add cards above the reader's place, and WebKit moves the offset with them; the change under test
  // starts from the settled page.
  if (!isLive) await expect(page.getByRole('region', {name: 'Getting started'})).toBeVisible();
  // The tiles fill in as their reads arrive, so the page may not reach 400 px on the first try.
  await expect.poll(() => page.evaluate(() => (scrollTo(0, 400), scrollY))).toBe(400);
  await page.evaluate(() => {
    location.hash = '#/activity?unused=1';
  });
  await expect(page).toHaveURL(/unused=1$/);
  if (!isLive) await expect(page.getByRole('region', {name: 'Getting started'})).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(400);
  await bar(page).getByRole('link', {name: 'Monitor'}).click();
  await expect(page).toHaveURL(/#\/connections$/);
  // The page switch commits after the address changes.
  await expect(page.getByRole('heading', {level: 1})).toHaveText('Connections');
  // Tall enough that keeping the old offset would have left it at 400; WebKit fills the rows in a little later. A live
  // backend may have no connections to fill the page.
  if (!isLive) await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 400)).toBe(true);
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('Back and Forward return a page to where it was left, while a link still opens at the top', async ({page}) => {
  test.skip(isLive, 'The page must be taller than the viewport, which the demo’s connections make it');
  await page.goto('/#/activity');
  // A page still loading changes its height, which can pull the reading position back to the top before it is left.
  // The startup frame has no bottom bar, so the bar showing means the shell has replaced it.
  await expect(bar(page).getByRole('link', {name: 'Activity'})).toBeVisible();
  await expect(page.locator(`.rp-content ${loadingState}`)).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (scrollTo(0, 400), scrollY))).toBe(400);
  await bar(page).getByRole('link', {name: 'Monitor'}).click();
  await expect(page).toHaveURL(/#\/connections$/);
  // The address changes before the switch commits; the bar marks the new page in the same commit that shows it.
  await expect(bar(page).getByRole('link', {name: 'Monitor'})).toHaveAttribute('aria-current', 'page');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollHeight > innerHeight + 300)).toBe(true);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  await page.evaluate(() => scrollTo(0, 300));
  await page.goBack();
  await expect(page).toHaveURL(/#\/activity$/);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(400);
  await page.goForward();
  await expect(page).toHaveURL(/#\/connections$/);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(300);
  await bar(page).getByRole('link', {name: 'Activity'}).click();
  await expect(page).toHaveURL(/#\/activity$/);
  await expect(bar(page).getByRole('link', {name: 'Activity'})).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('.rp-content > *').first()).toBeVisible();
  expect(await page.evaluate(() => scrollY)).toBe(0);
});

test('the bottom bar leaves the end of the page uncovered', async ({page}) => {
  await page.goto('/#/overview');
  await expect(page.locator('.rp-content > *').first()).toBeVisible();
  await expect(page.locator(`.rp-content ${loadingState}`)).toHaveCount(0);
  // Long enough to scroll, so the bar would sit over the end of the page without the reserved space.
  expect(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight)).toBe(true);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  const {content, top} = await page.evaluate(() => ({
    content: document.querySelector('.rp-content')!.getBoundingClientRect().bottom,
    top: document.querySelector('.rp-hubbar')!.getBoundingClientRect().top
  }));
  expect(content).toBeLessThanOrEqual(top);
});

test('language, theme and palette are each two taps away in the overflow menu', async ({page}) => {
  await page.goto('/#/overview');
  const top = page.locator('.rp-top');
  await expect(top.getByRole('button', {name: 'Search'})).toBeVisible();
  await expect(top.getByRole('button', {name: 'Refresh'})).toBeVisible();
  // Reload lives in the overflow menu on a phone, beside the backend entry.
  await expect(top.getByRole('button', {name: 'Reload honk'})).toBeHidden();
  for (const name of ['Language', 'Palette']) await expect(top.getByRole('button', {name, exact: true})).toBeHidden();
  const more = top.getByRole('button', {name: 'More options'});
  const report = top.getByRole('link', {name: 'Report a problem', exact: true});
  await expect(report).toHaveText('');
  const [moreRect, reportRect, firstRect] = [await box(more), await box(report), await box(top.locator('.rp-actions button:visible').first())];
  expect(moreRect.x + moreRect.width).toBeGreaterThan((await box(top)).width - 24);
  expect(reportRect.x + reportRect.width).toBeLessThanOrEqual(firstRect.x);
  // The menu is four short rows, each naming its current value, then Reload honk and the Backend row; a row opens its
  // choices in the same popover.
  await more.click();
  await expect(page.getByRole('menuitem')).toHaveText([
    'LanguageEnglish',
    'ThemeLight',
    'PaletteRosé Pine Moon',
    'Switch configurationBackup 1',
    'Reload honk',
    'Backend'
  ]);
  // Reload from the menu still asks first.
  await page.getByRole('menuitem', {name: 'Reload honk'}).click();
  const confirm = page.getByRole('dialog', {name: 'Reload honk?'});
  await confirm.getByRole('button', {name: 'Cancel', exact: true}).click();
  await expect(confirm).toHaveCount(0);
  const pick = async (row: string, item: string) => {
    await more.click();
    await page.getByRole('menuitem', {name: row}).click();
    // A palette's name continues with its variants, so the name only has to start with the item.
    const choice = page.getByRole('menuitemradio', {name: new RegExp(`^${item}`)});
    const {x, width} = await box(choice);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(390);
    await choice.click();
    await expect(page.getByRole('menu')).toHaveCount(0);
  };
  await pick('Theme', 'Dark');
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dark');
  await pick('Palette', 'Nord');
  await expect(page.locator('html')).toHaveAttribute('data-family', 'nord');
  await pick('Language', '简体中文');
  await expect(top.getByRole('button', {name: '更多选项'})).toBeVisible();
});

// The fixtures store a light scheme; only the system setting follows the emulated one.
test.describe('with the scheme left to the system', () => {
  test.use({storage: {'doona-scheme': 'system'}});

  test('the overflow menu draws every row icon at the same size, whatever the scheme', async ({page}) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({colorScheme: scheme});
      await settle(page);
      await page.goto('/#/overview');
      await expect(page.locator('html')).toHaveAttribute('data-scheme', scheme);
      await page.locator('.rp-top').getByRole('button', {name: 'More options'}).click();
      const icons = page.locator('.rp-subitem .ic > *');
      await expect(icons).toHaveCount(6);
      // Read until every icon settles: one read right after the menu opened once caught an icon 10px wide in CI.
      await expect
        .poll(() => icons.evaluateAll(els => els.map(el => [el.getBoundingClientRect().width, el.getBoundingClientRect().height])))
        .toEqual(Array(6).fill([16, 16]));
      await page.keyboard.press('Escape');
    }
  });
});

test('the overflow menu opens and leaves a submenu by keyboard', async ({page}) => {
  await page.goto('/#/overview');
  await page.locator('.rp-top').getByRole('button', {name: 'More options'}).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menuitem', {name: 'Language'})).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('menu', {name: 'Theme'})).toBeVisible();
  await expect(page.getByRole('menuitemradio', {name: 'Light'})).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('menuitem', {name: 'Theme'})).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('menu', {name: 'Palette'})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menuitem', {name: 'Palette'})).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test.describe('between phone and desktop widths', () => {
  test.use({viewport: {width: 800, height: 700}});
  test('a submenu opens beside its row and stays on screen', async ({page}) => {
    await page.goto('/#/overview');
    await page.locator('.rp-top').getByRole('button', {name: 'More options'}).click();
    await page.getByRole('menuitem', {name: 'Palette'}).click();
    await expect(page.getByRole('menu')).toHaveCount(2);
    const {x, width} = await box(page.getByRole('menu', {name: 'Palette'}));
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x + width).toBeLessThanOrEqual(800);
    await page.getByRole('menuitemradio', {name: /^Nord/}).click();
    await expect(page.locator('html')).toHaveAttribute('data-family', 'nord');
  });
});

for (const width of [320, 360])
  for (const lang of ['en', 'zh-TW', 'zh-CN'])
    test.describe(`${width}px ${lang} top bar`, () => {
      test.use({viewport: {width, height: 700}, storage: {'doona-lang': lang}});
      test('fits on one row without truncating', async ({page}) => {
        await page.goto('/#/overview');
        await expect(page.locator('.rp-top .rp-narrow-only button')).toBeVisible();
        const layout = await page.locator('.rp-top').evaluate(top => {
          const bounds = top.getBoundingClientRect();
          const visible = [...top.querySelectorAll<HTMLElement>('button, .rp-brand-text > span')].filter(el => el.getClientRects().length);
          return {
            height: bounds.height,
            inside: visible.every(el => {
              const box = el.getBoundingClientRect();
              return box.left >= bounds.left && box.right <= bounds.right && el.scrollWidth <= el.clientWidth + 1;
            })
          };
        });
        expect(layout.height).toBe(64);
        expect(layout.inside).toBe(true);
      });
    });

// The wordmark hides below the width the bar needs with it; every width up to the version's return must fit, with the
// short name and with the long one a honk leaves for the session.
for (const lang of ['en', 'zh-TW', 'zh-CN'])
  test.describe(`${lang} top bar from 320px to 400px`, () => {
    test.use({viewport: {width: 400, height: 700}, storage: {'doona-lang': lang}});
    test('never pushes the page sideways', async ({page}) => {
      await page.goto('/#/overview');
      await expect(page.locator('.rp-top .rp-narrow-only button')).toBeVisible();
      const sweep = async (name: string) => {
        for (let width = 320; width <= 400; width += 4) {
          await page.setViewportSize({width, height: 700});
          const overflow = await page.evaluate(() => {
            const top = document.querySelector<HTMLElement>('.rp-top')!;
            const right = top.getBoundingClientRect().right;
            const visible = [...top.querySelectorAll<HTMLElement>('button, .rp-brand-text > span')].filter(el => el.getClientRects().length);
            return Math.max(
              document.documentElement.scrollWidth - document.documentElement.clientWidth,
              ...visible.map(el => el.getBoundingClientRect().right - right)
            );
          });
          expect(overflow, `${name} at ${width}px`).toBeLessThanOrEqual(0);
        }
      };
      await sweep('doona');
      await page.locator('.rp-brand').click();
      const duck = page.getByRole('dialog').locator('.rp-about-duck');
      for (let i = 0; i < 5; i++) await duck.click();
      await page.keyboard.press('Escape');
      await expect(page.locator('.rp-brand .rp-brand-text > span').first()).toHaveText('doooooona');
      await sweep('doooooona');
    });
  });

test('the About dialog shows the doona version on a phone, where the top bar leaves it out', async ({page}) => {
  await page.goto('/#/overview');
  const brand = page.locator('button.rp-brand');
  await expect(brand).toBeVisible();
  await expect(brand.locator('.rp-brand-version')).toBeHidden();
  await brand.click();
  const version = page.getByRole('dialog').locator('.rp-brand-version');
  await expect(version).toBeVisible();
  await expect(version).toHaveText(/^v\d+\.\d+\.\d+/);
});

test.describe('desktop', () => {
  test.use({viewport: {width: 1280, height: 900}});
  test('moving between pages in the side navigation adds history entries that Back retraces', async ({page}) => {
    await page.goto('logo.svg');
    await page.goto('/#/overview');
    const nav = (route: string) => page.locator(`.rp-side .rp-nav[href="#/${route}"]`);
    for (const route of ['dns', 'rules', 'policies']) {
      await nav(route).click();
      await expect(page).toHaveURL(new RegExp(`#/${route}$`));
    }
    for (const back of [/#\/rules$/, /#\/dns$/, /#\/overview$/, /\/logo\.svg$/]) {
      await page.goBack();
      await expect(page).toHaveURL(back);
    }
  });
  test('groups the side navigation into the four hubs and hides the phone navigation', async ({page}) => {
    await page.goto('/#/overview');
    const sections = page.locator('.rp-side [data-group]');
    await expect(sections).toHaveCount(4);
    expect(await sections.getByRole('heading', {level: 3}).allTextContents()).toEqual(['Activity', 'Monitor', 'Routing', 'Settings']);
    for (const [index, hub] of hubs.entries())
      expect(
        await sections
          .nth(index)
          .locator('.rp-nav')
          .evaluateAll(links => links.map(link => link.getAttribute('href')))
      ).toEqual(hub.pages.map(route => `#/${route}`));
    await expect(page.locator('.rp-hubbar')).toBeHidden();
    await expect(page.locator('.rp-hubnav')).toBeHidden();
    // Page actions stay separate buttons.
    const content = page.locator('.rp-content');
    for (const name of ['Export state JSON', 'Reload', ...(isLive ? [] : ['Suspend'])])
      await expect(content.getByRole('button', {name, exact: true})).toBeVisible();
    await expect(content.getByRole('button', {name: 'More actions'})).toBeHidden();
    // The top bar keeps its separate language, palette and theme controls.
    const top = page.locator('.rp-top');
    for (const name of ['Language', 'Palette']) await expect(top.getByRole('button', {name, exact: true})).toBeVisible();
    await expect(top.getByRole('button', {name: /^Theme: /})).toBeVisible();
    await expect(top.locator('.rp-vrule')).toBeVisible();
    await expect(top.getByRole('button', {name: 'More options'})).toBeHidden();
  });
});

for (const [scheme, palette] of [
  ['light', 'rose-pine/main'],
  ['dark', 'rose-pine/main'],
  ['dark', 'glass/clear']
]) {
  test.describe(`${scheme} ${palette}`, () => {
    test.use({storage: {'doona-scheme': scheme, 'doona-palette': palette}});
    test('tabs contain wrapped labels and their selection marker at phone width', async ({page}) => {
      for (const route of ['rules', 'config']) {
        await page.goto('/#/' + route);
        const bar = page.locator('.rp-tabbar:visible').first();
        await expect(bar.getByRole('tab').first()).toBeVisible();
        const bounds = await bar.getByRole('tab').evaluateAll(tabs =>
          tabs.map(tab => {
            const box = tab.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(tab);
            const text = range.getBoundingClientRect();
            return {top: text.top - box.top, bottom: box.bottom - text.bottom};
          })
        );
        for (const boundsOfTab of bounds) {
          expect(boundsOfTab.top).toBeGreaterThanOrEqual(0);
          expect(boundsOfTab.bottom).toBeGreaterThanOrEqual(0);
        }
        const selected = await bar.locator('[data-selected]').boundingBox();
        const marker = await bar.locator('.rp-slider').boundingBox();
        expect(marker!.height).toBeGreaterThanOrEqual(selected!.height - 1);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
      }
    });

    test('diagnostic prose wraps and empty tables stay centered while scrolled', async ({page}) => {
      test.skip(isLive, 'Requires injected diagnostic prose and an empty DNS cache');
      const backend = await mockBackend(page);
      const config = await backend.api.config();
      const message = 'duplicate endpoint identity; retaining the first usable entry ' + 'identifier'.repeat(12);
      config.diagnostics = [
        {level: 'warning', message, source_id: config.sources[0].id, line: null, column: null, span: null, code: 'duplicate-subscription-entry'}
      ];
      delete config['x-honk'];
      backend.handlers['GET config'] = async () => config;
      const cache = await backend.api.dnsCache();
      backend.handlers['GET dns/cache'] = async () => ({...cache, total: 0, entries: []});
      await page.goto('/#/config?tab=source');
      const list = page.getByRole('grid', {name: 'Diagnostics'});
      const backendText = list.getByText(message, {exact: true});
      await expect(backendText).toBeVisible();
      const prose = await backendText.evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        const box = el.closest('[role=rowheader]')!.getBoundingClientRect();
        return {lines: range.getClientRects().length, contained: [...range.getClientRects()].every(rect => rect.left >= box.left && rect.right <= box.right)};
      });
      expect(prose.lines).toBeGreaterThan(1);
      expect(prose.contained).toBe(true);
      await page.goto('/#/dns?tab=cache');
      const empty = page.getByText('No cache entries', {exact: true});
      const table = page.locator('.rp-table', {has: empty});
      await expect(empty).toBeVisible();
      for (const scroll of [false, true]) {
        if (scroll)
          await table.evaluate(el => {
            el.scrollLeft = el.scrollWidth;
          });
        const offset = await empty.evaluate(el => {
          const viewport = el.closest('.rp-table')!.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(el);
          const text = range.getBoundingClientRect();
          return Math.abs((text.left + text.right) / 2 - (viewport.left + viewport.right) / 2);
        });
        expect(offset).toBeLessThanOrEqual(2);
      }
    });
  });
}

// A press that drifts a few pixels still opens the page: a link in button dress is not dragged, and its label is not
// selected on the way.
test.describe('390px page links', () => {
  test.use({viewport: {width: 390, height: 844}});
  test('a press that moves before release still navigates and selects no text', async ({page}) => {
    const hub = hubs.find(item => item.pages.length > 1)!;
    await page.goto(`/#/${hub.pages[0]}`);
    // The startup Skeleton draws inert page links first; the press goes to the shell's own.
    const link = page.locator('.rp-hubnav:not([inert]) .rp-btn').nth(1);
    await expect(link).toHaveAttribute('draggable', 'false');
    const at = (await link.boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.mouse.move(at.x + at.width / 2 + 8, at.y + at.height / 2, {steps: 4});
    await page.mouse.up();
    await expect(page).toHaveURL(new RegExp(`#/${hub.pages[1]}$`));
    expect(await page.evaluate(() => String(getSelection()))).toBe('');
  });
});

// A common phone width: every hub's pages are reachable in every language. A wide set wraps inside
// the navigation, never the page, and every page name stays complete.
test.describe('360px', () => {
  test.use({viewport: {width: 360, height: 780}});
  for (const lang of ['en', 'zh-TW', 'zh-CN'])
    test.describe(lang, () => {
      test.use({storage: {'doona-lang': lang}});
      test('every hub reaches all its pages above the content without scrolling the page sideways', async ({page}) => {
        for (const hub of hubs) {
          for (const route of hub.pages) {
            await page.goto(`/#/${route}`);
            await expect(page.locator('.rp-hubnav .rp-btn')).toHaveCount(hub.pages.length);
            const strip = () =>
              page.locator('.rp-hubnav').evaluate(nav => {
                const box = nav.getBoundingClientRect();
                const seg = nav.querySelector<HTMLElement>('.rp-page-links')!;
                const current = nav.querySelector('[aria-current="page"]')!.getBoundingClientRect();
                return {
                  visible: current.left >= box.left - 1 && current.right <= box.right + 1,
                  contained: seg.scrollWidth <= seg.clientWidth && [...seg.children].every(el => el.scrollWidth <= el.clientWidth),
                  pageScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth
                };
              });
            await expect.poll(async () => (await strip()).visible, {message: `${hub.id} ${route}`}).toBe(true);
            expect(await strip(), `${hub.id} ${route}`).toMatchObject({contained: true, pageScroll: 0});
          }
        }
      });
    });
});

// The narrowest supported phone: every page fits without scrolling sideways.
test.describe('320px', () => {
  test.use({viewport: {width: 320, height: 640}});
  for (const route of routes) {
    test(`no horizontal overflow on ${route}`, async ({page}) => {
      await page.goto(`/#/${route}`);
      await expect(page.locator('.rp-content > *').first()).toBeVisible();
      // WebKit's per-page load check: the page is the current one and has finished loading.
      if (route !== 'flows') await expect(page.locator(`.rp-nav[href="#/${route}"]`)).toHaveAttribute('aria-current', 'page');
      await expect(page.locator(`.rp-content ${loadingState}`)).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  }
});

// A common phone width: every page's controls lie on screen or inside something that scrolls sideways, and actions a
// toolbar collapses on a phone stay one menu away.
test.describe('360px actions', () => {
  test.use({viewport: {width: 360, height: 740}});
  for (const route of routes)
    test(`every control on ${route} is reachable`, async ({page}) => {
      await page.goto(`/#/${route}`);
      await expect(page.locator('.rp-content > *').first()).toBeVisible();
      await expect(page.locator(`.rp-hubnav [href="#/${route}"]`)).toHaveAttribute('aria-current', 'page');
      const stranded = await page.locator('.rp-content').evaluate(content =>
        [...content.querySelectorAll<HTMLElement>('button, a[href]')]
          .filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden')
          .filter(el => {
            for (let up = el.parentElement; up && up !== content; up = up.parentElement)
              if (/auto|scroll/.test(getComputedStyle(up).overflowX) && up.scrollWidth > up.clientWidth) return false;
            const box = el.getBoundingClientRect();
            return box.left < 0 || box.right > innerWidth;
          })
          .map(el => el.getAttribute('aria-label') ?? el.textContent)
      );
      expect(stranded).toEqual([]);
    });

  test('moving between hubs and their pages adds history entries that Back retraces', async ({page}) => {
    // A same-origin page before the app stands for wherever the user came from.
    await page.goto('logo.svg');
    await page.goto('/#/overview');
    await expect(bar(page).getByRole('link', {name: 'Activity'})).toHaveAttribute('aria-current', 'page');
    const pages = page.locator('.rp-hubnav');
    await bar(page).getByRole('link', {name: 'Monitor', exact: true}).click();
    await expect(page).toHaveURL(/#\/connections$/);
    await pages.getByRole('link', {name: 'DNS', exact: true}).click();
    await expect(page).toHaveURL(/#\/dns$/);
    await page.getByRole('tab', {name: 'Cache', exact: true}).click();
    await expect(page).toHaveURL(/#\/dns\?tab=cache$/);
    await bar(page).getByRole('link', {name: 'Routing', exact: true}).click();
    await expect(page).toHaveURL(/#\/policies$/);
    // The page already open adds no entry.
    const entries = await page.evaluate(() => history.length);
    await pages.getByRole('link', {name: 'Policies', exact: true}).click();
    expect(await page.evaluate(() => history.length)).toBe(entries);
    await pages.getByRole('link', {name: 'Rules', exact: true}).click();
    await expect(page).toHaveURL(/#\/rules$/);
    for (const back of [/#\/policies$/, /#\/dns\?tab=cache$/, /#\/dns$/, /#\/connections$/, /#\/overview$/, /\/logo\.svg$/]) {
      await page.goBack();
      await expect(page).toHaveURL(back);
    }
  });

  test('toolbar actions past the first move into a menu', async ({page}) => {
    test.skip(isLive, 'The menus list Suspend and Load older records, which depend on the backend’s capabilities and records');
    for (const [route, visible, collapsed] of [
      ['dns?tab=log', 'Refresh', ['Export CSV', 'Recording settings', 'Load older records']],
      ['logs', 'Clear', ['Export', 'Recording settings']],
      ['overview', 'Export state JSON', ['Reload', 'Suspend']]
    ] as const) {
      await page.goto(`/#/${route}`);
      const content = page.locator('.rp-content');
      // The search fields carry a Clear button of their own, and the DNS log repeats Load older records at its end.
      const action = (name: string) => content.locator('button.rp-btn:not(.rp-narrow-only button)').filter({hasText: new RegExp(`^${name}$`), visible: true});
      await expect(action(visible)).toBeVisible();
      for (const name of collapsed) await expect(action(name)).toBeHidden();
      await content.getByRole('button', {name: 'More actions'}).click();
      // A disabled item also says why under its label, so only the labels are compared.
      await expect(page.getByRole('menu', {name: 'More actions'}).getByRole('menuitem').locator('[slot="label"]')).toHaveText([...collapsed]);
      await page.keyboard.press('Escape');
    }
    await page.goto('/#/logs');
    await expect(page.locator('.rp-table:visible [role=row]').nth(1)).toBeVisible();
    await page.locator('.rp-content').getByRole('button', {name: 'More actions'}).click();
    const download = page.waitForEvent('download');
    await page.getByRole('menuitem', {name: 'Export'}).click();
    expect((await download).suggestedFilename()).toMatch(/\.(json|jsonl|txt|log|csv)$/);
  });
});

// Key-value facts split into two columns on a phone as long as each keeps 128px, and stack only on a card too
// narrow for that; wider screens keep the 176px columns.
for (const [width, columns] of [
  [360, 2],
  [390, 2],
  [1280, 1]
] as const)
  test.describe(`${width}px facts`, () => {
    test.use({viewport: {width, height: 800}});
    test(`the overview traffic counters use ${columns} columns`, async ({page}) => {
      await page.goto('/#/overview');
      const kv = page.locator('main .rp-kv:not(.inline)').nth(1);
      await expect(kv.locator('.v').first()).toBeVisible();
      const tops = await kv.locator(':scope > div').evaluateAll(cells => cells.map(cell => cell.getBoundingClientRect().top));
      expect(tops.filter(top => top === tops[0])).toHaveLength(columns);
    });
  });

// The installed iOS app runs in WebKit: a tap into a read-only source must not look like an edit, and says why.
test.describe('on a touch screen', () => {
  test.use({hasTouch: true, isMobile: true});
  test('a tap into a read-only source draws no caret or active line and shows the read-only notice', async ({page}) => {
    test.skip(isLive, 'The source and its path are the demo’s');
    await page.goto('/#/config?tab=source&source=src-generated');
    const editor = page.locator('.cm-content[aria-label="/var/lib/honk/generated/backup.dae"]');
    await expect(editor).toContainText('backup');
    await editor.tap();
    await expect(page.locator('.rp-toast.info', {hasText: 'This file is read-only'})).toBeVisible();
    await expect(page.locator('.cm-cursorLayer')).toHaveCount(0);
    await expect(page.locator('.cm-activeLine')).toHaveCount(0);
  });
});

// Each case gives the reason under the disabled action, in view on a phone and named as the button's description.
async function expectReason(page: Page, button: ReturnType<Page['getByRole']>, reason: string) {
  await expect(button).toBeDisabled();
  const line = page.getByText(reason, {exact: true});
  await expect(line).toBeVisible();
  await expect(button).toHaveAccessibleDescription(reason);
  const rect = await box(line);
  expect(rect.x + rect.width).toBeLessThanOrEqual(390);
  return line;
}

test('the DNS cache says in view that the backend cannot clear or delete entries', async ({page}) => {
  test.skip(isLive, 'Requires DNS cache entries with flush and deletion capabilities disabled');
  const backend = await mockBackend(page);
  backend.capabilities.resources.dns_cache.flush = false;
  backend.capabilities.resources.dns_cache.delete_entry = false;
  await page.goto('/#/dns?tab=cache');
  await expectReason(page, page.getByRole('button', {name: 'Clear all cache', exact: true}), 'This backend does not support clearing the cache');
  // The rows' Delete buttons share one line above the table, in view without scrolling through it.
  const grid = page.getByRole('grid', {name: 'Cache', exact: true});
  const line = page.getByText('This backend does not support deleting cache entries', {exact: true});
  await expect(line).toBeVisible();
  expect((await box(line)).y).toBeLessThan((await box(grid)).y);
  // The Delete column sits past the phone's width until the table is scrolled sideways.
  await scrollTableToEnd(grid);
  await expectReason(page, grid.getByRole('button', {name: /^Delete the /}).first(), 'This backend does not support deleting cache entries');
});

test('the outbound mode keeps Apply disabled without a line until a mode is picked', async ({page}) => {
  await page.goto('/#/activity');
  const apply = page.locator('[data-instance="exit"]').getByRole('button', {name: 'Apply', exact: true});
  await expect(apply).toBeDisabled();
  await expect(page.getByText('No changes to apply', {exact: true})).toHaveCount(0);
  // On a phone the outbound card's mode control is its picker.
  await page
    .locator('[data-instance="exit"]')
    .getByRole('button', {name: /Outbound mode/})
    .click();
  await page.getByRole('option', {name: 'Direct', exact: true}).click();
  await expect(apply).toBeEnabled();
});

test('a first run shows no profile actions until a backend is saved', async ({page}) => {
  test.skip(isLive, 'A live run starts from a saved profile');
  await page.goto('/#/settings');
  await expect(page.getByRole('button', {name: 'Use demo data', exact: true})).toBeVisible();
  for (const name of ['Add profile', 'Rename profile', 'Delete profile']) await expect(page.getByRole('button', {name, exact: true})).toHaveCount(0);
});

test('the route trace says what it lacks until a destination and port are given', async ({page}) => {
  await page.goto('/#/rules?tab=trace');
  const run = page.getByRole('button', {name: 'Run trace', exact: true});
  const line = await expectReason(page, run, 'Enter a domain or destination IP.');
  await page.getByLabel('Domain', {exact: true}).fill('example.com');
  await expect(line).toHaveCount(0);
  const port = page.getByRole('textbox', {name: 'Destination port', exact: true});
  await port.fill('');
  await port.blur();
  await expect(run).toHaveAccessibleDescription('Ports must be integers from 1 to 65535.');
  await port.fill('443');
  await expect(run).toBeEnabled();
  await expect(page.getByText('Ports must be integers from 1 to 65535.', {exact: true})).toHaveCount(0);
});

// A large group's tiles scroll in a panel and a small group's sit in a plain grid; both follow one column rule and fit the
// demo's names whole, a small group's two tiles taking the large group's first two columns and leaving the rest of the
// row empty, and the panel keeps the grid's 8px gap between its last column and the scrollbar, which on a phone is drawn
// over the content.
for (const [width, columns] of [
  [390, 1],
  [440, 1],
  [1440, 4]
]) {
  test.describe(`${width}px node grids`, () => {
    test.use({viewport: {width, height: 900}, storage: {'doona-lang': 'zh-TW'}});
    test('a large group lines up with a small one and keeps its tiles off the scrollbar', async ({page}) => {
      test.skip(isLive, 'The groups and their names are the demo’s');
      await page.goto('/#/policies?group=gaming');
      await expect(page.getByRole('region', {name: 'gaming', exact: true}).locator('.rp-node').first()).toBeVisible();
      const large = page.getByRole('region', {name: 'backup'});
      await large.scrollIntoViewIfNeeded();
      // An automatic group shows its members once opened.
      await large.getByRole('button', {name: /^目前/}).click();
      const panel = large.locator('.rp-nodegrid');
      await expect(panel.locator('.rp-node').first()).toBeVisible();
      const m = await page.evaluate(() => {
        const panel = document.querySelector('[aria-label="backup"] .rp-nodegrid')!;
        const small = document.querySelector('[aria-label="gaming"] .rp-nodes')!;
        const edges = (tiles: NodeListOf<Element>) => {
          const boxes = [...tiles].map(t => t.getBoundingClientRect());
          const top = Math.min(...boxes.map(b => b.top));
          const row = boxes.filter(b => b.top === top);
          return {
            left: Math.min(...row.map(b => b.left)),
            right: Math.max(...row.map(b => b.right)),
            width: row[0].width,
            columns: row.length,
            row: row.map(b => ({left: b.left}))
          };
        };
        const range = document.createRange();
        const cut = [...document.querySelectorAll<HTMLElement>('.rp-node .n')].filter(n => {
          range.selectNodeContents(n);
          return range.getBoundingClientRect().width > n.clientWidth + 0.5;
        });
        const box = panel.getBoundingClientRect();
        return {
          inner: box.left + panel.clientLeft + panel.clientWidth,
          large: edges(panel.querySelectorAll('.rp-node')),
          small: edges(small.querySelectorAll('.rp-node')),
          cut: cut.map(n => n.textContent)
        };
      });
      expect(m.inner - m.large.right).toBeGreaterThanOrEqual(8);
      expect(m.large.columns).toBe(columns);
      expect(m.small.columns).toBe(Math.min(columns, 2));
      expect(Math.abs(m.large.width - m.small.width)).toBeLessThanOrEqual(1);
      for (const [index, tile] of m.small.row.entries()) expect(Math.abs(m.large.row[index].left - tile.left)).toBeLessThanOrEqual(columns === 1 ? 0.5 : 1);
      expect(m.cut).toEqual([]);
    });
  });
}

// A touch browser's own tap highlight is a square box that ignores the control's radius, so it is off everywhere and
// each control shows its own press, after S2: a fill on its own box, or the selected shape for the bottom bar, and the
// `pressScale` sink. Chromium holds a real touch; Playwright cannot hold one in WebKit, so it gets a touch pointer's
// events, which React Aria reads the same way.
const pressCases: {name: string; width: number; route: string; target: string; layer?: string; shape?: string; open?: string}[] = [
  {name: 'button', width: 390, route: 'config', target: '.rp-content .rp-btn:not(.icon, .quiet, .rp-seg .rp-btn, [aria-current])'},
  {name: 'icon button', width: 390, route: 'overview', target: '.rp-top .rp-btn.icon'},
  {name: 'tab', width: 390, route: 'config', target: '.rp-tab:not([data-selected])'},
  {name: 'segment', width: 390, route: 'rules', target: '.rp-seg .rp-btn:not([data-selected])'},
  {name: 'side navigation link', width: 1280, route: 'rules', target: '.rp-nav:not([aria-current])'},
  {
    name: 'bottom bar item',
    width: 390,
    route: 'overview',
    target: '.rp-hubbar > a:not([aria-current])',
    layer: '.rp-hubbar-pill',
    shape: '.rp-hubbar > [aria-current] .rp-hubbar-pill'
  },
  {name: 'menu item', width: 390, route: 'overview', open: '.rp-top button[aria-label="More options"]', target: '[role=menuitem].rp-item'},
  {name: 'list row', width: 390, route: 'connections?tab=list', target: '.rp-table [role=row][data-react-aria-pressable]'},
  {name: 'picker', width: 390, route: 'settings', target: '.rp-selectbtn:not([disabled])'}
];
for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  for (const width of [390, 1280]) {
    test.describe(`a held press at ${width}px, ${reducedMotion} motion`, () => {
      test.use({viewport: {width, height: 844}, hasTouch: true, isMobile: true, reducedMotion});
      for (const c of pressCases.filter(c => c.width === width)) {
        test(`a ${c.name} shows its own rounded press`, async ({page, browserName}) => {
          await page.goto('/#/' + c.route);
          if (c.open) await page.locator(c.open).filter({visible: true}).first().tap();
          const target = page.locator(c.target).filter({visible: true}).first();
          // Clear of the fixed top and bottom bars, which would take the touch.
          await target.evaluate(el => el.scrollIntoView({block: 'center'}));
          const layer = c.layer ? target.locator(c.layer) : target;
          const look = () =>
            layer.evaluate(el => {
              const style = getComputedStyle(el);
              return {transform: style.transform, background: style.backgroundColor, radius: style.borderRadius};
            });
          await settle(page);
          const rest = await look();
          expect(await target.evaluate(el => getComputedStyle(el).getPropertyValue('-webkit-tap-highlight-color'))).toBe('rgba(0, 0, 0, 0)');
          const {x, y, width: w, height: h} = (await target.boundingBox())!;
          // A wide table row runs past the screen; the touch lands in its visible part.
          const at = {x: Math.round(x + (Math.min(x + w, width) - x) / 2), y: Math.round(y + h / 2)};
          const cdp = browserName === 'chromium' ? await page.context().newCDPSession(page) : null;
          const touch = (type: string) =>
            page.evaluate(
              ({type, at}) => {
                const init = {bubbles: true, cancelable: true, composed: true, pointerId: 7, pointerType: 'touch', isPrimary: true};
                const point = {clientX: at.x, clientY: at.y, button: 0, buttons: type === 'pointerdown' ? 1 : 0, width: 10, height: 10, pressure: 0.5};
                document.elementFromPoint(at.x, at.y)!.dispatchEvent(new PointerEvent(type, {...init, ...point}));
              },
              {type, at}
            );
          if (cdp) await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [at]});
          else await touch('pointerdown');
          await expect(target).toHaveAttribute('data-pressed');
          // Table rows take the fill only, as in S2; with reduced motion every control does.
          const sinks = c.name !== 'list row' && reducedMotion === 'no-preference';
          if (sinks) await expect.poll(async () => (await look()).transform).toContain('matrix3d');
          else await expect.poll(async () => (await look()).background).not.toBe(rest.background);
          const pressed = await look();
          if (!sinks) expect(pressed.transform).toBe(rest.transform);
          // The pressed layer keeps the control's own radius (the bottom bar's, its selected pill's).
          const shape = c.shape ? await page.locator(c.shape).evaluate(el => getComputedStyle(el).borderRadius) : rest.radius;
          expect(pressed.radius).toBe(shape);
          if (c.name !== 'list row') expect(pressed.radius).not.toBe('0px');
          if (cdp) await cdp.send('Input.dispatchTouchEvent', {type: 'touchCancel', touchPoints: []});
          else await touch('pointercancel');
          await expect(target).not.toHaveAttribute('data-pressed');
        });
      }
    });
  }
}
