import { useEffect, useState } from 'react';
import { Icon } from './Icon.jsx';

// "Install app" banner. On Android/Chrome the browser fires `beforeinstallprompt`, which we catch
// and replay when the user taps Install. iOS Safari has no such event, so there we show the manual
// "Share → Add to Home Screen" steps instead. Either way it's dismissible and stays dismissed.
const DISMISS_KEY = 'install-dismissed';
const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(window.navigator.userAgent) && !window.MSStream;

function dismissed() {
  try {
    return localStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

export function InstallPrompt() {
  const [deferred, setDeferred] = useState(null);
  const [show, setShow] = useState(false);
  const [iosHelp, setIosHelp] = useState(false);

  useEffect(() => {
    if (isStandalone() || dismissed()) return undefined;

    const onPrompt = (e) => {
      e.preventDefault();
      setDeferred(e);
      setShow(true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);

    // iOS never fires the event, so offer the manual route there.
    if (isIos()) setShow(true);

    const onInstalled = () => close();
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  function close() {
    setShow(false);
    setIosHelp(false);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // private mode — fine, it just shows again next time
    }
  }

  async function install() {
    if (deferred) {
      deferred.prompt();
      await deferred.userChoice.catch(() => {});
      setDeferred(null);
      close();
    } else if (isIos()) {
      setIosHelp(true);
    }
  }

  if (!show) return null;

  return (
    <div className="install-bar" role="region" aria-label="Install the app">
      <div className="install-main">
        <span className="install-icon" aria-hidden="true"><Icon name="download" /></span>
        <div className="install-text">
          <strong>Add ThaparTalk to your home screen</strong>
          {iosHelp ? (
            <span>Tap the Share button, then “Add to Home Screen”.</span>
          ) : (
            <span>Opens full-screen like an app, with notifications. No app store needed.</span>
          )}
        </div>
      </div>
      <div className="install-actions">
        {!iosHelp && (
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
