import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useSession, useAskToLogin } from '../session.jsx';
import { PostCard } from '../components/PostCard.jsx';
import { SortBar } from '../components/SortBar.jsx';
import { spaceOf } from '../util.js';
import { Icon } from '../components/Icon.jsx';
import { PushPrompt } from '../components/Push.jsx';
import { SnapStrip } from '../components/Snaps.jsx';

// Logged-out visitors get a taste of the feed, then a login wall — enough to feel it's alive,
// not the whole thing. Change this number to show more or fewer posts before the wall.
const GUEST_FEED_LIMIT = 10;

export default function Feed() {
  const { slug } = useParams();
  const { meta, me } = useSession();
  const askToLogin = useAskToLogin();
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
      <CommunityHeader space={space} />
      {!space && <FeedPulse />}
      {!space && <SnapStrip />}
      <FlairChips active={slug} />

      <SortBar sort={sort} range={range} onChange={(next) => setParams(next.sort === 'top' ? next : { sort: next.sort }, { replace: true })} />

      <div className="post-list">
        {(me ? posts : posts.slice(0, GUEST_FEED_LIMIT)).map((p) => <PostCard key={p.id} post={p} />)}
      </div>

      {/* Guests: once they've seen the taste, wall the rest instead of loading more. */}
      {!me && (posts.length > GUEST_FEED_LIMIT || cursor) ? (
        <button type="button" className="feed-wall" onClick={askToLogin}>
          <strong>Log in to see the rest of the feed</strong>
          <span>Verified with your Thapar ID — anonymous to everyone. It’s free and takes 10 seconds.</span>
          <span className="feed-wall-cta">Log in or sign up</span>
        </button>
      ) : (
        <>
          {!space && me && <PushPrompt />}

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
          {me && <div ref={sentinel} aria-hidden="true" />}
        </>
      )}
    </div>
  );
}

/** Horizontal flair filter for phones, where the left sidebar isn't shown. */
/** The live "pulse" strip: how many people are on right now — the feeling that the campus is talking. */
function FeedPulse() {
  const [stats, setStats] = useState(null);
  useEffect(() => {
    let alive = true;
    const tick = () => api('/meta/stats').then((s) => alive && setStats(s)).catch(() => {});
    tick();
    const id = setInterval(tick, 60_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  if (!stats) return null;
  return (
    <div className="feed-pulse" role="status">
      <span className="pulse-live"><span className="pulse-dot" aria-hidden="true" /> {stats.online} online now</span>
      <span className="pulse-sep" aria-hidden="true">·</span>
      <span>{stats.members} on CampusTalk</span>
      <span className="pulse-trend">🔥 trending this hour</span>
    </div>
  );
}

function FlairChips({ active }) {
  const { meta } = useSession();
  return (
    <nav className="flair-chips" aria-label="Filter by flair">
      <Link to="/" className={`flair-chip ${!active ? 'is-active' : ''}`}>All</Link>
      <Link to="/snaps" className="flair-chip flair-chip-snap">📸 Snaps</Link>
      <Link to="/pact" className="flair-chip">🧩 Pact</Link>
      {meta.spaces.map((s) => (
        <Link key={s.slug} to={`/s/${s.slug}`} className={`flair-chip ${active === s.slug ? 'is-active' : ''}`} style={{ '--h': s.hue }}>
          {s.name}
        </Link>
      ))}
    </nav>
  );
}

/** Banner, icon, name and a Create Post button — the top of every subreddit page. */
function CommunityHeader({ space }) {
  const { meta } = useSession();
  const [members, setMembers] = useState(null);
  useEffect(() => {
    api('/meta/stats').then((s) => setMembers(s.members)).catch(() => {});
  }, []);
  const name = space ? space.name : meta.appName;
  const sub = space ? space.description : 'The student-run discussion board for Thapar';
  return (
    <header className="community" style={space ? { '--h': space.hue ?? 220 } : undefined}>
      <div className={`community-banner ${space ? 'is-flair' : ''}`} aria-hidden="true" />
      <div className="community-row">
        <span className="community-icon" aria-hidden="true">{space ? space.icon : '🌙'}</span>
        <div className="grow">
          <h1>{name}</h1>
          <p className="muted">{space ? sub : `${sub}${members ? ` · ${members} ${members === 1 ? 'member' : 'members'}` : ''}`}</p>
        </div>
        <Link to={`/submit${space ? `?space=${space.slug}` : ''}`} className="btn btn-quiet">
          <Icon name="plus" size={18} /> Create Post
        </Link>
      </div>
    </header>
  );
}

function FeedSkeleton() {
  return (
    <div aria-label="Loading posts" role="status">
      {[0, 1, 2].map((i) => (
        <div key={i} className="skeleton-row card">
          <span className="sk sk-meta" />
          <span className="sk sk-title" />
          <span className="sk sk-line" />
        </div>
      ))}
    </div>
  );
}
