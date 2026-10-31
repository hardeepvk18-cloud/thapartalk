import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { timeAgo } from '../util.js';
import { Avatar } from './Avatar.jsx';
import { Icon } from './Icon.jsx';
import { InviteCard, LeaderboardPanel, StreakChip } from './Campus.jsx';
import { ThemeToggle } from './Theme.jsx';
import { VoicePanel } from './Voice.jsx';
import { InstallPrompt, InstallLink, InstallIcon } from './Install.jsx';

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
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); }, [pathname]);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && setMenuOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="app">
      <a href="#main" className="skip-link">Skip to content</a>
      <TopBar onMenu={() => setMenuOpen(true)} />
      <div className="shell">
        <LeftRail />
        <main id="main" className="main"><div className="page-swap" key={pathname}>{children}</div></main>
        <RightRail />
      </div>
      <div className={`drawer${menuOpen ? ' open' : ''}`} aria-hidden={!menuOpen}>
        <div className="drawer-backdrop" onClick={() => setMenuOpen(false)} />
        <div className="drawer-panel" role="dialog" aria-modal="true" aria-label="Menu">
          <div className="drawer-head">
            <Brand size={24} />
            <button type="button" className="icon-btn" onClick={() => setMenuOpen(false)} aria-label="Close menu">
              <Icon name="close" />
            </button>
          </div>
          <LeftRail />
        </div>
      </div>
      <BottomNav />
      <InstallPrompt />
    </div>
  );
}

function TopBar({ onMenu }) {
  const { me } = useSession();
  return (
    <header className="topbar">
      <button type="button" className="icon-btn hamburger mobile-only" onClick={onMenu} aria-label="Open menu">
        <Icon name="menu" />
      </button>
      <Brand size={26} />
      <SearchBox />
      <div className="topbar-actions">
        <InstallIcon />
        <span className="desktop-only"><StreakChip /></span>
        <NavLink to="/search" className="icon-btn mobile-only" aria-label="Search">
          <Icon name="search" />
        </NavLink>
        <ThemeToggle />
        <NavLink to="/petitions" className="voice-btn desktop-only">
          <Icon name="megaphone" size={18} /> ThaparVoice
        </NavLink>
        <Link to="/submit" className="btn btn-ghost desktop-only">
          <Icon name="plus" size={20} /> Create
        </Link>
        <NavLink to="/notifications" className="icon-btn bell" aria-label="Notifications">
          <Icon name="bell" />
          <UnreadDot />
        </NavLink>
        <Link to={`/u/${me.handle}`} className="topbar-me desktop-only" aria-label="Your profile" title={`${me.handle} · ${me.karma} karma`}>
          <Avatar seed={me.avatarSeed} size={32} />
        </Link>
      </div>
    </header>
  );
}

function SearchBox() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { pathname } = useLocation();
  const [q, setQ] = useState(pathname === '/search' ? params.get('q') || '' : '');
  useEffect(() => {
    if (pathname !== '/search') setQ('');
  }, [pathname]);
  return (
    <form
      className="searchbox desktop-only"
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (q.trim().length >= 2) navigate(`/search?q=${encodeURIComponent(q.trim())}`);
      }}
    >
      <Icon name="search" size={18} />
      <label className="sr-only" htmlFor="top-search">Search posts</label>
      <input id="top-search" type="search" placeholder="Search CampusTalk" value={q} onChange={(e) => setQ(e.target.value)} />
    </form>
  );
}

function LeftRail() {
  const { me, meta } = useSession();
  const isMod = ['mod', 'admin'].includes(me.role);
  return (
    <nav className="rail rail-left" aria-label="Main">
      <ul className="nav-list">
        <li><NavLink to="/" end><Icon name="home" /> Home</NavLink></li>
        <li>
          <NavLink to="/petitions" className="nav-voice">
            <Icon name="megaphone" /> ThaparVoice <span className="nav-voice-tag">Petitions</span>
          </NavLink>
        </li>
        <li>
          <NavLink to="/snaps" className="nav-snap">
            <Icon name="camera" /> Campus Snaps <span className="nav-snap-tag"><span className="snap-live-dot" aria-hidden="true" /> Live</span>
          </NavLink>
        </li>
        <li><NavLink to="/pact" className="nav-pact"><span className="nav-emoji" aria-hidden="true">🧩</span> Thapar Pact</NavLink></li>
        <li><NavLink to="/wiki"><Icon name="book" /> Wiki &amp; FAQ</NavLink></li>
        <li><NavLink to="/notifications"><Icon name="bell" /> Notifications <UnreadDot /></NavLink></li>
        {isMod && <li><NavLink to="/mod"><Icon name="shield" /> Mod queue</NavLink></li>}
        {me.role === 'admin' && <li><NavLink to="/admin"><Icon name="plus" /> Post &amp; schedule</NavLink></li>}
        <li><InstallLink /></li>
      </ul>
      <details className="rail-section" open>
        <summary className="rail-heading">Flairs <Icon name="chevron" size={16} /></summary>
        <ul className="nav-list">
          {meta.spaces.map((s) => (
            <li key={s.slug}>
              <NavLink to={`/s/${s.slug}`}>
                <span className="space-icon" aria-hidden="true">{s.icon}</span> {s.name}
              </NavLink>
            </li>
          ))}
        </ul>
      </details>
      <p className="rail-foot">
        <Link to="/rules">Rules</Link>
        <Link to="/modlog">Mod log</Link>
        <Link to="/privacy">Privacy</Link>
        <Link to="/terms">Terms</Link>
        <Link to="/grievance">Report a problem</Link>
      </p>
    </nav>
  );
}

function RightRail() {
  return (
    <aside className="rail rail-right" aria-label="About this community">
      <VoicePanel />
      <AboutPanel />
      <InviteCard />
      <RulesPanel />
    </aside>
  );
}

/** Like a subreddit's sidebar: what this is, members, online, and a post button. */
function AboutPanel() {
  const { meta } = useSession();
  const [stats, setStats] = useState(null);
  useEffect(() => {
    api('/meta/stats').then(setStats).catch(() => {});
  }, []);
  return (
    <section className="panel card about-panel">
      <h2 className="panel-title">About {meta.appName}</h2>
      <p className="muted">The student-run discussion board for Thapar. Verified students only, anonymous to everyone.</p>
      {stats && (
        <div className="about-stats">
          <div><strong>{stats.members}</strong><span>Members</span></div>
          <div><strong><span className="dot dot-open" aria-hidden="true" /> {stats.online}</strong><span>Online</span></div>
        </div>
      )}
      <Link to="/submit" className="btn btn-primary btn-block">Create post</Link>
      <Link to="/wiki" className="panel-link">Read the wiki &amp; FAQ</Link>
    </section>
  );
}

function RulesPanel() {
  const { meta } = useSession();
  return (
    <section className="panel card">
      <h2 className="panel-title">Rules</h2>
      <ol className="rules-panel">
        {meta.rules.map((r) => (
          <li key={r.n}>
            <details>
              <summary>{r.title}</summary>
              <p className="muted">{r.text}</p>
            </details>
          </li>
        ))}
      </ol>
      <Link to="/modlog" className="panel-link">Public mod log</Link>
    </section>
  );
}

function BottomNav() {
  const { me } = useSession();
  return (
    <nav className="bottomnav" aria-label="Main">
      <NavLink to="/" end><Icon name="home" /><span>Home</span></NavLink>
      <NavLink to="/snaps" className="bottomnav-snap"><Icon name="camera" /><span>Snaps</span></NavLink>
      <NavLink to="/submit" className="bottomnav-create" aria-label="Create a post"><Icon name="plus" size={26} /></NavLink>
      <NavLink to="/pact" className="bottomnav-pact"><span className="nav-emoji" aria-hidden="true">🧩</span><span>Pact</span></NavLink>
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
    <section className="panel card">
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
    <section className="panel card">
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
