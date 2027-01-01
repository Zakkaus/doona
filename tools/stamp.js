// Normalize appearance before first paint. The build fills the palette list and default from src/shell/palettes.ts, the
// language locales and reference locale from src/i18n/languages.ts, and the right-to-left scripts from src/i18n/direction.ts.
(function () {
  var read = function (key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  };
  var scheme = read('doona-scheme');
  var saved = read('doona-palette');
  var palette = saved;
  // glass/glass is no longer a palette: it becomes the material doona-glass kept, from before each Glass material was a
  // palette of its own, or else glass/clear. doona-glass is read once, then dropped.
  var material = read('doona-glass');
  if (palette === 'glass/glass') palette = material === 'frosted' || material === 'tinted' ? 'glass/' + material : 'glass/clear';
  if (palette !== saved || material !== null)
    try {
      if (palette !== saved) localStorage.setItem('doona-palette', palette);
      if (material !== null) localStorage.removeItem('doona-glass');
    } catch {
      // Storage is unavailable; this paint still takes the new palette.
    }
  var lang = read('doona-lang');
  var d = document.documentElement;
  var dark = scheme === 'dark' || (scheme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  var palettes = '__PALETTES__';
  var parts = (palettes.includes(palette) ? palette : '__DEFAULT_PALETTE__').split('/');
  d.dataset.scheme = dark ? 'dark' : 'light';
  d.dataset.family = parts[0];
  d.dataset.flavour = parts[1];
  // Every family but the default's has its own stylesheet, which only its palettes load. Written by the parser, it
  // holds the first paint as the main one does, and it lands before the main one, where src/shell/paletteSheet.ts links
  // it for a palette picked later.
  var sheets = '__PALETTE_STYLESHEETS__';
  var sheet = sheets[parts[0]];
  if (sheet) document.write('<link rel="stylesheet" data-' + parts[0] + ' href="' + sheet + '">');
  d.dataset.wordmark = read('doona-wordmark') === 'plain' ? 'plain' : 'gradient';
  var locales = '__LOCALES__';
  // No saved language doona has: the browser's preferences, picked as browserLang in src/i18n/languages.ts picks them.
  // tools/stamp.test.mjs runs both on the same cases.
  if (!Object.hasOwn(locales, lang)) {
    var ids = Object.keys(locales);
    var wanted = navigator.languages?.length ? navigator.languages : [navigator.language];
    lang = null;
    for (var preference of wanted) {
      var want = preference.toLowerCase();
      var primary = want.split('-')[0];
      lang = ids.find(id => id.toLowerCase() === want || locales[id].toLowerCase() === want);
      if (!lang && primary === 'zh') lang = /-hans\b/.test(want) ? 'zh-CN' : /-(hant|tw|hk|mo)\b/.test(want) ? 'zh-TW' : 'zh-CN';
      if (!lang) lang = ids.find(id => id.toLowerCase().split('-')[0] === primary);
      if (lang) break;
    }
  }
  d.lang = locales[lang] ?? '__REFERENCE_LOCALE__';
  // The direction as pageDirection in src/i18n/direction.ts decides it: right to left in the mirrored layout, else the
  // locale's text info, else its likely script.
  var mirrored = read('doona-mirror') === 'on';
  var rtlScripts = '__RTL_SCRIPTS__';
  var dir = mirrored ? 'rtl' : 'ltr';
  if (!mirrored)
    try {
      var tag = new Intl.Locale(d.lang);
      var info = tag.getTextInfo ? tag.getTextInfo() : tag.textInfo;
      if (info && info.direction ? info.direction === 'rtl' : rtlScripts.includes(tag.maximize().script)) dir = 'rtl';
    } catch {
      // Left to right.
    }
  d.dir = dir;
  if (mirrored) d.dataset.mirror = '';
})();
