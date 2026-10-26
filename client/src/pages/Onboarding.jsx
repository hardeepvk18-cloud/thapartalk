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
          <legend>Optional and private — used only inside anonymous totals, never shown on your profile</legend>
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

        <section className="accountability" aria-labelledby="anon-title">
          <h2 id="anon-title">How anonymous is this?</h2>
          <ul>
            <li><strong>Your name and email are never shown</strong> — not to other students, not to moderators. We don’t even ask for your name.</li>
            <li><strong>Your account is still tied to your verified college email.</strong> One email, one account, so a ban can’t be dodged with a new profile.</li>
            <li><strong>Anonymous posts count too.</strong> Moderators can remove them and ban the account behind them without ever learning who it is.</li>
            <li><strong>Serious matters follow the law.</strong> For threats, harassment or other illegal content, account records can be shared with authorities when legally required.</li>
          </ul>
        </section>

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
          I understand: anonymous to people, accountable for what I post. I’ll follow these rules and the{' '}
          <a href="/terms" target="_blank" rel="noopener">terms</a>, and I’ve read the <a href="/privacy" target="_blank" rel="noopener">privacy page</a>.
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
