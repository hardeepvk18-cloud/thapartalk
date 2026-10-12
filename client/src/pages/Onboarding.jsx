import { useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { Avatar } from '../components/Avatar.jsx';

export default function Onboarding() {
  const { me, meta, setMe, logout } = useSession();
  const [handle, setHandle] = useState(me.handle);
  const [avatarSeed, setAvatarSeed] = useState(me.avatarSeed);
  const [hostel, setHostel] = useState('');
  const [year, setYear] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function shuffle() {
    const s = await api('/users/handle-suggestion');
    setHandle(s.handle);
    setAvatarSeed(s.avatarSeed);
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { user } = await api('/users/me', { method: 'PATCH', body: { handle, avatarSeed, hostel, year, acceptRules: true } });
      setMe({ ...user, unreadCount: 0 });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="onboard">
      <form className="onboard-card" onSubmit={submit}>
        <h1>Pick how you show up</h1>
        <p className="muted">
          This handle is all anyone sees. It’s not linked to your name or email anywhere on {meta.appName}.
        </p>

        <div className="identity">
          <Avatar seed={avatarSeed} size={64} />
          <label className="field grow">
            <span>Handle</span>
            <input value={handle} onChange={(e) => setHandle(e.target.value)} maxLength={30} required />
          </label>
          <button type="button" className="btn btn-quiet" onClick={shuffle}>Shuffle</button>
        </div>

        <fieldset className="split">
          <legend>Optional — only used to show you local stuff, never on your profile</legend>
          <label className="field">
            <span>Hostel</span>
            <select value={hostel} onChange={(e) => setHostel(e.target.value)}>
              <option value="">Skip</option>
              {meta.hostels.map((h) => <option key={h}>{h}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Year</span>
            <select value={year} onChange={(e) => setYear(e.target.value)}>
              <option value="">Skip</option>
              {meta.years.map((y) => <option key={y}>{y}</option>)}
            </select>
          </label>
        </fieldset>

        <h2>The rules</h2>
        <ol className="rules-compact">
          {meta.rules.map((r) => (
            <li key={r.n}>
              <strong>{r.title}.</strong> {r.text}
            </li>
          ))}
        </ol>
        <label className="check">
          <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          I’ll follow these rules
        </label>

        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-primary btn-lg btn-block" disabled={!agreed || busy}>
          {busy ? 'Setting up…' : `Join ${meta.appName}`}
        </button>
        <button type="button" className="link-btn center" onClick={logout}>Log out</button>
      </form>
    </div>
  );
}
