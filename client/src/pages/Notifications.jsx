import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { timeAgo } from '../util.js';

export default function Notifications() {
  const { patchMe } = useSession();
  const [items, setItems] = useState(null);

  useEffect(() => {
    api('/notifications')
      .then(({ notifications }) => {
        setItems(notifications);
        if (notifications.some((n) => !n.read)) {
          api('/notifications/read-all', { method: 'POST' }).then(() => patchMe({ unreadCount: 0 }));
        }
      })
      .catch(() => setItems([]));
  }, [patchMe]);

  return (
    <div className="page">
      <h1>Notifications</h1>
      {!items ? (
        <p role="status">Loading…</p>
      ) : items.length === 0 ? (
        <div className="empty">
          <p>Nothing yet. Replies to your posts and comments show up here.</p>
          <Link to="/submit" className="btn btn-primary">Write a post</Link>
        </div>
      ) : (
        <ul className="notif-list">
          {items.map((n) => (
            <li key={n.id} className={n.read ? '' : 'is-unread'}>
              <Link to={n.link || '/'}>
                <span>{n.text}</span>
                <time className="muted" dateTime={n.createdAt}>{timeAgo(n.createdAt)}</time>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
