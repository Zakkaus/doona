import {useCallback, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {flushSync} from 'react-dom';
import {useT, type Params} from '../../i18n';
import type {Key} from '../../i18n';
import {discoverAuth} from '../../api/auth';
import {uuid} from '../../api/hash';
import {DEMO_API, isDemoApi, normalizeApi, readProfiles, suggestedBackendUrl, writeProfiles, type Profile} from '../../api/profiles';
import {dropOrphanSession} from '../../api/session';
import {storageKeys} from '../../api/storage';
import {toast} from '../../ui/ui';
import {fieldLanding, useLanding} from '../../ui/landing';
import {readSettings} from '../../shell/preferences';
import {useDraftGuard, useLeave} from '../../shell/draft';
import {parseHash, replaceAddress, replaceRoute} from '../../shell/route';
import {defaultRoute, type RoutePath} from '../../shell/routes';
import {useConnectionTest} from './connectionTest';
import {cardHeadingId} from './nav';
import type {ConnectionDocs} from './view';

// `id` changes with each failed save, so the dialog's alert takes focus again on a repeat.
type Result = {key: Key; params?: Params; error?: boolean; requestId?: string | null; id?: number; docs?: ConnectionDocs};

function readPairing(query: string): {api: string; token: string} | null {
  const params = new URLSearchParams(query);
  const api = params.get('api');
  return api ? {api, token: params.get('token') ?? ''} : null;
}

// The origin a token in the form belongs to; null while the address is not one.
function originOf(api: string): string | null {
  try {
    return new URL(normalizeApi(api)).origin;
  } catch {
    return null;
  }
}

// `startApi` fills the address field in place of the saved backend's.
export function useBackendForm(query: string, startPage: RoutePath = defaultRoute, startApi?: string) {
  const t = useT();
  const [saved] = useState(readSettings);
  // A first run suggests the native API on this page's host; a saved backend wins.
  const [defaultApi] = useState(() => startApi ?? saved.api ?? suggestedBackendUrl());
  const [api, setApi] = useState(defaultApi);
  const [token, setToken] = useState(saved.token);
  const [paired, setPaired] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const {pending, running, cancel: cancelProbe, run: runProbe} = useConnectionTest();
  // Pairing links also fill an already-open form without saving the credentials.
  const dirty = api !== defaultApi || token !== saved.token;
  const guard = useDraftGuard(
    dirty,
    () => {
      setApi(defaultApi);
      setToken(saved.token);
      setPaired(false);
    },
    'config.draftBackend'
  );
  const leave = useLeave();
  const [lastQuery, setLastQuery] = useState<string | null>(null);
  if (lastQuery !== query) {
    setLastQuery(query);
    const pair = readPairing(query);
    if (pair) {
      setPaired(true);
      setApi(pair.api);
      setToken(pair.token);
      setResult(null);
    }
  }
  useEffect(() => {
    const params = new URLSearchParams(query);
    if (params.has('api')) {
      params.delete('api');
      params.delete('token');
      replaceRoute('settings', params.toString());
    }
  }, [query]);
  const card = new URLSearchParams(query).get('card');
  const field = new URLSearchParams(query).get('field');
  // `field` lands on the control inside the card's `data-setting="{field}"` (settingsFields in nav.ts). A control that
  // renders once its data arrives is waited for with the card marked; a hidden or disabled one leaves it there. A card
  // on a tab opened for the first time mounts a render later, so it is waited for the same way.
  // A field whose control is disabled leaves focus on the card's heading.
  useLanding(card && `${card}\n${field ?? ''}`, () => {
    const heading = card ? document.getElementById(cardHeadingId(card)) : null;
    const section = heading?.closest('section');
    if (!section) return null;
    const found = field ? fieldLanding(section, field) : null;
    return found ? {...found, focus: found.focus ?? heading} : {target: section, provisional: !!field};
  });
  const params = new URLSearchParams(query);
  const loginProfile = params.get('profile');
  const [changedLogin, setChangedLogin] = useState(false);
  const loginApi = params.get('endpoint');
  const staleLogin = changedLogin || (loginProfile !== null && (loginProfile !== saved.activeId || loginApi !== saved.api));
  const loginReason = loginProfile === saved.activeId ? params.get('reason') : null;
  const active = saved.profiles.find(profile => profile.id === saved.activeId);
  const [invalid, setInvalid] = useState(false);
  const [saving, setSaving] = useState(false);
  const saveLock = useRef(false);
  const saveFailures = useRef(0);

  const resetProbe = useCallback(() => {
    cancelProbe();
    setResult(null);
  }, [cancelProbe]);
  // A pairing link drops the test in flight; its result was cleared with the pairing.
  useLayoutEffect(() => {
    if (readPairing(query)) cancelProbe();
  }, [query, cancelProbe]);
  // How the backend in the address field signs in, as its public discovery says: read for the saved backend when the
  // page opens and again by each connection test. A password backend has no bearer to paste, so its field is hidden.
  const [auth, setAuth] = useState<{base: string; password: boolean} | null>(null);
  useEffect(() => {
    let base: string;
    try {
      base = normalizeApi(saved.api ?? '');
    } catch {
      return;
    }
    if (isDemoApi(base)) return;
    const controller = new AbortController();
    discoverAuth(base, controller.signal).then(
      found => setAuth({base, password: found?.mode === 'password'}),
      () => {}
    );
    return () => controller.abort();
  }, [saved.api]);
  // The built-in demo ignores any token.
  const demo = isDemoApi(api.trim());
  const passwordMode = (() => {
    try {
      return auth !== null && auth.password && auth.base === normalizeApi(api);
    } catch {
      return false;
    }
  })();
  const validate = (value: string) => {
    if (!value.trim()) {
      setInvalid(true);
      return null;
    }
    try {
      const base = normalizeApi(value);
      setInvalid(false);
      return base;
    } catch {
      setInvalid(true);
      return null;
    }
  };
  const changeApi = (value: string) => {
    // A token stays with the origin it was entered for: another origin starts without one, the saved one gets its own back.
    // A pairing link's address may be another backend on the saved origin, so it never gets the saved token.
    const origin = originOf(value);
    if (origin !== originOf(api)) setToken(!paired && origin !== null && origin === originOf(saved.api ?? '') ? saved.token : '');
    setApi(value);
    validate(value);
    resetProbe();
  };
  const changeToken = (value: string) => {
    setToken(value);
    resetProbe();
  };
  const write = (profiles: Profile[], activeId: string, destination?: {route: RoutePath; query: string}) => {
    if (saveLock.current) return;
    saveLock.current = true;
    flushSync(() => setSaving(true));
    try {
      writeProfiles({profiles, activeId});
      dropOrphanSession(profiles.map(profile => profile.id));
    } catch {
      setResult({key: 'settings.saveError', error: true, id: ++saveFailures.current});
      saveLock.current = false;
      setSaving(false);
      // An open profile dialog shows the failure itself.
      if (!dialog) toast('negative', t('settings.saveError'));
      return;
    }
    try {
      guard.clear();
      sessionStorage.setItem(storageKeys.saved, '1');
    } catch {
      /* Storage can be unavailable. */
    }
    if (destination) replaceAddress(destination.route, destination.query);
    // Rebuild requests, SSE subscriptions, and module-level observation state for the new backend.
    location.reload();
  };
  // Whatever other form holds unsaved changes is answered for before the saved backend changes, not at the reload.
  const persist = (profiles: Profile[], activeId: string, destination?: {route: RoutePath; query: string}) =>
    guard.leave(() => write(profiles, activeId, destination));
  // Read again for each write: another tab may have saved, deleted or signed out of a profile since this page opened.
  const stored = () => readProfiles().profiles;
  // The saved profiles with one for this address, named by its host unless it is known already.
  const withBackend = (base: string, token: string) => {
    const profiles = stored();
    const known = profiles.find(profile => profile.api === base);
    const profile = known ?? {id: uuid(), name: isDemoApi(base) ? t('shell.backend.demo') : new URL(base).host, api: base, token: ''};
    const next = {...profile, token: token || profile.token};
    return {profiles: known ? profiles.map(item => (item === known ? next : item)) : [...profiles, next], activeId: next.id};
  };
  const editedProfiles = () => {
    const base = validate(api);
    if (base === null) return null;
    // An address a pairing link brought never takes over the active profile.
    if (paired && base !== active?.api) return withBackend(base, token);
    const profiles = stored();
    const current = profiles.find(profile => profile.id === saved.activeId);
    // An unedited token gives way to what another tab saved for this address since, or signed out of.
    const unedited = token === saved.token || (paired && !token);
    const kept = unedited && current && (current.api === base || !current.token) ? current.token : token;
    const profile = {...(current ?? active ?? {id: uuid(), name: t('settings.backend')}), api: base, token: kept};
    return {profiles: current ? profiles.map(item => (item === current ? profile : item)) : [...profiles, profile], activeId: profile.id};
  };
  const save = () => {
    if (staleLogin || invalid) return;
    const edited = editedProfiles();
    if (!edited) {
      toast('negative', t('settings.invalidUrl'));
      return;
    }
    let {profiles} = edited;
    if (loginProfile !== null) {
      try {
        const current = readProfiles();
        const original = current.profiles.find(profile => profile.id === loginProfile);
        // The token is meant for the address that rejected the sign-in, so it is saved with no other.
        if (current.activeId !== loginProfile || !original || original.api !== loginApi || normalizeApi(api) !== loginApi) {
          setChangedLogin(true);
          return;
        }
        profiles = current.profiles.map(profile => (profile.id === loginProfile ? {...profile, token: token.trim()} : profile));
      } catch {
        toast('negative', t('settings.saveError'));
        return;
      }
    }
    const back = params.get('return');
    if (loginProfile === saved.activeId && back?.startsWith('#/')) {
      const destination = parseHash(back);
      persist(profiles, edited.activeId, destination);
    } else
      persist(profiles, edited.activeId, saved.api === null || dirty ? {route: startPage === 'settings' ? defaultRoute : startPage, query: ''} : undefined);
  };
  // A first run may keep the built-in demo instead: saved as its own profile, it ends the first run as a backend would.
  const keepDemo = () => {
    const {profiles, activeId} = withBackend(DEMO_API, '');
    persist(profiles, activeId, {route: startPage === 'settings' ? defaultRoute : startPage, query: ''});
  };
  // The shell asks about this form's edits too: a question of the page's own would stand beside the shell's once Back is
  // pressed while it is open.
  const switchProfile = (id: string) => {
    if (id === saved.activeId || !saved.profiles.some(profile => profile.id === id)) return;
    leave(() => {
      const profiles = stored();
      if (profiles.some(profile => profile.id === id)) write(profiles, id);
      else toast('warning', t('settings.switchProfileGone'));
    });
  };
  const testConnection = async () => {
    if (running()) return;
    resetProbe();
    const base = validate(api);
    if (base === null) return;
    if (isDemoApi(base)) {
      setResult({key: 'settings.demo'});
      toast('neutral', t('settings.demo'));
      return;
    }
    await runProbe(base, token, outcome => {
      if ('failure' in outcome) {
        const {failure, requestId} = outcome;
        setResult({...failure, error: true, requestId});
        // The failure is already named in the page language; the raw message (a DOMException, "Failed to fetch") is not.
        toast('negative', t(failure.key, failure.params));
        return;
      }
      const {version, password} = outcome;
      setAuth({base, password});
      setResult({key: 'settings.reachable', params: {version}});
      toast('positive', t('settings.reachable', {version}));
    });
  };
  // Saves the address as a profile of its own once it answers, and reloads into its sign-in. The active profile is kept.
  const connect = async () => {
    if (running() || saveLock.current) return;
    resetProbe();
    const base = validate(api);
    if (base === null) return;
    // The form shows only on the demo, so its address keeps the active profile.
    if (isDemoApi(base)) {
      persist(stored(), saved.activeId);
      return;
    }
    await runProbe(base, '', outcome => {
      // A backend that asks for a token has answered; its sign-in takes the token.
      if ('failure' in outcome && outcome.failure.key !== 'settings.unauthorized') {
        setResult({...outcome.failure, error: true, requestId: outcome.requestId});
        return;
      }
      const {profiles, activeId} = withBackend(base, '');
      persist(profiles, activeId);
    });
  };

  const [dialog, showDialog] = useState<'add' | 'rename' | 'delete' | null>(null);
  // A dialog shows only what happens in it; a connection test from before is dropped.
  const setDialog = (next: typeof dialog) => {
    if (next) resetProbe();
    showDialog(next);
  };
  const [name, setName] = useState('');
  const confirmProfile = () => {
    if (dialog === 'delete') {
      const profiles = stored().filter(profile => profile.id !== active?.id);
      persist(profiles, profiles[0]?.id ?? '');
      return;
    }
    if (!name.trim()) return;
    // The saved profiles, not the form: an unsaved URL or token is written only by Save.
    if (dialog === 'add') {
      const profile = {id: uuid(), name: name.trim(), api: DEMO_API, token: ''};
      persist([...stored(), profile], profile.id);
    } else {
      persist(
        stored().map(profile => (profile.id === active?.id ? {...profile, name: name.trim()} : profile)),
        saved.activeId
      );
    }
  };

  return {
    staleLogin,
    loginReason,
    dialog,
    setDialog,
    name,
    setName,
    confirmProfile,
    saved,
    active,
    api,
    changeApi,
    token,
    changeToken,
    demo,
    passwordMode,
    paired,
    dirty,
    invalid,
    result,
    // The last test reached the backend in the form, so saving it is the next step.
    reachable: result?.key === 'settings.reachable',
    pending,
    saving,
    save,
    switchProfile,
    testConnection,
    connect,
    keepDemo
  };
}
