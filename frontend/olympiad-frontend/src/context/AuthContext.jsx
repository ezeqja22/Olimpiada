import React, {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState,
} from "react";
import axios from "axios";
import { idleLimit, sessionRejected, sessionId, sharedActivity, publishActivity } from "../session";

const API_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";
const REFRESH_INTERVAL = 3 * 60 * 1000;
const AuthContext = createContext(null);
const header = token => ({ Authorization: "Bearer " + token });

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const lastInteraction = useRef(Date.now());
  const lastRefresh = useRef(Date.now());
  const trackedSession = useRef(null);
  const trackedToken = useRef(null);
  const lastPublished = useRef(0);

  // A dormant tab may wake up after a different tab has signed in. Always
  // reconcile the session identity before deciding it is inactive.
  const reconcileSession = useCallback((token, now = Date.now()) => {
    const identity = sessionId(token) || token;
    const common = sharedActivity(token, now);
    if (trackedSession.current !== identity) {
      trackedSession.current = identity;
      lastInteraction.current = common ?? now;
      lastRefresh.current = now;
      lastPublished.current = 0;
    } else if (trackedToken.current !== token) {
      // A token rotation in another tab is not user activity.
      lastRefresh.current = now;
    }
    trackedToken.current = token;
    if (common !== null) lastInteraction.current = Math.max(lastInteraction.current, common);
  }, []);

  const endSession = useCallback(token => {
    if (!token || localStorage.getItem("token") !== token) return;
    sessionStorage.setItem("olimpiada_logout_at",String(Date.now()));
    localStorage.removeItem("token");
    reconcileSession(null);
    setCurrentUser(null);
    axios.post(API_URL + "/access/session/logout", {}, { headers: header(token) }).catch(() => {});
  }, [reconcileSession]);
  const logout = useCallback(() => {
    const token = localStorage.getItem("token");
    if (token) endSession(token);
    else {
      sessionStorage.setItem("olimpiada_logout_at", String(Date.now()));
      reconcileSession(null);
      setCurrentUser(null);
      setAuthLoading(false);
    }
  }, [endSession, reconcileSession]);
  const refreshUser = useCallback(async () => {
    const token = localStorage.getItem("token");
    reconcileSession(token);
    if (!token) { setCurrentUser(null);setAuthLoading(false);return null; }
    setAuthLoading(true);
    try {
      const user = await axios.get(API_URL + "/auth/me", { headers: header(token) });
      if(localStorage.getItem("token")!==token) return null;
      setCurrentUser(user.data);
      lastRefresh.current = Date.now();
      return user.data;
    } catch (error) {
      if(sessionRejected(error)&&localStorage.getItem("token")===token){localStorage.removeItem("token");reconcileSession(null);setCurrentUser(null);}
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, [reconcileSession]);
  const loginWithToken = useCallback(async token => {
    const now = Date.now();
    localStorage.setItem("token", token);
    reconcileSession(token, now);
    lastInteraction.current = now;
    lastRefresh.current = now;
    publishActivity(token, now, true);
    lastPublished.current = now;
    return refreshUser();
  }, [refreshUser, reconcileSession]);

  useEffect(() => { refreshUser(); }, [refreshUser]);
  useEffect(() => {
    // The first check may have failed because the connection was down.
    if (currentUser) return undefined;
    const retry = () => { if (localStorage.getItem("token")) refreshUser(); };
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  }, [currentUser, refreshUser]);
  useEffect(() => {
    const recordActivity = () => {
      const now = Date.now();
      lastInteraction.current = now;
      // Scroll and pointer events may be frequent; share activity at most every 5s.
      if (now - lastPublished.current < 5_000) return;
      const token = localStorage.getItem("token");
      if (!token) return;
      reconcileSession(token, now);
      lastInteraction.current = now;
      publishActivity(token, now);
      lastPublished.current = now;
    };
    const eventTypes = ["click", "keydown", "pointerdown", "touchstart", "scroll"];
    eventTypes.forEach(type => window.addEventListener(type, recordActivity, { passive: true, capture: true }));
    const tick = async () => {
      const token = localStorage.getItem("token");
      if (!token || document.visibilityState !== "visible") return;
      const now = Date.now();
      reconcileSession(token, now);
      if (now - lastInteraction.current >= idleLimit(token)) {
        endSession(token);
        return;
      }
      if (now - lastRefresh.current < REFRESH_INTERVAL) return;
      lastRefresh.current = now;
      try {
        const response = await axios.post(API_URL + "/access/session/refresh", {}, { headers: header(token) });
        // Do not restore a session if user logged out while request was in flight.
        if (localStorage.getItem("token") === token) {
          localStorage.setItem("token", response.data.token);
          reconcileSession(response.data.token);
        }
      } catch (error) {
        if (sessionRejected(error) && localStorage.getItem("token") === token) endSession(token);
      }
    };
    const timer = window.setInterval(tick, 30000);
    const onVisibility = () => { if (document.visibilityState === "visible") tick(); };
    const onStorage = e => {
      if (e.key !== "token") return;
      // Read the current value: a delayed storage event must not invalidate a
      // more recent sign-in. Reconcile even before the next idle timer runs.
      const token = localStorage.getItem("token");
      reconcileSession(token);
      if (token) refreshUser();
      else {
        sessionStorage.setItem("olimpiada_logout_at", String(Date.now()));
        setCurrentUser(null);
        setAuthLoading(false);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("storage", onStorage);
    return () => {
      window.clearInterval(timer);
      eventTypes.forEach(type => window.removeEventListener(type, recordActivity, true));
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("storage", onStorage);
    };
  }, [endSession, reconcileSession, refreshUser]);
  const value = useMemo(() => ({
    currentUser, setCurrentUser, authLoading,
    isAuthenticated: !!currentUser, refreshUser, loginWithToken, logout,
  }), [currentUser, authLoading, refreshUser, loginWithToken, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}

