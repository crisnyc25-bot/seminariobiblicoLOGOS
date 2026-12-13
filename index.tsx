
import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import { AccessibilityProvider } from './contexts/AccessibilityContext';
import { VisualIdentityProvider } from './contexts/VisualIdentityContext';

if (import.meta.env.DEV && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.getRegistrations().then((registrations) => {
    registrations.forEach((registration) => {
      const scriptUrl = registration.active?.scriptURL || registration.installing?.scriptURL || registration.waiting?.scriptURL || '';
      if (!scriptUrl.endsWith('/sw-push.js')) {
        registration.unregister().catch(() => undefined);
      }
    });
  }).catch(() => undefined);
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <VisualIdentityProvider>
      <AccessibilityProvider>
        <App />
      </AccessibilityProvider>
    </VisualIdentityProvider>
  </React.StrictMode>
);
