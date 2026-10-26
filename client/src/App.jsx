import { lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useSession } from './session.jsx';
import { Layout } from './components/Layout.jsx';
import Login from './pages/Login.jsx';
import Onboarding from './pages/Onboarding.jsx';
import Feed from './pages/Feed.jsx';
import PostPage from './pages/PostPage.jsx';

// Less-visited pages load on demand to keep the first paint small on mobile data.
const CreatePost = lazy(() => import('./pages/CreatePost.jsx'));
const Spaces = lazy(() => import('./pages/Spaces.jsx'));
const Notifications = lazy(() => import('./pages/Notifications.jsx'));
const Profile = lazy(() => import('./pages/Profile.jsx'));
const ModQueue = lazy(() => import('./pages/ModQueue.jsx'));
const ModLog = lazy(() => import('./pages/ModLog.jsx'));
const Rules = lazy(() => import('./pages/Rules.jsx'));
const Search = lazy(() => import('./pages/Search.jsx'));
const Admin = lazy(() => import('./pages/Admin.jsx'));
const Pact = lazy(() => import('./pages/Pact.jsx'));
const SnapsPage = lazy(() => import('./components/Snaps.jsx').then((m) => ({ default: m.SnapsPage })));
const PetitionList = lazy(() => import('./pages/Petitions.jsx').then((m) => ({ default: m.PetitionList })));
const PetitionPage = lazy(() => import('./pages/Petitions.jsx').then((m) => ({ default: m.PetitionPage })));
const NewPetition = lazy(() => import('./pages/Petitions.jsx').then((m) => ({ default: m.NewPetition })));
const VerifyPetition = lazy(() => import('./pages/Petitions.jsx').then((m) => ({ default: m.VerifyPetition })));

// Petition pages are public so a link shared on WhatsApp opens without a login wall.
const PUBLIC_PATH = /^\/(petitions(\/verify\/[^/]+|\/(?!new\b)[^/]+)?|privacy|terms|grievance)\/?$/;

function PublicShell({ children }) {
  const { meta } = useSession();
  return (
    <div className="public-shell">
      <header className="public-top">
        <Link to="/petitions" className="brand">{meta.appName} <span className="muted">· ThaparVoice</span></Link>
        <Link to={`${location.pathname}?login=1`} className="btn btn-primary btn-sm">Log in</Link>
      </header>
      <main className="public-main">{children}</main>
      <footer className="public-foot muted">
        {meta.appName} is a student-run board for Thapar. Only verified students can post or sign, and nobody sees who they are.
        <span className="public-foot-links"><Link to="/privacy">Privacy</Link> · <Link to="/terms">Terms</Link> · <Link to="/grievance">Report a problem</Link></span>
      </footer>
    </div>
  );
}
const Privacy = lazy(() => import('./pages/Legal.jsx').then((m) => ({ default: m.Privacy })));
const Terms = lazy(() => import('./pages/Legal.jsx').then((m) => ({ default: m.Terms })));
const Grievance = lazy(() => import('./pages/Legal.jsx').then((m) => ({ default: m.Grievance })));
const WikiIndex = lazy(() => import('./pages/Wiki.jsx').then((m) => ({ default: m.WikiIndex })));
const WikiPage = lazy(() => import('./pages/Wiki.jsx').then((m) => ({ default: m.WikiPage })));

export default function App() {
  const { me, meta, error, retry } = useSession();
  const routerLocation = useLocation();

  if (error) {
    return (
      <div className="splash">
        <p>{error}</p>
        <button type="button" className="btn btn-primary" onClick={retry}>Try again</button>
      </div>
    );
  }
  if (me === undefined || !meta) return <div className="splash" role="status" aria-label="Loading" />;
  if (!me) {
    const wantsLogin = new URLSearchParams(routerLocation.search).has('login');
    if (PUBLIC_PATH.test(routerLocation.pathname) && !wantsLogin) {
      return (
        <PublicShell>
          <Suspense fallback={<div className="empty" role="status">Loading…</div>}>
            <Routes>
              <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/grievance" element={<Grievance />} />
          <Route path="/petitions" element={<PetitionList />} />
              <Route path="/petitions/verify/:code" element={<VerifyPetition />} />
              <Route path="/petitions/:id" element={<PetitionPage />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="/grievance" element={<Grievance />} />
            </Routes>
          </Suspense>
        </PublicShell>
      );
    }
    return <Login />;
  }
  if (!me.onboarded) {
    // The onboarding checkbox links to the terms and privacy pages; they must open before onboarding is done.
    if (/^\/(privacy|terms|grievance)\/?$/.test(routerLocation.pathname)) {
      return (
        <PublicShell>
          <Suspense fallback={<div className="empty" role="status">Loading…</div>}>
            <Routes>
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="/grievance" element={<Grievance />} />
            </Routes>
          </Suspense>
        </PublicShell>
      );
    }
    return <Onboarding />;
  }

  return (
    <Layout>
      <Suspense fallback={<div className="empty" role="status">Loading…</div>}>
        <Routes>
          <Route path="/" element={<Feed />} />
          <Route path="/s/:slug" element={<Feed />} />
          <Route path="/p/:id" element={<PostPage />} />
          <Route path="/submit" element={<CreatePost />} />
          <Route path="/spaces" element={<Spaces />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/u/:handle" element={<Profile />} />
          <Route path="/me" element={<Navigate to={`/u/${me.handle}`} replace />} />
          <Route path="/mod" element={<ModQueue />} />
          <Route path="/modlog" element={<ModLog />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="/pact" element={<Pact />} />
          <Route path="/snaps" element={<SnapsPage />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/grievance" element={<Grievance />} />
          <Route path="/petitions" element={<PetitionList />} />
          <Route path="/petitions/new" element={<NewPetition />} />
          <Route path="/petitions/verify/:code" element={<VerifyPetition />} />
          <Route path="/petitions/:id" element={<PetitionPage />} />
          <Route path="/rules" element={<Rules />} />
          <Route path="/search" element={<Search />} />
          <Route path="/wiki" element={<WikiIndex />} />
          <Route path="/wiki/:slug" element={<WikiPage />} />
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
