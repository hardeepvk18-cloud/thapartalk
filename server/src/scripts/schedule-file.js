// Schedules a whole bulk file straight into the database, same checks as the admin panel's bulk box.
//
//   npm run schedule -- launch-posts.txt               lines whose time has passed are skipped
//   npm run schedule -- launch-posts.txt --past=now    ...or posted right away instead
//   npm run schedule -- launch-posts.txt --dry-run     check only, save nothing
//   npm run schedule -- launch-posts.txt --as=you@thapar.edu   needed only if there are several admins
//   npm run schedule -- launch-posts.txt --replace    first cancel your not-yet-published posts in this file's time range
//
// Safe to run twice: a line with the same title and time is never scheduled again.
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { connectDb } from '../db.js';
import { User } from '../models/User.js';
import { ScheduledPost } from '../models/ScheduledPost.js';
import { hashEmail } from '../lib/identity.js';
import { planBulk } from '../lib/adminSchedule.js';
import { parseBulkLines } from '../lib/bulkSchedule.js';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const flag = (name) => args.find((a) => a.startsWith(`--${name}`))?.split('=')[1] ?? (args.includes(`--${name}`) ? true : undefined);
if (!file) {
  console.error('Usage: npm run schedule -- <file> [--past=now] [--dry-run] [--replace] [--as=admin@thapar.edu]');
  process.exit(1);
}

// npm runs this from server/, so read the path from wherever the command was typed.
const full = path.resolve(process.env.INIT_CWD || process.cwd(), file);
if (!fs.existsSync(full)) {
  console.error(`No file at ${full}`);
  process.exit(1);
}
const text = fs.readFileSync(full, 'utf8');

await connectDb();
try {
  let admin;
  if (typeof flag('as') === 'string') {
    admin = await User.findOne({ emailHash: hashEmail(flag('as')), role: 'admin' });
    if (!admin) throw new Error('That email is not an admin account');
  } else {
    const admins = await User.find({ role: 'admin', desk: { $exists: false } }).limit(2);
    if (admins.length !== 1) throw new Error(admins.length ? 'More than one admin: add --as=your@thapar.edu' : 'No admin yet: run npm run set-role -- <email> admin first');
    admin = admins[0];
  }

  const past = flag('past') === 'now' ? 'now' : 'skip';
  // With --replace, check the file first so a bad line never leaves you with the old posts cancelled and no new ones.
  const precheck = flag('replace') ? await planBulk(admin, text, { past }) : { errors: [] };
  if (flag('replace') && !flag('dry-run') && !precheck.errors.length) {
    // Only the time window matters here, so accept any flair/identity while reading it.
    const { items } = parseBulkLines(text, { identities: { includes: () => true }, spaces: { includes: () => true } });
    if (items.length) {
      const times = items.map((i) => i.publishAt.getTime());
      const r = await ScheduledPost.updateMany(
        { createdBy: admin._id, status: 'pending', publishAt: { $gte: new Date(Math.min(...times)), $lte: new Date(Math.max(...times)) } },
        { $set: { status: 'cancelled' } },
      );
      console.log(`Cancelled ${r.modifiedCount} earlier scheduled posts in this time range.`);
    }
  }

  const { docs, errors, skipped } = precheck.errors.length ? precheck : await planBulk(admin, text, { past });

  if (errors.length) {
    console.error(`\nNothing was scheduled. Fix ${errors.length} ${errors.length === 1 ? 'line' : 'lines'}:`);
    for (const e of errors) console.error(`  line ${e.line}: ${e.message}`);
    process.exitCode = 1;
  } else {
    for (const s of skipped) console.log(`  skipped line ${s.line} (${s.reason}): ${s.title}`);
    const fmt = (d) => d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
    if (flag('dry-run')) {
      console.log(`\nDry run: ${docs.length} posts would be scheduled, ${skipped.length} skipped. Nothing saved.`);
    } else if (docs.length) {
      await ScheduledPost.insertMany(docs);
      const times = docs.map((d) => d.publishAt).sort((a, b) => a - b);
      console.log(`\nScheduled ${docs.length} posts as ${admin.handle}, from ${fmt(times[0])} to ${fmt(times.at(-1))}. ${skipped.length} skipped.`);
      console.log('They go live by themselves while the server is running. See them in Admin → Post & schedule.');
    } else {
      console.log(`\nNothing new to schedule (${skipped.length} skipped).`);
    }
  }
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
