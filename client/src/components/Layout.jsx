import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { timeAgo } from '../util.js';
import { Avatar } from './Avatar.jsx';
import { Icon } from './Icon.jsx';

export function Brand({ size = 26 }) {
  const { meta } = useSession();
  return (
    <Link to="/" className="brand" aria-label={`${meta.appName} home`}>
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <path d="M20 4a12 12 0 1 0 8 19A13 13 0 0 1 20 4z" fill="var(--lamp)" />
      </svg>
      <span>{meta.appName}</span>
    </Link>
  );
}

function useUnreadPolling() {
  const { me, patchMe } = useSession();
  const { pathname } = useLocation();
  useEffect(() => {
    if (!me) return undefined;
    let alive = true;
    const tick = () =>
      api('/notifications/unread-count')
        .then(({ count }) => alive && patchMe({ unreadCount: count }))
        .catch(() => {});
    const id = setInterval(tick, 60_000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [me?.handle, patchMe]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => window.scrollTo(0, 0), [pathname]);
}

function UnreadDot() {
  const { me } = useSession();
  if (!me?.unreadCount) return null;
  return <span className="unread">{me.unreadCount > 9 ? '9+' : me.unreadCount}</span>;
}

export function Layout({ children }) {
  useUnreadPolling();
  return (
    <div className="shell">
      <a href="#main" className="skip-link">Skip to content</a>
      <TopBar />
      <LeftRail />
      <main id="main" className="main">{children}</main>
      <RightRail />
      <BottomNav />
    </div>
  );
}

function TopBar() {
  return (
    <header className="topbar">
      <Brand size={24} />
      <NavLink to="/notifications" className="icon-btn bell" aria-label="Notifications">
        <Icon name="bell" />
        <UnreadDot />
      </NavLink>
    </header>
  );
}

function LeftRail() {
  const { me, meta } = useSession();
  const isMod = ['mod', 'admin'].includes(me.role);
  return (
    <nav className="rail rail-left" aria-label="Main">
      <Brand />
      <Link to="/submit" className="btn btn-primary btn-block">
        <Icon name="plus" size={18} /> New post
      </Link>
      <ul className="nav-list">
        <li><NavLink to="/" end><Icon name="home" /> Home</NavLink></li>
        <li><NavLink to="/canteens"><Icon name="moon" /> Night canteens</NavLink></li>
        <li>
          <NavLink to="/notifications"><Icon name="bell" /> Notifications <UnreadDot /></NavLink>
        </li>
        <li><NavLink to={`/u/${me.handle}`}><Icon name="user" /> Profile</NavLink></li>
        {isMod && <li><NavLink to="/mod"><Icon name="shield" /> Mod queue</NavLink></li>}
      </ul>
      <h2 className="rail-heading">Spaces</h2>
      <ul className="nav-list">
        {meta.spaces.map((s) => (
          <li key={s.slug}>
            <NavLink to={`/s/${s.slug}`}>
              <span className="space-icon" aria-hidden="true">{s.icon}</span> {s.name}
            </NavLink>
          </li>
        ))}
      </ul>
      <Link to={`/u/${me.handle}`} className="rail-me">
        <Avatar seed={me.avatarSeed} size={32} />
        <span>
          <strong>{me.handle}</strong>
          <span className="muted">{me.karma} karma</span>
        </span>
      </Link>
    </nav>
  );
}

function RightRail() {
  return (
    <aside className="rail rail-right" aria-label="Campus right now">
      <CanteenPanel />
      <TopThisWeek />
      <p className="rail-foot">
        <Link to="/rules">Community rules</Link>
        <Link to="/modlog">Public mod log</Link>
      </p>
    </aside>
  );
}

function BottomNav() {
  const { me } = useSession();
  return (
    <nav className="bottomnav" aria-label="Main">
      <NavLink to="/" end><Icon name="home" /><span>Home</span></NavLink>
      <NavLink to="/spaces"><Icon name="spaces" /><span>Spaces</span></NavLink>
      <NavLink to="/submit" className="bottomnav-create" aria-label="New post"><Icon name="plus" size={26} /></NavLink>
      <NavLink to="/canteens"><Icon name="moon" /><span>Canteens</span></NavLink>
      <NavLink to={`/u/${me.handle}`}><Icon name="user" /><span>You</span></NavLink>
    </nav>
  );
}

export function useCanteens() {
  const [canteens, setCanteens] = useState(null);
  useEffect(() => {
    api('/canteens').then((r) => setCanteens(r.canteens)).catch(() => setCanteens([]));
  }, []);
  return [canteens, setCanteens];
}

export const STATUS_TEXT = { open: 'Open', closed: 'Closed', unknown: 'No recent update' };

function CanteenPanel() {
  const [canteens] = useCanteens();
  return (
    <section className="panel">
      <h2 className="panel-title">
        <Link to="/canteens">Night canteens</Link>
      </h2>
      {!canteens ? (
        <p className="muted">Loading…</p>
      ) : (
        <ul className="canteen-mini">
          {canteens.map((c) => (
            <li key={c.slug}>
              <span className={`dot dot-${c.status}`} aria-hidden="true" />
              <span className="grow">{c.name}</span>
              <span className={`status-word s-${c.status}`}>{c.status === 'unknown' ? '—' : STATUS_TEXT[c.status]}</span>
            </li>
          ))}
        </ul>
      )}
      <Link to="/canteens" className="panel-link">Update a status</Link>
    </section>
  );
}

/** Compact strip for the mobile home feed, where the right rail isn't shown. */
export function CanteenStrip() {
  const [canteens] = useCanteens();
  if (!canteens) return null;
  const open = canteens.filter((c) => c.status === 'open');
  const latest = canteens.filter((c) => c.lastReportAt).sort((a, b) => new Date(b.lastReportAt) - new Date(a.lastReportAt))[0];
  return (
    <Link to="/canteens" className="canteen-strip">
      <Icon name="moon" size={18} />
      <span className="grow">
        {open.length ? `${open.length} ${open.length === 1 ? 'canteen' : 'canteens'} open` : 'No canteen confirmed open'}
        {open.length > 0 && <span className="muted"> {open.slice(0, 2).map((c) => c.area).join(', ')}</span>}
      </span>
      {latest && <span className="muted">updated {timeAgo(latest.lastReportAt)}</span>}
    </Link>
  );
}

function TopThisWeek() {
  const [posts, setPosts] = useState(null);
  useEffect(() => {
    api('/posts?sort=top&t=week&limit=5').then((r) => setPosts(r.posts)).catch(() => setPosts([]));
  }, []);
  if (!posts?.length) return null;
  return (
    <section className="panel">
      <h2 className="panel-title">Top this week</h2>
      <ol className="top-list">
        {posts.map((p) => (
          <li key={p.id}>
            <Link to={`/p/${p.id}`}>{p.title}</Link>
            <span className="muted">{p.score} votes, {p.commentCount} comments</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
