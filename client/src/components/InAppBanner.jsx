import { useState } from 'react';
import { Icon } from './Icon.jsx';

// In-app browsers (WhatsApp, Instagram, etc.) usually use a throwaway cookie store, so people get
// logged out every time they open a shared link. We can't force-open the real browser (iOS blocks
// it), so we nudge them to do it themselves and offer a one-tap copy of the link.
function detectInApp() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
  if (standalone) return false; // installed app keeps its own session — no nudge needed
  if (/FBAN|FBAV|FB_IAB|Instagram|Line\/|Twitter|MicroMessenger|Snapchat|WhatsApp|; wv\)/i.test(ua)) return true;
  const iOS = /iPhone|iPad|iPod/i.test(ua);
  if (iOS && /AppleWebKit/i.test(ua) && !/ Safari\//i.test(ua) && !/CriOS|FxiOS|EdgiOS/i.test(ua)) return true;
  return false;
}

export function InAppBanner() {
  const [show, setShow] = useState(detectInApp);
  const [copied, setCopied] = useState(false);
  if (!show) return null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* clipboard blocked in some in-app browsers */
    }
  }

  return (
    <div className="inapp-banner" role="region" aria-label="Open in your browser">
      <div className="inapp-text">
        <strong>Open in your browser to stay logged in</strong>
        <span>In-app browsers (WhatsApp, Instagram) log you out each time. Tap the ••• menu → “Open in Browser”, or copy the link.</span>
      </div>
      <div className="inapp-actions">
        <button type="button" className="btn btn-sm" onClick={copy}>{copied ? 'Copied ✓' : 'Copy link'}</button>
        <button type="button" className="inapp-close" onClick={() => setShow(false)} aria-label="Dismiss">
          <Icon name="close" size={18} />
        </button>
      </div>
    </div>
  );
}
