import {expect, loadingState, mockBackend, test} from './fixtures';

// A folded Disclosure's content is out of the hit test (src/ui/styles/interaction-states.css): in WebKit it used to
// lie over the controls beside it, so a click on one of them landed on the folded content instead.
test.use({storage: {'doona-lang': 'en'}});

test('the segmented controls on the policies page take their clicks beside folded group cards', async ({page}) => {
  await mockBackend(page);
  await page.setViewportSize({width: 390, height: 900});
  const open = async () => {
    await page.goto('/#/policies');
    await expect(page.locator('.rp-disclosure-trigger[aria-expanded="false"]').first()).toBeVisible();
    await expect(page.locator(`.rp-content ${loadingState}`)).toHaveCount(0);
    return page.locator('.rp-content .rp-seg:visible');
  };
  const count = await (await open()).count();
  expect(count).toBeGreaterThan(0);
  // Each track on a fresh page, since a click may reshape the others.
  for (let at = 0; at < count; at++) {
    const items = (await open()).nth(at).locator('.rp-btn');
    for (const choice of [items.first(), items.last()]) {
      if (await choice.isDisabled()) continue;
      await choice.click();
      await expect(choice).toHaveAttribute('aria-checked', 'true');
    }
  }
});
