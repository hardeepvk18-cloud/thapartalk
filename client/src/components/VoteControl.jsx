import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useSession, useAskToLogin } from '../session.jsx';
import { compact } from '../util.js';
import { Icon } from './Icon.jsx';
import { useToast } from './Toast.jsx';

export function VoteControl({ targetType, item, size = 16 }) {
  const toast = useToast();
  const { me } = useSession();
  const askToLogin = useAskToLogin();
  const [state, setState] = useState({ score: item.score, myVote: item.myVote });
  const [bump, setBump] = useState(0);

  useEffect(() => setState({ score: item.score, myVote: item.myVote }), [item.id, item.score, item.myVote]);

  const disabled = item.status !== 'live';

  async function vote(value) {
    if (!me) return askToLogin();
    const next = state.myVote === value ? 0 : value;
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
    <div className={`vote ${state.myVote === 1 ? 'is-up' : ''} ${state.myVote === -1 ? 'is-down' : ''}`} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className="vote-btn vote-up"
        aria-label={`Upvote ${label}`}
        aria-pressed={state.myVote === 1}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          vote(1);
        }}
      >
        <Icon name="up" size={size} filled={state.myVote === 1} />
      </button>
      <span key={bump} className={`vote-score ${bump ? 'pop' : ''}`} aria-label={`Score ${state.score}`}>
        {compact(state.score)}
      </span>
      <button
        type="button"
        className="vote-btn vote-down"
        aria-label={`Downvote ${label}`}
        aria-pressed={state.myVote === -1}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          vote(-1);
        }}
      >
        <Icon name="down" size={size} filled={state.myVote === -1} />
      </button>
    </div>
  );
}
