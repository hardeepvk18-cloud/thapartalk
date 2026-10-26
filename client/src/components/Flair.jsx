import { Link } from 'react-router-dom';
import { useSession } from '../session.jsx';
import { spaceOf, stop } from '../util.js';

/** Reddit-style post flair: a coloured tag that filters the feed when clicked. */
export function Flair({ slug, asLink = true }) {
  const { meta } = useSession();
  const space = spaceOf(meta, slug);
  const style = { '--h': space.hue ?? 220 };
  if (!asLink) return <span className="flair" style={style}>{space.name}</span>;
  return (
    <Link to={`/s/${space.slug}`} className="flair" style={style} onClick={stop}>
      {space.name}
    </Link>
  );
}
