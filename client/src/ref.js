// Referral tags (?ref=reddit, ?ref=wa-petition …): which link brought someone here.
// First touch wins and is sent once at signup; every browser session is counted once.
import { api } from './api.js';

const KEY = 'tt-ref';

export function signupRef() {
  try {
    return localStorage.getItem(KEY) || undefined;
  } catch {
    return undefined;
  }
}

export function trackVisit() {
  const ref = new URLSearchParams(location.search).get('ref');
  try {
    if (ref && !localStorage.getItem(KEY)) localStorage.setItem(KEY, ref.slice(0, 40));
    if (sessionStorage.getItem('tt-visit')) return;
    sessionStorage.setItem('tt-visit', '1');
  } catch {
    /* storage blocked (private mode): still count the visit below */
  }
  api('/meta/visit', { method: 'POST', body: { ref: ref || undefined } }).catch(() => {});
}
