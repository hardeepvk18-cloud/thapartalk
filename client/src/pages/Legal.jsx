import { Link } from 'react-router-dom';
import { useSession } from '../session.jsx';

function Contact() {
  const { meta } = useSession();
  const email = meta.legal?.contactEmail;
  return email ? <a href={`mailto:${email}`}>{email}</a> : <em>contact email not set yet</em>;
}

function Updated() {
  const { meta } = useSession();
  const d = meta.legal?.updated;
  return d ? <p className="muted legal-updated">Last updated {new Date(`${d}T00:00:00`).toLocaleDateString('en-IN', { dateStyle: 'long' })}</p> : null;
}

export function LegalLinks() {
  return (
    <p className="legal-links">
      <Link to="/privacy">Privacy</Link>
      <Link to="/terms">Terms</Link>
      <Link to="/grievance">Report a problem</Link>
    </p>
  );
}

export function Privacy() {
  const { meta } = useSession();
  return (
    <article className="page legal">
      <h1>Privacy</h1>
      <Updated />
      <p className="lede">
        {meta.appName} is built so that nobody, including the people who run it, can see which student wrote what.
        This page lists exactly what we keep and why.
      </p>

      <h2>Your college email</h2>
      <ul>
        <li>We use it once, to send you a login code. That proves you are a Thapar student.</li>
        <li>We never store the email itself. We store a keyed hash of it (a one-way fingerprint that needs a secret only our server has), so the same email always finds the same account but the account can't be turned back into an email.</li>
        <li>The login code is also stored only as a hash, and it is deleted when used or after 10 minutes.</li>
      </ul>

      <h2>What we keep</h2>
      <table>
        <thead><tr><th>What</th><th>Who can see it</th><th>Why</th></tr></thead>
        <tbody>
          <tr><td>Your handle and avatar</td><td>Everyone, on your named posts and comments</td><td>So people can follow a conversation</td></tr>
          <tr><td>Hostel and year (optional)</td><td>Nobody. Only used inside totals</td><td>Hostel leaderboard (a hostel shows only with 3+ contributors) and petition reports (groups under 10 are merged into “Other”)</td></tr>
          <tr><td>Posts, comments, polls</td><td>Everyone. Anonymous ones show no handle</td><td>That’s the platform</td></tr>
          <tr><td>The account behind an anonymous post</td><td>Nobody, not even moderators</td><td>So bans and limits still work. Our server applies them without showing who it is</td></tr>
          <tr><td>Votes, saves, reports, petition signatures</td><td>Nobody. Only totals are shown</td><td>One vote and one signature per person</td></tr>
          <tr><td>Days you were active</td><td>Admins, only as daily totals</td><td>Counting active users. Deleted after 400 days</td></tr>
          <tr><td>Where you first came from (for example a WhatsApp or Reddit link)</td><td>Admins, only as totals</td><td>Knowing which invites work</td></tr>
          <tr><td>Phone notification address (only if you allow notifications)</td><td>Nobody</td><td>Delivering notifications. Removed when you turn them off</td></tr>
        </tbody>
      </table>

      <h2>Photos</h2>
      <p>Every uploaded photo is re-encoded on our server, which removes hidden data such as the GPS location a phone camera adds.</p>

      <h2>Cookies and browser storage</h2>
      <p>
        One cookie keeps you logged in (for up to 60 days). Your browser also remembers small preferences like dark mode. There are no ads, no
        third-party trackers, and our fonts are served by us, not by Google.
      </p>

      <h2>Sharing and legal requests</h2>
      <p>
        We don’t sell or share your data. For serious violations (threats, harassment, illegal content) an admin can reveal the
        author of an anonymous post, with a written reason, and every reveal is logged in the public mod log. If the law requires it, we may
        share what we hold about an account. That never includes an email address, because we don’t have one.
      </p>

      <h2>Deleting your data</h2>
      <p>
        You can delete any of your posts or comments yourself. To delete your account, write to <Contact /> from your college email; we use it only
        to find your account’s hash, then delete it.
      </p>

      <p className="muted">Questions? <Link to="/grievance">Contact us</Link>.</p>
    </article>
  );
}

export function Terms() {
  const { meta } = useSession();
  return (
    <article className="page legal">
      <h1>Terms of use</h1>
      <Updated />
      <p className="lede">
        {meta.appName} is an independent, student-run project. It is not run by, endorsed by or affiliated with Thapar Institute of Engineering and
        Technology.
      </p>

      <h2>Who can join</h2>
      <ul>
        <li>Current Thapar students with a working @{meta.allowedDomain} email.</li>
        <li>One account per person. Don’t share your account or log in as someone else.</li>
      </ul>

      <h2>What you agree to</h2>
      <ul>
        <li>Follow the <Link to="/rules">community rules</Link>. In short: no personal information about others, no harassment, no hate, no sexual content about real people, no spam or scams.</li>
        <li>Anonymous means anonymous to other people, not lawless. Rules and bans apply to anonymous posts in the same way.</li>
        <li>Don’t post anything you don’t have the right to share.</li>
      </ul>

      <h2>Your content</h2>
      <p>
        You own what you post. By posting, you let us display it on {meta.appName} and in share images you create. Delete it at any time and it stops
        being shown.
      </p>

      <h2>Moderation</h2>
      <p>
        Student moderators may hide or remove content that breaks the rules and may ban accounts. Every removal names the rule it broke and appears in
        the <Link to="/modlog">public mod log</Link>. Criticism of the college or of this platform is never, by itself, a reason to remove something.
      </p>

      <h2>ThaparVoice petitions</h2>
      <ul>
        <li>Petitions are reviewed before they go live. Ones that name or target a person aren’t approved.</li>
        <li>When a petition reaches its goal, any verified student can download a report. We don’t submit it on anyone’s behalf, and we can’t promise any outcome.</li>
        <li>Reports contain only totals and anonymous comments, never names.</li>
      </ul>

      <h2>No guarantees</h2>
      <p>
        We run {meta.appName} with care but can’t promise it will always be available or error-free. Posts are students’ own opinions, not facts checked
        by us.
      </p>

      <h2>Changes</h2>
      <p>If these terms change in a way that matters, we’ll say so on the site before the change applies.</p>

      <p className="muted">Questions? <Link to="/grievance">Contact us</Link>.</p>
    </article>
  );
}

export function Grievance() {
  const { meta } = useSession();
  const officer = meta.legal?.grievanceOfficer;
  return (
    <article className="page legal">
      <h1>Report a problem</h1>
      <Updated />
      <p className="lede">
        For a single post or comment, the fastest way is the ⋯ menu → Report: five reports hide it right away until a moderator looks. Use this page
        for anything else.
      </p>

      <h2>Contact</h2>
      <table>
        <tbody>
          <tr><th scope="row">Grievance officer</th><td>{officer || <em>name not set yet</em>}</td></tr>
          <tr><th scope="row">Email</th><td><Contact /></td></tr>
        </tbody>
      </table>

      <h2>Write to us about</h2>
      <ul>
        <li>Content about you that breaks the rules, or that is illegal.</li>
        <li>A moderation decision you want reviewed (an appeal).</li>
        <li>Deleting your account or a privacy question.</li>
      </ul>

      <h2>Include</h2>
      <ul>
        <li>The link to the post, comment or petition.</li>
        <li>What the problem is, and which rule or law it breaks if you know.</li>
        <li>For account deletion, write from your college email.</li>
      </ul>

      <h2>What happens next</h2>
      <ul>
        <li>We acknowledge every complaint within 24 hours.</li>
        <li>We aim to resolve it within 15 days, and much faster for content that exposes someone’s personal information or threatens anyone.</li>
        <li>If we remove something, it appears in the <Link to="/modlog">public mod log</Link> without naming who reported it.</li>
      </ul>
    </article>
  );
}
