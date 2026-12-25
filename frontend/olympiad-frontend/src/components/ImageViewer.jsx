import React, { useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useLanguage } from "../context/LanguageContext";
import "./ImageViewer.css";

/** Full-screen picture viewer. Escape closes it and the arrow keys change the picture. */
export default function ImageViewer({ images, index, onIndex, onClose }) {
  const { lang } = useLanguage(), sq = lang === "sq";
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    if (element.showModal) element.showModal(); else element.setAttribute("open", "");
    return () => element.close?.();
  }, []);
  const several = images.length > 1;
  const move = (step) => onIndex((index + step + images.length) % images.length);
  const onKeyDown = (event) => {
    if (several && event.key === "ArrowLeft") move(-1);
    if (several && event.key === "ArrowRight") move(1);
  };
  return <dialog ref={dialog} className="image-viewer" aria-label={sq ? "Figura" : "Picture"} onKeyDown={onKeyDown}
    onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <img src={images[index]} alt={`${sq ? "Figura" : "Picture"} ${index + 1}`} />
    <button type="button" className="image-viewer__close" onClick={onClose} aria-label={sq ? "Mbyll" : "Close"}><X size={24} aria-hidden="true" /></button>
    {several && <>
      <button type="button" className="image-viewer__previous" onClick={() => move(-1)} aria-label={sq ? "Figura e mëparshme" : "Previous picture"}><ChevronLeft size={26} aria-hidden="true" /></button>
      <button type="button" className="image-viewer__next" onClick={() => move(1)} aria-label={sq ? "Figura tjetër" : "Next picture"}><ChevronRight size={26} aria-hidden="true" /></button>
      <p>{index + 1} / {images.length}</p>
    </>}
  </dialog>;
}
