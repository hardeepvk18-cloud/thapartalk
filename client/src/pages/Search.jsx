import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { PostCard } from '../components/PostCard.jsx';
import { Icon } from '../components/Icon.jsx';

export default function Search() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const q = params.get('q') || '';
  const [text, setText] = useState(q);
  const [state, setState] = useState({ status: 'idle', posts: [], error: null });

  useEffect(() => {
    setText(q);
    if (q.trim().length < 2) {
      setState({ status: 'idle', posts: [], error: null });
      return undefined;
    }
    let alive = true;
    setState((s) => ({ ...s, status: 'loading' }));
    api(`/posts/search?q=${encodeURIComponent(q)}`)
      .then((r) => alive && setState({ status: 'done', posts: r.posts || [], error: null }))
      .catch((e) => alive && setState({ status: 'error', posts: [], error: e.message }));
    return () => {
      alive = false;
    };
  }, [q]);

  return (
    <div className="feed">
      <form
        className="search-page-box card"
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          navigate(`/search?q=${encodeURIComponent(text.trim())}`);
        }}
      >
        <Icon name="search" />
        <label className="sr-only" htmlFor="search-page">Search posts</label>
        <input id="search-page" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search posts" autoFocus />
        <button className="btn btn-primary" disabled={text.trim().length < 2}>Search</button>
      </form>

      {state.status === 'loading' && <p className="muted center" role="status">Searching…</p>}
      {state.status === 'error' && <p className="form-error">{state.error}</p>}
      {state.status === 'done' && (
        <>
          <p className="muted">{state.posts.length ? `Results for “${q}”` : `No posts match “${q}”. Try a different word.`}</p>
          <div className="post-list">{state.posts.map((p) => <PostCard key={p.id} post={p} />)}</div>
        </>
      )}
      {state.status === 'idle' && <p className="muted center">Search titles and post text across every flair.</p>}
    </div>
  );
}
