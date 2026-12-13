// Cognito login. With VITE_USE_MOCK=true (default) no AWS is needed:
// log in with any username; "warden..." -> warden, "guard..."/"faculty..." -> guard, anything else -> student.
export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false';
const MOCK_KEY = 'gp_mock_session';

// Group names are what Person A puts in the Cognito pool.
export function roleFromGroups(groups = []) {
  const g = groups.map((x) => String(x).toLowerCase());
  if (g.includes('warden')) return 'warden';
  if (g.includes('guard') || g.includes('faculty')) return 'guard';
  if (g.includes('student')) return 'student';
  return null;
}

// Loaded lazily so the Cognito SDK is not downloaded in mock mode.
async function cognito() {
  const lib = await import('amazon-cognito-identity-js');
  const pool = new lib.CognitoUserPool({
    UserPoolId: import.meta.env.VITE_COGNITO_USER_POOL_ID,
    ClientId: import.meta.env.VITE_COGNITO_CLIENT_ID,
  });
  return { lib, pool };
}

function sessionFrom(cognitoSession) {
  const idToken = cognitoSession.getIdToken();
  const p = idToken.decodePayload();
  return {
    username: p['cognito:username'] || p.email,
    role: roleFromGroups(p['cognito:groups']),
    token: idToken.getJwtToken(),
  };
}

export async function login(username, password) {
  if (USE_MOCK) {
    const name = username.trim().toLowerCase();
    const role = name.startsWith('warden')
      ? 'warden'
      : name.startsWith('guard') || name.startsWith('faculty')
        ? 'guard'
        : 'student';
    const session = { username: username.trim(), role, token: 'mock-token' };
    localStorage.setItem(MOCK_KEY, JSON.stringify(session));
    return session;
  }
  const { lib, pool } = await cognito();
  const user = new lib.CognitoUser({ Username: username, Pool: pool });
  const details = new lib.AuthenticationDetails({ Username: username, Password: password });
  return new Promise((resolve, reject) => {
    user.authenticateUser(details, {
      onSuccess: (result) => resolve(sessionFrom(result)),
      onFailure: (err) => reject(new Error(err.message || 'Login failed')),
      newPasswordRequired: () =>
        reject(new Error('Your password must be reset. Ask the admin to set a permanent one.')),
    });
  });
}

// Returns the current session (refreshing the token if needed) or null.
export async function getSession() {
  if (USE_MOCK) {
    try {
      return JSON.parse(localStorage.getItem(MOCK_KEY));
    } catch {
      return null;
    }
  }
  const { pool } = await cognito();
  const user = pool.getCurrentUser();
  if (!user) return null;
  return new Promise((resolve) => {
    user.getSession((err, s) => resolve(err || !s || !s.isValid() ? null : sessionFrom(s)));
  });
}

export async function logout() {
  localStorage.removeItem(MOCK_KEY);
  if (!USE_MOCK) {
    const { pool } = await cognito();
    const user = pool.getCurrentUser();
    if (user) user.signOut();
  }
}
