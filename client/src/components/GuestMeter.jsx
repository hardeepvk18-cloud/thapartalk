import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useSession, useAskToLogin } from '../session.jsx';

// A soft, dismissible login nudge for logged-out visitors — shown only once they've clearly
// engaged (opened a few posts), so it lands at interest, not at the front door.
const VIEW_KEY = 'ct_guest_views';
const DISMISS_KEY = 'ct_meter_dismissed';
const THRESHOLD = 5;

const read = (k) => {
  try {
    return Number(sessionStorage.getItem(k)) || 0;
  } catch {
    return 0;
  }
};

/** Call when a guest opens a post. Counts opens for this browser session. */
export function noteGuestView() {
  try {
    sessionStorage.setItem(VIEW_KEY, String(read(VIEW_KEY) + 1));
  } catch {
    /* storage blocked (private window) — the nudge just won't show */
  }
}

export function GuestMeter() {
  const { me } = useSession();
  const askToLogin = useAskToLogin();
  useLocation(); // re-check the counter on every navigation
  const [dismissed, setDismissed] = useState(() => read(DISMISS_KEY) > 0);

  if (me || dismissed || read(VIEW_KEY) < THRESHOLD) return null;

  const close = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* ignore */
    }
    setDismissed(true);
  };

  return (
    <div className="guest-meter" role="dialog" aria-label="Log in to join">
      <div className="guest-meter-text">
        <strong>You’re reading as a guest</strong>
        <span>Log in with your Thapar ID to vote, comment and join the Pact — anonymous to everyone.</span>
      </div>
      <div className="guest-meter-actions">
        <button type="button" className="btn btn-primary btn-sm" onClick={askToLogin}>Log in</button>
        <button type="button" className="guest-meter-x" aria-label="Dismiss" onClick={close}>✕</button>
      </div>
    </div>
  );
}
