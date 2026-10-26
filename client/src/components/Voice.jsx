// ThaparVoice surfaces outside the petitions page: the home-feed banner and the sidebar panel.
// Kept out of the lazily loaded Petitions page so they show on the very first paint.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { Icon } from './Icon.jsx';

export function PetitionProgress({ count, goal, big = false, compact = false }) {
  const pct = Math.min(100, Math.round((count / goal) * 100));
  return (
    <div className={`petition-progress ${big ? 'is-big' : ''} ${compact ? 'is-compact' : ''}`}>
      <div className="petition-bar" role="progressbar" aria-valuemin={0} aria-valuemax={goal} aria-valuenow={count} aria-label="Signatures">
        <span style={{ width: `${pct}%` }} />
      </div>
      <p>
        <strong>{count.toLocaleString('en-IN')}</strong> signed
        <span className="muted">
          {' · '}
          {count >= goal ? 'goal reached 🎉' : compact ? `of ${goal.toLocaleString('en-IN')}` : `${(goal - count).toLocaleString('en-IN')} more to reach ${goal.toLocaleString('en-IN')}`}
        </span>
      </p>
    </div>
  );
}

let cache = null; // one fetch shared by the banner and the sidebar on the same page view
function useLivePetitions() {
  const [list, setList] = useState(cache?.at > Date.now() - 30_000 ? cache.list : null);
  useEffect(() => {
    if (list) return;
    api('/petitions?sort=top')
      .then((r) => {
        cache = { at: Date.now(), list: r.petitions };
        setList(r.petitions);
      })
      .catch(() => setList([]));
  }, [list]);
  return list;
}

/** Top of the home feed: the petition that most needs your signature right now. */
export function VoiceBanner() {
  const list = useLivePetitions();
  if (!list) return null;
  // Lead with one the viewer hasn't signed and that hasn't hit its goal; else the top one.
  const pick = list.find((p) => !p.signed && p.signatureCount < p.goal) || list[0];
  const others = list.length - 1;

  return (
    <section className="voice-banner" aria-label="ThaparVoice">
      <header className="voice-banner-head">
        <span className="voice-badge"><Icon name="megaphone" size={16} /> ThaparVoice</span>
        <span className="voice-banner-tag">Student petitions · 1,000 signatures = a report for the DOAA office</span>
      </header>
      {pick ? (
        <>
          <Link to={`/petitions/${pick.id}`} className="voice-banner-title">{pick.title}</Link>
          <p className="voice-banner-ask">{pick.ask}</p>
          <PetitionProgress count={pick.signatureCount} goal={pick.goal} />
          <div className="voice-banner-actions">
            <Link to={`/petitions/${pick.id}`} className="btn btn-primary">
              {pick.signed ? 'Signed ✓ — share it' : 'Sign this petition'}
            </Link>
            <Link to="/petitions" className="btn btn-quiet">
              {others > 0 ? `See ${others} more ${others === 1 ? 'petition' : 'petitions'}` : 'All petitions'}
            </Link>
          </div>
        </>
      ) : (
        <>
          <p className="voice-banner-title">What should change on campus?</p>
          <p className="voice-banner-ask">Start a petition. If 1,000 verified students sign, anyone can download a report and take it to the college.</p>
          <div className="voice-banner-actions">
            <Link to="/petitions/new" className="btn btn-primary">Start a petition</Link>
          </div>
        </>
      )}
    </section>
  );
}

/** Sidebar: the three most-signed petitions. */
export function VoicePanel() {
  const list = useLivePetitions();
  if (!list?.length) return null;
  return (
    <section className="panel card voice-panel">
      <h2 className="panel-title"><Icon name="megaphone" size={18} /> ThaparVoice</h2>
      <ul>
        {list.slice(0, 3).map((p) => (
          <li key={p.id}>
            <Link to={`/petitions/${p.id}`}>{p.title}</Link>
            <PetitionProgress count={p.signatureCount} goal={p.goal} compact />
          </li>
        ))}
      </ul>
      <Link to="/petitions" className="btn btn-primary btn-block">Sign &amp; start petitions</Link>
    </section>
  );
}
