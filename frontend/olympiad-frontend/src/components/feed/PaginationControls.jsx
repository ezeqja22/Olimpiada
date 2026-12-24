import React from "react";
import { useLanguage } from "../../context/LanguageContext";

export default function PaginationControls({ currentPage, totalPages, refreshing = false, onPageChange }) {
  const { lang } = useLanguage(), sq = lang === "sq";
  if (totalPages <= 1) return null;
  return <nav className="problems-pages" aria-label={sq ? "Faqet e problemeve" : "Problem pages"}>
    <button type="button" onClick={() => onPageChange(currentPage - 1)} disabled={currentPage === 1 || refreshing}>{sq ? "Më parë" : "Previous"}</button>
    <span>{sq ? `Faqja ${currentPage} nga ${totalPages}` : `Page ${currentPage} of ${totalPages}`}</span>
    <button type="button" onClick={() => onPageChange(currentPage + 1)} disabled={currentPage === totalPages || refreshing}>{sq ? "Më tej" : "Next"}</button>
  </nav>;
}
