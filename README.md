# CampusTalk

An anonymous, student-moderated social platform for Thapar (TIET) students. Sign in with an `@thapar.edu` email, post under a handle or in ghost mode, and see every moderation decision in a public log.

**Stack:** MongoDB · Express 5 · React 18 (Vite, installable PWA) · Node 20+

---

## Run it locally

You need **Node 20+** and a **MongoDB** database — either a free [MongoDB Atlas](https://www.mongodb.com/atlas) cluster or MongoDB installed locally.

```bash
npm run setup                      # installs root, server and client dependencies
cp server/.env.example server/.env # then set MONGO_URI (Atlas connection string or local)
npm run seed:demo                  # optional: demo posts so the feed isn't empty
npm run dev                        # API on :4000, web app on http://localhost:5173
```

Open http://localhost:5173 and log in with any `@thapar.edu` address. Without an email server configured, the 6-digit code is shown on the login screen and printed in the API terminal (dev only).

**Make yourself admin:** put your college email in `ADMIN_EMAILS` in `server/.env` before your first login, or afterwards run:

```bash
npm run set-role -- you@thapar.edu admin
```

Admins can promote mods from the Mod queue page.

## Phone notifications

Run `npm run vapid` once, put the three printed lines in `server/.env` (and your host's env vars), restart. Never change the keys after launch: new keys drop every subscription. On iPhone, notifications only work after "Add to Home Screen".

## Tests

```bash
npm test
```

- `unit.test.js` — automod patterns, hot ranking (and that the MongoDB pipeline version matches the JS one), anonymity in serializers, email checks, cursors.
- `http.test.js` — auth guards, validation, CSRF origin check, security headers.
- `integration.test.js` — full API flows against a real MongoDB: OTP login, ghost posts, concurrent votes, nested comments, polls, flag → auto-hold → mod removal → ban, canteen reports. It downloads a throwaway MongoDB automatically (or uses `MONGO_URL_TEST`). If no MongoDB is available it's skipped, not failed.

## Deploy (one service)

Express serves the built React app, so it's a single deployment on the same origin — no CORS.

1. Create a MongoDB Atlas cluster and copy its connection string.
2. On Render / Railway / any Node host:
   - Build command: `npm run setup && npm run build`
   - Start command: `npm start`
   - Environment: everything in `server/.env.example`, with `NODE_ENV=production`, real `JWT_SECRET` and `EMAIL_HASH_SECRET` (long random strings), and SMTP settings.
3. **Email:** use a transactional provider (Brevo, Resend, Amazon SES) with a domain you own. Send a test code to a few `@thapar.edu` inboxes before launch and check spam folders.
4. **Uploads** are written to `server/uploads`. Most free hosts wipe the disk on redeploy — attach a persistent disk, or move uploads to Cloudinary/S3 (only `routes/uploads.js` changes).

`EMAIL_HASH_SECRET` must never change after launch — every account is keyed by it.

## Before you launch

- [ ] Replace the placeholder canteens and hostels in `server/src/constants.js` with the real ones.
- [ ] Check `ROLL_NUMBER_REGEX` matches current TIET roll numbers.
- [ ] Pick 4–5 founding mods and promote them.
- [ ] Seed every space with real posts from your founding crew (see the product spec).
- [ ] Read the rules page out loud once. If any rule would remove a fair criticism of the college, rewrite it.

## Project structure

```
server/src
  app.js              Express app: security headers, routes, serves the built client
  config.js           All settings, read from env
  constants.js        Rules, spaces, canteens, hostels — edit freely
  lib/
    automod.js        Anti-doxxing filters (phone, roll no., email, ID, social handles, blocked names)
    ranking.js        Hot score, in JS and as a MongoDB expression
    identity.js       Email hashing, OTP, session cookie, handle generator
    serialize.js      The only way data leaves the server — whitelists fields, hides ghost authors
  middleware/         Session loading, role guards, rate limiting, CSRF origin check
  models/             Mongoose schemas and indexes
  routes/             auth, users, posts (+ comments, polls), votes, flags, mod, canteens, notifications, uploads
client/src
  pages/              Login, Onboarding, Feed, PostPage, CreatePost, Canteens, Profile, ModQueue, ModLog, Rules…
  components/         PostCard, Comments (tree), VoteControl, GhostToggle, ContentMenu, Poll, share-card renderer
  styles.css          The whole design system
```

## Design decisions worth explaining in an interview

| Problem | What this code does | Where |
| --- | --- | --- |
| Anonymity vs accountability | Store only `HMAC(email, secret)`; never the email. Ghost posts keep the author id server-side so bans work, but the serializer never emits it — not even to mods. | `lib/identity.js`, `lib/serialize.js` |
| Ghost poster unmasking | Ghost posts are excluded from profiles; the "OP" tag isn't shown on a named comment under a ghost post; uploads are re-encoded to strip EXIF/GPS. | `routes/users.js`, `lib/serialize.js`, `routes/uploads.js` |
| Hot ranking | Reddit's log-votes + time formula, computed **inside MongoDB** in the same atomic update as the vote, so concurrent votes can't write a stale score. | `lib/ranking.js`, `routes/votes.js` |
| Vote integrity | Unique index on (user, target) + `findOneAndUpdate` that returns the previous vote, so 10 identical parallel requests count once. Duplicate-key race on upsert is retried. | `routes/votes.js`, `models/misc.js` |
| Nested comments | Materialized path (`000001.000004`) with a per-post counter reserved atomically. One indexed query returns the whole thread in order. | `routes/posts.js`, `components/Comments.jsx` |
| Feed pagination | Keyset cursors `(score, _id)` instead of skip/offset, so new posts don't cause duplicates. One compound index per sort. | `routes/posts.js`, `models/Post.js` |
| Moderation without censorship | Auto-hold at N flags in one atomic update; removals must cite a rule; every action goes into a public log; "criticism is allowed" is itself a rule. | `routes/flags.js`, `routes/mod.js` |
| Abuse limits | Sliding-window rate limits per user/IP; ghost posts capped per day (IST); OTP attempts capped and codes consumed atomically. | `middleware/rateLimit.js`, `routes/auth.js` |
| Security | httpOnly SameSite cookie + Origin check against CSRF, CSP via Helmet, input validation with Zod, only http(s) links allowed, self-hosted fonts (no visitor IPs sent to Google). | `app.js`, `middleware/origin.js` |

| Daily habit loop | Question of the Day rotates through a bank (deterministic by IST date, so every server agrees); results stay hidden until you answer; one vote per user per day via a unique index. | `routes/campus.js`, `lib/campus.js` |
| Streaks without races | Streak update is a conditional write on the stored day, so two simultaneous actions can't double-increment. IST day boundaries are unit-tested. | `lib/streak.js` |
| Hostel leaderboard | Aggregation pipeline (`$lookup` users → group by hostel) over the week's named posts and comments. Anonymous posts never count, and a hostel needs 3+ contributors to appear, so no entry points at one person. | `routes/campus.js` |
| ThaparVoice petitions | Public pages (shareable without a login wall), signing needs a verified account. A unique `(petition, user)` index makes "one signature per student" a database guarantee; the count is an atomic `$inc`, and a conditional update records the goal moment exactly once. At the goal any member can download a PDF (pdfkit) with only totals, year/hostel groups of 10+ and anonymous comments, plus a code anyone can check at `/petitions/verify/:code`. Status updates notify every signer — the retention loop. | `routes/petitions.js`, `lib/petitionReport.js` |
| Phone notifications | Web push (VAPID, `web-push`). Two daily slots (1 pm, 9 pm IST) with a unique `(day, slot)` index, so there can never be a third and a slot is claimed atomically and sent once; 9 pm falls back to the day's top post. Replies and petition updates push too, capped at 6/day per person, each category switchable. Dead subscriptions (410) are pruned. | `lib/push.js`, `lib/pushSlots.js` |
| Photo review for new accounts | A new account's first two image posts are created `held` (holdReason `new-image`) and appear in the mod queue; approving one increments `imagesApproved`. Mods, admins and desks skip it. | `lib/publish.js`, `routes/mod.js` |
| Privacy-light analytics | Daily actives stored as unique `(day, user)` rows (written once per user per day, TTL 400 days), anonymous visit counters per `?ref=` tag, and the signup's first-touch tag. Admin numbers: actives, weekly actives, 7-day return rate, signups by source. | `lib/analytics.js`, `routes/admin.js` |
| Thapar Pact | Monthly cycle per IST month; results on the 1st at 8 pm, claimed once (`open → matching → revealed`). Score = weighted similarity across 5 categories. Greedy pairing (best pairs first, max 3 each, then anyone unmatched gets their best option), stored once per pair so both sides see it. 18+ checked at submit, birth date never stored; Instagram shown only after both press Connect. | `lib/pact.js`, `routes/pact.js` |
| Campus Snaps | Photo-only; lifetime from `SNAP_HOURS` (72 at launch, then 24). Admin can star a snap into Highlights (kept 30 days, shown apart from the live story). Always under the handle (photos show people). Own upload path (`snap-*.webp`, EXIF stripped) so expiry can delete the file safely; scheduler deletes expired snaps, TTL index is a backstop. One `SnapSeen` row per person per snap makes views, reactions and reports count once. "I’m in this photo" hides instantly; 3 other reports hide; mods restore or remove. 10 a day per person. | `routes/snaps.js`, `models/Snap.js` |
| Scheduled posts | A worker claims due rows with an atomic `pending → publishing` update, so two servers can never publish the same post twice; stuck rows are failed, not retried blindly. | `lib/scheduler.js` |
| Shareable growth loops | Weekly "Campus Wrapped" and every post render to story-sized images on a canvas; WhatsApp deep links with pre-written invites; OG-badge countdown on the login page. | `components/shareCard.js`, `components/Campus.jsx` |

**Known limits (good "what would you change at 10×?" answers):** the rate limiter is in-memory (move to Redis for more than one server); images are on local disk (move to object storage + CDN); hot feed page 1 could be cached in Redis; automod is regex-only (add an ML toxicity check).

## Phase 2 ideas

Dedicated Buy/Sell listings, structured course reviews, video uploads, web push, hostel-only feeds, mod elections and appeals, search. Start each as a plain space with a posting format, and build the dedicated UI only once people actually use it.
