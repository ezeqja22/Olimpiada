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
