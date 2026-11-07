import { useState } from 'react';
import { api } from '../api.js';
import { useSession, useAskToLogin } from '../session.jsx';
import { timeLeft } from '../util.js';
import { useToast } from './Toast.jsx';

export function Poll({ post, onUpdate }) {
  const toast = useToast();
  const { me } = useSession();
  const askToLogin = useAskToLogin();
  const [busy, setBusy] = useState(false);
  const { poll } = post;
  const showResults = poll.myVote !== null || poll.closed || post.status !== 'live';

  async function vote(option) {
    if (!me) return askToLogin();
    setBusy(true);
    try {
      const res = await api(`/posts/${post.id}/poll-vote`, { method: 'POST', body: { option } });
      onUpdate(res.post);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="poll" onClick={(e) => e.stopPropagation()}>
      <ul>
        {poll.options.map((o, i) => {
          const pct = poll.totalVotes ? Math.round((o.votes / poll.totalVotes) * 100) : 0;
          if (!showResults) {
            return (
              <li key={i}>
                <button type="button" className="poll-choice" disabled={busy} onClick={() => vote(i)}>
                  {o.text}
                </button>
              </li>
            );
          }
          return (
            <li key={i} className={`poll-result ${poll.myVote === i ? 'is-mine' : ''}`}>
              <span className="poll-bar" style={{ width: `${pct}%` }} aria-hidden="true" />
              <span className="poll-label">
                {o.text}
                {poll.myVote === i && <span className="sr-only"> (your vote)</span>}
              </span>
              <span className="poll-pct">{pct}%</span>
            </li>
          );
        })}
      </ul>
      <p className="poll-foot">
        {poll.totalVotes} {poll.totalVotes === 1 ? 'vote' : 'votes'}
        <span>{poll.closed ? 'Poll closed' : timeLeft(poll.closesAt)}</span>
      </p>
    </div>
  );
}
