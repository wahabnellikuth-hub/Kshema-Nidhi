import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const isMemberPortal =
      window.location.pathname === '/member' ||
      window.location.pathname.startsWith('/member/');
    const swUrl = isMemberPortal ? '/member/sw.js' : '/sw.js';
    const swScope = isMemberPortal ? '/member' : '/';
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
