import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import { installTapHaptics } from './lib/haptics.js';
import { installViewportFix } from './lib/viewport.js';

installTapHaptics();
installViewportFix({ windowScrolls: false });

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
if (window.__hideSplash) window.__hideSplash();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
