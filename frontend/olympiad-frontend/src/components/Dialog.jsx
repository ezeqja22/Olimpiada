import React, { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import "../routePages.css";

/** Dialog in the site's look. The browser keeps the focus inside; Escape and a click outside close it. */
export default function Dialog({ title, onClose, wide = false, children }) {
  const { lang } = useLanguage();
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    if (element.showModal) element.showModal(); else element.setAttribute("open", "");
    return () => element.close?.();
  }, []);
  return <dialog ref={dialog} className={wide ? "route-dialog route-dialog--wide" : "route-dialog"} aria-label={title}
    onCancel={(event) => { if (event.target !== event.currentTarget) return; event.preventDefault(); onClose(); }}
    onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div>
      <header><h2>{title}</h2>
        <button type="button" onClick={onClose} aria-label={lang === "sq" ? "Mbyll" : "Close"}><X size={22} aria-hidden="true" /></button></header>
      {children}
    </div>
  </dialog>;
}
