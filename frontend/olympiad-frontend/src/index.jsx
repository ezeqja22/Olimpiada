import axios from "axios";
// Bound stalled reads without shortening existing upload/write timeouts.
axios.interceptors.request.use(config => {
  if ((!config.method || config.method.toLowerCase() === "get") && !config.timeout) config.timeout = 15000;
  return config;
});
import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import reportWebVitals from './reportWebVitals';

// A tab opened before a release can still request a retired page bundle.
// Reload the same URL once, and retain the manual retry on persistent errors.
window.addEventListener("vite:preloadError", event => {
  try {
    const key = "olimpiada:bundle-recovery";
    if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem(key)) < 60000) return;
    sessionStorage.setItem(key, String(Date.now()));
    event.preventDefault();
    window.location.reload();
  } catch { /* Private browsing may restrict storage. */ }
});

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
