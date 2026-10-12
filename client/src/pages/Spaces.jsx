import { Link } from 'react-router-dom';
import { useSession } from '../session.jsx';

export default function Spaces() {
  const { meta } = useSession();
  return (
    <div className="page">
      <h1>Spaces</h1>
      <ul className="space-list">
        {meta.spaces.map((s) => (
          <li key={s.slug}>
            <Link to={`/s/${s.slug}`}>
              <span className="space-head-icon" aria-hidden="true">{s.icon}</span>
              <span>
                <strong>{s.name}</strong>
                <span className="muted">{s.description}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="rail-foot">
        <Link to="/rules">Community rules</Link>
        <Link to="/modlog">Public mod log</Link>
      </p>
    </div>
  );
}
