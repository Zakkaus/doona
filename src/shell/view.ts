import type {ComponentType, SVGProps} from 'react';
import type {Capabilities, Version} from '../api/model';
import type {PageShape} from '../ui/PageSkeleton';
import {ApiError} from '../api/error';
import {expectsAccess} from '../api';
import {isDemoApi} from '../api/profiles';
import type {Scheme, Settings} from './preferences';
import {palettes, paletteWords, type PaletteId} from './palettes';
import {defaultRoute, hubs, type PageProps} from './routes';
import {LANGS, type Rewording, type Translator} from '../i18n';
import {features, navAvailable} from './registry';
import {configOf, engineWords} from '../api/engines';
import {href} from './route';

export type ShortcutView = {id: string; path: string; key: string; keys: string[]; label: string};
export type AboutView = {
  title: string;
  close: string;
  duck: string;
  quack: string;
  tagline: string;
  credits: string;
  privacy: string;
  versionText: string;
  items: Array<[string, string]>;
  repositories: Array<{href: string; label: string}>;
};
type NavItem = {
  id: string;
  path: string;
  href: string;
  label: string;
  Icon: ComponentType<SVGProps<SVGSVGElement>>;
  current: boolean;
  unavailable: boolean;
  description: string | undefined;
  // Why the page's entry carries a notification dot, when it does.
  dot?: string;
};
export type NavGroup = {id: string; label: string; items: NavItem[]};
type BackendTone = 'ok' | 'warn' | 'err' | 'neutral';
export type BackendView = {
  // The engine's name and version, as the indicator shows them.
  text: string;
  tone: BackendTone;
  state: string;
  // The indicator's accessible name: what it is, and the state.
  label: string;
  // The overflow menu's row, and the popover's title when the engine is not known yet.
  title: string;
  heading: string;
  facts: Array<[string, string]>;
  about: string;
  edit: {href: string; label: string};
};
export type PaletteSection = {title: string; plain?: boolean; items: Array<{id: PaletteId; label: string}>};
export type AppearanceMenu = ReturnType<typeof appearanceMenu>;
export type ShellView = {
  groups: NavGroup[];
  current: {
    id: string;
    title: string;
    hint: string | undefined;
    Page: ComponentType<PageProps>;
    skeleton: PageShape;
    headLink: (typeof features)[number]['headLink'];
  };
  content:
    {kind: 'login'; profileId: string; api: string; backend: string; rejected: boolean; missingApi: boolean} | {kind: 'loading' | 'unavailable' | 'page'};
  busy: boolean;
  error: Error | null;
  backend: BackendView;
  about: AboutView;
  shortcuts: ShortcutView[];
  shortcutPaths: Record<string, string>;
};
// A 401 on any read means the credential no longer works, whatever discovery last reported; sign-in comes first.
export const accessError = (discovery: Error | null, refusal: Error | null) => refusal ?? discovery;

// A page's title and the question under it.
export function headingOf(feature: (typeof features)[number], t: Translator) {
  return {title: t(feature.nav?.titleKey ?? 'nav.activity'), hint: feature.nav?.hintKey ? t(feature.nav.hintKey) : undefined};
}

// The side navigation's hubs with their pages, the current page marked, and what the backend does not offer greyed out.
export function navGroups(route: string, t: Translator, offered: (path: string) => boolean): NavGroup[] {
  return hubs.map(hub => ({
    id: hub.id,
    label: t(hub.titleKey),
    items: hub.pages.flatMap(path => {
      const item = features.find(feature => feature.path === path);
      return item?.nav
        ? [
            {
              id: item.id,
              path: item.path,
              href: href(item.path),
              label: t(item.nav.titleKey),
              Icon: item.nav.Icon,
              current: item.path === route,
              unavailable: !offered(item.path),
              description: offered(item.path) ? undefined : t('shell.notOffered')
            }
          ]
        : [];
    })
  }));
}

export function shellView(
  settings: Settings,
  route: string,
  capabilities: Capabilities | undefined,
  capabilityError: Error | null,
  version: Version | undefined,
  versionError: Error | null,
  t: Translator
): ShellView {
  const profile = settings.profiles.find(item => item.id === settings.activeId);
  const feature = features.find(item => item.path === route) ?? features.find(item => item.path === defaultRoute)!;
  const config = configOf(version);
  const offered = (path: string) => navAvailable(path, capabilities, config);
  const groups = navGroups(route, t, offered);
  const refused = (error: Error | null) => error instanceof ApiError && (error.status === 401 || error.status === 403);
  // Capabilities that answer 404 even with the saved credential come from a backend without the native API.
  const missingApi = capabilityError instanceof ApiError && capabilityError.status === 404;
  const needsLogin = refused(capabilityError) || missingApi;
  const target = profile?.api;
  const backend = profile?.name ?? '';
  const content: ShellView['content'] =
    needsLogin && !feature.offline
      ? {
          kind: 'login',
          profileId: profile?.id ?? '',
          api: profile?.api ?? '',
          // The address credentials go to is named beside a profile name that is not that address.
          backend: isDemoApi(target) || backend === target ? backend : t('ui.aside', {text: backend, note: target}),
          rejected: !!profile?.token,
          missingApi
        }
      : !capabilities && !capabilityError && !feature.offline && !(feature.early && expectsAccess())
        ? {kind: 'loading'}
        : capabilities && !offered(feature.path)
          ? {kind: 'unavailable'}
          : {kind: 'page'};
  const org = import.meta.env.VITE_ENGINE_ORG;
  const engineText = version ? `${version.engine.name} ${version.engine.version}` : '—';
  const build = version?.build?.revision ? ` (${version.build.revision.slice(0, 12)})` : '';
  const apiText = version ? t('ui.apiVersion', {name: version.api.name, major: version.api.major, status: version.api.status}) : '—';
  const contractText = import.meta.env.VITE_DOONA_CONTRACT_COMMIT;
  const api = profile?.api;
  const address = isDemoApi(api) ? t('shell.backend.demo') : api;
  const [tone, stateKey] = backendState(needsLogin, !capabilities && !capabilityError, capabilityError, versionError);
  const shortcuts = features.flatMap(item =>
    item.shortcut && item.nav && offered(item.path)
      ? [{id: item.id, path: item.path, key: item.shortcut, keys: ['G', item.shortcut.toUpperCase()], label: t(item.nav.titleKey)}]
      : []
  );
  return {
    groups,
    current: {
      id: feature.id,
      ...headingOf(feature, t),
      Page: feature.Page,
      skeleton: (capabilities && feature.skeletonFor?.(capabilities)) || feature.skeleton,
      headLink: feature.headLink
    },
    content,
    busy: !capabilities && !capabilityError,
    // The login surface explains refused credentials and missing API routes itself.
    error:
      content.kind === 'login'
        ? refused(versionError) || (versionError instanceof ApiError && versionError.status === 404)
          ? null
          : versionError
        : (capabilityError ?? versionError),
    backend: {
      text: engineText,
      tone,
      state: t(stateKey),
      label: t('shell.backend.label', {engine: engineText, state: t(stateKey)}),
      title: t('shell.backend.title'),
      heading: version ? engineText : t('shell.backend.title'),
      facts: [
        [t('ov.f.api'), apiText],
        ...fact(t('ov.f.build'), version?.build?.revision?.slice(0, 12)),
        [t('ui.backendUrl'), address],
        // The built-in demo data runs without a profile.
        ...fact(t('settings.profile'), profile?.name)
      ],
      about: t('about.title'),
      edit: {href: href('settings', {card: 'backend'}), label: t('shell.backend.edit')}
    },
    shortcuts,
    shortcutPaths: Object.fromEntries(shortcuts.map(item => [item.key, item.path])),
    about: {
      title: t('about.title'),
      close: t('ui.close'),
      duck: t('about.duck'),
      quack: t('about.quack'),
      tagline: t('about.tagline', {engine: org.split('/').pop()!}),
      credits: t('about.credits'),
      privacy: t('about.privacy'),
      versionText: `v${import.meta.env.VITE_DOONA_VERSION}`,
      items: [
        [t('ov.f.engine'), engineText + build],
        [t('ov.f.api'), apiText],
        [t('about.contract'), contractText],
        [t('about.license'), import.meta.env.VITE_DOONA_LICENSE]
      ],
      repositories: [
        {href: import.meta.env.VITE_DOONA_REPO, label: 'doona'},
        {href: org, label: org.split('/').pop()!}
      ]
    }
  };
}
const fact = (label: string, value: string | undefined): Array<[string, string]> => (value ? [[label, value]] : []);
// The connection as the shell already knows it from discovery and the version read; no read of its own. A refused
// credential needs a sign-in, a failed discovery means the backend cannot be reached, and a backend that answers
// discovery but not the version read works with less than the shell expects.
function backendState(
  needsLogin: boolean,
  connecting: boolean,
  capabilityError: Error | null,
  versionError: Error | null
): [BackendTone, 'shell.backend.signIn' | 'shell.backend.connecting' | 'shell.backend.offline' | 'shell.backend.degraded' | 'shell.backend.connected'] {
  if (needsLogin) return ['warn', 'shell.backend.signIn'];
  if (connecting) return ['neutral', 'shell.backend.connecting'];
  if (capabilityError) return ['err', 'shell.backend.offline'];
  if (versionError) return ['warn', 'shell.backend.degraded'];
  return ['ok', 'shell.backend.connected'];
}
// Apply writes held rules; reload leaves them held. Each waits while the other is running.
export type TopBarCommands = {
  apply: {label: string; count: number; busy: boolean; blocked: boolean} | null;
  reload: {label: string; busy: boolean; blocked: boolean} | null;
};
export function topBarCommands(held: {count: number; label: string; busy: boolean}, canReload: boolean, reloading: boolean, t: Translator): TopBarCommands {
  return {
    apply: held.count ? {label: held.label, count: held.count, busy: held.busy, blocked: reloading} : null,
    reload: canReload ? {label: t('shell.reloadEngine'), busy: reloading, blocked: held.busy} : null
  };
}
export function wordmark(honked: boolean) {
  return honked ? 'doooooona' : 'doona';
}
export function duckView(taps: number) {
  const honked = taps >= 5;
  const painted = honked && (taps - 5) % 2 === 1;
  return {honked, painted, hop: taps > 0 && !painted, wordmark: wordmark(honked)};
}
export function shellWords(palette: PaletteId, backendName: string | undefined): Rewording | undefined {
  const words = paletteWords(palette);
  const backend = engineWords(backendName);
  return words && backend ? {...words, ...backend} : (words ?? backend);
}

// The appearance menu: one section per run of palettes that share a group. Other only gathers its palettes, so their
// names do not start with it.
export function paletteMenu(t: Translator): PaletteSection[] {
  const sections: Array<PaletteSection & {group: string}> = [];
  for (const palette of palettes) {
    const item = {id: palette.id, label: t(palette.label)};
    const last = sections.at(-1);
    if (last?.group === palette.group) last.items.push(item);
    else sections.push({group: palette.group, title: t(palette.group), plain: palette.group === 'palette.other', items: [item]});
  }
  return sections;
}

export const languageItems = LANGS.map(([id, label]) => ({id, label}));
export function appearanceMenu(t: Translator, scheme: Scheme, dark: boolean) {
  return {
    schemes: [
      {id: 'system', label: t('theme.system')},
      {id: 'light', label: t('theme.light')},
      {id: 'dark', label: t('theme.dark')}
    ],
    themeLabel: t('shell.theme', {theme: t(scheme === 'system' ? 'theme.system' : dark ? 'theme.dark' : 'theme.light')})
  };
}
