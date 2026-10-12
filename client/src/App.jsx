import { lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import { useSession } from './session.jsx';
import { Layout } from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Onboarding from './pages/Onboarding.jsx';
import Feed from './pages/Feed.jsx';
import PostPage from './pages/PostPage.jsx';

// Less-visited pages load on demand to keep the first paint small on mobile data.
const CreatePost = lazy(() => import('./pages/CreatePost.jsx'));
const Canteens = lazy(() => import('./pages/Canteens.jsx'));
const Spaces = lazy(() => import('./pages/Spaces.jsx'));
const Notifications = lazy(() => import('./pages/Notifications.jsx'));
const Profile = lazy(() => import('./pages/Profile.jsx'));
const ModQueue = lazy(() => import('./pages/ModQueue.jsx'));
const ModLog = lazy(() => import('./pages/ModLog.jsx'));
const Rules = lazy(() => import('./pages/Rules.jsx'));

export default function App() {
  const { me, meta, error, retry } = useSession();

  if (error) {
    return (
      <div className="splash">
        <p>{error}</p>
        <button type="button" className="btn btn-primary" onClick={retry}>Try again</button>
      </div>
    );
  }
  if (me === undefined || !meta) return <div className="splash" role="status" aria-label="Loading" />;
  if (!me) return <Login />;
  if (!me.onboarded) return <Onboarding />;

  return (
    <Layout>
      <Suspense fallback={<div className="empty" role="status">Loading…</div>}>
        <Routes>
          <Route path="/" element={<Feed />} />
          <Route path="/s/:slug" element={<Feed />} />
          <Route path="/p/:id" element={<PostPage />} />
          <Route path="/submit" element={<CreatePost />} />
          <Route path="/canteens" element={<Canteens />} />
          <Route path="/spaces" element={<Spaces />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/u/:handle" element={<Profile />} />
          <Route path="/me" element={<Navigate to={`/u/${me.handle}`} replace />} />
          <Route path="/mod" element={<ModQueue />} />
          <Route path="/modlog" element={<ModLog />} />
          <Route path="/rules" element={<Rules />} />
          <Route
            path="*"
            element={
              <div className="empty">
                <h1>Page not found</h1>
                <Link to="/" className="btn btn-primary">Go to the feed</Link>
              </div>
            }
          />
        </Routes>
      </Suspense>
    </Layout>
  );
}
