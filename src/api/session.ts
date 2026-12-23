import {closeSession} from './auth';
import {normalizeApi, touchStorage} from './profiles';
import {storageKeys} from './storage';

// A password session lasts until it is signed out or the backend ends it: localStorage keeps it across a closed tab or
// browser, and every tab of this site shares it, so signing out or an ended session in one signs the others out too.
// It is bound to the profile and endpoint it was opened for, so switching either never sends it elsewhere. Its end is
// the backend's to judge: the browser clock can run hours off a router's, and the backend's 401 ends the session.
type Stored = {profileId: string; api: string; token: string};
const KEY = storageKeys.session;

function read(): Stored | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!value || typeof value !== 'object') return null;
    const {profileId, api, token} = value as Partial<Stored>;
    return typeof profileId === 'string' && typeof api === 'string' && typeof token === 'string' ? {profileId, api, token} : null;
  } catch {
    return null;
  }
}

export function sessionToken(profileId: string, api: string): string | null {
  const stored = read();
  return stored && stored.profileId === profileId && stored.api === same(api) ? stored.token : null;
}
const same = (api: string) => {
  try {
    return normalizeApi(api);
  } catch {
    return null;
  }
};

// Once its token is gone from storage nobody can sign a session out, so the backend is asked to end it. Its answer
// changes nothing here: an unreachable backend ends the session when it expires.
const revoke = ({api, token}: Stored) => void closeSession(api, token).catch(() => {});

export function saveSession(profileId: string, api: string, token: string) {
  const previous = read();
  localStorage.setItem(KEY, JSON.stringify({profileId, api: normalizeApi(api), token} satisfies Stored));
  touchStorage();
  if (previous && previous.token !== token) revoke(previous);
}

export function clearSession() {
  try {
    localStorage.removeItem(KEY);
    touchStorage();
  } catch {
    // Unavailable storage holds no session to clear.
  }
}

// A session whose profile was deleted can never be sent again, so it is not left behind in storage.
export function dropOrphanSession(profileIds: readonly string[]) {
  const stored = read();
  if (stored && !profileIds.includes(stored.profileId)) {
    clearSession();
    revoke(stored);
  }
}

// The backend refused the session: it is dropped once, and the page remembers that it ended until the next load,
// however often the sign-in screen mounts in between.
let ended = false;
export function endSession(profileId: string, api: string): boolean {
  const stored = read();
  if (stored && stored.profileId === profileId && stored.api === same(api)) {
    clearSession();
    ended = true;
  }
  return ended;
}
