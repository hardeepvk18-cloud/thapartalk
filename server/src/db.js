import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { config } from './config.js';
import { SPACES, CANTEENS, WIKI_SEED, DESKS, LAUNCH_PETITIONS } from './constants.js';
import { User } from './models/User.js';
import { generateAvatarSeed } from './lib/identity.js';
import { WikiPage } from './models/misc.js';
import { Space } from './models/Space.js';
import { Canteen } from './models/Canteen.js';
import { Petition } from './models/Petition.js';

export async function connectDb(uri = config.mongoUri, { retries = 6 } = {}) {
  mongoose.set('strictQuery', true);
  const opts = {
    // The shared M0 tier throttles when too many connections pile up (we also share it with other
    // apps), which shows up as "tlsv1 alert internal error / ResetPool". A small pool keeps us well
    // under its limit, and we retry the handshake a few times so one reset never crashes boot.
    maxPoolSize: 8,
    minPoolSize: 0,
    serverSelectionTimeoutMS: 15000,
    socketTimeoutMS: 45000,
  };
  for (let attempt = 1; ; attempt += 1) {
    try {
      await mongoose.connect(uri, opts);
      if (attempt > 1) console.log(`Mongo connected on attempt ${attempt}.`);
      return;
    } catch (err) {
      if (attempt >= retries) throw err;
      const wait = Math.min(2000 * attempt, 12000);
      console.error(`Mongo connect failed (attempt ${attempt}/${retries}): ${err.message}. Retrying in ${wait}ms…`);
      await new Promise((r) => { setTimeout(r, wait); });
    }
  }
}

export async function seedBaseData() {
  await Promise.all([
    ...SPACES.map((s, order) =>
      Space.updateOne(
        { slug: s.slug },
        { $set: { ...s, order, ghostDefault: !!s.ghostDefault, allowContact: !!s.allowContact } },
        { upsert: true },
      ),
    ),
    ...CANTEENS.map((c, order) =>
      Canteen.updateOne({ slug: c.slug }, { $set: { name: c.name, area: c.area, order } }, { upsert: true }),
    ),
    // Insert-only: never overwrite a page mods have edited.
    ...WIKI_SEED.map((w) =>
      WikiPage.updateOne({ slug: w.slug }, { $setOnInsert: { title: w.title, body: w.body, updatedBy: 'setup' } }, { upsert: true }),
    ),
    ...DESKS.map((d) =>
      User.updateOne(
        { emailHash: `desk:${d.slug}` },
        { $setOnInsert: { handle: d.handle, handleLower: d.handle.toLowerCase(), avatarSeed: generateAvatarSeed(), desk: d.slug, onboarded: true, rulesAcceptedAt: new Date() } },
        { upsert: true },
      ).catch((err) => {
        // A student already owns this handle: skip the desk instead of crashing startup.
        if (err.code === 11000) console.warn(`Desk ${d.handle} not created: handle already taken`);
        else throw err;
      }),
    ),
  ]);

  // Drop any flairs that were removed from SPACES, so they vanish from the sidebar and composer.
  // Existing posts in a removed flair stay readable; they just show the slug as a plain label.
  await Space.deleteMany({ slug: { $nin: SPACES.map((s) => s.slug) } });

  // Seed the launch petitions, live, from Campus_Desk. Insert-only: never re-creates one that
  // exists, never touches its signatures. Real students sign them — no fake signatures seeded.
  const campusDesk = await User.findOne({ emailHash: 'desk:campus-desk' }, { _id: 1 });
  if (campusDesk) {
    for (const p of LAUNCH_PETITIONS) {
      await Petition.updateOne(
        { title: p.title },
        {
          $setOnInsert: {
            ...p,
            createdBy: campusDesk._id,
            status: 'live',
            goal: 1000,
            signatureCount: 0,
            verifyCode: crypto.randomBytes(4).toString('hex').toUpperCase(),
          },
        },
        { upsert: true },
      );
    }
  }
}
