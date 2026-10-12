import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { timeAgo, spaceOf } from '../util.js';
import { ModActionDialog } from '../components/ContentMenu.jsx';
import { useToast } from '../components/Toast.jsx';

export default function ModQueue() {
  const { me, meta } = useSession();
  const [items, setItems] = useState(null);
  const [acting, setActing] = useState(null);

  const load = useCallback(() => api('/mod/queue').then((r) => setItems(r.items)).catch(() => setItems([])), []);
  useEffect(() => {
    load();
  }, [load]);

  if (!['mod', 'admin'].includes(me.role)) return <div className="empty"><h1>Mods only</h1></div>;

  return (
    <div className="page">
      <h1>Mod queue</h1>
      <p className="muted lede">
        Held items are hidden from everyone until you act. Every action you take is published in the{' '}
        <Link to="/modlog">mod log</Link>. Criticism of the college or of this platform is never a removal reason (Rule 7).
      </p>

      {!items ? (
        <p role="status">Loading…</p>
      ) : items.length === 0 ? (
        <div className="empty"><p>Queue is clear.</p></div>
      ) : (
        <ul className="queue">
          {items.map((it) => (
            <li key={it.id} className={`queue-item ${it.status === 'held' ? 'is-held' : ''}`}>
              <header className="queue-meta">
                <span className={`tag ${it.status === 'held' ? 'tag-warn' : ''}`}>{it.status === 'held' ? 'Held' : 'Live, reported'}</span>
                <span>{it.targetType === 'post' ? `Post in ${spaceOf(meta, it.space).name}` : `Comment on “${it.postTitle}”`}</span>
                <span className="muted">by {it.author ?? 'a ghost (hidden from mods too)'}</span>
                <span className="muted">{timeAgo(it.createdAt)}</span>
              </header>
              {it.title && <h2 className="queue-title">{it.title}</h2>}
              {it.body && <p className="queue-body">{it.body}</p>}
              {it.imageUrls?.length > 0 && (
                <div className="post-images n2">{it.imageUrls.map((src) => <img key={src} src={src} alt="" />)}</div>
              )}
              {it.link && <p className="muted">{it.link}</p>}
              <p className="queue-flags">
                <strong>{it.flagCount} {it.flagCount === 1 ? 'report' : 'reports'}:</strong>{' '}
                {Object.entries(it.flags.reasons).map(([r, n]) => `${r} ×${n}`).join(', ')}
              </p>
              {it.flags.notes.length > 0 && (
                <ul className="queue-notes">
                  {it.flags.notes.slice(0, 5).map((n, i) => <li key={i}>“{n}”</li>)}
                </ul>
              )}
              <div className="row-end">
                <Link to={`/p/${it.postId}`} className="btn btn-quiet">Open</Link>
                <button type="button" className="btn btn-primary" onClick={() => setActing({ ...it, action: 'restore' })}>
                  {it.status === 'held' ? 'Restore' : 'Dismiss reports'}
                </button>
                <button type="button" className="btn btn-danger" onClick={() => setActing({ ...it, action: 'remove' })}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {acting && (
        <ModActionDialog
          action={acting.action}
          targetType={acting.targetType}
          targetId={acting.id}
          onClose={() => setActing(null)}
          onDone={() => setItems((list) => list.filter((x) => x.id !== acting.id))}
        />
      )}

      <BlockedTerms />
      {me.role === 'admin' && <Team />}
    </div>
  );
}

function BlockedTerms() {
  const toast = useToast();
  const [terms, setTerms] = useState([]);
  const [term, setTerm] = useState('');
  const load = () => api('/mod/terms').then((r) => setTerms(r.terms)).catch(() => {});
  useEffect(() => {
    load();
  }, []);

  async function add(e) {
    e.preventDefault();
    try {
      await api('/mod/terms', { method: 'POST', body: { term } });
      setTerm('');
      load();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  return (
    <section className="mod-section">
      <h2>Blocked names and terms</h2>
      <p className="muted">
        If someone is being targeted, add their name. New posts and comments containing it are blocked before they go up.
        This list is visible to mods only.
      </p>
      <form className="inline-form" onSubmit={add}>
        <label className="sr-only" htmlFor="term">Name or term</label>
        <input id="term" value={term} onChange={(e) => setTerm(e.target.value)} placeholder="e.g. a full name" minLength={2} maxLength={60} />
        <button className="btn btn-primary" disabled={term.trim().length < 2}>Block</button>
      </form>
      <ul className="chip-list">
        {terms.map((t) => (
          <li key={t.id} className="chip">
            {t.term}
            <button
              type="button"
              aria-label={`Unblock ${t.term}`}
              onClick={() => api(`/mod/terms/${t.id}`, { method: 'DELETE' }).then(load)}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Team() {
  const toast = useToast();
  const [team, setTeam] = useState([]);
  const [handle, setHandle] = useState('');
  const load = () => api('/mod/team').then((r) => setTeam(r.team)).catch(() => {});
  useEffect(() => {
    load();
  }, []);

  async function setRole(h, role) {
    try {
      await api('/mod/roles', { method: 'POST', body: { handle: h, role } });
      setHandle('');
      load();
      toast(role === 'mod' ? `${h} is now a mod` : `${h} is no longer a mod`);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  return (
    <section className="mod-section">
      <h2>Mod team</h2>
      <form className="inline-form" onSubmit={(e) => { e.preventDefault(); setRole(handle.trim(), 'mod'); }}>
        <label className="sr-only" htmlFor="new-mod">Handle</label>
        <input id="new-mod" value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="Handle to make a mod" />
        <button className="btn btn-primary" disabled={!handle.trim()}>Add mod</button>
      </form>
      <ul className="team-list">
        {team.map((u) => (
          <li key={u.handle}>
            <Link to={`/u/${u.handle}`}>{u.handle}</Link>
            <span className="muted">{u.role}</span>
            {u.role === 'mod' && (
              <button type="button" className="link-btn" onClick={() => setRole(u.handle, 'user')}>Remove</button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
