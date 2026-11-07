import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useSession, useAskToLogin } from '../session.jsx';
import { Avatar } from '../components/Avatar.jsx';
import { useToast } from '../components/Toast.jsx';

const SCALE = ['Strongly disagree', 'Disagree', 'Neutral', 'Agree', 'Strongly agree'];
const monthName = (cycleId) => new Date(`${cycleId}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'long' });
const revealText = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });

function daysLeft(d) {
  const ms = new Date(d) - Date.now();
  if (ms <= 0) return 'any moment now';
  const days = Math.floor(ms / 864e5);
  if (days >= 1) return `in ${days} ${days === 1 ? 'day' : 'days'}`;
  const hours = Math.max(1, Math.floor(ms / 36e5));
  return `in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
}

export default function Pact() {
  const { me } = useSession();
  const askToLogin = useAskToLogin();
  const [data, setData] = useState(null);
  const [editing, setEditing] = useState(false);
  const load = () => api('/pact').then(setData).catch(() => setData({ error: true }));
  useEffect(() => {
    load();
  }, []);

  if (!data) return <p className="empty" role="status">Loading…</p>;
  if (data.error) return <div className="empty"><p>Couldn’t load the Pact. Try again in a bit.</p></div>;

  const month = monthName(data.cycle.id);
  return (
    <div className="page pact">
      <header className="pact-hero">
        <span className="pact-mark" aria-hidden="true">🧩</span>
        <div className="grow">
          <h1>Thapar Pact</h1>
          <p className="muted">
            Not a dating thing — just the people on campus who think like you. Answer 20 questions any time in {month}, and
            on <strong>{revealText(data.cycle.revealAt)}</strong> you get your three closest matches, with a score for each.
          </p>
          <p className="muted pact-privacy">
            Admins can read submitted answers to run the matching. Your Instagram stays hidden until both of you press Connect.
          </p>
        </div>
        <span className="pact-countdown">Results {daysLeft(data.cycle.revealAt)}</span>
      </header>

      {data.results && data.results.matches.length > 0 && <Results results={data.results} />}

      {data.joined && !editing ? (
        <section className="card pact-joined">
          <h2>You’re in for {month} ✓</h2>
          <p className="muted">
            Your matches arrive on {revealText(data.cycle.revealAt)}. You’ll get a notification. You can change your answers until then.
          </p>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => setEditing(true)}>Edit my answers</button>
            <LeaveButton onLeft={load} />
          </div>
        </section>
      ) : me ? (
        <PactForm
          data={data}
          onDone={() => {
            setEditing(false);
            load();
          }}
        />
      ) : (
        <section className="card pact-join-guest">
          <h2>Join this month’s Pact</h2>
          <p className="muted">
            Log in with your Thapar ID to answer the 20 questions. You’ll get your closest matches on {revealText(data.cycle.revealAt)}.
          </p>
          <button type="button" className="btn btn-primary btn-lg" onClick={askToLogin}>Log in to join</button>
        </section>
      )}

      <details className="card pact-how">
        <summary>How matching works</summary>
        <ul>
          <li>Each answer is compared with every other person’s. Closer answers score higher.</li>
          <li>Categories count differently: values 30%, lifestyle 25%, personality 20%, relationship style 15%, interests 10%.</li>
          <li>You get up to three people whose answers are closest to yours. They see you too: your handle, your year and the score. Nothing else.</li>
          <li>Your Instagram stays hidden unless you <strong>both</strong> press Connect.</li>
          <li>Only verified Thapar students aged 18 or over can join. Your date of birth is checked once and never saved.</li>
          <li>A new round opens every month. Join again each month to be matched again.</li>
        </ul>
      </details>
    </div>
  );
}

function LeaveButton({ onLeft }) {
  const toast = useToast();
  return (
    <button
      type="button"
      className="btn btn-quiet"
      onClick={async () => {
        if (!window.confirm('Leave this month’s round? Your answers will be removed.')) return;
        try {
          await api('/pact', { method: 'DELETE' });
          toast('You’ve left this round');
          onLeft();
        } catch (err) {
          toast(err.message, 'error');
        }
      }}
    >
      Leave this round
    </button>
  );
}

function PactForm({ data, onDone }) {
  const { me } = useSession();
  const toast = useToast();
  const prev = data.answers;
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState(prev?.gender || '');
  const [lookingFor, setLookingFor] = useState(prev?.lookingFor || '');
  const [year, setYear] = useState(prev?.year || me.year || '');
  const [yearPref, setYearPref] = useState(prev?.yearPref || 'any');
  const [instagram, setInstagram] = useState(prev?.instagram || '');
  const [answers, setAnswers] = useState(prev?.answers || Array(data.questions.length).fill(0));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const answered = answers.filter(Boolean).length;
  const ready = dob && gender && lookingFor && year && instagram.trim() && answered === data.questions.length;

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/pact', { method: 'POST', body: { dob, gender, lookingFor, year, yearPref, instagram, answers } });
      toast(`You’re in for ${monthName(data.cycle.id)} ✓`);
      onDone();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="card pact-form" onSubmit={submit}>
      <h2>{data.joined ? 'Edit your answers' : `Join the ${monthName(data.cycle.id)} round`}</h2>
      {prev && !data.joined && <p className="hint">We’ve filled in your answers from last time. Change anything that’s different now.</p>}

      <fieldset className="pact-basics">
        <legend>About you</legend>
        <label className="field">
          <span>Date of birth (checked once, never saved)</span>
          <input type="date" value={dob} onChange={(e) => setDob(e.target.value)} required max={new Date().toISOString().slice(0, 10)} />
        </label>
        <div className="split">
          <label className="field">
            <span>I am</span>
            <select value={gender} onChange={(e) => setGender(e.target.value)} required>
              <option value="">Choose</option>
              <option value="man">A man</option>
              <option value="woman">A woman</option>
            </select>
          </label>
          <label className="field">
            <span>Match me with</span>
            <select value={lookingFor} onChange={(e) => setLookingFor(e.target.value)} required>
              <option value="">Choose</option>
              <option value="men">Men</option>
              <option value="women">Women</option>
            </select>
          </label>
        </div>
        <p className="hint">This just sets who you’re matched with — it’s about finding people on the same wavelength, not a date.</p>
        <label className="field">
          <span>My year</span>
          <select value={year} onChange={(e) => setYear(e.target.value)} required>
            <option value="">Choose</option>
            {data.years.map((y) => <option key={y}>{y}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Instagram username</span>
          <div className="input-prefix">
            <span aria-hidden="true">@</span>
            <input value={instagram} onChange={(e) => setInstagram(e.target.value.replace(/^@/, ''))} maxLength={30} required autoCapitalize="none" autoCorrect="off" />
          </div>
        </label>
        <p className="hint">Hidden from everyone. A match sees it only after you both press Connect. Your matches see your handle and year.</p>
      </fieldset>

      {data.categories.map((c) => (
        <fieldset key={c.id} className="pact-cat">
          <legend>{c.name} <span className="muted">· {c.weight}% of the score</span></legend>
          {data.questions.map((q, i) =>
            q.cat !== c.id ? null : (
              <div key={i} className="pact-q" role="radiogroup" aria-label={q.text}>
                <p><span className="muted">{i + 1}.</span> {q.text}</p>
                <div className="pact-scale">
                  {SCALE.map((label, v) => (
                    <label key={v} className={answers[i] === v + 1 ? 'is-on' : ''} title={label}>
                      <input
                        type="radio"
                        name={`q${i}`}
                        checked={answers[i] === v + 1}
                        onChange={() => setAnswers((a) => a.map((x, j) => (j === i ? v + 1 : x)))}
                      />
                      <span className="sr-only">{label}</span>
                    </label>
                  ))}
                </div>
                <div className="pact-scale-ends muted"><span>Disagree</span><span>Agree</span></div>
              </div>
            ),
          )}
        </fieldset>
      ))}

      <div className="pact-submit">
        <div className="pact-progress" aria-label="Questions answered">
          <span style={{ width: `${(answered / data.questions.length) * 100}%` }} />
        </div>
        <span className="muted">{answered} of {data.questions.length} answered</span>
        {error && <p className="form-error" role="alert">{error}</p>}
        <button className="btn btn-primary btn-lg btn-block" disabled={!ready || busy}>
          {busy ? 'Saving…' : data.joined ? 'Save my answers' : 'Join the Pact'}
        </button>
      </div>
    </form>
  );
}

function Results({ results }) {
  const [matches, setMatches] = useState(results.matches);
  return (
    <section className="pact-results" aria-label="Your matches">
      <h2>Your {monthName(results.cycle)} matches</h2>
      <div className="pact-cards">
        {matches.map((m) => (
          <MatchCard key={m.id} match={m} onChange={(next) => setMatches((list) => list.map((x) => (x.id === next.id ? next : x)))} />
        ))}
      </div>
    </section>
  );
}

const CAT_LABELS = { values: 'Values', lifestyle: 'Lifestyle', personality: 'Personality', relationship: 'Relationship', interests: 'Interests' };

function MatchCard({ match, onChange }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  async function connect() {
    setBusy(true);
    try {
      const r = await api(`/pact/matches/${match.id}/connect`, { method: 'POST' });
      onChange(r.match);
      toast(r.match.instagram ? 'It’s mutual — you can see each other’s Instagram now.' : 'Sent. If they connect too, you’ll both see each other’s Instagram.');
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  }
  return (
    <article className="card pact-card">
      <header>
        <Avatar seed={match.avatarSeed} size={44} />
        <div className="grow">
          <strong>{match.handle}</strong>
          <span className="muted">{match.year}</span>
        </div>
        <span className="pact-score">{match.score}%</span>
      </header>
      <ul className="pact-bars">
        {Object.entries(CAT_LABELS).map(([k, label]) => (
          <li key={k}>
            <span>{label}</span>
            <span className="pact-bar"><span style={{ width: `${match.cats?.[k] ?? 0}%` }} /></span>
            <span className="muted">{match.cats?.[k] ?? 0}%</span>
          </li>
        ))}
      </ul>
      {match.instagram ? (
        <a className="btn btn-primary btn-block" href={`https://instagram.com/${encodeURIComponent(match.instagram)}`} target="_blank" rel="noopener noreferrer">
          @{match.instagram} on Instagram
        </a>
      ) : match.iConnected ? (
        <p className="pact-wait muted">You pressed Connect. Waiting for them.</p>
      ) : (
        <>
          {match.theyConnected && <p className="pact-wait">They pressed Connect 👀</p>}
          <button type="button" className="btn btn-primary btn-block" disabled={busy} onClick={connect}>
            {match.theyConnected ? 'Connect back' : 'Connect'}
          </button>
        </>
      )}
    </article>
  );
}
