import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useSession, useAskToLogin } from '../session.jsx';
import { compact } from '../util.js';
import { useToast } from './Toast.jsx';

// A single "🔥" reaction, not Reddit up/down arrows. The backend vote (value 1) is unchanged, so
// ranking and "top this week" keep working — we just show a like-style reaction instead of a score
// with a downvote. An old downvote (myVote === -1) simply reads as "not reacted".
export function VoteControl({ targetType, item, size = 16 }) {
  const toast = useToast();
  const { me } = useSession();
  const askToLogin = useAskToLogin();
  const [state, setState] = useState({ score: item.score, myVote: item.myVote });
  const [bump, setBump] = useState(0);

  useEffect(() => setState({ score: item.score, myVote: item.myVote }), [item.id, item.score, item.myVote]);

  const disabled = item.status !== 'live';
  const on = state.myVote === 1;
  const count = Math.max(0, state.score); // never show a negative count

  async function react() {
    if (!me) return askToLogin();
    const next = on ? 0 : 1;
    const prev = state;
    // Optimistic: update now, reconcile with the server's count, roll back on failure.
    setState({ score: prev.score - prev.myVote + next, myVote: next });
    if (next === 1) setBump((b) => b + 1);
    try {
      const res = await api('/votes', { method: 'POST', body: { targetType, targetId: item.id, value: next } });
      setState({ score: res.score, myVote: res.myVote });
    } catch (e) {
      setState(prev);
      toast(e.message, 'error');
    }
  }

  const label = targetType === 'post' ? 'post' : 'comment';
  return (
    <button
      type="button"
      className={`react ${on ? 'is-on' : ''}`}
      aria-label={on ? `Remove your 🔥 from this ${label}` : `React 🔥 to this ${label}`}
      aria-pressed={on}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        react();
      }}
    >
      <span key={bump} className={`react-emoji ${bump ? 'pop' : ''}`} style={{ fontSize: size + 4 }} aria-hidden="true">🔥</span>
      {count > 0 && <span className="react-count">{compact(count)}</span>}
    </button>
  );
}
