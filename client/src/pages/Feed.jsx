import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { PostCard } from '../components/PostCard.jsx';
import { SortBar } from '../components/SortBar.jsx';
import { CanteenStrip } from '../components/Layout.jsx';
import { spaceOf } from '../util.js';

export default function Feed() {
  const { slug } = useParams();
  const { meta } = useSession();
  const [params, setParams] = useSearchParams();
  const sort = params.get('sort') || 'hot';
  const range = params.get('t') || 'week';

  const [posts, setPosts] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [state, setState] = useState('loading'); // loading | idle | done | error
  const [error, setError] = useState(null);
  const requestId = useRef(0);
  const sentinel = useRef(null);

  const space = slug ? spaceOf(meta, slug) : null;
  const unknownSpace = slug && !meta.spaces.some((s) => s.slug === slug);

  const load = useCallback(
    async (fromCursor) => {
      const id = ++requestId.current;
      setState('loading');
      const qs = new URLSearchParams({ sort, limit: '15' });
      if (sort === 'top') qs.set('t', range);
      if (slug) qs.set('space', slug);
      if (fromCursor) qs.set('cursor', fromCursor);
      try {
        const res = await api(`/posts?${qs}`);
        if (id !== requestId.current) return; // a newer sort/space request superseded this one
        setPosts((prev) => (fromCursor ? [...prev, ...res.posts] : res.posts));
        setCursor(res.nextCursor);
        setState(res.nextCursor ? 'idle' : 'done');
      } catch (e) {
        if (id !== requestId.current) return;
        setError(e.message);
        setState('error');
      }
    },
    [sort, range, slug],
  );

  useEffect(() => {
    setPosts([]);
    setCursor(null);
    load(null);
  }, [load]);

  // Infinite scroll: load the next page when the sentinel scrolls into view.
  useEffect(() => {
    if (state !== 'idle' || !sentinel.current) return undefined;
    const io = new IntersectionObserver((entries) => entries[0].isIntersecting && load(cursor), { rootMargin: '600px' });
    io.observe(sentinel.current);
    return () => io.disconnect();
  }, [state, cursor, load]);

  if (unknownSpace) {
    return (
      <div className="empty">
        <h1>That space doesn’t exist</h1>
        <Link to="/spaces" className="btn btn-primary">See all spaces</Link>
      </div>
    );
  }

  return (
    <div className="feed">
      {space ? (
        <header className="space-head">
          <span className="space-head-icon" aria-hidden="true">{space.icon}</span>
          <div className="grow">
            <h1>{space.name}</h1>
            <p className="muted">{space.description}</p>
          </div>
          <Link to={`/submit?space=${space.slug}`} className="btn btn-primary">Post here</Link>
        </header>
      ) : (
        <CanteenStrip />
      )}

      <SortBar sort={sort} range={range} onChange={(next) => setParams(next.sort === 'top' ? next : { sort: next.sort }, { replace: true })} />

      <div className="post-list">
        {posts.map((p) => <PostCard key={p.id} post={p} />)}
      </div>

      {state === 'loading' && <FeedSkeleton />}
      {state === 'error' && (
        <div className="empty">
          <p>{error}</p>
          <button type="button" className="btn btn-quiet" onClick={() => load(posts.length ? cursor : null)}>Try again</button>
        </div>
      )}
      {state === 'done' && posts.length === 0 && (
        <div className="empty">
          <h2>{sort === 'top' && range !== 'all' ? 'Nothing in this time range yet' : 'Nothing here yet'}</h2>
          <p className="muted">Start it off — the first post sets the tone.</p>
          <Link to={`/submit${slug ? `?space=${slug}` : ''}`} className="btn btn-primary">Write the first post</Link>
        </div>
      )}
      {state === 'done' && posts.length > 0 && <p className="feed-end muted">You’re all caught up.</p>}
      <div ref={sentinel} aria-hidden="true" />
    </div>
  );
}

function FeedSkeleton() {
  return (
    <div aria-label="Loading posts" role="status">
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton-row">
          <span className="sk sk-meta" />
          <span className="sk sk-title" />
          <span className="sk sk-line" />
        </div>
      ))}
    </div>
  );
}
