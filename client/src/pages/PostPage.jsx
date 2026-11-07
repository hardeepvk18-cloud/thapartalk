import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { useSession, useAskToLogin } from '../session.jsx';
import { noteGuestView } from '../components/GuestMeter.jsx';
import { PostCard } from '../components/PostCard.jsx';
import { buildTree, CommentComposer, CommentNode } from '../components/Comments.jsx';
import { Icon } from '../components/Icon.jsx';

// Guests see only the first couple of comment threads, then a nudge to log in for the rest.
const GUEST_COMMENT_PREVIEW = 2;

export default function PostPage() {
  const { id } = useParams();
  const { me } = useSession();
  const askToLogin = useAskToLogin();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const threadId = params.get('thread');
  const highlightId = params.get('c');

  // Count how many posts a logged-out visitor has opened, to time the soft login nudge.
  useEffect(() => {
    if (!me) noteGuestView();
  }, [id, me]);

  const [post, setPost] = useState(null);
  const [comments, setComments] = useState(null);
  const [order, setOrder] = useState('best');
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    setPost(null);
    setComments(null);
    setError(null);
    Promise.all([api(`/posts/${id}`), api(`/posts/${id}/comments`)])
      .then(([p, c]) => {
        if (!alive) return;
        setPost(p.post);
        setComments(c.comments);
      })
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [id]);

  const tree = useMemo(() => (comments ? buildTree(comments, order) : null), [comments, order]);

  useEffect(() => {
    if (!highlightId || !comments) return;
    requestAnimationFrame(() => document.getElementById(`c-${highlightId}`)?.scrollIntoView({ block: 'center' }));
  }, [highlightId, comments]);

  const addComment = (c) => {
    setComments((list) => [...list, c]);
    setPost((p) => ({ ...p, commentCount: p.commentCount + 1 }));
  };
  const changeComment = (cid, patch) => setComments((list) => list.map((c) => (c.id === cid ? { ...c, ...patch } : c)));

  if (error) {
    return (
      <div className="empty">
        <h1>{error}</h1>
        <Link to="/" className="btn btn-primary">Back to the feed</Link>
      </div>
    );
  }
  if (!post) return <div className="empty" role="status">Loading…</div>;

  const threadRoot = threadId && tree?.byId.get(threadId);
  const allRoots = threadRoot ? [threadRoot] : tree?.roots || [];
  const roots = me ? allRoots : allRoots.slice(0, GUEST_COMMENT_PREVIEW);
  const hiddenThreads = allRoots.length - roots.length;

  return (
    <div className="post-page">
      <button type="button" className="back" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
        <Icon name="back" size={18} /> Back
      </button>

      <PostCard post={post} full startEditing={params.get('edit') === '1'} />

      <section className="discussion" aria-label="Comments">
        {post.status === 'live' && !threadRoot && <CommentComposer postId={post.id} onPosted={addComment} />}

        <div className="discussion-head">
          <h2>{post.commentCount} {post.commentCount === 1 ? 'comment' : 'comments'}</h2>
          <label className="range">
            <span className="sr-only">Sort comments</span>
            <select value={order} onChange={(e) => setOrder(e.target.value)}>
              <option value="best">Best first</option>
              <option value="new">Newest first</option>
            </select>
          </label>
        </div>

        {threadRoot && (
          <Link to={`/p/${post.id}`} className="continue-thread">Show the full discussion</Link>
        )}

        {comments && roots.length === 0 && <p className="muted">No comments yet. Say the first thing.</p>}
        <ul className="comment-tree">
          {roots.map((n) => (
            <CommentNode key={n.id} node={n} post={post} highlightId={highlightId} onAdd={addComment} onChange={changeComment} />
          ))}
        </ul>

        {!me && comments && comments.length > roots.length && (
          <button type="button" className="guest-more" onClick={askToLogin}>
            <strong>Log in to see all {post.commentCount} comments</strong>
            <span>{hiddenThreads > 0 ? `+${hiddenThreads} more ${hiddenThreads === 1 ? 'thread' : 'threads'} · ` : ''}verified with your Thapar ID, anonymous to everyone</span>
          </button>
        )}
      </section>
    </div>
  );
}
