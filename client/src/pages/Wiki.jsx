import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { timeAgo } from '../util.js';
import { RichText } from '../components/RichText.jsx';
import { useToast } from '../components/Toast.jsx';

/** Tiny formatter: "# " lines become headings, "- " lines become list items, the rest paragraphs. */
function WikiBody({ text }) {
  const blocks = [];
  let list = null;
  text.split('\n').forEach((line, i) => {
    if (line.startsWith('- ')) {
      list ??= [];
      list.push(<li key={i}><RichText text={line.slice(2)} /></li>);
      return;
    }
    if (list) {
      blocks.push(<ul key={`l${i}`}>{list}</ul>);
      list = null;
    }
    if (line.startsWith('# ')) blocks.push(<h2 key={i}>{line.slice(2)}</h2>);
    else if (line.trim()) blocks.push(<p key={i}><RichText text={line} /></p>);
  });
  if (list) blocks.push(<ul key="lend">{list}</ul>);
  return <div className="wiki-body">{blocks}</div>;
}

export function WikiIndex() {
  const { me } = useSession();
  const navigate = useNavigate();
  const [pages, setPages] = useState(null);
  const isMod = me && ['mod', 'admin'].includes(me.role);
  useEffect(() => {
    api('/wiki').then((r) => setPages(r.pages)).catch(() => setPages([]));
  }, []);

  return (
    <div className="page">
      <h1>Wiki &amp; FAQ</h1>
      <p className="lede">Long-lived answers, kept up to date by the mods.</p>
      {!pages ? <p role="status">Loading…</p> : (
        <ul className="space-list">
          {pages.map((p) => (
            <li key={p.slug}>
              <Link to={`/wiki/${p.slug}`}>
                <span>
                  <strong>{p.title}</strong>
                  <span className="muted">Updated {timeAgo(p.updatedAt)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {isMod && (
        <button
          type="button"
          className="btn btn-quiet"
          style={{ alignSelf: 'flex-start', marginTop: 12 }}
          onClick={() => {
            const slug = window.prompt('Short name for the new page (e.g. freshers-guide)');
            if (slug) navigate(`/wiki/${slug.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-')}?edit=1`);
          }}
        >
          New wiki page
        </button>
      )}
    </div>
  );
}

export function WikiPage() {
  const { slug } = useParams();
  const { me } = useSession();
  const toast = useToast();
  const isMod = me && ['mod', 'admin'].includes(me.role);
  const startEditing = new URLSearchParams(window.location.search).get('edit') === '1';
  const [page, setPage] = useState(null);
  const [missing, setMissing] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({ title: '', body: '' });

  useEffect(() => {
    setPage(null);
    setMissing(false);
    api(`/wiki/${slug}`)
      .then((r) => {
        setPage(r.page);
        setDraft({ title: r.page.title, body: r.page.body });
        setEditing(startEditing && isMod);
      })
      .catch(() => {
        setMissing(true);
        setDraft({ title: '', body: '' });
        setEditing(isMod);
      });
  }, [slug]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(e) {
    e.preventDefault();
    try {
      const r = await api(`/wiki/${slug}`, { method: 'PUT', body: draft });
      setPage(r.page);
      setMissing(false);
      setEditing(false);
      toast('Wiki page saved');
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  if (editing) {
    return (
      <form className="page stack" onSubmit={save}>
        <h1>{missing ? 'New wiki page' : 'Edit wiki page'}</h1>
        <label className="field">
          <span>Title</span>
          <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} required maxLength={120} />
        </label>
        <label className="field">
          <span>Text — start a line with “# ” for a heading, “- ” for a bullet</span>
          <textarea value={draft.body} onChange={(e) => setDraft({ ...draft, body: e.target.value })} rows={16} maxLength={20000} />
        </label>
        <div className="row-end">
          {!missing && <button type="button" className="btn btn-quiet" onClick={() => setEditing(false)}>Cancel</button>}
          <button className="btn btn-primary">Save page</button>
        </div>
      </form>
    );
  }
  if (missing) return <div className="empty"><h1>No wiki page with that name</h1><Link to="/wiki" className="btn btn-primary">All wiki pages</Link></div>;
  if (!page) return <div className="empty" role="status">Loading…</div>;

  return (
    <article className="page">
      <p><Link to="/wiki" className="panel-link">Wiki</Link></p>
      <h1>{page.title}</h1>
      <p className="muted">Last edited by {page.updatedBy} {timeAgo(page.updatedAt)}</p>
      <WikiBody text={page.body} />
      {isMod && (
        <button type="button" className="btn btn-quiet" style={{ alignSelf: 'flex-start', marginTop: 16 }} onClick={() => setEditing(true)}>
          Edit page
        </button>
      )}
    </article>
  );
}
