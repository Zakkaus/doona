// `session` marks a token opened with a password, which signing out ends on the backend; a pasted one is only forgotten.
export type StoredConnection = {address: string; token: string; session?: boolean};
const key = 'doona-lite.connection';

export function readConnection(): StoredConnection | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (value && typeof value === 'object' && 'address' in value && typeof value.address === 'string' && 'token' in value && typeof value.token === 'string') {
      return {address: value.address, token: value.token, ...('session' in value && value.session === true && {session: true})};
    }
  } catch {
    // A blocked or damaged store leaves the sign-in form available.
  }
  return null;
}

export function writeConnection(connection: StoredConnection) {
  localStorage.setItem(key, JSON.stringify(connection));
}

export function clearConnection(expected: StoredConnection) {
  const current = readConnection();
  if (current?.address === expected.address && current.token === expected.token) localStorage.removeItem(key);
}
