import {test, expect, expectLoadFailures, fontFamilies, mockBackend, query} from './fixtures';

for (const lang of ['zh-TW', 'zh-CN', 'en']) {
  test(`Noto slices are self-hosted and retain the ${lang} font stack`, async ({page}) => {
    await mockBackend(page);
    await page.addInitScript(lang => localStorage.setItem('doona-lang', lang), lang);
    const fonts = new Set<string>();
    page.on('request', request => {
      if (request.resourceType() === 'font') fonts.add(request.url());
    });
    await page.goto('/#/settings');
    await expect(page.locator('#settings-backend')).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const family = lang === 'zh-CN' ? ['Noto Sans SC', 'Noto Sans TC'] : ['Noto Sans TC'];
    const stacks = await page.locator('body, h1, h2, h3').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).fontFamily));
    const expected = ['Twemoji Country Flags', ...family, 'system-ui', 'sans-serif'];
    expect(stacks.every(stack => fontFamilies(stack).join('|') === expected.join('|'))).toBe(true);
    const faces = await page.evaluate(() =>
      [...document.fonts]
        .filter(face => face.family.includes('Noto Sans'))
        .map(face => ({weight: face.weight, display: face.display, range: face.unicodeRange}))
    );
    expect(faces.length).toBeGreaterThan(1);
    expect(faces.every(face => face.weight === '100 900' && face.display === 'optional' && face.range !== 'U+0-10FFFF')).toBe(true);
    const slices = [...fonts].filter(url => new URL(url).pathname.includes('/fonts/'));
    expect(slices.length).toBeGreaterThan(0);
    expect(slices.length).toBeLessThan(faces.length);
    for (const url of slices) {
      expect(new URL(url).origin).toBe(new URL(page.url()).origin);
      expect(new URL(url).pathname).toMatch(/\/fonts\/noto-sans-(tc|sc)-.+\.woff2$/);
    }
    const worker = await (await page.request.get('/sw.js')).text();
    expect(worker).not.toMatch(/fonts\/noto-sans-/);
  });
}

for (const lang of ['zh-TW', 'en']) {
  test(`without the font archive the ${lang} page requests nothing under fonts/ and keeps its font stack`, async ({page}) => {
    await mockBackend(page);
    await page.addInitScript(lang => localStorage.setItem('doona-lang', lang), lang);
    // A host without the archive: the README probe is the one request under fonts/, and its 404 the one failed load.
    await page.route('**/fonts/**', route => route.fulfill({status: 404, body: ''}));
    expectLoadFailures(page, /\/fonts\/README$/);
    const requested: string[] = [];
    page.on('request', request => {
      if (new URL(request.url()).pathname.includes('/fonts/')) requested.push(new URL(request.url()).pathname);
    });
    await page.goto('/#/settings');
    await expect(page.locator('#settings-backend')).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    await page.waitForLoadState('networkidle');
    expect(requested).toEqual([expect.stringMatching(/\/fonts\/README$/)]);
    const faces = await page.evaluate(() => [...document.fonts].filter(face => face.family.includes('Noto Sans')).length);
    expect(faces).toBe(0);
    const stack = await page.locator('body').evaluate(node => getComputedStyle(node).fontFamily);
    expect(fontFamilies(stack)).toEqual(['Twemoji Country Flags', 'Noto Sans TC', 'system-ui', 'sans-serif']);
  });
}

test('Chromium renders regional indicators with the self-hosted colour flag font', async ({page, context, browserName}) => {
  test.skip(browserName !== 'chromium', 'reads the platform font behind the node through the DevTools protocol, which only Chromium offers');
  const {api, handlers} = await mockBackend(page);
  handlers['GET nodes'] = async request => {
    const list = await api.nodes(query(request));
    return {...list, nodes: list.nodes.map(node => (node.id === 'jp-01' ? {...node, name: '🇯🇵 Japan'} : node))};
  };
  await page.goto('/#/nodes?tab=list&provider=inline&q=Japan');
  const name = page.locator('.rp-table').last().locator('.rp-truncate', {hasText: '🇯🇵 Japan'}).first();
  await expect(name).toBeVisible();
  await page.evaluate(() => document.fonts.load('14px "Twemoji Country Flags"', '🇯🇵'));
  expect(await page.evaluate(() => document.fonts.check('14px "Twemoji Country Flags"', '🇯🇵'))).toBe(true);
  expect(await name.evaluate(node => getComputedStyle(node).fontFamily)).toMatch(/^"Twemoji Country Flags",/);
  const cdp = await context.newCDPSession(page);
  await cdp.send('DOM.enable');
  await cdp.send('CSS.enable');
  const {root} = await cdp.send('DOM.getDocument');
  const {nodeIds} = await cdp.send('DOM.querySelectorAll', {nodeId: root.nodeId, selector: '.rp-table .rp-truncate'});
  let found = false;
  for (const nodeId of nodeIds) {
    const {outerHTML} = await cdp.send('DOM.getOuterHTML', {nodeId});
    if (!outerHTML.includes('🇯🇵 Japan')) continue;
    const {fonts} = await cdp.send('CSS.getPlatformFontsForNode', {nodeId});
    found = fonts.some(font => ['Twemoji Mozilla', 'Twemoji Country Flags'].includes(font.familyName) && font.isCustomFont && font.glyphCount > 0);
  }
  expect(found).toBe(true);
  // The build's worker precaches the asset, including for a first flagged name encountered offline.
  const worker = await (await page.request.get('/sw.js')).text();
  expect(worker).toMatch(/assets\/TwemojiCountryFlags-[^']+\.woff2/);
  await page.goto('/#/config?tab=source');
  await expect(page.locator('.cm-content[contenteditable=true]')).toBeVisible();
  expect(await page.locator('.cm-content').evaluate(node => getComputedStyle(node).fontFamily)).toMatch(/^"Twemoji Country Flags",/);
});

for (const lang of ['zh-TW', 'zh-CN']) {
  test(`late ${lang} subsets render every title weight without system-font glyphs`, async ({page, context, browserName}) => {
    test.skip(browserName !== 'chromium', 'reads the platform font behind each title through the DevTools protocol, which only Chromium offers');
    await mockBackend(page);
    await page.addInitScript(lang => localStorage.setItem('doona-lang', lang), lang);
    // Longer than optional's block period: declaring a face alone must not release translated content.
    await page.route('**/fonts/*.woff2', async route => {
      await page.waitForTimeout(250);
      await route.continue();
    });
    const cdp = await context.newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    for (const route of ['activity', 'settings']) {
      await page.goto(`/#/${route}`);
      const titles = page.locator('.rp-content .rp-h3').filter({visible: true});
      await expect(titles.first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.locator('[data-font-title]').evaluateAll(nodes => nodes.forEach(node => node.removeAttribute('data-font-title')));
      for (const weight of [700, 400, 500, 600, 800]) {
        await titles.evaluateAll((nodes, weight) => {
          nodes.forEach((node, index) => {
            (node as HTMLElement).style.fontWeight = String(weight);
            node.setAttribute('data-font-title', String(index));
          });
        }, weight);
        const {root} = await cdp.send('DOM.getDocument');
        const {nodeIds} = await cdp.send('DOM.querySelectorAll', {nodeId: root.nodeId, selector: '[data-font-title]'});
        for (const [index, nodeId] of nodeIds.entries()) {
          await titles.nth(index).scrollIntoViewIfNeeded();
          const {fonts} = await cdp.send('CSS.getPlatformFontsForNode', {nodeId});
          expect(fonts, `${lang}/${route}/${weight}`).toEqual([
            expect.objectContaining({isCustomFont: true, familyName: lang === 'zh-CN' ? 'Noto Sans SC Thin' : 'Noto Sans TC Thin'})
          ]);
        }
      }
    }
  });
}
