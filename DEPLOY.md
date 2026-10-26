# ThaparTalk — Launch / Deploy Runbook

The app is already production-ready: in production Express serves the built React app
from the same origin, cookies are secure, and the server refuses to start without its
secrets. You only need to (1) put the code on GitHub, (2) create a database + email
sender, (3) set the secrets, (4) click deploy.

Everything below that needs **your** accounts (GitHub, MongoDB, Brevo, Render) only you
can do — I can't log into those for you. Each step is copy-paste.

---

## 0. Accounts you'll need (all free to start)

- **GitHub** — to hold the code (you have `hardeepvk18-cloud`).
- **MongoDB Atlas** — the database. Free M0 tier is enough to launch. https://www.mongodb.com/cloud/atlas/register
- **Brevo** (formerly Sendinblue) — sends the OTP login emails. Free: 300 emails/day. https://www.brevo.com
- **Render** — runs the app on a public URL. https://render.com  (Railway also works, see the end.)

---

## 1. Put the code on GitHub

From the project folder on your Mac:

```
cd ~/Downloads/thapartalk
git init
git add .
git commit -m "ThaparTalk: ready for launch"
git branch -M main
git remote add origin https://github.com/hardeepvk18-cloud/thapartalk.git
git push -u origin main
```

> `.env` is in `.gitignore`, so your secrets never go to GitHub. Make the repo **Private**.

---

## 2. MongoDB Atlas (the database)

1. Create a free account → **Build a Database** → **M0 (Free)** → region **Mumbai / Singapore**.
2. **Database Access** → Add user → username `thapartalk`, Autogenerate a strong password → **copy it**.
3. **Network Access** → Add IP → **Allow access from anywhere** (`0.0.0.0/0`). (Render's IP changes; fine for launch.)
4. **Connect** → **Drivers** → copy the connection string. It looks like:
   ```
   mongodb+srv://thapartalk:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority
   ```
   Replace `<password>` with the password from step 2, and add the DB name before the `?`:
   ```
   mongodb+srv://thapartalk:PASS@cluster0.xxxxx.mongodb.net/thapartalk?retryWrites=true&w=majority
   ```
   This is your **MONGO_URI**.

---

## 3. Brevo (OTP login emails) — without this, nobody can log in

1. Sign up → verify your account.
2. **Senders & IPs** → add and verify a sender email (your own email is fine to start,
   e.g. your Gmail — Brevo sends a confirm link).
3. **SMTP & API** → **SMTP** tab. Note:
   - `SMTP_HOST` = `smtp-relay.brevo.com`
   - `SMTP_PORT` = `587`
   - `SMTP_USER` = the login shown there (looks like `8xxxxx001@smtp-brevo.com`)
   - `SMTP_PASS` = the **SMTP key** (click "Generate a new SMTP key")
   - `MAIL_FROM` = `ThaparTalk <your-verified-sender@email.com>`

---

## 4. Generate the secrets (on your Mac, one time)

```
# JWT secret
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
# Email hash secret — SET ONCE, NEVER CHANGE (changing it logs everyone out forever)
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
# Push notification keys
npm run vapid
```

Keep these somewhere safe. You'll paste them into Render next.

---

## 5. Deploy on Render

1. Render → **New +** → **Blueprint** → connect GitHub → pick the `thapartalk` repo.
   (Render reads `render.yaml` and sets build/start commands + a 1 GB disk for uploads.)
2. It will ask for the secret env vars (the ones marked `sync: false`). Fill in:

   | Key | Value |
   |-----|-------|
   | `MONGO_URI` | from step 2 |
   | `JWT_SECRET` | first secret from step 4 |
   | `EMAIL_HASH_SECRET` | second secret from step 4 |
   | `ADMIN_EMAILS` | `hsingh20_be24@thapar.edu` (you become admin on first login) |
   | `SMTP_HOST` | `smtp-relay.brevo.com` |
   | `SMTP_PORT` | `587` |
   | `SMTP_USER` | from step 3 |
   | `SMTP_PASS` | the Brevo SMTP key |
   | `MAIL_FROM` | `ThaparTalk <your-verified-sender@email.com>` |
   | `VAPID_PUBLIC_KEY` | from `npm run vapid` |
   | `VAPID_PRIVATE_KEY` | from `npm run vapid` |
   | `VAPID_SUBJECT` | `mailto:hsingh20_be24@thapar.edu` |
   | `CONTACT_EMAIL` | an email students can reach you at |
   | `GRIEVANCE_OFFICER` | a name/email for the grievance page (can be you for now) |

3. **Create / Apply**. First build takes ~3–5 min. When it's live you get a URL like
   `https://thapartalk.onrender.com`.

> If you skip the Blueprint and make a plain Web Service instead, set:
> **Build Command:** `npm install && npm install --prefix server && npm install --prefix client && npm run build`
> **Start Command:** `npm start` · **Health Check Path:** `/api/health`

---

## 6. First login = you become admin

- Open the URL → sign up with **hsingh20_be24@thapar.edu** → you get an OTP email (Brevo).
- Because your email is in `ADMIN_EMAILS`, your account is an **admin** automatically.
- Pick your handle on the onboarding screen. Done — you'll see **Post & schedule** and **Mod queue**.

---

## 7. Load the launch content (after you've logged in once)

The scheduler runs inside the live server, but you push the posts from your Mac,
pointing at the **live** database:

```
cd ~/Downloads/thapartalk
MONGO_URI="<your Atlas MONGO_URI>" npm run schedule -- content-real30.txt
```

Check **Admin → Post & schedule → Upcoming** — you should see the 30 posts queued.
They go live on their own while the server is running.

---

## 8. Pre-launch checklist

- [ ] Open the site on your phone (not just laptop) — looks right, loads fast.
- [ ] OTP email actually arrives (check spam too). This is the #1 thing to verify.
- [ ] You can post, comment, upvote, open a snap, open Thapar Pact, open ThaparVoice.
- [ ] Rules / Privacy / Terms / Grievance pages open (CONTACT_EMAIL + GRIEVANCE_OFFICER set).
- [ ] Wiki "Welcome" page reads okay (edit it from the app if you want).
- [ ] 1–2 mods added (Mod queue → add a friend's handle) before the crowd comes.
- [ ] 30 posts queued.
- [ ] A short WhatsApp line ready + Founding Crew briefed to comment with their own accounts.

---

## 9. Right after launch

- Watch **Admin → stats** (`/admin`) for signups and daily actives.
- Once the campus is posting daily, set `SNAP_HOURS=24` in Render env and redeploy.
- Snaps/images live on the Render disk; they survive redeploys. Atlas holds everything else.

---

## Alternative host: Railway

Same idea. New Project → Deploy from GitHub → it auto-detects Node.
Set the same env vars. Start command `npm start`, build runs automatically.
Add a Volume mounted at `/app/server/uploads` so snaps persist.

---

## Custom domain (optional, later)

Buy a domain (e.g. `thapartalk.in` on Namecheap/Cloudflare) → in Render → Settings →
Custom Domains → add it → point the DNS record Render shows you. HTTPS is automatic.
Nothing in the code needs to change (same-origin).
