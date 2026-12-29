import {test, expect} from './fixtures';
const environment = (globalThis as {process?: {env: Record<string, string | undefined>}}).process?.env;
const shotDir = environment?.DOONA_SHOT_DIR;
// The overview preset: the cards that answer the four first-screen questions on a wide screen, and on a phone its
// first row two tiles to a line, then the outbound card.
const wideFirst = ['status', 'latency', 'download', 'upload', 'exit', 'outbounds', 'history', 'usageToday'];
const phoneFirst = ['status', 'latency', 'download', 'upload', 'exit'];
for (const lang of ['en', 'zh-TW'])
  test.describe(`default Activity ${lang}`, () => {
    test.use({storage: {'doona-lang': lang}});
    for (const [width, height] of [
      [1440, 900],
      [1280, 900],
      [1024, 768],
      [768, 1024],
      [390, 844]
    ]) {
      test(`lays out the overview preset at ${width}`, async ({page}, testInfo) => {
        await page.setViewportSize({width, height});
        await page.goto('/#/activity');
        const cells = page.locator('.rp-dash-section > .rp-dashboard-cell');
        await expect(cells).toHaveCount(16);
        const phone = width < 768;
        for (const id of phone ? phoneFirst : wideFirst) {
          const card = page.locator(`.rp-dashboard-cell[data-module='${id}'] > .rp-card`);
          await expect(card, id).toBeVisible();
          if (width === 1440 || phone) expect((await card.boundingBox())!.y, `${id} on the first screen`).toBeLessThan(height);
        }
        // From a tablet up the four value tiles share the first row, so none is stretched to a taller card's height.
        if (!phone) {
          const tops = await Promise.all(wideFirst.slice(0, 5).map(async id => (await page.locator(`[data-module='${id}'] > .rp-card`).boundingBox())!.y));
          expect(new Set(tops.slice(0, 4)).size).toBe(1);
          expect(tops[4]).toBeGreaterThan(tops[0]);
        }
        // On a phone the status tile leads beside the current node, both rates under them, then the outbound card.
        if (phone) {
          const [status, latency, download, exit] = await Promise.all(
            ['status', 'latency', 'download', 'exit'].map(id => page.locator(`[data-module='${id}'] > .rp-card`).boundingBox())
          );
          expect(status!.y).toBe(latency!.y);
          expect(status!.x).toBeLessThan(latency!.x);
          expect(download!.y).toBeGreaterThan(status!.y);
          expect(exit!.y).toBeGreaterThan(download!.y);
        }
        const cards = page.locator('.rp-dash-section > .rp-dashboard-cell:visible > .rp-card');
        for (const card of await cards.all()) {
          await card.scrollIntoViewIfNeeded();
          await expect(card.locator('.rp-chart-wait')).toHaveCount(0);
        }
        await page.evaluate(() => window.scrollTo(0, 0));
        const shot = `activity-default-${lang}-${width}.png`;
        await page.screenshot({path: shotDir ? `${shotDir}/${shot}` : testInfo.outputPath(shot), fullPage: true});
        const measure = () =>
          cards.evaluateAll(nodes =>
            nodes.map(node => {
              const b = node.getBoundingClientRect();
              return {width: b.width, height: b.height};
            })
          );
        const live = await measure();
        await page.getByRole('button', {name: lang === 'en' ? 'Edit dashboard' : '編輯儀表板', exact: true}).click();
        // The preset switch is on view in the editor, all six layouts at once; on a phone they fold into its picker.
        const layout = lang === 'en' ? 'Layout' : '版面';
        if (phone) await expect(page.locator('.rp-segfit[data-collapsed]').filter({has: page.locator(`[aria-label="${layout}"]`)})).toHaveCount(1);
        else await expect(page.getByRole('radiogroup', {name: layout}).getByRole('radio')).toHaveCount(6);
        const editing = page.locator('.rp-dash-section .rp-dashboard-body > .rp-card');
        await expect(editing).toHaveCount(16);
        // The editor keeps every width of the wide page and stays within 8 px of each live height.
        if (!phone)
          await expect
            .poll(async () =>
              (
                await editing.evaluateAll(nodes =>
                  nodes.map(node => ({width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height}))
                )
              ).every((box, i) => Math.abs(box.width - live[i].width) <= 1 && Math.abs(box.height - live[i].height) <= 8)
            )
            .toBe(true);
      });
    }
  });
