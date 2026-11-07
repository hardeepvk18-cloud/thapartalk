import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useSession, useAskToLogin } from '../session.jsx';
import { timeAgo, spaceOf, hostOf, stop } from '../util.js';
import { AuthorTag } from './Avatar.jsx';
import { Icon } from './Icon.jsx';
import { Flair } from './Flair.jsx';
import { VoteControl } from './VoteControl.jsx';
import { ContentMenu } from './ContentMenu.jsx';
import { Poll } from './Poll.jsx';
import { RichText } from './RichText.jsx';
import { AutomodNotice } from './GhostToggle.jsx';
import { useToast } from './Toast.jsx';
import { sharePost } from './shareCard.js';

/**
 * Every child sits in a named grid area, so CSS can put the vote control in a left column on
 * desktop and in the footer row on phones without rendering it twice.
 */
export function PostCard({ post: initial, full = false, startEditing = false }) {
  const { meta, me } = useSession();
  const askToLogin = useAskToLogin();
  const toast = useToast();
  const navigate = useNavigate();
  const [post, setPost] = useState(initial);
  const [sharing, setSharing] = useState(false);
  const [editing, setEditing] = useState(startEditing && initial.isMine);
  useEffect(() => setPost(initial), [initial]);

  const space = spaceOf(meta, post.space);
  const rule = post.removedRule && meta.rules.find((r) => r.n === post.removedRule);
  const href = `/p/${post.id}`;

  function openFromCard(e) {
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

  async function toggleSave() {
    if (!me) return askToLogin();
    const next = !post.saved;
    setPost((p) => ({ ...p, saved: next }));
    try {
      await api(`/posts/${post.id}/save`, { method: 'POST', body: { saved: next } });
      toast(next ? 'Saved — find it on your profile' : 'Removed from saved');
    } catch (e) {
      setPost((p) => ({ ...p, saved: !next }));
      toast(e.message, 'error');
    }
  }

  return (
    <article className={`post-card ${full ? 'is-full' : ''} ${post.pinned ? 'is-pinned' : ''}`} onClick={openFromCard}>
      {post.pinned && (
        <span className="pinned-label">
          <Icon name="pin" size={14} /> Pinned by mods
        </span>
      )}
      <header className="post-head">
        <AuthorTag author={post.author} ghost={post.isGhost || !post.author} size={32} />
        <span className="meta-sep" aria-hidden="true">•</span>
        <time className="post-time" dateTime={post.createdAt}>{timeAgo(post.createdAt)}</time>
        {post.editedAt && <span className="muted">(edited)</span>}
        <Flair slug={post.space} />
        <span className="post-head-end" onClick={stop}>
          {post.status === 'held' && (
            <span className="tag tag-warn">{post.holdReason === 'new-image' ? 'Photo check' : 'Under review'}</span>
          )}
          <ContentMenu
            targetType="post"
            item={post}
            onEdit={() => (full ? setEditing(true) : navigate(`${href}?edit=1`))}
            onChange={(patch) => {
              if (patch.status === 'deleted' && full) navigate('/');
              setPost((p) => ({ ...p, ...patch }));
            }}
          />
        </span>
      </header>

      {full ? <h1 className="post-title">{post.title}</h1> : (
        <h2 className="post-title">
          <Link to={href}>{post.title}</Link>
        </h2>
      )}

      {post.status === 'removed' && (
        <p className="removed-note">
          Removed by moderators{rule ? ` (Rule ${rule.n}: ${rule.title})` : ''}. See the <Link to="/modlog">mod log</Link>.
        </p>
      )}

      {editing ? (
        <EditBody post={post} onCancel={() => setEditing(false)} onSaved={(p) => { setPost(p); setEditing(false); }} />
      ) : (
        post.body && (
          <div className={`post-body ${full ? '' : 'clamp'}`}>
            <RichText text={post.body} />
          </div>
        )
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
          {post.commentCount}
        </Link>
        {post.status === 'live' && (
          <button type="button" className="action" onClick={share} disabled={sharing}>
            <Icon name="share" size={18} />
            <span className="hide-sm">{sharing ? 'Making image…' : 'Share'}</span>
          </button>
        )}
        <span className="grow" aria-hidden="true" />
        <button type="button" className={`action ${post.saved ? 'is-saved' : ''}`} onClick={toggleSave} aria-pressed={post.saved}>
          <Icon name="bookmark" size={18} filled={post.saved} />
          <span className="hide-sm">{post.saved ? 'Saved' : 'Save'}</span>
        </button>
      </footer>
    </article>
  );
}

function EditBody({ post, onCancel, onSaved }) {
  const [body, setBody] = useState(post.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api(`/posts/${post.id}`, { method: 'PATCH', body: { body } });
      onSaved(res.post);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <form className="edit-box" onSubmit={save} onClick={stop}>
      <label className="sr-only" htmlFor={`edit-${post.id}`}>Edit post text</label>
      <textarea id={`edit-${post.id}`} value={body} onChange={(e) => setBody(e.target.value)} rows={6} maxLength={10000} autoFocus />
      <AutomodNotice error={error} />
      <div className="row-end">
        <button type="button" className="btn btn-quiet" onClick={onCancel}>Cancel</button>
        <button className="btn btn-primary" disabled={busy}>Save edit</button>
      </div>
    </form>
  );
}
