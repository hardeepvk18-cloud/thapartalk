import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useSession, useAskToLogin } from '../session.jsx';
import { timeAgo } from '../util.js';
import { Icon } from '../components/Icon.jsx';
import { AutomodNotice } from '../components/GhostToggle.jsx';
import { WhatsAppShare } from '../components/Campus.jsx';
import { useToast } from '../components/Toast.jsx';
import { PetitionProgress } from '../components/Voice.jsx';
import { PushAfterSign } from '../components/Push.jsx';

export const CATEGORIES = {
  academics: '📚 Academics',
  hostel: '🏠 Hostel',
  mess: '🍛 Mess',
  facilities: '🏗️ Facilities',
  administration: '🏛️ Administration',
  other: '📌 Other',
};

const UPDATE_LABEL = {
  submitted: 'Submitted to the college',
  responded: 'The college responded',
  resolved: 'Resolved',
  update: 'Update',
};

// ---------- List ----------

export function PetitionList() {
  const { me } = useSession();
  const askToLogin = useAskToLogin();
  const [tab, setTab] = useState('top');
  const [items, setItems] = useState(null);
  const [mine, setMine] = useState([]);

  useEffect(() => {
    setItems(null);
    const qs = tab === 'closed' ? 'status=closed' : `sort=${tab}`;
    api(`/petitions?${qs}`).then((r) => setItems(r.petitions)).catch(() => setItems([]));
  }, [tab]);
  useEffect(() => {
    if (me) api('/petitions/mine').then((r) => setMine(r.petitions.filter((p) => ['pending', 'rejected'].includes(p.status)))).catch(() => {});
  }, [me]);

  return (
    <div className="page petitions">
      <header className="voice-hero">
        <span className="voice-icon" aria-hidden="true"><Icon name="megaphone" size={28} /></span>
        <div className="grow">
          <h1>ThaparVoice</h1>
          <p className="muted">
            Petitions signed only by verified Thapar students. At 1,000 signatures, any student can download a report PDF and take it to the DOAA office.
          </p>
        </div>
        {me ? (
          <Link to="/petitions/new" className="btn btn-primary"><Icon name="plus" size={18} /> Start a petition</Link>
        ) : (
          <button type="button" className="btn btn-primary" onClick={askToLogin}>Verify to start one</button>
        )}
      </header>

      {mine.length > 0 && (
        <section className="card voice-mine">
          <h2 className="panel-title">Your petitions under review</h2>
          <ul>
            {mine.map((p) => (
              <li key={p.id}>
                <Link to={`/petitions/${p.id}`}>{p.title}</Link>{' '}
                <span className={`tag ${p.status === 'rejected' ? 'tag-warn' : ''}`}>{p.status === 'pending' ? 'Waiting for a moderator' : 'Not approved'}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="type-tabs" role="tablist" aria-label="Petitions">
        {[['top', 'Most signed'], ['new', 'Newest'], ['closed', 'Resolved']].map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'is-active' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {!items ? (
        <p role="status">Loading…</p>
      ) : items.length === 0 ? (
        <div className="empty">
          <h2>{tab === 'closed' ? 'Nothing resolved yet' : 'No petitions yet'}</h2>
          {tab !== 'closed' && <p className="muted">What should change on campus? Start the first one.</p>}
        </div>
      ) : (
        <ul className="petition-list">
          {items.map((p) => (
            <li key={p.id}>
              <Link to={`/petitions/${p.id}`} className="card petition-card">
                <span className="petition-meta">
                  <span className="tag">{CATEGORIES[p.category]}</span>
                  {p.signed && <span className="tag tag-ok"><Icon name="check" size={12} /> Signed</span>}
                  {p.updates.length > 0 && <span className="tag">{UPDATE_LABEL[p.updates[p.updates.length - 1].type]}</span>}
                </span>
                <h2>{p.title}</h2>
                <p className="muted petition-ask">{p.ask}</p>
                <PetitionProgress count={p.signatureCount} goal={p.goal} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---------- Single petition ----------

export function PetitionPage() {
  const { id } = useParams();
  const { me } = useSession();
  const navigate = useNavigate();
  const toast = useToast();
  const askToLogin = useAskToLogin();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [signError, setSignError] = useState(null);
  const [justSigned, setJustSigned] = useState(false);

  const load = useCallback(() => {
    api(`/petitions/${id}`).then(setData).catch((e) => setError(e.message));
  }, [id]);
  useEffect(load, [load]);

  if (error) return <div className="empty"><h1>{error}</h1><Link to="/petitions" className="btn btn-primary">See all petitions</Link></div>;
  if (!data) return <p className="empty" role="status">Loading…</p>;
  const p = data.petition;
  const isMod = me && ['mod', 'admin'].includes(me.role);
  const shareText = `Sign this petition: "${p.title}". ${p.signatureCount.toLocaleString('en-IN')} Thapar students already have. ${location.origin}/petitions/${p.id}?ref=wa-petition`;

  async function sign(e) {
    e.preventDefault();
    setBusy(true);
    setSignError(null);
    try {
      await api(`/petitions/${p.id}/sign`, { method: 'POST', body: comment.trim() ? { comment: comment.trim() } : {} });
      setJustSigned(true);
      setComment('');
      load();
    } catch (err) {
      setSignError(err);
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${location.origin}/petitions/${p.id}?ref=link-petition`);
      toast('Link copied');
    } catch {
      toast("Couldn't copy — copy it from the address bar", 'error');
    }
  }

  async function hideComment(cid) {
    try {
      await api(`/petitions/${p.id}/comments/${cid}/hide`, { method: 'POST' });
      setData((d) => ({ ...d, comments: d.comments.filter((c) => c.id !== cid) }));
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  return (
    <div className="petition-page">
      <button type="button" className="back" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/petitions'))}>
        <Icon name="back" size={18} /> ThaparVoice
      </button>

      <article className="card petition-main">
        <span className="petition-meta">
          <span className="tag">{CATEGORIES[p.category]}</span>
          {p.status === 'closed' && <span className="tag tag-ok">Resolved</span>}
          <span className="muted">Started {timeAgo(p.createdAt)} by a verified student</span>
        </span>
        <h1>{p.title}</h1>
        <div className="petition-ask-box">
          <span>What we're asking for</span>
          <p>{p.ask}</p>
        </div>
        {p.body && <p className="petition-body">{p.body}</p>}

        {p.status === 'pending' && <p className="notice">A moderator is reviewing this petition. Only you {isMod ? 'and the mod team ' : ''}can see it until then.</p>}
        {p.status === 'rejected' && <p className="notice notice-warn">Not approved: {p.rejectReason}</p>}

        {['live', 'closed'].includes(p.status) && <PetitionProgress count={p.signatureCount} goal={p.goal} big />}

        {p.signatureCount >= p.goal && (
          <div className="petition-report">
            <Icon name="download" />
            <div className="grow">
              <strong>The report is ready.</strong>
              <p className="muted">
                A PDF with the petition, the verified signature count and an anonymous breakdown. Any student can download it and submit it to the DOAA office. No names are in it.
              </p>
            </div>
            {p.canDownload ? (
              <a className="btn btn-primary" href={`/api/petitions/${p.id}/report.pdf`} download>Download PDF</a>
            ) : (
              <button type="button" className="btn btn-primary" onClick={askToLogin}>Verify to download</button>
            )}
          </div>
        )}

        {p.status === 'live' && (
          p.signed ? (
            <div className="petition-signed">
              <p><Icon name="check" size={18} /> <strong>You signed this.</strong> Nobody can see who signed — only the total.</p>
              <div className="row">
                <WhatsAppShare text={shareText} label="Share on WhatsApp" className="btn btn-primary btn-sm" />
                <PushAfterSign />
                <button type="button" className="btn btn-quiet btn-sm" onClick={copyLink}><Icon name="link" size={16} /> Copy link</button>
              </div>
            </div>
          ) : me ? (
            <form className="petition-sign" onSubmit={sign}>
              <AutomodNotice error={signError} />
              <button className="btn btn-primary btn-lg btn-block" disabled={busy}>{busy ? 'Signing…' : 'Sign this petition'}</button>
              <p className="hint center">Your name, handle and email are never shown or put in the report.</p>
            </form>
          ) : (
            <div className="petition-sign">
              <button type="button" className="btn btn-primary btn-lg btn-block" onClick={askToLogin}>Verify with your college email to sign</button>
              <p className="hint center">One sign-in with your @thapar.edu email. Nobody sees who signed — not even moderators.</p>
            </div>
          )
        )}
      </article>

      {justSigned && <AfterSign petitionId={p.id} />}

      {p.updates.length > 0 && (
        <section className="card petition-updates">
          <h2 className="panel-title">Updates</h2>
          <ol>
            {[...p.updates].reverse().map((u, i) => (
              <li key={i} className={`update-${u.type}`}>
                <strong>{UPDATE_LABEL[u.type]}</strong> <span className="muted">· {timeAgo(u.at)}</span>
                <p>{u.text}</p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {isMod && <ModPanel petition={p} onChange={load} />}
      {me?.role === 'admin' && <DeletePetition petition={p} />}

      {data.comments.length > 0 && (
        <section className="card petition-comments">
          <h2 className="panel-title">Why students signed</h2>
          <ul>
            {data.comments.map((c) => (
              <li key={c.id}>
                <p>{c.text}</p>
                <span className="muted">Anonymous · {timeAgo(c.at)}</span>
                {isMod && <button type="button" className="link-btn" onClick={() => hideComment(c.id)}>Hide</button>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Right after signing: what else is happening, so a petition visit becomes a platform visit. */
function AfterSign({ petitionId }) {
  const [posts, setPosts] = useState([]);
  const [others, setOthers] = useState([]);
  useEffect(() => {
    api('/posts?sort=hot&limit=3').then((r) => setPosts(r.posts.filter((p) => p.status === 'live').slice(0, 3))).catch(() => {});
    api('/petitions?sort=top').then((r) => setOthers(r.petitions.filter((p) => p.id !== petitionId && !p.signed).slice(0, 2))).catch(() => {});
  }, [petitionId]);
  if (!posts.length && !others.length) return null;
  return (
    <section className="card after-sign">
      <h2 className="panel-title">Thanks for signing. Here's what else is happening on campus 👇</h2>
      {others.length > 0 && (
        <ul className="after-list">
          {others.map((o) => (
            <li key={o.id}><Link to={`/petitions/${o.id}`}><Icon name="megaphone" size={16} /> {o.title}</Link> <span className="muted">{o.signatureCount} signed</span></li>
          ))}
        </ul>
      )}
      {posts.length > 0 && (
        <ul className="after-list">
          {posts.map((p) => (
            <li key={p.id}><Link to={`/p/${p.id}`}><Icon name="comment" size={16} /> {p.title}</Link> <span className="muted">{p.commentCount} comments</span></li>
          ))}
        </ul>
      )}
      <Link to="/" className="btn btn-quiet btn-sm">Open the feed</Link>
    </section>
  );
}

function DeletePetition({ petition }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  async function remove() {
    const ok = window.confirm(
      `Delete "${petition.title}" permanently?\n\nThis removes the petition and all ${petition.signatureCount} signature(s). It cannot be undone.`,
    );
    if (!ok) return;
    setBusy(true);
    try {
      await api(`/petitions/${petition.id}`, { method: 'DELETE' });
      toast('Petition deleted');
      navigate('/petitions', { replace: true });
    } catch (err) {
      toast(err.message, 'error');
      setBusy(false);
    }
  }

  return (
    <section className="card mod-panel danger-panel">
      <h2 className="panel-title">Danger zone</h2>
      <p className="hint">Permanently delete this petition and all its signatures. This can’t be undone.</p>
      <div className="row-end">
        <button type="button" className="btn btn-danger" disabled={busy} onClick={remove}>
          {busy ? 'Deleting…' : 'Delete petition'}
        </button>
      </div>
    </section>
  );
}

function ModPanel({ petition, onChange }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [type, setType] = useState('submitted');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  async function run(path, body, message) {
    setBusy(true);
    try {
      const r = await api(`/petitions/${petition.id}/${path}`, { method: 'POST', body });
      toast(r.notified ? `${message} — ${r.notified} people notified` : message);
      setText('');
      setReason('');
      onChange();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  if (petition.status === 'pending') {
    return (
      <section className="card mod-panel">
        <h2 className="panel-title">Moderator review</h2>
        <p className="hint">Approve campus issues. Reject anything that names or targets a person, is a duplicate, or isn't something the college can act on.</p>
        <label className="field">
          <span>Reason (needed to reject, shown to the creator)</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} />
        </label>
        <div className="row-end">
          <button type="button" className="btn btn-quiet" disabled={busy || reason.trim().length < 5} onClick={() => run('review', { decision: 'reject', reason }, 'Rejected')}>Reject</button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run('review', { decision: 'approve' }, 'Approved — it is live')}>Approve</button>
        </div>
      </section>
    );
  }
  if (!['live', 'closed'].includes(petition.status)) return null;
  return (
    <section className="card mod-panel">
      <h2 className="panel-title">Post a status update</h2>
      <p className="hint">Every signer gets a notification. "Resolved" closes the petition.</p>
      <label className="field">
        <span>Type</span>
        <select value={type} onChange={(e) => setType(e.target.value)}>
          {Object.entries(UPDATE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="field">
        <span>What happened</span>
        <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={3} />
      </label>
      <div className="row-end">
        <button type="button" className="btn btn-primary" disabled={busy || text.trim().length < 5} onClick={() => run('updates', { type, text }, 'Update posted')}>Post update</button>
      </div>
    </section>
  );
}

// ---------- Create ----------

export function NewPetition() {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [ask, setAsk] = useState('');
  const [body, setBody] = useState('');
  const [category, setCategory] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { petition } = await api('/petitions', { method: 'POST', body: { title, ask, body, category } });
      navigate(`/petitions/${petition.id}`, { replace: true });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <form className="create card" onSubmit={submit}>
      <h1>Start a petition</h1>
      <ul className="petition-rules">
        <li>One campus issue, one clear ask. "Extend library hours to 2 am in exam weeks" works; "fix everything" doesn't.</li>
        <li>No names. Don't name or target any student, professor or staff member.</li>
        <li>A moderator checks it before it goes live. Your handle is never shown on it.</li>
      </ul>
      <label className="field">
        <span>Category</span>
        <select value={category} onChange={(e) => setCategory(e.target.value)} required>
          <option value="">Choose one</option>
          {Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="field">
        <span className="field-row">Title <span className="muted">{title.length}/120</span></span>
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required placeholder="Keep the library open till 2 am during end-sems" />
      </label>
      <label className="field">
        <span className="field-row">What exactly should change? <span className="muted">{ask.length}/300</span></span>
        <textarea value={ask} onChange={(e) => setAsk(e.target.value)} maxLength={300} rows={2} required />
      </label>
      <label className="field">
        <span>Why it matters (optional)</span>
        <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={5000} rows={6} />
      </label>
      <AutomodNotice error={error} />
      <div className="row-end">
        <button type="button" className="btn btn-quiet" onClick={() => navigate(-1)}>Cancel</button>
        <button className="btn btn-primary btn-lg" disabled={busy || !category || title.trim().length < 10 || ask.trim().length < 10}>
          {busy ? 'Sending…' : 'Send for review'}
        </button>
      </div>
    </form>
  );
}

// ---------- Report verification (public) ----------

export function VerifyPetition() {
  const { code } = useParams();
  const [state, setState] = useState({ loading: true });
  useEffect(() => {
    api(`/petitions/verify/${encodeURIComponent(code)}`)
      .then((r) => setState({ petition: r.petition }))
      .catch((e) => setState({ error: e.message }));
  }, [code]);

  if (state.loading) return <p className="empty" role="status">Checking…</p>;
  if (state.error) return <div className="empty"><h1>Not a valid report</h1><p className="muted">{state.error}. Check the code printed on the PDF.</p></div>;
  const p = state.petition;
  return (
    <div className="card verify-card">
      <p className="verify-ok"><Icon name="check" /> Genuine report — code {code}</p>
      <h1>{p.title}</h1>
      <p className="petition-ask-box"><span>Ask</span>{p.ask}</p>
      <p>
        <strong>{p.signatureCount.toLocaleString('en-IN')}</strong> signatures from separate accounts, each verified with an @thapar.edu email.
        {p.goalReachedAt && <> The {p.goal.toLocaleString('en-IN')}-signature goal was reached on {new Date(p.goalReachedAt).toLocaleDateString('en-IN', { dateStyle: 'long' })}.</>}
      </p>
      <p className="muted">Status: {p.status === 'closed' ? 'resolved' : 'open'}{p.updates.length ? ` · last update: ${UPDATE_LABEL[p.updates[p.updates.length - 1].type]}` : ''}</p>
      <Link to={`/petitions/${p.id}`} className="btn btn-quiet">Open the petition</Link>
    </div>
  );
}
