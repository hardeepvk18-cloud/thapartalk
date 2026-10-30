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
    <div className="auth">
      <aside className="auth-brand">
        <div className="auth-brand-inner">
          <p className="auth-logo">
            <svg width="34" height="34" viewBox="0 0 32 32" aria-hidden="true">
              <path d="M20 4a12 12 0 1 0 8 19A13 13 0 0 1 20 4z" fill="currentColor" />
            </svg>
            {meta.appName}
          </p>
          <h1 className="auth-headline">Say it to campus.</h1>
          <p className="auth-tagline">
            The anonymous, student-run space for Thapar. Post as a handle — or as nobody at all.
          </p>
          <ul className="auth-features">
            <li><span aria-hidden="true">🗣️</span> Anonymous discussions — placements, hostel life, confessions</li>
            <li><span aria-hidden="true">🧩</span> Thapar Pact — meet the people who think like you</li>
            <li><span aria-hidden="true">📣</span> ThaparVoice — petitions that reach the administration</li>
            <li><span aria-hidden="true">📸</span> Campus Snaps — story-style photos, gone in a day</li>
          </ul>
        </div>
      </aside>

      <main className="auth-form">
        <div className="auth-form-inner">
          {location.pathname.startsWith('/petitions/') && (
            <p className="notice">Verify with your college email to sign this petition. Nobody will see that you signed.</p>
          )}

          <h2 className="auth-title">{step === 'email' ? 'Log in or sign up' : 'Check your email'}</h2>
          <p className="auth-sub">
            {step === 'email'
              ? 'Use your college email — we send a 6-digit code, no password.'
              : `Enter the 6-digit code we sent to ${email}.`}
          </p>

          {stats?.ogLeft > 0 && step === 'email' && (
            <p className="og-countdown">
              <span className="badge badge-og">OG</span>
              <span><strong>{stats.ogLeft}</strong> of {stats.ogLimit} founding-member badges left.</span>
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
              <button className="btn btn-primary btn-lg btn-block" disabled={busy || !email}>
                {busy ? 'Sending…' : 'Continue'}
              </button>
            </form>
          ) : (
            <form className="login-form" onSubmit={verify}>
              <label className="field">
                <span>6-digit code</span>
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
              <button className="btn btn-primary btn-lg btn-block" disabled={busy || code.length !== 6}>
                {busy ? 'Checking…' : 'Log in'}
              </button>
              <p className="login-alt">
                <button type="button" className="link-btn" onClick={() => { setStep('email'); setCode(''); setError(null); }}>
                  Use a different email
                </button>
                <button type="button" className="link-btn" onClick={requestCode} disabled={busy}>
                  Resend code
                </button>
              </p>
            </form>
          )}

          <p className="auth-trust">
            Anonymous to everyone — even moderators. Your email just proves you’re a student; it’s hashed and shown to no one.
          </p>

          <LegalLinks />
        </div>
      </main>
    </div>
  );
}
