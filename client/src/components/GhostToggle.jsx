import { useSession } from '../session.jsx';

/** The one switch that decides who you are for this post. Kept loud on purpose. */
export function GhostToggle({ on, onChange }) {
  const { me } = useSession();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      className={`ghost-toggle ${on ? 'is-on' : ''}`}
      onClick={() => onChange(!on)}
    >
      <span className="ghost-track" aria-hidden="true">
        <span className="ghost-knob">{on ? '👻' : ''}</span>
      </span>
      <span className="ghost-text">
        <strong>{on ? 'Ghost mode on' : 'Ghost mode off'}</strong>
        <span>{on ? 'Shows as Anonymous. No handle, no karma.' : `Shows as ${me?.handle}`}</span>
      </span>
    </button>
  );
}

/** Lists what the auto-mod blocked so the writer can fix it instead of guessing. */
export function AutomodNotice({ error }) {
  if (!error) return null;
  const matches = error.data?.matches;
  return (
    <div className="form-error" role="alert">
      <p>{error.message}</p>
      {matches?.length > 0 && (
        <ul className="automod-list">
          {matches.map((m, i) => (
            <li key={i}>
              <mark>{m.text}</mark> <span>{m.label}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
