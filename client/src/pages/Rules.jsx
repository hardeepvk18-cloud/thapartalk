import { Link } from 'react-router-dom';
import { useSession } from '../session.jsx';

export default function Rules() {
  const { meta } = useSession();
  return (
    <div className="page">
      <h1>Community rules</h1>
      <p className="muted lede">
        Short on purpose. If a post doesn’t break one of these, it stays up — no matter who it annoys.
      </p>
      <div className="notice notice-warn reveal-note">
        <strong>Anonymous isn’t untouchable.</strong> Ghost posts hide your name from everyone, mods included. For serious
        violations (threats, harassment, personal info about someone, illegal content) an admin can reveal the author. Every
        reveal needs a rule and a written reason, and it shows up in the public mod log.
      </div>
      <ol className="rules">
        {meta.rules.map((r) => (
          <li key={r.n}>
            <h2>{r.title}</h2>
            <p>{r.text}</p>
          </li>
        ))}
      </ol>
      <h2 className="section-title">How moderation works</h2>
      <ul className="plain-list">
        <li>Moderators are students. Faculty and administration don’t have accounts with mod powers.</li>
        <li>Anything reported by {meta.flagThreshold} different students is hidden until a mod reviews it.</li>
        <li>Every removal names the rule it broke and appears in the <Link to="/modlog">public mod log</Link>.</li>
        <li>Mods see handles, never emails. For ghost posts they don’t see the handle either.</li>
        <li>
          Your account is tied to a hashed college email so bans work. Revealing a ghost author is an admin decision for
          serious violations only, always logged, and never done just because a post is unpopular.
        </li>
      </ul>
    </div>
  );
}
