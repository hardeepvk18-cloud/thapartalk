import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { PostCard } from '../components/PostCard.jsx';
import { useToast } from '../components/Toast.jsx';
import { shareWrapped } from '../components/shareCard.js';

const fmt = (day) => new Date(`${day}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

export default function Wrapped() {
  const { meta } = useSession();
  const toast = useToast();
  const [w, setW] = useState(null);
  const [error, setError] = useState(null);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    api('/campus/wrapped').then(setW).catch((e) => setError(e.message));
  }, []);

  if (error) return <div className="empty"><p>{error}</p></div>;
  if (!w) return <div className="empty" role="status">Loading…</div>;

  async function share() {
    setSharing(true);
    try {
      const r = await shareWrapped(w, meta.appName);
      if (r === 'downloaded') toast('Image saved — post it on your story');
    } catch {
      toast('Could not create the image', 'error');
    } finally {
      setSharing(false);
    }
  }

  const q = w.topQuestion;
  return (
    <div className="feed">
      <header className="wrapped-head card">
        <p className="qotd-kicker">{fmt(w.from)} – {fmt(w.to)}</p>
        <h1>This week on campus</h1>
        <div className="wrapped-numbers">
          <div><strong>{w.numbers.posts}</strong><span>posts</span></div>
          <div><strong>{w.numbers.comments}</strong><span>comments</span></div>
          <div><strong>{w.numbers.newMembers}</strong><span>new members</span></div>
        </div>
        <button type="button" className="btn btn-primary" onClick={share} disabled={sharing}>
          {sharing ? 'Making image…' : 'Share as a story'}
        </button>
      </header>

      {false && (
        <section className="card wrapped-section" />
      )}

      {q && (
        <section className="card wrapped-section">
          <h2>Campus said</h2>
          <p><strong>{q.question}</strong></p>
          <ul className="qotd-options">
            {q.options.map((o) => {
              const pct = q.totalVotes ? Math.round((o.votes / q.totalVotes) * 100) : 0;
              return (
                <li key={o.text} className="poll-result">
                  <span className="poll-bar" style={{ width: `${pct}%` }} aria-hidden="true" />
                  <span className="poll-label">{o.text}</span>
                  <span className="poll-pct">{pct}%</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {w.topPost && <><h2 className="wrapped-label">Top post</h2><PostCard post={w.topPost} /></>}
      {w.mostDiscussed && <><h2 className="wrapped-label">Most debated</h2><PostCard post={w.mostDiscussed} /></>}
      {w.topConfession && <><h2 className="wrapped-label">Top confession</h2><PostCard post={w.topConfession} /></>}
      {!w.topPost && <div className="empty"><p>Quiet week so far. Be the one who starts something.</p></div>}
    </div>
  );
}
