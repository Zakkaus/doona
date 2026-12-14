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
