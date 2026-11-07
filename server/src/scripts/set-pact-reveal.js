// Set the reveal date for the current (or a given) Pact cycle.
//   npm run pact:reveal -- 2026-11-15            (reveal at 8 pm IST that day, current cycle)
//   npm run pact:reveal -- 2026-11-15 2026-11     (explicit cycle id)
// The cycle stays "open"; you still press "Run matching" in the admin when you want results out.
import mongoose from 'mongoose';
import { connectDb } from '../db.js';
import { PactCycle } from '../models/Pact.js';
import { cycleIdFor } from '../lib/pact.js';
import { PACT_REVEAL_HOUR_IST } from '../constants.js';

const [day, cycleArg] = process.argv.slice(2);
if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) {
  console.error('Usage: npm run pact:reveal -- <YYYY-MM-DD> [cycle id YYYY-MM]');
  process.exit(1);
}
const cycleId = cycleArg || cycleIdFor();
const revealAt = new Date(`${day}T${String(PACT_REVEAL_HOUR_IST).padStart(2, '0')}:00:00+05:30`);

await connectDb();
await PactCycle.updateOne(
  { _id: cycleId },
  { $set: { revealAt }, $setOnInsert: { _id: cycleId, status: 'open' } },
  { upsert: true },
);
const cycle = await PactCycle.findById(cycleId).lean();
console.log(`Cycle ${cycleId}: reveal set to ${revealAt.toString()} (status: ${cycle.status}).`);
await mongoose.disconnect();
