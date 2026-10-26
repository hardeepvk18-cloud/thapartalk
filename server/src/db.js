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

export async function connectDb(uri = config.mongoUri) {
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri);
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
