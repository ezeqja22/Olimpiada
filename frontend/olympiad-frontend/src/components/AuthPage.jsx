import React, { useState } from "react";
import Layout from "./Layout";
import { useLanguage } from "../context/LanguageContext";
import "../routePages.css";
import "./AuthPage.css";

/** Sign-in and account recovery pages: the summit on one side, the form on the other. */
export default function AuthPage({ title, intro, children, compact = false }) {
  return <Layout isFullWidth className={`route-page auth-page${compact ? " auth-page--compact" : ""}`}>
    <div className="auth-view">
      <header>
        <h1>{title}</h1>
        {intro && <p>{intro}</p>}
      </header>
      <svg viewBox="0 0 720 560" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
        <circle className="auth-sun" cx="560" cy="130" r="64" fill="#fff1cf" />
        <path d="M0 330 140 230 300 330 520 220 720 330V560H0Z" fill="#e2b567" />
        <path d="M60 520 188 372 232 360 316 238 380 130 448 214 474 230 508 222 690 520Z" fill="#2f735a" />
        <path d="M380 130 448 214 474 230 508 222 690 520H470L488 430 424 348 408 262 424 206Z" fill="#1f5745" />
        <path d="M380 130 430 192 414 206 397 184 376 216 357 188 326 220Z" fill="#fffaf0" />
        <path d="M0 500Q200 460 420 500T720 480V560H0Z" fill="#123c2f" />
        <path d="M39 512 70 382 101 512ZM118 508 140 416 162 508ZM621 502 650 380 679 502Z" fill="#123c2f" />
      </svg>
    </div>
    <div className="auth-form">{children}</div>
  </Layout>;
}

/** Password field with a button that shows what was typed. */
export function PasswordField({ label, aside, ...input }) {
  const sq = useLanguage().lang === "sq";
  const [shown, setShown] = useState(false);
  return <div className="auth-password">
    <div className="auth-password__head"><label htmlFor={input.id}>{label}</label>{aside}</div>
    <div className="auth-password__field">
      <input {...input} type={shown ? "text" : "password"} required />
      <button type="button" aria-pressed={shown} aria-label={shown ? (sq ? "Fshih fjalëkalimin" : "Hide password") : sq ? "Shfaq fjalëkalimin" : "Show password"}
        onClick={() => setShown((value) => !value)}>{shown ? (sq ? "Fshih" : "Hide") : sq ? "Shfaq" : "Show"}</button>
    </div>
  </div>;
}
