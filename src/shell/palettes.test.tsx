import {renderToStaticMarkup} from 'react-dom/server';
import {expect, it} from 'vitest';
import {BackendNameContext, LangContext, RewordingContext, translate, useT, type Key, type Lang} from '../i18n';
import {DEFAULT_PALETTE, foundingYear, type PaletteId} from './palettes';
import {shellWords} from './view';

function Message({messageKey}: {messageKey: Key}) {
  return useT()(messageKey);
}
const render = (lang: Lang, palette: PaletteId, key: Key, backendName?: string) =>
  renderToStaticMarkup(
    <LangContext.Provider value={lang}>
      <BackendNameContext.Provider value={backendName}>
        <RewordingContext.Provider value={shellWords(palette, backendName)}>
          <Message messageKey={key} />
        </RewordingContext.Provider>
      </BackendNameContext.Provider>
    </LangContext.Provider>
  );

it('reads the China palette words for their statuses and the catalogue words under the default palette', () => {
  expect(render('en', 'qiangguo/qiangguo', 'lifecycle.running')).toBe('Improving');
  expect(render('en', 'qiangguo/qiangguo', 'ui.unavailable')).toBe('Severe test');
  expect(render('zh-TW', 'qiangguo/qiangguo', 'lifecycle.running')).toBe(translate('zh-TW', 'palette.qiangguoGood'));
  expect(render('zh-CN', 'qiangguo/qiangguo', 'lifecycle.degraded')).toBe(translate('zh-CN', 'palette.qiangguoBad'));
  expect(render('en', 'qiangguo/qiangguo', 'lifecycle.failed')).toBe('Strategic retreat');
  expect(render('zh-TW', 'qiangguo/qiangguo', 'nav.logs')).toBe(translate('zh-TW', 'palette.qiangguoLogs'));
  expect(render('en', DEFAULT_PALETTE, 'lifecycle.failed')).toBe('Failed');
  expect(render('en', 'qiangguo/qiangguo', 'theme.light')).toBe('Day shift');
  expect(render('en', 'qiangguo/qiangguo', 'theme.dark')).toBe('Night shift');
  expect(render('zh-TW', 'qiangguo/qiangguo', 'theme.dark')).toBe(translate('zh-TW', 'palette.qiangguoDark'));
  expect(render('en', DEFAULT_PALETTE, 'theme.light')).toBe('Light');
  expect(render('en', DEFAULT_PALETTE, 'lifecycle.running')).toBe('Running');
  expect(render('en', DEFAULT_PALETTE, 'ui.unavailable')).toBe('Unavailable');
  expect(render('zh-TW', DEFAULT_PALETTE, 'lifecycle.running')).toBe(translate('zh-TW', 'lifecycle.running'));
  expect(render('zh-CN', DEFAULT_PALETTE, 'lifecycle.degraded')).toBe(translate('zh-CN', 'lifecycle.degraded'));
});

it('reads the Republic of China palette words and marks its founding day there alone', () => {
  const palette = 'minguo/minguo';
  expect(render('en', palette, 'lifecycle.failed')).toBe('Redeployed');
  expect(render('zh-TW', palette, 'nav.logs')).toBe(translate('zh-TW', 'palette.minguoLogs'));
  expect(render('en', palette, 'theme.light')).toBe('White Sun');
  expect(foundingYear(palette, new Date(2027, 0, 1))).toBe(116);
  expect(foundingYear(palette, new Date(2027, 0, 2))).toBeUndefined();
  expect(foundingYear(DEFAULT_PALETTE, new Date(2027, 0, 1))).toBeUndefined();
});

it('reserves honk write recovery instructions for honk without replacing the palette words', () => {
  const palette = 'qiangguo/qiangguo';
  expect(render('en', palette, 'ui.refusal.writesDisabled', 'honk')).toContain('Enable config_write and configure an API secret or password authentication');
  expect(render('en', palette, 'ui.refusal.writesDisabled', 'dae')).toBe('Configuration writes are disabled. Check how to enable writes for dae.');
  expect(render('en', palette, 'ui.refusal.writesDisabled')).not.toMatch(/honk|config_write/);
  expect(render('en', palette, 'lifecycle.running', 'honk')).toBe('Improving');
});
