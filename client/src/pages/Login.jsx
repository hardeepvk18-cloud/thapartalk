import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { signupRef } from '../ref.js';
import { LegalLinks } from './Legal.jsx';

// Shown behind the form, blurred: what students get once they're in.
const TEASERS = [
  { space: '🏠 Hostel Life', title: 'In-time finally extended — baaki hostels ka kya scene hai?', score: 31 },
  { space: '💼 Placements', title: 'OA experience: 2 DSA questions, 15 MCQs, 90 minutes', score: 112 },
  { space: '🏠 Hostel Life', title: 'Which hostel has the worst mess food? Settle it', score: 64 },
  { space: '🤫 Confessions', title: 'Zero 8 am classes this sem and somehow 76% attendance', score: 203 },
];

export default function Login() {
  const { meta, setMe } = useSession();
  const [step, setStep] = useState('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState(null);
  useEffect(() => {
    api('/meta/stats').then(setStats).catch(() => {});
  }, []);

  async function requestCode(e) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api('/auth/request-otp', { method: 'POST', body: { email } });
      setDevCode(res.devCode || null);
      setStep('code');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { user } = await api('/auth/verify-otp', { method: 'POST', body: { email, code, ref: signupRef() } });
      setMe(user);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <section className="login-copy">
        <p className="login-brand">
          <svg width="30" height="30" viewBox="0 0 32 32" aria-hidden="true">
            <path d="M20 4a12 12 0 1 0 8 19A13 13 0 0 1 20 4z" fill="var(--lamp)" />
          </svg>
          {meta.appName}
        </p>
        {location.pathname.startsWith('/petitions/') && (
          <p className="notice">Verify with your college email to sign this petition. You'll come straight back to it, and nobody will see that you signed.</p>
        )}
        <h1 className="login-headline">Say it to campus.</h1>
        <p className="login-lede">
          A student-run space for Thapar. Post as a handle or as nobody at all. Your college email only proves you’re a
          student — no one here, moderators included, ever sees it.
        </p>

        <div className="login-anon">
          <strong>You’re anonymous here.</strong> Other students only ever see your handle — never your real name or email.
          Post in <em>Ghost mode</em> and even moderators can’t tell it’s you. Your account is linked to a hashed college
          email only so bans work; it’s never shown to anyone. The one exception: for serious violations — threats,
          harassment, sharing someone’s private info, or illegal content — an admin can reveal a ghost author, with a
          written reason, and it’s recorded in the public mod log. Anonymous here means anonymous to other people, not a
          free pass to harm someone.
        </div>

        {stats?.ogLeft > 0 && (
          <p className="og-countdown">
            <span className="badge badge-og">OG</span>
            <span><strong>{stats.ogLeft}</strong> of {stats.ogLimit} founding-member badges left. Join now and it’s yours for good.</span>
          </p>
        )}

        {step === 'email' ? (
          <form className="login-form" onSubmit={requestCode}>
            <label className="field">
              <span>College email</span>
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder={`you@${meta.allowedDomain}`}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="btn btn-primary btn-lg" disabled={busy || !email}>
              {busy ? 'Sending…' : 'Send me a code'}
            </button>
          </form>
        ) : (
          <form className="login-form" onSubmit={verify}>
            <label className="field">
              <span>6-digit code sent to {email}</span>
              <input
                className="code-input"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                autoFocus
                required
              />
            </label>
            {devCode && (
              <p className="dev-note">
                Dev mode (no email server configured): your code is <strong>{devCode}</strong>
              </p>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="btn btn-primary btn-lg" disabled={busy || code.length !== 6}>
              {busy ? 'Checking…' : 'Log in'}
            </button>
            <p className="login-alt">
              <button type="button" className="link-btn" onClick={() => { setStep('email'); setCode(''); setError(null); }}>
                Use a different email
              </button>
              <button type="button" className="link-btn" onClick={requestCode} disabled={busy}>
                Send a new code
              </button>
            </p>
          </form>
        )}

        <ul className="login-points">
          <li><strong>Anonymous to everyone.</strong> No one sees your name or email — not even moderators. An admin can unmask a ghost author only for serious violations, with a logged reason.</li>
          <li><strong>Not lawless.</strong> Every account is tied to one college email, so rule-breakers get banned for real.</li>
          <li><strong>Moderated in public.</strong> Students moderate, and every removal names the rule it broke.</li>
          <li><strong>Made for campus life.</strong> Placements, academics, hostel life and campus events.</li>
        </ul>

        <div className="login-features">
          <h2 className="login-features-title">What’s inside</h2>
          <ul>
            <li><span aria-hidden="true">🗣️</span><div><strong>Anonymous discussions</strong>Placements, academics, hostel life, confessions, memes — post as a handle or as nobody at all.</div></li>
            <li><span aria-hidden="true">💘</span><div><strong>Thapar Pact</strong>Answer 20 questions and get matched with your most compatible people on campus. New round every month.</div></li>
            <li><span aria-hidden="true">📣</span><div><strong>ThaparVoice</strong>Sign and start petitions that actually reach the administration, with a verified signature report.</div></li>
            <li><span aria-hidden="true">📸</span><div><strong>Campus Snaps</strong>Story-style photos of what’s happening on campus right now — gone in a day.</div></li>
          </ul>
        </div>

        <LegalLinks />
      </section>

      <section className="login-peek" aria-hidden="true">
        {TEASERS.map((t) => (
          <div key={t.title} className="peek-row">
            <span className="peek-score">▲ {t.score}</span>
            <span className="peek-space">{t.space}</span>
            <span className="peek-title">{t.title}</span>
          </div>
        ))}
      </section>
    </div>
  );
}
