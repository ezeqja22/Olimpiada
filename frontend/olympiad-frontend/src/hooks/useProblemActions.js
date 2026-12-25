import { useEffect, useState } from "react";
import axios from "axios";
import { API, authHeaders } from "../catalogue";
import { useLanguage } from "../context/LanguageContext";
import { useToast } from "../components/ToastProvider";
import { useFeatureSettings } from "./useFeatureSettings";

/** The member's votes and saved marks for the problems with these ids, and the actions that change them. */
export function useProblemActions(ids) {
  const sq = useLanguage().lang === "sq";
  const { showToast } = useToast();
  const { checkFeatureEnabled, showFeatureDisabledAlert } = useFeatureSettings();
  const [voteData, setVoteData] = useState({});
  const [bookmarkData, setBookmarkData] = useState({});
  const key = ids.join(",");

  useEffect(() => {
    if (!key) return undefined;
    let active = true;
    const load = (path, save) => axios.post(`${API}/auth/problems/${path}`, key.split(",").map(Number), { headers: authHeaders() })
      .then(({ data }) => { if (active) save(data || {}); }).catch(() => {});
    load("vote-status-bulk", setVoteData);
    load("bookmark-status", setBookmarkData);
    return () => { active = false; };
  }, [key]);

  const onVote = async (id, type) => {
    if (!checkFeatureEnabled("voting_enabled")) return showFeatureDisabledAlert("Voting");
    try {
      const { data } = await axios.post(`${API}/auth/problems/${id}/vote`, { vote_type: type }, { headers: authHeaders() });
      setVoteData((old) => ({ ...old, [id]: data }));
    } catch {
      showToast(sq ? "Vota nuk u ruajt. Provo përsëri." : "Your vote was not saved. Please try again.", "error");
    }
    return undefined;
  };
  const onBookmark = async (id) => {
    if (!checkFeatureEnabled("bookmarks_enabled")) return showFeatureDisabledAlert("Bookmarks");
    const saved = Boolean(bookmarkData[id]?.isBookmarked);
    const mark = (isBookmarked) => setBookmarkData((old) => ({ ...old, [id]: { isBookmarked } }));
    mark(!saved);
    try {
      await axios({ method: saved ? "delete" : "post", url: `${API}/auth/problems/${id}/bookmark`, data: {}, headers: authHeaders() });
    } catch (error) {
      // The server refuses when the problem already is in the state that was asked for.
      if (error.response?.status === (saved ? 404 : 400)) return undefined;
      mark(saved);
      showToast(sq ? "Ndryshimi nuk u ruajt. Provo përsëri." : "The change was not saved. Please try again.", "error");
    }
    return undefined;
  };
  return { voteData, bookmarkData, onVote, onBookmark };
}
