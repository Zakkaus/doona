import {afterEach, expect, it, vi} from 'vitest';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function storage(values: Map<string, string>) {
  const port = {
    reads: 0,
    getItem: (key: string) => {
      port.reads++;
      return values.get(key) ?? null;
    },
    setItem: (key: string, value: string) => void values.set(key, value),
    removeItem: (key: string) => void values.delete(key)
  };
  return port;
}

it('reads storage for the client again only after a write or a storage event', async () => {
  const local = storage(new Map([['doona-profiles', JSON.stringify([{id: 'home', name: 'Home', api: 'https://home.example', token: ''}])]]));
  const session = storage(new Map());
  const window = new EventTarget();
  vi.stubGlobal('localStorage', local);
  vi.stubGlobal('sessionStorage', session);
  vi.stubGlobal('window', window);
  vi.resetModules();
  const {getApi} = await import('./index');
  const {writeProfiles} = await import('./profiles');
  const {saveSession} = await import('./session');
  const first = getApi();
  const reads = () => local.reads + session.reads;
  const before = reads();
  expect(getApi()).toBe(first);
  expect(reads()).toBe(before);

  window.dispatchEvent(new Event('storage'));
  expect(getApi()).toBe(first);
  expect(reads()).toBeGreaterThan(before);

  saveSession('home', 'https://home.example', 'hnk1_x');
  const signedIn = getApi();
  expect(signedIn).not.toBe(first);
  expect(getApi()).toBe(signedIn);

  writeProfiles({profiles: [{id: 'home', name: 'Home', api: 'https://other.example', token: ''}], activeId: 'home'});
  expect(getApi()).not.toBe(signedIn);
});

it('keeps its backend when another tab deletes the profile this tab uses', async () => {
  const values = new Map([
    [
      'doona-profiles',
      JSON.stringify([
        {id: 'home', name: 'Home', api: 'https://home.example', token: 'a'},
        {id: 'work', name: 'Work', api: 'https://work.example', token: 'b'}
      ])
    ],
    ['doona-profile', 'home']
  ]);
  const window = new EventTarget();
  vi.stubGlobal('localStorage', storage(values));
  vi.stubGlobal('sessionStorage', storage(new Map()));
  vi.stubGlobal('window', window);
  vi.resetModules();
  const {getApi} = await import('./index');
  const home = getApi();
  values.set('doona-profiles', JSON.stringify([{id: 'work', name: 'Work', api: 'https://work.example', token: 'b'}]));
  window.dispatchEvent(new Event('storage'));
  expect(getApi()).toBe(home);
});

it('keeps its backend when another tab deletes every profile', async () => {
  const values = new Map([
    ['doona-profiles', JSON.stringify([{id: 'home', name: 'Home', api: 'https://home.example', token: 'a'}])],
    ['doona-profile', 'home']
  ]);
  const window = new EventTarget();
  vi.stubGlobal('localStorage', storage(values));
  vi.stubGlobal('sessionStorage', storage(new Map()));
  vi.stubGlobal('window', window);
  vi.resetModules();
  const {getApi} = await import('./index');
  const home = getApi();
  values.set('doona-profiles', '[]');
  window.dispatchEvent(new Event('storage'));
  getApi();
  await vi.dynamicImportSettled();
  window.dispatchEvent(new Event('storage'));
  expect(getApi()).toBe(home);
});

it("keeps its backend when another tab edits the address or token of this tab's profile", async () => {
  const values = new Map([
    ['doona-profiles', JSON.stringify([{id: 'home', name: 'Home', api: 'https://home.example', token: 'a'}])],
    ['doona-profile', 'home']
  ]);
  const window = new EventTarget();
  vi.stubGlobal('localStorage', storage(values));
  vi.stubGlobal('sessionStorage', storage(new Map()));
  vi.stubGlobal('window', window);
  const fetches: Array<[string, string | null]> = [];
  vi.stubGlobal('fetch', async (input: RequestInfo, init?: RequestInit) => {
    const request = new Request(input, init);
    fetches.push([request.url, request.headers.get('Authorization')]);
    return Response.json({});
  });
  vi.resetModules();
  const {getApi} = await import('./index');
  const home = getApi();
  values.set('doona-profiles', JSON.stringify([{id: 'home', name: 'Home', api: 'https://other.example', token: 'b'}]));
  window.dispatchEvent(new Event('storage'));
  expect(getApi()).toBe(home);
  await getApi().version();
  expect(fetches).toEqual([[expect.stringMatching(/^https:\/\/home\.example\//), 'Bearer a']]);
});

it('drops the saved token another tab signed out of', async () => {
  const profile = {id: 'home', name: 'Home', api: 'https://home.example', token: 'a'};
  const values = new Map([
    ['doona-profiles', JSON.stringify([profile])],
    ['doona-profile', 'home']
  ]);
  const window = new EventTarget();
  vi.stubGlobal('localStorage', storage(values));
  vi.stubGlobal('window', window);
  vi.resetModules();
  const {getApi, holdsCredential} = await import('./index');
  const signedIn = getApi();
  expect(holdsCredential()).toBe(true);
  values.set('doona-profiles', JSON.stringify([{...profile, token: ''}]));
  window.dispatchEvent(new Event('storage'));
  expect(holdsCredential()).toBe(false);
  expect(getApi()).not.toBe(signedIn);
});

it('drops the password session another tab signed out of', async () => {
  const values = new Map([
    ['doona-profiles', JSON.stringify([{id: 'home', name: 'Home', api: 'https://home.example', token: ''}])],
    ['doona-profile', 'home'],
    ['doona-session', JSON.stringify({profileId: 'home', api: 'https://home.example', token: 'hnk1_x'})]
  ]);
  const window = new EventTarget();
  vi.stubGlobal('localStorage', storage(values));
  vi.stubGlobal('sessionStorage', storage(new Map()));
  vi.stubGlobal('window', window);
  const fetches: Array<string | null> = [];
  vi.stubGlobal('fetch', async (input: RequestInfo, init?: RequestInit) => {
    fetches.push(new Request(input, init).headers.get('Authorization'));
    return Response.json({});
  });
  vi.resetModules();
  const {getApi} = await import('./index');
  await getApi().version();
  values.delete('doona-session');
  window.dispatchEvent(new Event('storage'));
  await getApi().version();
  expect(fetches).toEqual(['Bearer hnk1_x', null]);
});
