import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useSession, useAskToLogin } from '../session.jsx';
import { timeAgo } from '../util.js';
import { AuthorTag } from './Avatar.jsx';
import { VoteControl } from './VoteControl.jsx';
import { ContentMenu } from './ContentMenu.jsx';
import { RichText } from './RichText.jsx';
import { GhostToggle, AutomodNotice } from './GhostToggle.jsx';

/** Turn the flat, path-ordered list from the API into a tree, siblings sorted by the chosen order. */
export function buildTree(comments, order = 'best') {
  const byId = new Map(comments.map((c) => [c.id, { ...c, children: [] }]));
  const roots = [];
  for (const node of byId.values()) {
    const parent = node.parentId && byId.get(node.parentId);
    (parent ? parent.children : roots).push(node);
  }
  const cmp =
    order === 'new'
      ? (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
      : (a, b) => b.score - a.score || new Date(a.createdAt) - new Date(b.createdAt);
  const sortAll = (list) => {
    list.sort(cmp);
    list.forEach((n) => sortAll(n.children));
    return list;
  };
  return { roots: sortAll(roots), byId };
}

const countDescendants = (node) => node.children.reduce((s, c) => s + 1 + countDescendants(c), 0);

export function CommentComposer({ postId, parentId = null, onPosted, onCancel, autoFocus = false, placeholder }) {
  const { me } = useSession();
  const askToLogin = useAskToLogin();
  const [body, setBody] = useState('');
  const [ghost, setGhost] = useState(false);
  const [open, setOpen] = useState(!!parentId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  // Guests can read every comment, but must log in to add one.
  if (!me) {
    if (parentId) return null; // replies: the "Reply" button already prompts login
    return (
      <button type="button" className="composer composer-guest" onClick={askToLogin}>
        Log in with your Thapar ID to join the conversation
      </button>
    );
  }

  async function submit(e) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const { comment } = await api(`/posts/${postId}/comments`, { method: 'POST', body: { body, parentId, isGhost: ghost } });
      setBody('');
      onPosted(comment);
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className={`composer ${ghost ? 'is-ghost' : ''} ${open ? 'is-open' : ''}`} onSubmit={submit} onFocus={() => setOpen(true)}>
      <label className="sr-only" htmlFor={`reply-${parentId || 'root'}`}>Your comment</label>
      <textarea
        id={`reply-${parentId || 'root'}`}
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder={placeholder || 'Join the conversation'}
        rows={open ? 4 : 1}
        maxLength={5000}
        autoFocus={autoFocus}
      />
      <AutomodNotice error={error} />
      {open && <div className="composer-foot">
        <GhostToggle on={ghost} onChange={setGhost} />
        <div className="row-end">
          {onCancel && <button type="button" className="btn btn-quiet" onClick={onCancel}>Cancel</button>}
          {!onCancel && !body && (
            <button type="button" className="btn btn-quiet" onClick={() => setOpen(false)}>Cancel</button>
          )}
          <button className="btn btn-primary" disabled={busy || !body.trim()}>{parentId ? 'Reply' : 'Comment'}</button>
        </div>
      </div>}
    </form>
  );
}

const MAX_VISIBLE_DEPTH = 6;

export function CommentNode({ node, post, depth = 0, highlightId, onAdd, onChange }) {
  const { me } = useSession();
  const [collapsed, setCollapsed] = useState(false);
  const [replying, setReplying] = useState(false);
  const [editing, setEditing] = useState(false);
  const hidden = node.status === 'removed' || node.status === 'deleted';
  const descendants = countDescendants(node);

  return (
    <li className="comment" id={`c-${node.id}`}>
      <button
        type="button"
        className="thread-line"
        aria-label={collapsed ? 'Expand thread' : 'Collapse thread'}
        aria-expanded={!collapsed}
        onClick={() => setCollapsed((c) => !c)}
      />
      <div className={`comment-inner ${highlightId === node.id ? 'is-highlight' : ''}`}>
        <header className="comment-meta">
          {hidden ? <span className="author author-ghost">—</span> : <AuthorTag author={node.author} ghost={node.isGhost} size={20} />}
          {node.isOP && <span className="badge badge-op">OP</span>}
          <time dateTime={node.createdAt}>{timeAgo(node.createdAt)}</time>
          {node.editedAt && !hidden && <span className="muted">(edited)</span>}
          {node.status === 'held' && <span className="tag tag-warn">Hidden while mods review</span>}
          {collapsed && descendants > 0 && <span className="muted">+{descendants} {descendants === 1 ? 'reply' : 'replies'}</span>}
        </header>

        {!collapsed && (
          <>
            {editing ? (
              <EditComment
                node={node}
                onCancel={() => setEditing(false)}
                onSaved={(patch) => {
                  onChange(node.id, patch);
                  setEditing(false);
                }}
              />
            ) : (
              <div className="comment-body">
                {hidden ? (
                  <em className="muted">{node.status === 'deleted' ? 'Deleted by the author' : `Removed under Rule ${node.removedRule}`}</em>
                ) : (
                  <RichText text={node.body} />
                )}
              </div>
            )}
            <div className="comment-actions">
              {!hidden && <VoteControl targetType="comment" item={node} size={16} />}
              {!hidden && post.status === 'live' && me && node.status === 'live' && (
                <button type="button" className="action" onClick={() => setReplying((r) => !r)}>
                  Reply
                </button>
              )}
              <ContentMenu targetType="comment" item={node} onEdit={() => setEditing(true)} onChange={(patch) => onChange(node.id, patch)} />
            </div>
            {replying && (
              <CommentComposer
                postId={post.id}
                parentId={node.id}
                autoFocus
                placeholder={`Reply to ${node.isGhost || !node.author ? 'Anonymous' : node.author.handle}`}
                onCancel={() => setReplying(false)}
                onPosted={(c) => {
                  onAdd(c);
                  setReplying(false);
                }}
              />
            )}
          </>
        )}
      </div>

      {!collapsed && node.children.length > 0 &&
        (depth + 1 >= MAX_VISIBLE_DEPTH ? (
          <Link className="continue-thread" to={`/p/${post.id}?thread=${node.id}`}>
            Continue this thread ({descendants} more)
          </Link>
        ) : (
          <ul className="comment-children">
            {node.children.map((child) => (
              <CommentNode key={child.id} node={child} post={post} depth={depth + 1} highlightId={highlightId} onAdd={onAdd} onChange={onChange} />
            ))}
          </ul>
        ))}
    </li>
  );
}

function EditComment({ node, onCancel, onSaved }) {
  const [body, setBody] = useState(node.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await api(`/comments/${node.id}`, { method: 'PATCH', body: { body } });
      onSaved({ body: res.body, editedAt: res.editedAt });
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <form className="edit-box" onSubmit={save}>
      <label className="sr-only" htmlFor={`edit-c-${node.id}`}>Edit comment</label>
      <textarea id={`edit-c-${node.id}`} value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={5000} autoFocus />
      <AutomodNotice error={error} />
      <div className="row-end">
        <button type="button" className="btn btn-quiet" onClick={onCancel}>Cancel</button>
        <button className="btn btn-primary" disabled={busy || !body.trim()}>Save</button>
      </div>
    </form>
  );
}
