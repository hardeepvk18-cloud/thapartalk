// Delete a petition (and its signatures) straight from the database.
//   List all:   npm run petition:del
//   Delete one: npm run petition:del -- <petition id | part of its title>
// There is no delete button in the app on purpose; this is an admin-only one-off tool.
import mongoose from 'mongoose';
import { connectDb } from '../db.js';
import { Petition, Signature } from '../models/Petition.js';

const arg = process.argv.slice(2).join(' ').trim();

await connectDb();

if (!arg) {
  const all = await Petition.find({}).sort({ _id: -1 }).lean();
  if (!all.length) {
    console.log('No petitions in this database.');
  } else {
    console.log(`\n${all.length} petition(s):\n`);
    for (const p of all) {
      console.log(`  ${p._id}  [${p.status}]  ${p.signatureCount} signs  —  ${p.title}`);
    }
    console.log('\nTo delete:  npm run petition:del -- <id or part of the title>\n');
  }
  await mongoose.disconnect();
  process.exit(0);
}

// Find by exact ObjectId, else by a case-insensitive title match.
let target = null;
if (/^[a-f0-9]{24}$/i.test(arg)) {
  target = await Petition.findById(arg);
}
if (!target) {
  const matches = await Petition.find({ title: { $regex: arg, $options: 'i' } });
  if (matches.length > 1) {
    console.error(`"${arg}" matches ${matches.length} petitions — be more specific or use the id:`);
    for (const p of matches) console.error(`  ${p._id}  ${p.title}`);
    await mongoose.disconnect();
    process.exit(1);
  }
  target = matches[0];
}
if (!target) {
  console.error(`No petition found for "${arg}". Run with no argument to list them.`);
  await mongoose.disconnect();
  process.exit(1);
}

const sigs = await Signature.deleteMany({ petition: target._id });
await Petition.deleteOne({ _id: target._id });
console.log(`Deleted petition "${target.title}" (${target._id}) and ${sigs.deletedCount} signature(s).`);
await mongoose.disconnect();
