import {expect, mockBackend, test} from './fixtures';

// A folded Disclosure's content is out of the hit test (src/ui/styles/interaction-states.css): in WebKit it used to
// lie over the card below, so a click on that card's button landed on the folded control instead.
test.use({storage: {'doona-lang': 'en'}});

test('a card below a folded group card takes the click on its own summary', async ({page}) => {
  await mockBackend(page);
  await page.setViewportSize({width: 390, height: 900});
  await page.goto('/#/policies');
  const cards = page.locator('.rp-policy-list').getByRole('region');
  await expect(cards.first()).toBeVisible();
  const count = await cards.count();
  let checked = 0;
  for (let i = 0; i < count - 1; i++) {
    const folded = cards.nth(i).getByRole('button', {name: /^Current/});
    const next = cards.nth(i + 1).getByRole('button', {name: /^Current/});
    if ((await folded.count()) === 0 || (await next.count()) === 0) continue;
    if ((await folded.getAttribute('aria-expanded')) !== 'false') continue;
    const before = await next.getAttribute('aria-expanded');
    await next.scrollIntoViewIfNeeded();
    await next.click();
    await expect(next).toHaveAttribute('aria-expanded', before === 'true' ? 'false' : 'true');
    // The click opened or closed the next card only; the folded one stays folded.
    await expect(folded).toHaveAttribute('aria-expanded', 'false');
    checked++;
  }
  expect(checked).toBeGreaterThan(0);
});
