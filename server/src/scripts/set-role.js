// Usage: npm run set-role -- someone@thapar.edu mod|admin|user
// Looks the user up by email hash, so it works without the raw email ever being stored.
import mongoose from 'mongoose';
import { connectDb } from '../db.js';
import { User } from '../models/User.js';
import { hashEmail, isAllowedEmail } from '../lib/identity.js';

const [email, role] = process.argv.slice(2);
if (!email || !['user', 'mod', 'admin'].includes(role)) {
  console.error('Usage: npm run set-role -- <college email> <user|mod|admin>');
  process.exit(1);
}
if (!isAllowedEmail(email)) {
  console.error('That is not an allowed college email');
  process.exit(1);
}

await connectDb();
const user = await User.findOneAndUpdate({ emailHash: hashEmail(email) }, { $set: { role } }, { new: true });
console.log(user ? `${user.handle} is now ${role}` : 'No account for that email yet — they need to log in once first.');
await mongoose.disconnect();
