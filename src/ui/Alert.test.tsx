import {expect, it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {InlineAlert, ProblemAlert} from './Alert';

it('draws a close button only when it can be closed', () => {
  expect(renderToStaticMarkup(<InlineAlert>Read-only</InlineAlert>)).not.toContain('<button');
  const markup = renderToStaticMarkup(<InlineAlert onClose={() => {}}>Read-only</InlineAlert>);
  expect(markup).toContain('rp-alert negative closable');
  expect(markup).toMatch(/<button[^>]*class="rp-btn quiet icon close"/);
  expect(markup).toMatch(/<button[^>]*aria-label="[^"]+"/);
});

it.each([
  [undefined, 'negative', 'alert'],
  ['negative', 'negative', 'alert'],
  ['neutral', 'informative', 'status']
] as const)('shows a %s problem with the %s tone', (kind, tone, role) => {
  const markup = renderToStaticMarkup(<ProblemAlert problem={{id: 1, text: 'Saved, not confirmed.', kind}} />);
  expect(markup).toContain(`rp-alert ${tone}`);
  expect(markup).toContain(`role="${role}"`);
});

it('lists the refused lines under the text, then the backend’s words', () => {
  const markup = renderToStaticMarkup(
    <ProblemAlert
      problem={{
        id: 1,
        text: 'Validation found 2 errors; nothing written',
        lines: ['config.dae line 7: first', 'config.dae line 9: second'],
        backend: ['unexpected token']
      }}
    />
  );
  expect(markup).toMatch(
    /nothing written<span class="rp-alert-detail">config\.dae line 7: first<\/span><span class="rp-alert-detail">config\.dae line 9: second<\/span><div[^>]*>.*<code>unexpected token<\/code>/
  );
});
