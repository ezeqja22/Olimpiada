// The email survives a refresh in this tab; a pre-verification token never
// becomes the active session or gets persisted in browser storage.
const KEY = "olimpiada_pending_verification";
let pendingToken = null;
const normalized = value => String(value || "").trim().toLowerCase();

export function rememberPendingVerification(email, token) {
  const address = String(email || "").trim();
  pendingToken = token ? { email: normalized(address), token } : null;
  try { sessionStorage.setItem(KEY, address); } catch { /* direct entry still works */ }
}

export function pendingVerificationEmail() {
  try { return sessionStorage.getItem(KEY) || ""; } catch { return ""; }
}

export function finishPendingVerification(email) {
  const matches = normalized(email);
  const token = pendingToken?.email === matches ? pendingToken.token : null;
  if (pendingToken?.email === matches) pendingToken = null;
  try {
    if (normalized(pendingVerificationEmail()) === matches) sessionStorage.removeItem(KEY);
  } catch { /* storage is optional */ }
  return token;
}
