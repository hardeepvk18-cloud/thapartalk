import { Link } from 'react-router-dom';
import { useSession } from '../session.jsx';
import { useLeaderboard, WhatsAppShare } from '../components/Campus.jsx';

export default function Leaderboard() {
  const { me, meta } = useSession();
  const data = useLeaderboard();

  return (
    <div className="page">
      <h1>Hostel leaderboard</h1>
      <p className="lede">
        Every named post and comment earns points for the writer’s hostel: 2 per post, 1 per comment, plus every upvote it gets.
        Resets each Monday. Anonymous posts don’t count, and a hostel needs {data?.minContributors ?? 3} people posting to appear.
      </p>
      {!data ? <p role="status">Loading…</p> : data.board.length === 0 ? (
        <div className="empty"><p>No hostel has made the board yet this week. Get two friends from your hostel posting.</p></div>
      ) : (
        <ol className="board">
          {data.board.map((b, i) => (
            <li key={b.hostel} className={b.hostel === data.myHostel ? 'is-mine' : ''}>
              <span className="board-rank">{i === 0 ? '🏆' : i + 1}</span>
              <span className="grow">
                <strong>{b.hostel}</strong>
                <span className="muted">{b.posts} posts, {b.comments} comments, {b.contributors} people</span>
              </span>
              <span className="board-points">{b.points}<span className="muted"> pts</span></span>
            </li>
          ))}
        </ol>
      )}
      <div className="row-between" style={{ marginTop: 16 }}>
        {data?.myHostel ? (
          <WhatsAppShare
            text={`${data.myHostel} needs you on the ${meta.appName} leaderboard 🏆 Join with your college email: ${location.origin}`}
            label={`Rally ${data.myHostel}`}
          />
        ) : (
          <p className="muted">Set your hostel on <Link to={`/u/${me.handle}`}>your profile</Link> to play for it.</p>
        )}
      </div>
    </div>
  );
}
