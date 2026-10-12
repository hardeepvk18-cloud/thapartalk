import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { Avatar } from '../components/Avatar.jsx';
import { PostCard } from '../components/PostCard.jsx';
import { useToast } from '../components/Toast.jsx';

export default function Profile() {
  const { handle } = useParams();
  const { me } = useSession();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const isMe = me.handle.toLowerCase() === handle.toLowerCase();

  useEffect(() => {
    setData(null);
    setError(null);
    api(`/users/${encodeURIComponent(handle)}`).then(setData).catch((e) => setError(e.message));
  }, [handle, me.handle]);

  if (error) return <div className="empty"><h1>{error}</h1></div>;
  if (!data) return <div className="empty" role="status">Loading…</div>;
  const { user, posts } = data;

  return (
    <div className="page">
      <header className="profile-head">
        <Avatar seed={user.avatarSeed} size={72} />
        <div>
          <h1>{user.handle}</h1>
          <p className="profile-stats">
            <span><strong>{user.karma}</strong> karma</span>
            <span>Joined {new Date(user.joinedAt).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</span>
          </p>
          <p className="badges">
            {user.badges.map((b) => (
              <span key={b} className={`badge badge-${b.toLowerCase()}`}>{b}</span>
            ))}
          </p>
        </div>
      </header>

      {isMe && <Settings />}

      <h2 className="section-title">Posts</h2>
      {isMe && <p className="muted">Your ghost posts never appear here — not even to you on this page.</p>}
      {posts.length === 0 ? (
        <p className="muted">No posts yet.</p>
      ) : (
        <div className="post-list">{posts.map((p) => <PostCard key={p.id} post={p} />)}</div>
      )}
    </div>
  );
}

function Settings() {
  const { me, meta, setMe, logout } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const [hostel, setHostel] = useState(me.hostel);
  const [year, setYear] = useState(me.year);
  const [handle, setHandle] = useState(me.handle);
  const [busy, setBusy] = useState(false);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { hostel, year };
      if (handle !== me.handle) body.handle = handle;
      const { user } = await api('/users/me', { method: 'PATCH', body });
      setMe({ ...me, ...user });
      toast('Saved');
      if (user.handle !== me.handle) navigate(`/u/${user.handle}`, { replace: true });
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="settings">
      <summary>Your settings</summary>
      <form onSubmit={save} className="stack">
        <label className="field">
          <span>Handle {me.canChangeHandle ? '(you can change it once every 30 days)' : '(changed recently — locked for now)'}</span>
          <input value={handle} onChange={(e) => setHandle(e.target.value)} disabled={!me.canChangeHandle} maxLength={30} />
        </label>
        <div className="split">
          <label className="field">
            <span>Hostel (private)</span>
            <select value={hostel} onChange={(e) => setHostel(e.target.value)}>
              <option value="">Not set</option>
              {meta.hostels.map((h) => <option key={h}>{h}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Year (private)</span>
            <select value={year} onChange={(e) => setYear(e.target.value)}>
              <option value="">Not set</option>
              {meta.years.map((y) => <option key={y}>{y}</option>)}
            </select>
          </label>
        </div>
        <div className="row-between">
          <button type="button" className="btn btn-quiet" onClick={logout}>Log out</button>
          <button className="btn btn-primary" disabled={busy}>Save settings</button>
        </div>
        <p className="rail-foot">
          <Link to="/rules">Community rules</Link>
          <Link to="/modlog">Public mod log</Link>
        </p>
      </form>
    </details>
  );
}
