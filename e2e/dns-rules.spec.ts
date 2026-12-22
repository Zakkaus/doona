import {expect, mockBackend, test} from './fixtures';

const section = (page: import('@playwright/test').Page, name: string) => page.getByRole('region', {name, exact: true});
const rows = (page: import('@playwright/test').Page, name: string) => section(page, name).locator('.rp-table [role=rowgroup]:last-child [role=row][data-key]');

test('the rules page has no DNS rules tab when the backend does not list DNS rules', async ({page}) => {
  const {capabilities, requests} = await mockBackend(page);
  capabilities.resources.dns_rules.available = false;
  await page.goto('/#/rules?tab=dns');
  const tabs = page.getByRole('tablist', {name: 'Rules', exact: true}).getByRole('tab');
  await expect(tabs).toHaveText(['Routing rules', 'Trace simulation']);
  await expect(page.getByRole('tab', {name: 'Routing rules', exact: true})).toHaveAttribute('aria-selected', 'true');
  expect(requests.some(request => request.url().includes('/dns/rules'))).toBe(false);
});

test('the DNS rules tab lists request and response rules, each ending with its fallback', async ({page}) => {
  await page.goto('/#/rules');
  const tabs = page.getByRole('tablist', {name: 'Rules', exact: true}).getByRole('tab');
  await expect(tabs).toHaveText(['Routing rules', 'DNS rules', 'Trace simulation']);
  await expect(page.getByRole('tab', {name: 'Routing rules', exact: true})).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', {name: 'DNS rules', exact: true}).click();
  await expect(page).toHaveURL(/#\/rules\?tab=dns$/);
  const request = rows(page, 'Request rules');
  await expect(request).toHaveCount(5);
  await expect(request.first()).toContainText('qname(geosite: category-ads-all)');
  await expect(request.first()).toContainText('reject');
  await expect(request.first()).toContainText('config.dae:30');
  await expect(request.nth(3)).toContainText('alidns');
  await expect(request.last()).toContainText('fallback: cloudflare');
  const response = rows(page, 'Response rules');
  await expect(response).toHaveCount(3);
  await expect(response.first()).toContainText('upstream(cloudflare)');
  await expect(response.nth(1)).toContainText('!qname(geosite: cn)');
  await expect(response.last()).toContainText('fallback: accept');
  await expect(section(page, 'Response rules')).toContainText('3 rules, generation 40');
  await expect(request.first().getByRole('button', {name: 'Open config file', exact: true})).toBeVisible();
  await request.first().getByRole('button', {name: 'Edit rule', exact: true}).click();
  await expect(page.getByRole('dialog').getByRole('textbox', {name: 'Values'})).toHaveValue('category-ads-all');
});

test('a flat DNS routing configuration lists its pipeline in place of request and response', async ({page}) => {
  const {api, handlers} = await mockBackend(page);
  const rules = await api.dnsRules();
  const source = {file: 'config.dae', source_id: 'src-main', line: 30, column: 7};
  const row = (index: number, kind: 'rule' | 'fallback', expression: string) => ({index, kind, expression, target: '[]', source});
  handlers['GET dns/rules'] = async () => ({
    ...rules,
    request: [{...rules.request.at(-1)!, source: null}],
    response: [{...rules.response.at(-1)!, source: null}],
    routing: [row(0, 'rule', 'qname(geosite: cn) -> cn_direct'), row(1, 'fallback', 'fallback: smart_cn')],
    node_host: [row(0, 'rule', 'subtag(harbor) -> alidns')],
    resolvers: [{resolver: 'smart_cn', response: [row(0, 'rule', 'rcode(servfail) -> reject')]}]
  });
  await page.goto('/#/rules?tab=dns');
  const routing = rows(page, 'DNS routing rules');
  await expect(routing).toHaveCount(2);
  await expect(routing.first()).toContainText('cn_direct');
  await expect(rows(page, 'Node address rules')).toHaveCount(1);
  await expect(rows(page, 'Response rules of resolver smart_cn')).toHaveCount(1);
  await expect(section(page, 'Request rules')).toHaveCount(0);
  await expect(section(page, 'Response rules')).toHaveCount(0);
  // Only the routing list is edited; here its lines do not hold what is listed, so its actions are off.
  for (const name of ['Node address rules', 'Response rules of resolver smart_cn'])
    await expect(section(page, name).getByRole('button', {name: /^(Add|Edit|Remove) rule$/})).toHaveCount(0);
  await expect(section(page, 'DNS routing rules').getByRole('button', {name: 'Add rule', exact: true})).toBeDisabled();
  await expect(routing.first().getByRole('button', {name: 'Edit rule', exact: true})).toBeDisabled();
  await expect(section(page, 'DNS routing rules').getByRole('link', {name: 'Resolution log', exact: true})).toBeVisible();
  await routing.first().getByRole('button', {name: 'Open config file', exact: true}).click();
  await expect(page).toHaveURL(/#\/config\?tab=source&source=src-main&line=30$/);
});

// The mock models only the request and response lists, so the flat list is read here from the source as it stands.
async function flatBackend(page: import('@playwright/test').Page) {
  const backend = await mockBackend(page);
  const {api, handlers, requests} = backend;
  const main = async () => (await api.config()).sources.find(source => source.id === 'src-main')!;
  const source = await main();
  const flat = `  resolver {
    smart_cn: fallback(alidns, cloudflare) -> ttl(60..)
  }
  routing {
    qname(geosite: cn) -> alidns
    qtype(HTTPS) -> Smart_CN -> ttl(60..300) |> prefer(ipv4) # keep
    qtype(TXT) -> alidns
      -> ttl(90)
    fallback: smart_cn
  }
}
`;
  const content = source.content!.replace(/ {2}routing \{\n {4}request \{[\s\S]*?\n {2}\}\n\}\n/, flat);
  await api.pollOperation(await api.replaceConfigSource(source.id, content, `"${source.content_sha256}"`));
  handlers['GET dns/rules'] = async () => {
    const rules = await api.dnsRules();
    const lines = (await main()).content!.split('\n');
    const start = lines.indexOf('  routing {') + 1;
    const routing = lines.slice(start, lines.indexOf('  }', start)).flatMap((text, i) => {
      if (/^\s*->/.test(text)) return [];
      const next = lines[start + i + 1];
      const expression = text.replace(/ #.*/, '').trim() + (/^\s*->/.test(next) ? ` ${next.trim()}` : '');
      return [{kind: expression.startsWith('fallback:') ? ('fallback' as const) : ('rule' as const), expression, line: start + i + 1}];
    });
    return {
      ...rules,
      request: [{...rules.request.at(-1)!, source: null}],
      response: [{...rules.response.at(-1)!, source: null}],
      routing: routing.map(({line, ...rule}, index) => ({...rule, index, target: '[]', source: {file: 'config.dae', source_id: 'src-main', line, column: 5}}))
    };
  };
  const written = () => requests.filter(item => item.method() === 'PUT').map(item => (item.postDataJSON() as {content: string}).content);
  return {content, written};
}

test('a flat DNS routing rule is added before the fallback', async ({page}) => {
  const {content, written} = await flatBackend(page);
  await page.goto('/#/rules?tab=dns');
  await section(page, 'DNS routing rules').getByRole('button', {name: 'Add rule', exact: true}).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', {name: 'Expression', exact: true}).click();
  await dialog.getByRole('textbox', {name: 'Condition'}).fill('subtag(harbor)');
  await expect(dialog.getByRole('button', {name: 'Add rule', exact: true})).toBeDisabled();
  await dialog.getByRole('textbox', {name: 'Condition'}).fill('ingress(bind)');
  await dialog.getByRole('button', {name: /Action$/}).click();
  await expect(page.getByRole('option')).toHaveText([
    /^cloudflare/,
    /^alidns/,
    /^smart_cn/,
    /^asis/,
    /^reject/,
    /^reject\(nodata\)/,
    /^reject\(nxdomain\)/,
    /^reject\(refused\)/
  ]);
  await page.getByRole('option', {name: /^reject\(nxdomain\)/}).click();
  await dialog.getByRole('button', {name: 'Add rule', exact: true}).click();
  await expect(page.locator('.rp-toast.positive', {hasText: 'New rule is in effect'})).toBeVisible();
  await expect(rows(page, 'DNS routing rules').nth(3)).toContainText('ingress(bind)');
  expect(written()).toEqual([content.replace('    fallback: smart_cn\n', '    ingress(bind) -> reject(nxdomain)\n    fallback: smart_cn\n')]);
});

test('editing the condition of a flat DNS rule keeps its chained target', async ({page}) => {
  const {content, written} = await flatBackend(page);
  await page.goto('/#/rules?tab=dns');
  const routing = rows(page, 'DNS routing rules');
  // A chain over two lines is not edited here.
  await expect(routing.nth(2).getByRole('button', {name: 'Edit rule', exact: true})).toBeDisabled();
  await expect(routing.nth(2).getByRole('button', {name: 'Remove rule', exact: true})).toBeDisabled();
  await routing.nth(1).getByRole('button', {name: 'Edit rule', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: 'Edit rule'});
  await expect(dialog.getByRole('button', {name: /Action$/})).toContainText('Smart_CN -> ttl(60..300) |> prefer(ipv4)');
  await dialog.getByRole('textbox', {name: 'Values'}).fill('AAAA');
  await dialog.getByRole('button', {name: 'Save', exact: true}).click();
  await expect(dialog).toBeHidden();
  await expect(routing.nth(1)).toContainText('qtype(AAAA)');
  expect(written()).toEqual([content.replace('qtype(HTTPS) -> Smart_CN', 'qtype(AAAA) -> Smart_CN')]);
});

test('a flat DNS rule is removed from its source', async ({page}) => {
  const {content, written} = await flatBackend(page);
  await page.goto('/#/rules?tab=dns');
  const routing = rows(page, 'DNS routing rules');
  await routing.first().getByRole('button', {name: 'Remove rule', exact: true}).click();
  await page.getByRole('alertdialog').getByRole('button', {name: 'Remove rule', exact: true}).click();
  await expect(page.locator('.rp-toast.positive', {hasText: 'Rule removed'})).toBeVisible();
  await expect(routing).toHaveCount(3);
  expect(written()).toEqual([content.replace('    qname(geosite: cn) -> alidns\n', '')]);
});

test('the DNS rules lead to the resolution log and to the dns section of the configuration', async ({page}) => {
  await page.goto('/#/rules?tab=dns');
  const request = section(page, 'Request rules');
  await request.getByRole('link', {name: 'Resolution log', exact: true}).click();
  await expect(page).toHaveURL(/#\/dns\?tab=log$/);
  await page.goBack();
  await expect(page).toHaveURL(/#\/rules\?tab=dns$/);
  await section(page, 'Request rules').getByRole('link', {name: 'Open DNS configuration', exact: true}).click();
  await expect(page).toHaveURL(/#\/config\?tab=source&source=src-main&line=23$/);
});

test('a DNS request rule is added through the source splice and removed again', async ({page}) => {
  const {api, requests} = await mockBackend(page);
  await page.goto('/#/rules?tab=dns');
  const request = rows(page, 'Request rules');
  await expect(request).toHaveCount(5);
  await section(page, 'Request rules').getByRole('button', {name: 'Add rule', exact: true}).click();
  const dialog = page.getByRole('dialog');
  // DNS rules have no must keyword, and a request rule cannot match the answer.
  await expect(dialog.getByRole('switch', {name: /must$/})).toHaveCount(0);
  await expect(dialog.getByRole('switch', {name: 'Negate condition'})).toHaveCount(1);
  await dialog.getByRole('button', {name: /Match by$/}).click();
  await expect(page.getByRole('option', {name: 'Answer IP', exact: true})).toHaveCount(0);
  await page.getByRole('option', {name: 'Query type', exact: true}).click();
  await dialog.getByRole('textbox', {name: 'Values'}).fill('AAAA');
  await expect(dialog).toContainText('qtype(AAAA)');
  await dialog.getByRole('button', {name: /Action$/}).click();
  await page.getByRole('option', {name: /^reject/}).click();
  await dialog.getByRole('button', {name: 'Add rule', exact: true}).click();
  await expect(page.locator('.rp-toast.positive', {hasText: 'New rule is in effect'})).toBeVisible();
  await expect(request).toHaveCount(6);
  await expect(request.nth(4)).toContainText('qtype(AAAA)');
  await expect(request.nth(4)).toContainText('reject');
  // The whole main source was replaced with the new line spliced in before the fallback, at the list's indent.
  expect(requests.some(item => item.method() === 'PUT' && item.url().endsWith('/api/v1/config/sources/src-main'))).toBe(true);
  const main = (await api.config()).sources.find(source => source.id === 'src-main')!.content!;
  expect(main).toContain('      qname(geosite: cn) -> alidns\n      qtype(AAAA) -> reject\n      fallback: cloudflare\n');
  await request.nth(4).getByRole('button', {name: 'Remove rule', exact: true}).click();
  await page.getByRole('alertdialog').getByRole('button', {name: 'Remove rule', exact: true}).click();
  await expect(page.locator('.rp-toast.positive', {hasText: 'Rule removed'})).toBeVisible();
  await expect(request).toHaveCount(5);
  expect((await api.config()).sources.find(source => source.id === 'src-main')!.content).not.toContain('qtype(AAAA)');
});
test('with no response block the one insert position reads as text with its help, not as a picker', async ({page}) => {
  const {api} = await mockBackend(page);
  const source = (await api.config()).sources.find(source => source.id === 'src-main')!;
  const content = source.content!.replace(/\n {4}response \{[^}]*\}/, '');
  await api.pollOperation(await api.replaceConfigSource(source.id, content, `"${source.content_sha256}"`));
  await page.goto('/#/rules?tab=dns');
  await section(page, 'Response rules').getByRole('button', {name: 'Add rule', exact: true}).click();
  const position = page.getByRole('dialog').getByRole('group', {name: 'Insert', exact: true});
  await expect(position).toContainText('New response block, as its first rule');
  await expect(position).toHaveAccessibleDescription('The dns section has no response block yet; applying this rule creates it.');
  await expect(position.getByRole('button')).toHaveCount(0);
});
// The response fallback has no source when the file writes no fallback line or no response block; honk then keeps the
// answer, and a response rule is still added: at the end of the block, or in a block written around it.
for (const [name, strip, written] of [
  [
    'no fallback line',
    (text: string) => text.replace('      fallback: accept\n', ''),
    '      ip(geoip: private) && !qname(geosite: cn) -> cloudflare\n      qtype(AAAA) -> reject\n    }\n'
  ],
  [
    'no response block',
    (text: string) => text.replace(/\n {4}response \{[^}]*\}/, ''),
    '      fallback: cloudflare\n    }\n    response {\n      qtype(AAAA) -> reject\n    }\n  }\n'
  ]
] as const) {
  test(`a DNS response rule is added when the response list has ${name}`, async ({page}) => {
    const {api} = await mockBackend(page);
    const source = (await api.config()).sources.find(source => source.id === 'src-main')!;
    await api.pollOperation(await api.replaceConfigSource(source.id, strip(source.content!), `"${source.content_sha256}"`));
    await page.goto('/#/rules?tab=dns');
    const response = rows(page, 'Response rules');
    await expect(response.last()).toContainText('fallback: accept');
    const before = await response.count();
    await section(page, 'Response rules').getByRole('button', {name: 'Add rule', exact: true}).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', {name: /Match by$/}).click();
    await page.getByRole('option', {name: 'Query type', exact: true}).click();
    await dialog.getByRole('textbox', {name: 'Values'}).fill('AAAA');
    await dialog.getByRole('button', {name: /Action$/}).click();
    await page.getByRole('option', {name: /^reject/}).click();
    await dialog.getByRole('button', {name: 'Add rule', exact: true}).click();
    await expect(page.locator('.rp-toast.positive', {hasText: 'New rule is in effect'})).toBeVisible();
    await expect(response).toHaveCount(before + 1);
    await expect(response.nth(before - 1)).toContainText('qtype(AAAA)');
    await expect(response.last()).toContainText('fallback: accept');
    expect((await api.config()).sources.find(source => source.id === 'src-main')!.content).toContain(written);
  });
}

for (const list of ['request', 'response'] as const) {
  test(`DNS ${list} conditions and fallback share the editor and edit links focus it`, async ({page}) => {
    const {api} = await mockBackend(page);
    const rules = (await api.dnsRules())[list];
    const rule = rules[1];
    await page.goto(`/#/rules?tab=dns&list=${list}&edit=${encodeURIComponent(rule.rule_id)}`);
    const dialog = page.getByRole('dialog', {name: 'Edit rule'});
    await expect(dialog.getByRole('textbox', {name: 'Values'}).first()).toHaveValue(list === 'request' ? 'lan, home.arpa' : 'private');
    const before = (await api.config()).sources.find(source => source.id === 'src-main')!.content;
    await dialog
      .getByRole('textbox', {name: 'Values'})
      .first()
      .fill(list === 'request' ? 'example.com' : 'cn');
    await dialog.locator('.rp-switch').filter({hasText: 'Negate condition'}).first().click();
    if (list === 'response') await expect(dialog.getByRole('switch', {name: 'Negate condition'}).nth(1)).toBeChecked();
    await dialog.getByRole('button', {name: /Action$/}).click();
    await page.getByRole('option', {name: /^reject/}).click();
    // Enter in a condition saves, as the button does.
    await dialog.getByRole('textbox', {name: 'Values'}).first().press('Enter');
    await expect(dialog).toBeHidden();
    const changed = list === 'request' ? '!qname(suffix: example.com) -> reject' : '!ip(geoip: cn) && !qname(geosite: cn) -> reject';
    expect((await api.config()).sources.find(source => source.id === 'src-main')!.content).toBe(before.replace(rule.expression, changed));
    await expect(page).toHaveURL(/#\/rules\?tab=dns$/);
    const fallback = rows(page, list === 'request' ? 'Request rules' : 'Response rules').last();
    await fallback.getByRole('button', {name: 'Edit rule', exact: true}).click();
    await expect(dialog.getByRole('textbox')).toHaveCount(0);
    await dialog.getByRole('button', {name: /Action$/}).click();
    await page.getByRole('option', {name: /^alidns/}).click();
    await dialog.getByRole('button', {name: 'Save', exact: true}).click();
    await expect(dialog).toBeHidden();
    await expect(fallback).toContainText('fallback: alidns');
  });
}

test('an implicit DNS fallback becomes an explicit action in its own list', async ({page}) => {
  const {api} = await mockBackend(page);
  const source = (await api.config()).sources.find(source => source.id === 'src-main')!;
  const before = source.content.replace(/\n {4}response \{[^}]*\}/, '');
  await api.pollOperation(await api.replaceConfigSource(source.id, before, `"${source.content_sha256}"`));
  await page.goto('/#/rules?tab=dns');
  await rows(page, 'Response rules').last().getByRole('button', {name: 'Edit rule', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: 'Edit rule'});
  await dialog.getByRole('button', {name: /Action$/}).click();
  await page.getByRole('option', {name: /^reject/}).click();
  await dialog.getByRole('button', {name: 'Save', exact: true}).click();
  await expect(dialog).toBeHidden();
  expect((await api.config()).sources.find(source => source.id === 'src-main')!.content).toBe(
    before.replace('      fallback: cloudflare\n    }\n', '      fallback: cloudflare\n    }\n    response {\n      fallback: reject\n    }\n')
  );
});

for (const width of [768, 390]) {
  test(`DNS rule expressions stay complete at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 1000});
    await page.goto('/#/rules?tab=dns');
    const cells = page.locator('.rp-cell-wrap');
    await expect(cells.first()).toBeVisible();
    expect(
      await cells.evaluateAll(elements => elements.every(el => el.scrollWidth <= el.clientWidth + 1 && getComputedStyle(el).whiteSpace === 'normal'))
    ).toBe(true);
    if (width === 390) {
      const bounds = await cells.evaluateAll(elements =>
        elements.map(el => ({cell: el.getBoundingClientRect().right, table: el.closest('.rp-table')!.getBoundingClientRect().right}))
      );
      expect(bounds.every(({cell, table}) => cell <= table + 1)).toBe(true);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  });
}
