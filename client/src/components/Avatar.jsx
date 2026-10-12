import { Link } from 'react-router-dom';
import { stop } from '../util.js';

const ANIMALS = ['🦉', '🐼', '🦊', '🐸', '🐧', '🐨', '🦁', '🐯', '🐙', '🦄', '🐢', '🐝', '🐳', '🦖', '🐺', '🐹', '🦜', '🦦'];

function hash(s) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  return h;
}

export function Avatar({ seed, size = 28, ghost = false }) {
  const style = { width: size, height: size, fontSize: Math.round(size * 0.56) };
  if (ghost || !seed) {
    return (
      <span className="avatar avatar-ghost" style={style} aria-hidden="true">
        👻
      </span>
    );
  }
  const h = hash(seed);
  const hue = h % 360;
  return (
    <span className="avatar" style={{ ...style, background: `hsl(${hue} 55% 58%)` }} aria-hidden="true">
      {ANIMALS[h % ANIMALS.length]}
    </span>
  );
}

/** Handle + avatar, or "Anonymous" for ghost content. */
export function AuthorTag({ author, ghost, size = 22 }) {
  if (ghost || !author) {
    return (
      <span className="author author-ghost">
        <Avatar ghost size={size} />
        Anonymous
      </span>
    );
  }
  return (
    <Link to={`/u/${author.handle}`} className="author" onClick={stop}>
      <Avatar seed={author.avatarSeed} size={size} />
      {author.handle}
      {author.badges?.includes('Mod') && <span className="badge badge-mod">mod</span>}
      {author.badges?.includes('OG') && <span className="badge badge-og">OG</span>}
    </Link>
  );
}
