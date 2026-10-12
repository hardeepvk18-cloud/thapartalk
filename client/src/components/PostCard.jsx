import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSession } from '../session.jsx';
import { timeAgo, spaceOf, hostOf, stop } from '../util.js';
import { AuthorTag } from './Avatar.jsx';
import { Icon } from './Icon.jsx';
import { VoteControl } from './VoteControl.jsx';
import { ContentMenu } from './ContentMenu.jsx';
import { Poll } from './Poll.jsx';
import { RichText } from './RichText.jsx';
import { useToast } from './Toast.jsx';
import { sharePost } from './shareCard.js';

export function PostCard({ post: initial, full = false }) {
  const { meta } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const [post, setPost] = useState(initial);
  const [sharing, setSharing] = useState(false);
  useEffect(() => setPost(initial), [initial]);

  const space = spaceOf(meta, post.space);
  const rule = post.removedRule && meta.rules.find((r) => r.n === post.removedRule);
  const href = `/p/${post.id}`;

  function openFromRow(e) {
    if (full || e.target.closest('a, button, input, label, select, textarea')) return;
    if (window.getSelection()?.toString()) return; // don't navigate when selecting text
    navigate(href);
  }

  async function share() {
    setSharing(true);
    try {
      const result = await sharePost(post, space, meta.appName);
      if (result === 'downloaded') toast('Image saved and link copied — paste it in your group');
    } catch {
      toast('Could not create the share image', 'error');
    } finally {
      setSharing(false);
    }
  }

  return (
    <article className={`post ${full ? 'post-full' : 'post-row'} ${post.isGhost ? 'post-ghost' : ''}`} onClick={openFromRow}>
      <header className="post-meta">
        <Link to={`/s/${post.space}`} className="post-space" onClick={stop}>
          <span aria-hidden="true">{space.icon}</span> {space.name}
        </Link>
        <AuthorTag author={post.author} ghost={post.isGhost || !post.author} size={20} />
        <time dateTime={post.createdAt}>{timeAgo(post.createdAt)}</time>
        {post.status === 'held' && <span className="tag tag-warn">Hidden while mods review</span>}
      </header>

      {full ? <h1 className="post-title">{post.title}</h1> : (
        <h2 className="post-title">
          <Link to={href}>{post.title}</Link>
        </h2>
      )}

      {post.status === 'removed' && (
        <p className="removed-note">
          Removed by moderators{rule ? ` under Rule ${rule.n}: ${rule.title}` : ''}. Every removal is listed in the{' '}
          <Link to="/modlog">public mod log</Link>.
        </p>
      )}

      {post.body && (
        <div className={`post-body ${full ? '' : 'clamp'}`}>
          <RichText text={post.body} />
        </div>
      )}

      {post.imageUrls.length > 0 && (
        <div className={`post-images n${Math.min(post.imageUrls.length, 4)}`}>
          {post.imageUrls.map((src) =>
            full ? (
              <a key={src} href={src} target="_blank" rel="noopener noreferrer" onClick={stop}>
                <img src={src} alt="" loading="lazy" />
              </a>
            ) : (
              <img key={src} src={src} alt="" loading="lazy" />
            ),
          )}
        </div>
      )}

      {post.poll && <Poll post={post} onUpdate={setPost} />}

      {post.link && (
        <a className="post-link" href={post.link} target="_blank" rel="noopener noreferrer nofollow ugc" onClick={stop}>
          <Icon name="link" size={16} />
          {hostOf(post.link)}
        </a>
      )}

      <footer className="post-actions" onClick={stop}>
        <VoteControl targetType="post" item={post} />
        <Link to={href} className="action">
          <Icon name="comment" size={18} />
          {post.commentCount} <span className="hide-sm">{post.commentCount === 1 ? 'comment' : 'comments'}</span>
        </Link>
        {post.status === 'live' && (
          <button type="button" className="action" onClick={share} disabled={sharing}>
            <Icon name="share" size={18} />
            <span className="hide-sm">{sharing ? 'Making image…' : 'Share'}</span>
          </button>
        )}
        <ContentMenu
          targetType="post"
          item={post}
          onChange={(patch) => {
            if (patch.status === 'deleted' && full) navigate('/');
            setPost((p) => ({ ...p, ...patch }));
          }}
        />
      </footer>
    </article>
  );
}
