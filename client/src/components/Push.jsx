import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { pushState, enablePush, disablePush } from '../push.js';
import { Icon } from './Icon.jsx';
import { Dialog } from './Dialog.jsx';
import { useToast } from './Toast.jsx';

const DISMISS_KEY = 'tt-push-dismissed';
const dismissedRecently = () => {
  try {
    return Date.now() - Number(localStorage.getItem(DISMISS_KEY) || 0) < 7 * 864e5;
  } catch {
    return false;
  }
};

function usePushState() {
  const { meta } = useSession();
  const [state, setState] = useState(null);
  const refresh = () => pushState(meta.pushPublicKey).then(setState).catch(() => setState('unsupported'));
  useEffect(() => {
    refresh();
  }, [meta.pushPublicKey]); // eslint-disable-line react-hooks/exhaustive-deps
  return [state, refresh];
}

function InstallSteps() {
  return (
    <ol className="push-steps">
      <li>Tap the <strong>Share</strong> button in Safari.</li>
      <li>Choose <strong>Add to Home Screen</strong>.</li>
      <li>Open ThaparTalk from your home screen and turn notifications on there.</li>
    </ol>
  );
}

/** Home-feed card asking once (then every 7 days at most) to turn on phone notifications. */
export function PushPrompt() {
  const { meta } = useSession();
  const toast = useToast();
  const [state, refresh] = usePushState();
  const [hidden, setHidden] = useState(dismissedRecently);
  const [busy, setBusy] = useState(false);

  if (hidden || !state || !['off', 'needs-install'].includes(state)) return null;

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* private mode: just hide for now */
    }
    setHidden(true);
  }

  async function turnOn() {
    setBusy(true);
    try {
      await enablePush(meta.pushPublicKey);
      toast('Notifications on. You’ll get at most 2 picks a day.');
      refresh();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="push-prompt" aria-label="Phone notifications">
      <span className="push-icon" aria-hidden="true"><Icon name="bell" /></span>
      <div className="grow">
        <strong>Get the best of campus on your phone</strong>
        <p className="muted">
          At most 2 a day — the top posts at 1 pm and 9 pm — plus replies to you and updates on petitions you signed. Nothing else.
        </p>
        {state === 'needs-install' && <InstallSteps />}
      </div>
      <div className="push-actions">
        {state === 'off' && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={turnOn}>{busy ? 'Turning on…' : 'Turn on'}</button>}
        <button type="button" className="btn btn-quiet btn-sm" onClick={dismiss}>Not now</button>
      </div>
    </section>
  );
}

/** Small "get updates" button shown right after signing a petition — the moment people say yes. */
export function PushAfterSign() {
  const { meta } = useSession();
  const toast = useToast();
  const [state, refresh] = usePushState();
  const [busy, setBusy] = useState(false);
  if (state !== 'off') return null;
  return (
    <button
      type="button"
      className="btn btn-quiet btn-sm"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await enablePush(meta.pushPublicKey);
          toast("You'll get a notification when this petition has news");
          refresh();
        } catch (err) {
          toast(err.message, 'error');
        } finally {
          setBusy(false);
        }
      }}
    >
      <Icon name="bell" size={16} /> Get updates on my phone
    </button>
  );
}

/** Profile settings: this device on/off, and the three categories. */
export function NotificationSettings() {
  const { meta } = useSession();
  const toast = useToast();
  const [state, refresh] = usePushState();
  const [prefs, setPrefs] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/push/prefs').then((r) => setPrefs(r.prefs)).catch(() => {});
  }, []);

  if (state === 'disabled') return null;

  async function toggleDevice() {
    setBusy(true);
    try {
      if (state === 'on') await disablePush();
      else await enablePush(meta.pushPublicKey);
      await refresh();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  async function setPref(key, value) {
    setPrefs((p) => ({ ...p, [key]: value }));
    try {
      const r = await api('/push/prefs', { method: 'PATCH', body: { [key]: value } });
      setPrefs(r.prefs);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  return (
    <fieldset className="push-settings">
      <legend>Phone notifications</legend>
      {state === 'needs-install' ? (
        <>
          <p className="hint">On iPhone, notifications work only from the home-screen app:</p>
          <InstallSteps />
        </>
      ) : state === 'unsupported' ? (
        <p className="hint">This browser doesn’t support notifications. Try Chrome on Android, or the home-screen app on iPhone.</p>
      ) : state === 'denied' ? (
        <p className="hint">Notifications are blocked for this site. Allow them in your browser’s site settings, then come back here.</p>
      ) : (
        <div className="row-between">
          <span>{state === 'on' ? 'On for this device' : 'Off for this device'}</span>
          <button type="button" className="btn btn-quiet btn-sm" disabled={busy || !state} onClick={toggleDevice}>
            {state === 'on' ? 'Turn off' : 'Turn on'}
          </button>
        </div>
      )}
      {prefs && (
        <div className="push-prefs">
          {[
            ['daily', 'Top posts of the day (at most 2: 1 pm and 9 pm)'],
            ['replies', 'Replies to your posts and comments'],
            ['petitions', 'Updates on petitions you signed or started'],
            ['pact', 'Thapar Pact results and connect requests'],
          ].map(([key, label]) => (
            <label key={key} className="check">
              <input type="checkbox" checked={prefs[key]} onChange={(e) => setPref(key, e.target.checked)} /> {label}
            </label>
          ))}
        </div>
      )}
    </fieldset>
  );
}

/** Admin: put a post into the 1 pm or 9 pm notification slot. */
export function PushDialog({ post, onClose }) {
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const [choice, setChoice] = useState(null);
  const [headline, setHeadline] = useState(post.title.slice(0, 120));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/admin/push')
      .then((r) => {
        setInfo(r);
        const first = r.slots.find((s) => !s.past && ['empty', 'pending'].includes(s.status));
        if (first) setChoice(`${first.day}|${first.slot}`);
      })
      .catch((e) => toast(e.message, 'error'));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    const slot = info.slots.find((s) => `${s.day}|${s.slot}` === choice);
    setBusy(true);
    try {
      await api('/admin/push', {
        method: 'POST',
        body: { postId: post.id, day: slot.label.startsWith('Today') ? 'today' : 'tomorrow', slot: slot.slot, headline: headline.trim() || undefined },
      });
      toast(`Scheduled for ${slot.label}`);
      onClose();
    } catch (err) {
      toast(err.message, 'error');
      setBusy(false);
    }
  }

  return (
    <Dialog title="Send as a phone notification" onClose={onClose}>
      {!info ? (
        <p role="status">Loading…</p>
      ) : !info.enabled ? (
        <p className="form-error">Notifications are off on the server. Add the VAPID keys to the server .env (run npm run vapid) and restart.</p>
      ) : (
        <div className="stack">
          <p className="hint">{info.subscribers} {info.subscribers === 1 ? 'device has' : 'devices have'} notifications on. Two slots a day; each goes out once.</p>
          <fieldset className="push-slots">
            <legend className="sr-only">Slot</legend>
            {info.slots.map((s) => {
              const key = `${s.day}|${s.slot}`;
              const locked = s.past || !['empty', 'pending'].includes(s.status);
              return (
                <label key={key} className={`push-slot ${locked ? 'is-locked' : ''}`}>
                  <input type="radio" name="slot" disabled={locked} checked={choice === key} onChange={() => setChoice(key)} />
                  <span className="grow">
                    <strong>{s.label}</strong>
                    <span className="muted">
                      {s.status === 'sent' ? ` · sent to ${s.sent}` : s.past ? ' · passed' : s.post ? ` · replaces “${s.post.title.slice(0, 40)}”` : s.slot === '21' ? ' · empty (top post goes out automatically)' : ' · empty'}
                    </span>
                  </span>
                </label>
              );
            })}
          </fieldset>
          <label className="field">
            <span className="field-row">Notification text <span className="muted">{headline.length}/120</span></span>
            <input value={headline} maxLength={120} onChange={(e) => setHeadline(e.target.value)} />
          </label>
          <p className="hint">Keep it true to the post — no clickbait, and never push a post about a specific person.</p>
          <div className="row-end">
            <button type="button" className="btn btn-quiet" onClick={onClose}>Cancel</button>
            <button type="button" className="btn btn-primary" disabled={!choice || busy} onClick={save}>Schedule</button>
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** Admin page: what goes out today and tomorrow. */
export function PushSchedulePanel() {
  const toast = useToast();
  const [info, setInfo] = useState(null);
  const load = () => api('/admin/push').then(setInfo).catch(() => setInfo({ enabled: false, slots: [], subscribers: 0 }));
  useEffect(() => {
    load();
  }, []);
  if (!info) return null;

  async function clear(s) {
    try {
      await api(`/admin/push/${s.day}/${s.slot}`, { method: 'DELETE' });
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  return (
    <section className="card admin-push">
      <h2 className="panel-title"><Icon name="bell" size={18} /> Phone notifications</h2>
      {!info.enabled ? (
        <p className="hint">Off. Run <code>npm run vapid</code>, put the keys in <code>server/.env</code> and restart the server.</p>
      ) : (
        <>
          <p className="hint">
            {info.subscribers} {info.subscribers === 1 ? 'device' : 'devices'} subscribed. Pick posts from a post’s ⋯ menu → “Send as notification”.
            If 9 pm is empty, the day’s top post goes out by itself
            {info.suggestion ? <> — right now that would be “{info.suggestion.title}”.</> : '.'}
          </p>
          <ul className="push-slot-list">
            {info.slots.map((s) => (
              <li key={`${s.day}${s.slot}`}>
                <strong>{s.label}</strong>
                <span className="grow">
                  {s.post ? s.headline || s.post.title : <span className="muted">{s.slot === '21' ? 'Auto: top post of the day' : 'Nothing picked'}</span>}
                  {s.auto && <span className="tag">auto</span>}
                </span>
                <span className={`tag ${s.status === 'sent' ? 'tag-ok' : ''}`}>{s.status === 'sent' ? `sent · ${s.sent}` : s.status === 'empty' ? (s.past ? 'passed' : '—') : s.status}</span>
                {s.status === 'pending' && !s.past && <button type="button" className="link-btn" onClick={() => clear(s)}>Clear</button>}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
