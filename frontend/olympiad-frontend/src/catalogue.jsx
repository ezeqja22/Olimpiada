import React, { useEffect, useState } from "react";
import axios from "axios";
import { useLanguage } from "./context/LanguageContext";

export const API = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";
export const authHeaders = () => ({ Authorization: "Bearer " + localStorage.getItem("token") });
/** The login if there is one: some pages answer visitors too, with less. */
export const visitorHeaders = () => (localStorage.getItem("token") ? authHeaders() : {});
/** Lowercase text without accents, for comparing search words. */
export const textKey = (value) => String(value ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

/** Loads a public list. `rows` stays null until it arrives. */
export function useCatalogue(path) {
  const [state, setState] = useState({ rows: null, failed: false });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setState({ rows: null, failed: false });
    axios.get(API + path).then(({ data }) => {
      if (active) setState({ rows: Array.isArray(data) ? data : [], failed: false });
    }).catch(() => {
      if (active) setState({ rows: null, failed: true });
    });
    return () => { active = false; };
  }, [path, version]);
  return { ...state, retry: () => setVersion((value) => value + 1) };
}

export function CatalogueState({ state }) {
  const sq = useLanguage().lang === "sq";
  return state.failed
    ? <p role="alert">{sq ? "Lista nuk u ngarkua." : "The list could not be loaded."} <button type="button" className="route-text-button" onClick={state.retry}>{sq ? "Provo përsëri" : "Retry"}</button></p>
    : <p role="status">{sq ? "Duke ngarkuar…" : "Loading…"}</p>;
}
