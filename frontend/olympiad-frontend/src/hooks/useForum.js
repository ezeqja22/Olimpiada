import { useEffect, useRef } from "react";
import { useToast } from "../components/ToastProvider";
import { useLanguage } from "../context/LanguageContext";
import { problemText } from "../forums";

export const useText = () => {
  const { lang } = useLanguage();
  return { lang, t: (sq, en) => (lang === "sq" ? sq : en) };
};

/** Shows a refusal of the server as a toast. */
export function useForumActions() {
  const { lang } = useText();
  const { showToast } = useToast();
  return async (call, sq, en) => {
    try {
      await call();
      return true;
    } catch (error) {
      showToast(problemText(error, lang, sq, en), "error");
      return false;
    }
  };
}

/** Calls `task` now and then every `seconds`, but not while the browser tab is hidden. A new `restart` begins again. */
export function useRepeated(task, seconds, enabled = true, restart = 0) {
  const latest = useRef(task);
  latest.current = task;
  useEffect(() => {
    if (!enabled) return undefined;
    latest.current();
    const timer = setInterval(() => { if (!document.hidden) latest.current(); }, seconds * 1000);
    return () => clearInterval(timer);
  }, [seconds, enabled, restart]);
}
