import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { timeAgo, spaceOf } from '../util.js';

function describe(e, meta) {
  const what = e.targetType === 'post' ? `a post${e.space ? ` in ${spaceOf(meta, e.space).name}` : ''}` : 'a comment';
  if (e.action === 'auto_hold') return `${what[0].toUpperCase()}${what.slice(1)} was hidden for review after ${meta.flagThreshold} reports`;
  if (e.action === 'restore') return `${e.modHandle} restored ${what}`;
  if (e.action === 'pin') return `${e.modHandle} pinned ${what} to the top`;
  if (e.action === 'unpin') return `${e.modHandle} unpinned ${what}`;
  if (e.action === 'reveal') return `${e.modHandle} revealed the anonymous author of ${what} under Rule ${e.rule}: ${e.ruleTitle}. The identity stays private and every reveal is logged.`;
  return `${e.modHandle} removed ${what} under Rule ${e.rule}: ${e.ruleTitle}${e.banned ? ', and gave the author a temporary ban' : ''}`;
}

export default function ModLog() {
  const { meta } = useSession();
  const [entries, setEntries] = useState(null);
  const [cursor, setCursor] = useState(null);

  const load = (from) =>
    api(`/modlog${from ? `?cursor=${from}` : ''}`).then((r) => {
      setEntries((prev) => (from ? [...prev, ...r.entries] : r.entries));
      setCursor(r.nextCursor);
    });

  useEffect(() => {
    load(null).catch(() => setEntries([]));
  }, []);

  return (
    <div className="page">
      <h1>Public mod log</h1>
      <p className="muted lede">
        Every time something is hidden, removed or restored, it’s listed here with the rule behind it. Nothing disappears
        quietly. Removed content isn’t shown, so personal info doesn’t get republished.
      </p>
      {!entries ? (
        <p role="status">Loading…</p>
      ) : entries.length === 0 ? (
        <p className="muted">No moderation actions yet.</p>
      ) : (
        <ol className="modlog">
          {entries.map((e) => (
            <li key={e.id} className={`modlog-${e.action}`}>
              <p>{describe(e, meta)}</p>
              {e.note && <p className="modlog-note">“{e.note}”</p>}
              <p className="muted">
                <time dateTime={e.createdAt}>{timeAgo(e.createdAt)}</time>
                {e.postId && (
                  <>
                    {' '}
                    <Link to={`/p/${e.postId}`}>View thread</Link>
                  </>
                )}
              </p>
            </li>
          ))}
        </ol>
      )}
      {cursor && (
        <button type="button" className="btn btn-quiet" onClick={() => load(cursor)}>Load older</button>
      )}
    </div>
  );
}
