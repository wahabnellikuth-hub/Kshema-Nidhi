import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const path = window.location.pathname;
    const isAdmin = path === '/admin' || path.startsWith('/admin/');
    const swUrl = isAdmin ? '/admin/sw.js' : '/sw.js';
    const swScope = isAdmin ? '/admin' : '/';
    navigator.serviceWorker.register(swUrl, { scope: swScope }).catch(() => {
      // Service worker registration is progressive; ignore failures in unsupported contexts
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
