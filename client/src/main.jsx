import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { SessionProvider } from './session.jsx';
import { ToastProvider } from './components/Toast.jsx';
import { InAppBanner } from './components/InAppBanner.jsx';
import App from './App.jsx';
import { initTheme } from './components/Theme.jsx';
import { trackVisit } from './ref.js';
// Fonts are bundled, not loaded from Google: no visitor IPs go to a third party.
import '@fontsource-variable/bricolage-grotesque/opsz.css';
import '@fontsource-variable/instrument-sans';
import './styles.css';

initTheme();
trackVisit();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <ToastProvider>
          <InAppBanner />
          <App />
        </ToastProvider>
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
