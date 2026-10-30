import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { spaceOf } from '../util.js';
import { Icon } from '../components/Icon.jsx';
import { AutomodNotice } from '../components/GhostToggle.jsx';
import { useToast } from '../components/Toast.jsx';
import { PushSchedulePanel } from '../components/Push.jsx';
import { StatsPanel } from '../components/Stats.jsx';

const TYPES = [
  { id: 'text', label: 'Text', icon: 'text' },
  { id: 'poll', label: 'Poll', icon: 'poll' },
  { id: 'link', label: 'Link', icon: 'link' },
];

const BULK_EXAMPLE = `# One post per line. Time is IST. "as" is me, ghost, campus-desk, placement-desk or events-desk.
2026-10-15 22:00 | ghost | hostel-life | Title of the post | Body text (optional)
2026-10-16 09:30 | events-desk | events | Going to the fest? | poll: Yes / No / Maybe`;

const when = (d) => new Date(d).toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/** "YYYY-MM-DDTHH:mm" for an <input type="datetime-local">, in the browser's own time zone. */
function localInputValue(date) {
  const d = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}

export default function Admin() {
  const { me } = useSession();
  const [identities, setIdentities] = useState([]);
  const [view, setView] = useState('upcoming');
  const [items, setItems] = useState(null);

  const loadQueue = useCallback(() => {
    setItems(null);
    api(`/admin/scheduled?view=${view}`).then((r) => setItems(r.items)).catch(() => setItems([]));
  }, [view]);

  useEffect(() => {
    if (me.role === 'admin') api('/admin/identities').then((r) => setIdentities(r.identities)).catch(() => {});
  }, [me.role]);
  useEffect(() => {
    if (me.role === 'admin') loadQueue();
  }, [loadQueue, me.role]);

  if (me.role !== 'admin') return <div className="empty"><h1>Admins only</h1></div>;

  return (
    <div className="page admin">
      <h1>Post &amp; schedule</h1>
      <p className="muted lede">
        Post as yourself, anonymously, or from a desk account — now or at a set time. Scheduled posts go live on their own,
        even when you're offline. Your ghost posts have no daily limit.
      </p>

      <StatsPanel />
      <AnnouncePanel />
      <PactPanel />
      <PushSchedulePanel />
      <Composer identities={identities} onDone={loadQueue} />
      <BulkBox onDone={() => (view === 'upcoming' ? loadQueue() : setView('upcoming'))} />

      <div className="type-tabs admin-tabs" role="tablist" aria-label="Scheduled posts">
        {[['upcoming', 'Upcoming'], ['recent', 'Published & failed']].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} className={view === id ? 'is-active' : ''} onClick={() => setView(id)}>
            {label}
          </button>
        ))}
      </div>
      <Queue items={items} view={view} onChange={loadQueue} />
    </div>
  );
}

function Composer({ identities, onDone }) {
  const { meta } = useSession();
  const toast = useToast();
  const [as, setAs] = useState('ghost');
  const [space, setSpace] = useState('');
  const [type, setType] = useState('text');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [link, setLink] = useState('');
  const [later, setLater] = useState(false);
  const [at, setAt] = useState(() => localInputValue(new Date(Date.now() + 60 * 60 * 1000)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const cleanOptions = options.map((o) => o.trim()).filter(Boolean);
  const ready = space && title.trim().length >= 3 && (type !== 'poll' || cleanOptions.length >= 2) && (type !== 'link' || link.trim()) && (!later || at);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload = { as, space, type, title, body };
      if (type === 'poll') payload.poll = { options: cleanOptions, durationHours: 24 };
      if (type === 'link') payload.link = link.trim();
      if (later) payload.publishAt = new Date(at).toISOString();
      const res = await api('/admin/posts', { method: 'POST', body: payload });
      toast(res.scheduled ? `Scheduled for ${when(res.scheduled.publishAt)}` : 'Posted');
      setTitle('');
      setBody('');
      setOptions(['', '']);
      setLink('');
      onDone();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card admin-composer" onSubmit={submit}>
      <div className="split">
        <label className="field">
          <span>Post as</span>
          <select value={as} onChange={(e) => setAs(e.target.value)}>
            {identities.map((i) => <option key={i.id} value={i.id}>{i.isGhost ? '👻 ' : ''}{i.label}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Flair</span>
          <select value={space} onChange={(e) => setSpace(e.target.value)} required>
            <option value="">Choose a flair</option>
            {meta.spaces.map((s) => <option key={s.slug} value={s.slug}>{s.icon} {s.name}</option>)}
          </select>
        </label>
      </div>

      <div className="type-tabs" role="tablist" aria-label="Post type">
        {TYPES.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={type === t.id} className={type === t.id ? 'is-active' : ''} onClick={() => setType(t.id)}>
            <Icon name={t.icon} size={18} /> {t.label}
          </button>
        ))}
      </div>

      <label className="field">
        <span className="field-row">Title <span className="muted">{title.length}/200</span></span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required />
      </label>

      {type === 'poll' && (
        <fieldset className="field poll-editor">
          <legend>Options</legend>
          {options.map((o, i) => (
            <div key={i} className="poll-option-row">
              <input value={o} maxLength={80} placeholder={`Option ${i + 1}`} aria-label={`Option ${i + 1}`} onChange={(e) => setOptions((l) => l.map((x, j) => (j === i ? e.target.value : x)))} />
              {options.length > 2 && (
                <button type="button" className="icon-btn" aria-label={`Remove option ${i + 1}`} onClick={() => setOptions((l) => l.filter((_, j) => j !== i))}>
                  <Icon name="close" size={16} />
                </button>
              )}
            </div>
          ))}
          {options.length < 6 && <button type="button" className="link-btn" onClick={() => setOptions((l) => [...l, ''])}>Add an option</button>}
        </fieldset>
      )}

      {type === 'link' && (
        <label className="field">
          <span>Link</span>
          <input type="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://" required />
        </label>
      )}

      <label className="field">
        <span>Body (optional)</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={10000} />
      </label>

      <fieldset className="admin-when">
        <legend className="sr-only">When to publish</legend>
        <label className="check"><input type="radio" name="when" checked={!later} onChange={() => setLater(false)} /> Post now</label>
        <label className="check"><input type="radio" name="when" checked={later} onChange={() => setLater(true)} /> Schedule for</label>
        {later && <input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} aria-label="Publish time" required />}
      </fieldset>

      <AutomodNotice error={error} />
      <div className="row-end">
        <button className="btn btn-primary" disabled={!ready || busy}>{busy ? 'Saving…' : later ? 'Schedule' : 'Post now'}</button>
      </div>
    </form>
  );
}

function BulkBox({ onDone }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const { count } = await api('/admin/scheduled/bulk', { method: 'POST', body: { text } });
      toast(`Scheduled ${count} ${count === 1 ? 'post' : 'posts'}`);
      setText('');
      onDone();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="card admin-bulk">
      <summary>Schedule many at once</summary>
      <p className="hint">Paste one post per line. Every line is checked first; if any line is wrong, nothing is saved.</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={8} placeholder={BULK_EXAMPLE} spellCheck={false} aria-label="Posts to schedule" />
      {error && (
        <div className="form-error" role="alert">
          <p>{error.message}</p>
          {error.data?.errors?.length > 0 && (
            <ul className="automod-list">
              {error.data.errors.map((e, i) => <li key={i}><strong>Line {e.line}:</strong> {e.message}</li>)}
            </ul>
          )}
        </div>
      )}
      <div className="row-end">
        <button type="button" className="btn btn-primary" disabled={!text.trim() || busy} onClick={submit}>{busy ? 'Checking…' : 'Add to schedule'}</button>
      </div>
    </details>
  );
}

function Queue({ items, view, onChange }) {
  const { meta } = useSession();
  const toast = useToast();

  async function cancel(id) {
    try {
      await api(`/admin/scheduled/${id}`, { method: 'DELETE' });
      toast('Cancelled');
      onChange();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  if (!items) return <p role="status">Loading…</p>;
  if (!items.length) return <div className="empty"><p>{view === 'upcoming' ? 'Nothing scheduled.' : 'Nothing published from the schedule yet.'}</p></div>;

  return (
    <ul className="queue">
      {items.map((it) => (
        <li key={it.id} className={`queue-item ${it.status === 'failed' ? 'is-held' : ''}`}>
          <header className="queue-meta">
            <strong>{when(it.publishAt)}</strong>
            <span>{it.as === 'Anonymous' ? '👻 Anonymous' : it.as}</span>
            <span className="muted">{spaceOf(meta, it.space).name}</span>
            {it.status !== 'pending' && <span className={`tag ${it.status === 'failed' ? 'tag-warn' : ''}`}>{it.status}</span>}
          </header>
          <h2 className="queue-title">{it.title}</h2>
          {it.pollOptions && <p className="muted">Poll: {it.pollOptions.join(' / ')}</p>}
          {it.body && <p className="queue-body">{it.body}</p>}
          {it.error && <p className="form-error">{it.error}</p>}
          <div className="row-end">
            {it.postId && <Link to={`/p/${it.postId}`} className="btn btn-quiet">Open post</Link>}
            {it.status === 'pending' && <button type="button" className="btn btn-quiet" onClick={() => cancel(it.id)}>Cancel</button>}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Thapar Pact: this round's answers and the button that makes the matches. Admins only. */
function PactPanel() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [arming, setArming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  const load = useCallback(() => api('/admin/pact').then(setData).catch(() => setData({ error: true })), []);
  useEffect(() => {
    load();
  }, [load]);

  async function run() {
    setBusy(true);
    try {
      const r = await api('/admin/pact/run', { method: 'POST', body: { confirm: true } });
      toast(`Matching done: ${r.pairs} pairs from ${r.participants} people`);
      setArming(false);
      load();
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!data) return <section className="card admin-pact"><p role="status">Loading Pact…</p></section>;
  if (data.error) return null;
  const { cycle, questions, submissions } = data;
  const locked = cycle.status !== 'open';

  return (
    <section className="card admin-pact">
      <h2 className="panel-title">Thapar Pact · round {cycle.id}</h2>
      <p className="muted">
        {submissions.length} {submissions.length === 1 ? 'person has' : 'people have'} answered. Instagram handles are hidden here.
        Answers are for matching only: don’t share or screenshot them.
      </p>

      {locked ? (
        <p>
          Matching was run{cycle.ranBy ? ` by ${cycle.ranBy}` : ''}{cycle.matchedAt ? ` on ${new Date(cycle.matchedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}` : ''}. The form is closed.
        </p>
      ) : arming ? (
        <div className="row-end">
          <span className="muted">This closes the form for everyone and sends all matches out now.</span>
          <button type="button" className="btn btn-quiet" onClick={() => setArming(false)}>Cancel</button>
          <button type="button" className="btn btn-danger" onClick={run} disabled={busy}>{busy ? 'Matching…' : 'Yes, run matching'}</button>
        </div>
      ) : (
        <div className="row-end">
          <button type="button" className="btn btn-primary" onClick={() => setArming(true)} disabled={submissions.length === 0}>
            Run matching now
          </button>
        </div>
      )}

      <button type="button" className="btn btn-quiet" onClick={() => setOpen((v) => !v)}>
        {open ? 'Hide answers' : `See everyone’s answers (${submissions.length})`}
      </button>

      {open && (
        <ol className="pact-answers">
          {submissions.map((s) => (
            <li key={s.id}>
              <details>
                <summary>
                  <strong>{s.handle}</strong> · {s.gender}, looking for {s.lookingFor}, {s.year}{s.yearPref === 'near' ? ' (near year only)' : ''}
                </summary>
                <ol className="pact-qa">
                  {questions.map((q, i) => (
                    <li key={i}>{q} <strong>{s.answers[i]}/5</strong></li>
                  ))}
                </ol>
              </details>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Admin broadcast: send one message to everyone as an in-app notification + phone push. */
function AnnouncePanel() {
  const toast = useToast();
  const [text, setText] = useState('');
  const [link, setLink] = useState('');
  const [arming, setArming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function send() {
    setBusy(true);
    try {
      const r = await api('/admin/announce', { method: 'POST', body: { text: text.trim(), link: link.trim() || undefined } });
      toast(`Sent to ${r.inApp} people${r.pushEnabled ? ` · ${r.pushSent} phone pushes` : ' (push off)'}`);
      setText(''); setLink(''); setArming(false);
    } catch (err) {
      toast(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card admin-announce">
      <h2 className="panel-title">Announcement to everyone</h2>
      <p className="muted">Goes to every student as a notification (and a phone push if they turned it on). Use it for real updates — results out, event live, deadline — not spam.</p>
      <label className="field">
        <span>Message</span>
        <textarea value={text} onChange={(e) => { setText(e.target.value); setArming(false); }} rows={2} maxLength={280} placeholder="e.g. Thapar Pact results are out — check your matches!" />
      </label>
      <label className="field">
        <span>Link (optional — where it opens)</span>
        <input value={link} onChange={(e) => setLink(e.target.value)} maxLength={200} placeholder="/pact" />
      </label>
      {arming ? (
        <div className="row-end">
          <span className="muted">This goes to everyone right now.</span>
          <button type="button" className="btn btn-quiet" onClick={() => setArming(false)}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={send} disabled={busy}>{busy ? 'Sending…' : 'Yes, send to all'}</button>
        </div>
      ) : (
        <div className="row-end">
          <button type="button" className="btn btn-primary" onClick={() => setArming(true)} disabled={!text.trim()}>Send to everyone</button>
        </div>
      )}
    </section>
  );
}
