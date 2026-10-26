import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { timeAgo, spaceOf } from '../util.js';
import { ModActionDialog } from '../components/ContentMenu.jsx';
import { useToast } from '../components/Toast.jsx';
import { SnapModQueue } from '../components/Snaps.jsx';

export default function ModQueue() {
  const { me, meta } = useSession();
  const [items, setItems] = useState(null);
  const [acting, setActing] = useState(null);

  const [petitions, setPetitions] = useState([]);
  const load = useCallback(() => api('/mod/queue').then((r) => setItems(r.items)).catch(() => setItems([])), []);
  useEffect(() => {
    api('/petitions/review').then((r) => setPetitions(r.petitions)).catch(() => {});
  }, []);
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

      <SnapModQueue />
      {petitions.length > 0 && (
        <section className="card voice-mine">
          <h2 className="panel-title">Petitions waiting for review ({petitions.length})</h2>
          <ul>
            {petitions.map((p) => (
              <li key={p.id}><Link to={`/petitions/${p.id}`}>{p.title}</Link> <span className="muted">· {timeAgo(p.createdAt)}</span></li>
            ))}
          </ul>
        </section>
      )}

      {!items ? (
        <p role="status">Loading…</p>
      ) : items.length === 0 ? (
        <div className="empty"><p>Queue is clear.</p></div>
      ) : (
        <ul className="queue">
          {items.map((it) => (
            <li key={it.id} className={`queue-item ${it.status === 'held' ? 'is-held' : ''}`}>
              <header className="queue-meta">
                <span className={`tag ${it.status === 'held' ? 'tag-warn' : ''}`}>
                  {it.holdReason === 'new-image' ? 'New account’s photo' : it.status === 'held' ? 'Held' : 'Live, reported'}
                </span>
                <span>{it.targetType === 'post' ? `Post in ${spaceOf(meta, it.space).name}` : `Comment on “${it.postTitle}”`}</span>
                <span className="muted">by {it.author ?? 'a ghost (anonymous to mods)'}</span>
                <span className="muted">{timeAgo(it.createdAt)}</span>
              </header>
              {it.title && <h2 className="queue-title">{it.title}</h2>}
              {it.body && <p className="queue-body">{it.body}</p>}
              {it.imageUrls?.length > 0 && (
                <div className="post-images n2">{it.imageUrls.map((src) => <img key={src} src={src} alt="" />)}</div>
              )}
              {it.link && <p className="muted">{it.link}</p>}
              {it.holdReason === 'new-image' && it.flagCount === 0 ? (
                <p className="queue-flags muted">A new account’s photo post. Approve it if the photo is fine; it goes live and their next photos skip the queue after two approvals.</p>
              ) : (
                <p className="queue-flags">
                  <strong>{it.flagCount} {it.flagCount === 1 ? 'report' : 'reports'}:</strong>{' '}
                  {Object.entries(it.flags.reasons).map(([r, n]) => `${r} ×${n}`).join(', ')}
                </p>
              )}
              {it.flags.notes.length > 0 && (
                <ul className="queue-notes">
                  {it.flags.notes.slice(0, 5).map((n, i) => <li key={i}>“{n}”</li>)}
                </ul>
              )}
              {!it.author && me.role === 'admin' && <RevealControl item={it} rules={meta.rules} />}
              <div className="row-end">
                <Link to={`/p/${it.postId}`} className="btn btn-quiet">Open</Link>
                <button type="button" className="btn btn-primary" onClick={() => setActing({ ...it, action: 'restore' })}>
                  {it.holdReason === 'new-image' ? 'Approve photo' : it.status === 'held' ? 'Restore' : 'Dismiss reports'}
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
      {me.role === 'admin' && <RevealLog />}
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

/** Admin only: name the author of a ghost post, for a serious violation, with a rule and a reason. Logged. */
function RevealControl({ item, rules }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [rule, setRule] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [revealed, setRevealed] = useState(null);

  async function reveal(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await api('/mod/reveal', {
        method: 'POST',
        body: { targetType: item.targetType, targetId: item.id, rule: Number(rule), reason },
      });
      setRevealed(r.handle);
      toast('Revealed and logged');
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (revealed) return <p className="reveal-result">Author: {revealed} (this reveal is logged)</p>;
  if (!open) {
    return (
      <div className="row-end">
        <button type="button" className="btn btn-quiet" onClick={() => setOpen(true)}>Reveal author…</button>
      </div>
    );
  }
  return (
    <form className="reveal-box" onSubmit={reveal}>
      <p className="muted">
        Only for serious violations: threats, harassment, someone’s personal info, illegal content. Choose the rule and
        write why. The reason stays private, and the public mod log shows only that a reveal happened.
      </p>
      <label>
        Rule broken
        <select value={rule} onChange={(e) => setRule(e.target.value)} required>
          <option value="">Choose a rule</option>
          {rules.map((r) => (
            <option key={r.n} value={r.n}>Rule {r.n}: {r.title}</option>
          ))}
        </select>
      </label>
      <label>
        Why this needs a reveal (min 15 characters)
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} minLength={15} maxLength={300} required />
      </label>
      <div className="row-end">
        <button type="button" className="btn btn-quiet" onClick={() => setOpen(false)}>Cancel</button>
        <button type="submit" className="btn btn-danger" disabled={busy}>{busy ? 'Revealing…' : 'Reveal and log'}</button>
      </div>
    </form>
  );
}

/** Admin only: every reveal, with the reason. Private, not on the public mod log. */
function RevealLog() {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    api('/mod/reveals').then((r) => setRows(r.reveals)).catch(() => setRows([]));
  }, []);
  return (
    <section className="reveal-log">
      <h2 className="panel-title">Reveal log (admins only)</h2>
      {!rows ? (
        <p role="status">Loading…</p>
      ) : rows.length === 0 ? (
        <p className="muted">No reveals yet.</p>
      ) : (
        <ul>
          {rows.map((r) => (
            <li key={r.id}>
              <strong>{r.revealedHandle}</strong> revealed by {r.adminHandle} · Rule {r.rule} · “{r.reason}” · {timeAgo(r.createdAt)}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
