import { useEffect, useState } from 'react';
import { api } from '../api.js';

const fmtDay = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

function Tile({ label, value, note }) {
  return (
    <div className="stat-tile">
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      {note && <span className="stat-note">{note}</span>}
    </div>
  );
}

/** One measure over 30 days: thin bars, the peak and today labelled, a value on hover. */
function DailyBars({ title, rows }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...rows.map((r) => r.n));
  const peak = rows.reduce((a, b) => (b.n > a.n ? b : a), rows[0]);
  const shown = hover ?? rows.at(-1);
  return (
    <figure className="daily-bars">
      <figcaption>
        <span>{title}, last 30 days</span>
        <span className="muted">{fmtDay(shown.day)}: <strong>{shown.n}</strong></span>
      </figcaption>
      <div className="bars" onMouseLeave={() => setHover(null)}>
        {rows.map((r) => (
          <button
            type="button"
            key={r.day}
            className={`bar ${r === hover ? 'is-hover' : ''}`}
            style={{ '--h': `${(r.n / max) * 100}%` }}
            aria-label={`${fmtDay(r.day)}: ${r.n}`}
            onMouseEnter={() => setHover(r)}
            onFocus={() => setHover(r)}
          />
        ))}
      </div>
      <div className="bars-axis muted">
        <span>{fmtDay(rows[0].day)}</span>
        <span>peak {peak.n} on {fmtDay(peak.day)}</span>
        <span>today</span>
      </div>
    </figure>
  );
}

export function StatsPanel() {
  const [s, setS] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    api('/admin/stats').then(setS).catch((e) => setError(e.message));
  }, []);
  if (error) return <section className="card admin-stats"><p className="form-error">{error}</p></section>;
  if (!s) return <section className="card admin-stats"><p role="status">Loading numbers…</p></section>;

  const pct = s.retention.cohort ? Math.round((s.retention.returned / s.retention.cohort) * 100) : null;
  const signups30 = s.signups.reduce((a, r) => a + r.n, 0);
  return (
    <section className="card admin-stats">
      <h2 className="panel-title">Numbers</h2>
      <div className="stat-tiles">
        <Tile label="Verified members" value={s.members.toLocaleString('en-IN')} note={`${signups30} joined in 30 days`} />
        <Tile label="Active today" value={s.dauToday} />
        <Tile label="Active this week" value={s.wau} note="different people, last 7 days" />
        <Tile
          label="Came back after a week"
          value={pct === null ? '—' : `${pct}%`}
          note={s.retention.cohort ? `${s.retention.returned} of ${s.retention.cohort} who joined 8–14 days ago` : 'needs people who joined 8–14 days ago'}
        />
      </div>
      <p className="muted stat-week">
        Last 7 days: {s.week.posts} posts · {s.week.comments} comments · {s.week.signatures} petition signatures · {s.livePetitions} live petitions
      </p>
      <DailyBars title="People active each day" rows={s.active} />
      <h3 className="stat-h">Where people come from (30 days)</h3>
      {s.refs.length === 0 ? (
        <p className="hint">No visits yet. Share links with a tag, like <code>?ref=reddit</code> or <code>?ref=insta</code>, to see which ones work.</p>
      ) : (
        <table className="ref-table">
          <thead><tr><th>Source</th><th>Visits</th><th>Signups</th><th>Signup rate</th></tr></thead>
          <tbody>
            {s.refs.map((r) => (
              <tr key={r.ref}>
                <td>{r.ref}</td>
                <td>{r.visits}</td>
                <td>{r.signups}</td>
                <td>{r.visits ? `${Math.round((r.signups / r.visits) * 100)}%` : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="hint">Tag every link you share: <code>?ref=reddit</code>, <code>?ref=insta</code>, <code>?ref=freshstart</code>. Petition and invite share buttons tag themselves.</p>
    </section>
  );
}
