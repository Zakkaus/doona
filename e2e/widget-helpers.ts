import type {Locator, Page} from '@playwright/test';
import {expect, moreAction} from './fixtures';

export const panel = (page: Page) => page.locator('.rp-floating-panel');
export const editPanel = (page: Page) => moreAction(panel(page), 'Edit widgets', 'Panel options');
// The editor opens with nothing selected; a click on a preview row selects it and fills the inspector.
export async function pickWidget(page: Page, index = 0) {
  const row = page.locator('.rp-widget-preview .rp-sortable-row').nth(index);
  await row.click();
  await expect(row).toHaveAttribute('data-selected', 'true');
  await expect(page.locator('.rp-widget-inspector button').first()).toBeVisible();
}
// Chooses an option of a segmented choice in `scope`: its radio, or where the row is too narrow for it, the option of the
// picker it folds into.
export async function chooseOption(scope: Locator, name: string) {
  const fit = scope.locator('.rp-segfit', {has: scope.page().getByRole('radio', {name, exact: true, includeHidden: true})});
  if ((await fit.getAttribute('data-collapsed')) === null) return fit.getByRole('radio', {name, exact: true}).click();
  await fit.locator('.rp-segpick button').click();
  await scope.page().getByRole('option', {name, exact: true}).click();
}

// The gallery's previews draw from samples that load in the page (a module and a batch of mock reads), which arrive a beat
// after the gallery opens. The test holds that batch, the one read of many at once, until the test releases it: the gallery then
// shows one loading state and no tiles; once released, every tile's Add button keeps its place from the tile's first
// frame until the samples settle and for a second after. `open` opens the gallery inside `root`.
export async function expectStableGallery(page: Page, root: Locator, open: () => Promise<void>) {
  await page.evaluate(() => {
    const win = window as unknown as {releaseSamples: () => void};
    const gate = new Promise<void>(resolve => (win.releaseSamples = resolve));
    const all = Promise.all.bind(Promise);
    Promise.all = ((items: Iterable<unknown>) => {
      // The samples' batch is the one that settles with a node list among many reads; a build's own preloads do not.
      return all(items).then(value =>
        Array.isArray(value) && value.length >= 10 && value.some(item => item && typeof item === 'object' && 'nodes' in item) ? gate.then(() => value) : value
      );
    }) as typeof Promise.all;
  });
  const tiles = root.locator('.rp-widget-gallery-tile');
  await open();
  await expect(root.locator('.rp-empty[role="status"]')).toBeVisible();
  await expect(tiles).toHaveCount(0);
  // Records every Add button's distance from the gallery's top in the same task a tile first arrives and in each frame after.
  await page.evaluate(() => {
    const frames: number[][] = [];
    (window as unknown as {galleryFrames: number[][]}).galleryFrames = frames;
    const sample = () => {
      const buttons = [...document.querySelectorAll('.rp-widget-gallery-tile .rp-widget-gallery-options .rp-cluster button')];
      if (!buttons.length) return;
      const top = document.querySelector('.rp-widget-gallery-tile')!.getBoundingClientRect().top;
      frames.push(buttons.map(button => Math.round(button.getBoundingClientRect().top - top)));
    };
    new MutationObserver(sample).observe(document.body, {childList: true, subtree: true});
    const loop = () => {
      sample();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
  await page.evaluate(() => (window as unknown as {releaseSamples: () => void}).releaseSamples());
  await expect(tiles.first()).toBeVisible();
  expect(await tiles.count()).toBeGreaterThan(3);
  // Every preview is in place and its sample drawn before the one second is counted.
  await expect(root.locator('.rp-widget-gallery-frame').first()).toBeVisible();
  await page.waitForTimeout(1000);
  const frames = await page.evaluate(() => (window as unknown as {galleryFrames: number[][]}).galleryFrames);
  expect(frames.length).toBeGreaterThan(10);
  expect(frames.filter(frame => JSON.stringify(frame) !== JSON.stringify(frames[0]))).toEqual([]);
}
