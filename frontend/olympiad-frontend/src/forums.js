import axios from "axios";
import { API, authHeaders } from "./catalogue";

/** Calls the forum API as the signed-in member and returns the answer's data. */
export async function forumRequest(method, path, data) {
  const response = await axios({ method, url: `${API}/auth/forums${path}`, data, headers: authHeaders() });
  return response.data;
}

/** The server explains refusals in English, so Albanian readers get the page's own text. */
export const problemText = (error, lang, sq, en) => {
  const detail = error.response?.data?.detail;
  return lang === "sq" ? sq : typeof detail === "string" ? detail : en;
};

export const isSiteStaff = (user) => Boolean(user && (user.is_superuser || ["moderator", "reviewer", "admin", "super_admin"].includes(user.role)));

const forumPermissions = { moderator: ["pin", "moderate", "kick"], helper: ["pin"] };
/** What a member may do in a forum. Its creator and the site staff may do everything. */
export const forumCan = (user, role, permission) => isSiteStaff(user) || role === "creator" || Boolean(forumPermissions[role]?.includes(permission));

export const roleNames = {
  creator: { sq: "Krijuesi", en: "Creator" },
  moderator: { sq: "Moderator", en: "Moderator" },
  helper: { sq: "Ndihmës", en: "Helper" },
  member: { sq: "Anëtar", en: "Member" },
};
