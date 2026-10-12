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
          Your account is tied to a hashed college email so bans work. That link can be disclosed only if the law
          requires it — anonymous here means anonymous to other people, not untraceable.
        </li>
      </ul>
    </div>
  );
}
