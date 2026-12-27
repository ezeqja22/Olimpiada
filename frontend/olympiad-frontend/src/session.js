// Reads the session token's own data. The server still checks every request.
export function tokenClaims(token) {
  try {
    const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part)) || {};
  } catch {
    return {};
  }
}

const DEFAULT_IDLE_LIMIT = 2 * 60 * 60 * 1000;

// How long a visitor may be inactive, as set by the administrator when the token was made.
export function idleLimit(token) {
  const { exp, iat } = tokenClaims(token);
  return exp > iat ? (exp - iat) * 1000 : DEFAULT_IDLE_LIMIT;
}

// Only these answers mean the session is over. A lost connection does not.
export const sessionRejected = (error) => [401, 403].includes(error?.response?.status);


export const SESSION_ACTIVITY_KEY = "olimpiada_session_activity";
const WRITE_INTERVAL = 5_000;

export function sessionId(token) {
  const { sid } = tokenClaims(token);
  return typeof sid === "string" && sid ? sid : null;
}

// Activity belongs to the server session (sid), not the tab or a single JWT.
// Only a timestamp and the session identifier are shared, never token contents.
export function sharedActivity(token, now = Date.now()) {
  const sid = sessionId(token);
  if (!sid) return null;
  try {
    const value = JSON.parse(localStorage.getItem(SESSION_ACTIVITY_KEY));
    return value?.sid === sid && Number.isFinite(value.at) && value.at > 0 && value.at <= now
      ? value.at : null;
  } catch {
    return null;
  }
}

export function publishActivity(token, now = Date.now(), force = false) {
  const sid = sessionId(token);
  if (!sid) return;
  try {
    // An older tab must not overwrite activity for a different login.
    if (sessionId(localStorage.getItem("token")) !== sid) return;
    const previous = sharedActivity(token, now);
    if (previous !== null && (previous === now || (!force && now - previous < WRITE_INTERVAL))) return;
    localStorage.setItem(SESSION_ACTIVITY_KEY, JSON.stringify({ sid, at: now }));
  } catch {
    // If storage is unavailable, the local inactivity timer still works.
  }
}
