import React from "react";
import { Link } from "react-router-dom";

export default function EmptyState({ emptyState }) {
  return <div className="problems-empty">
    <h2>{emptyState.title}</h2>
    <p>{emptyState.description}</p>
    {emptyState.buttonText && <Link className="route-button" to={emptyState.to || "/create-problem?from=/feed"}>{emptyState.buttonText}</Link>}
  </div>;
}
