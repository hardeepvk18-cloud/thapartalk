import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { useToast } from './Toast.jsx';

/** Daily campus poll. Results stay hidden until you answer, which is what makes people tap. */
export function QotdCard() {
  const { patchMe } = useSession();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [showYesterday, setShowYesterday] = useState(false);

  useEffect(() => {
    api('/campus/qotd').then(setData).catch(() => setData(null));
  }, []);

  if (!data) return null;
  const q = data.today;
  const answered = q.myVote !== null;

  async function vote(i) {
    setBusy(true);
    try {
      const res = await api('/campus/qotd/vote', { method: 'POST', body: { option: i } });
      setData((d) => ({ ...d, today: res.today }));
      if (res.streak) patchMe({ streak: res.streak });
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="qotd card" aria-labelledby="qotd-title">
      <p className="qotd-kicker">Question of the day</p>
      <h2 id="qotd-title" className="qotd-question">{q.question}</h2>
      <ul className="qotd-options">
        {q.options.map((o, i) => {
          if (!answered) {
            return (
              <li key={i}>
                <button type="button" className="poll-choice" disabled={busy} onClick={() => vote(i)}>{o.text}</button>
              </li>
            );
          }
          const pct = q.totalVotes ? Math.round((o.votes / q.totalVotes) * 100) : 0;
          return (
            <li key={i} className={`poll-result ${q.myVote === i ? 'is-mine' : ''}`}>
              <span className="poll-bar" style={{ width: `${pct}%` }} aria-hidden="true" />
              <span className="poll-label">{o.text}{q.myVote === i && <span className="sr-only"> (your answer)</span>}</span>
              <span className="poll-pct">{pct}%</span>
            </li>
          );
        })}
      </ul>
      <div className="qotd-foot">
        <span className="muted">
          {answered ? `${q.totalVotes} ${q.totalVotes === 1 ? 'student' : 'students'} answered` : 'Answer to see what campus thinks'}
        </span>
        {answered && <WhatsAppShare text={`Today's question on CampusTalk: "${q.question}" — see what campus said: ${location.origin}`} label="Ask your group" />}
        {data.yesterday && (
          <button type="button" className="link-btn" onClick={() => setShowYesterday((v) => !v)}>
            {showYesterday ? 'Hide yesterday' : "Yesterday's result"}
          </button>
        )}
      </div>
      {showYesterday && data.yesterday && (
        <div className="qotd-yesterday">
          <p><strong>{data.yesterday.question}</strong></p>
          {(() => {
            const y = data.yesterday;
            const winner = y.options.reduce((a, b) => (b.votes > a.votes ? b : a));
            const pct = y.totalVotes ? Math.round((winner.votes / y.totalVotes) * 100) : 0;
            return <p className="muted">“{winner.text}” won with {pct}% of {y.totalVotes} votes</p>;
          })()}
        </div>
      )}
    </section>
  );
}

/** Opens WhatsApp with the message pre-filled — the fastest way to spread on an Indian campus. */
export function WhatsAppShare({ text, label = 'Share on WhatsApp', className = 'btn btn-quiet btn-sm' }) {
  return (
    <a className={`${className} whatsapp`} href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
        <path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18a8 8 0 0 1-4.1-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8 8 0 1 1 12 20zm4.4-6c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.5.1l-.7.9c-.1.2-.3.2-.5.1a6.6 6.6 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.7-1.8c-.2-.5-.4-.4-.5-.4h-.5a.9.9 0 0 0-.7.3 2.8 2.8 0 0 0-.9 2.1 4.9 4.9 0 0 0 1 2.6 11.2 11.2 0 0 0 4.3 3.8c1.6.7 2.2.7 3 .6a2.6 2.6 0 0 0 1.7-1.2 2.1 2.1 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3z" />
      </svg>
      {label}
    </a>
  );
}

export function InviteCard() {
  const { me, meta } = useSession();
  const text = `Thapar has its own student-only discussion board now — ${meta.appName}. Join with your college email (nobody sees it): ${location.origin}/?ref=invite`;
  return (
    <section className="panel card invite-card">
      <h2 className="panel-title">Invite your friends</h2>
      <p className="muted">The board is only as good as who’s on it. Pull in a few friends from your branch and hostel.</p>
      <WhatsAppShare text={text} label="Invite on WhatsApp" className="btn btn-primary btn-block" />
    </section>
  );
}

export function useLeaderboard() {
  const [data, setData] = useState(null);
  useEffect(() => {
    api('/campus/leaderboard').then(setData).catch(() => setData({ board: [] }));
  }, []);
  return data;
}

export function LeaderboardPanel() {
  const data = useLeaderboard();
  if (!data) return null;
  return (
    <section className="panel card">
      <h2 className="panel-title"><Link to="/leaderboard">Hostel leaderboard</Link></h2>
      {data.board.length === 0 ? (
        <p className="muted">No hostel is on the board yet this week. Three people posting from one hostel puts it on.</p>
      ) : (
        <ol className="board-mini">
          {data.board.slice(0, 5).map((b, i) => (
            <li key={b.hostel} className={b.hostel === data.myHostel ? 'is-mine' : ''}>
              <span className="board-rank">{i + 1}</span>
              <span className="grow">{b.hostel}</span>
              <strong>{b.points}</strong>
            </li>
          ))}
        </ol>
      )}
      <Link to="/leaderboard" className="panel-link">Full leaderboard</Link>
    </section>
  );
}

/** Phone shortcut row on the home feed (the sidebar isn't visible there). */
export function CampusLinks() {
  return (
    <nav className="campus-links" aria-label="Campus">
      <Link to="/leaderboard" className="card">🏆 Leaderboard</Link>
      <Link to="/wrapped" className="card">📊 This week</Link>
      <Link to="/canteens" className="card">🌙 Canteens</Link>
    </nav>
  );
}

export function StreakChip() {
  const { me } = useSession();
  if (!me?.streak) return null;
  return (
    <Link to={`/u/${me.handle}`} className="streak-chip" title={`${me.streak}-day streak — post, comment, vote or answer the daily question to keep it going`}>
      🔥 {me.streak}
    </Link>
  );
}
