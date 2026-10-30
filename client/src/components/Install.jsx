import { useEffect, useState } from 'react';
import { Icon } from './Icon.jsx';

// PWA install. Two entry points share one state:
//   • InstallPrompt  — a one-time banner that appears on its own (first visit).
//   • InstallLink    — a permanent "Install app" item in the sidebar, always available.
// Android/Chrome fires `beforeinstallprompt`, which we catch (module-level, so it's never missed)
// and replay on tap. iOS Safari has no such event, so there we show the "Share → Add to Home
// Screen" steps instead. Hidden entirely once the app is already installed.

const DISMISS_KEY = 'install-dismissed';
const isIos = () => /iphone|ipad|ipod/i.test(window.navigator.userAgent) && !window.MSStream;
const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;

let deferredPrompt = null;
const subs = new Set();
let openBanner = () => {};
const notify = () => subs.forEach((fn) => fn());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* private mode */ }
    notify();
  });
}

function dismissed() {
  try { return localStorage.getItem(DISMISS_KEY) === '1'; } catch { return false; }
}

/** Re-render subscribers when install state changes. */
function useInstallTick() {
  const [, set] = useState(0);
  useEffect(() => {
    const fn = () => set((n) => n + 1);
    subs.add(fn);
    return () => { subs.delete(fn); };
  }, []);
}

/** Open the install UI on demand (from the permanent link). */
export function openInstall() {
  try { localStorage.removeItem(DISMISS_KEY); } catch { /* ignore */ }
  openBanner();
}

/** Permanent sidebar entry — hidden once the app is installed. */
export function InstallLink() {
  useInstallTick();
  if (isStandalone()) return null;
  return (
    <button type="button" className="nav-install" onClick={openInstall}>
      <Icon name="download" /> Install app
    </button>
  );
}

/** Clear, always-visible install button for the top bar. Hidden once installed. */
export function InstallIcon() {
  useInstallTick();
  if (isStandalone()) return null;
  return (
    <button type="button" className="topbar-install" onClick={openInstall} aria-label="Install app">
      <Icon name="download" size={18} />
      <span className="topbar-install-label">Install</span>
    </button>
  );
}

/** The banner: shows itself on first visit, or when openInstall() is called. */
export function InstallPrompt() {
  useInstallTick();
  const [show, setShow] = useState(false);
  const [iosHelp, setIosHelp] = useState(false);

  useEffect(() => {
    openBanner = () => { setIosHelp(false); setShow(true); };
    return () => { openBanner = () => {}; };
  }, []);

  useEffect(() => {
    if (isStandalone() || dismissed()) return;
    if (deferredPrompt || isIos()) setShow(true);
  });

  if (isStandalone() || !show) return null;

  function close() {
    setShow(false);
    setIosHelp(false);
    try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* ignore */ }
  }

  async function install() {
    if (deferredPrompt) {
      deferredPrompt.prompt();
      await deferredPrompt.userChoice.catch(() => {});
      deferredPrompt = null;
      close();
    } else {
      setIosHelp(true);
    }
  }

  const needsHelp = iosHelp || (!deferredPrompt && isIos());

  return (
    <div className="install-bar" role="region" aria-label="Install the app">
      <div className="install-main">
        <span className="install-icon" aria-hidden="true"><Icon name="download" /></span>
        <div className="install-text">
          <strong>Add CampusTalk to your home screen</strong>
          {needsHelp ? (
            <span>In Safari: tap the <strong>Share</strong> icon (box with an ↑) at the bottom, scroll down, then tap <strong>Add to Home Screen</strong>.</span>
          ) : (
            <span>Opens full-screen like an app, with notifications. No app store needed.</span>
          )}
        </div>
      </div>
      <div className="install-actions">
        {!needsHelp && (
          <button type="button" className="btn btn-primary btn-sm" onClick={install}>
            {isIos() ? 'How' : 'Install'}
          </button>
        )}
        <button type="button" className="btn btn-quiet btn-sm install-close" onClick={close} aria-label="Dismiss">
          <Icon name="close" />
        </button>
      </div>
    </div>
  );
}
