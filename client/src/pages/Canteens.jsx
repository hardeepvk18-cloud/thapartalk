import { useState } from 'react';
import { api } from '../api.js';
import { timeAgo } from '../util.js';
import { useCanteens, STATUS_TEXT } from '../components/Layout.jsx';
import { useToast } from '../components/Toast.jsx';

export default function Canteens() {
  const [canteens, setCanteens] = useCanteens();
  const [busy, setBusy] = useState(null);
  const toast = useToast();

  async function report(slug, status) {
    setBusy(slug);
    try {
      const { canteen } = await api(`/canteens/${slug}/report`, { method: 'POST', body: { status } });
      setCanteens((list) => list.map((c) => (c.slug === slug ? canteen : c)));
      toast('Thanks — everyone can see it now');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="page">
      <h1>Night canteens</h1>
      <p className="muted lede">
        Statuses come from students like you and fade after two hours. Walking past one? Tap what you see.
      </p>
      {!canteens ? (
        <p role="status">Loading…</p>
      ) : (
        <ul className="canteen-list">
          {canteens.map((c) => (
            <li key={c.slug} className={`canteen canteen-${c.status}`}>
              <div className="canteen-info">
                <h2>{c.name}</h2>
                <p>
                  <span className={`status-word s-${c.status}`}>
                    <span className={`dot dot-${c.status}`} aria-hidden="true" /> {STATUS_TEXT[c.status]}
                  </span>
                  {c.status !== 'unknown' && (
                    <span className="muted">
                      {' '}reported {timeAgo(c.lastReportAt)}
                      {c.confirmations > 1 ? `, confirmed by ${c.confirmations} students` : ''}
                    </span>
                  )}
                </p>
              </div>
              <div className="canteen-actions">
                <button type="button" className="btn btn-open" disabled={busy === c.slug} onClick={() => report(c.slug, 'open')}>
                  It’s open
                </button>
                <button type="button" className="btn btn-closed" disabled={busy === c.slug} onClick={() => report(c.slug, 'closed')}>
                  It’s closed
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
