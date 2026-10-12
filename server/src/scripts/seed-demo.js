// Fills a LOCAL database with demo users and posts so you can see the UI with content.
// Refuses to run in production. Usage: npm run seed:demo
import mongoose from 'mongoose';
import { config } from '../config.js';
import { connectDb, seedBaseData } from '../db.js';
import { User } from '../models/User.js';
import { Post } from '../models/Post.js';
import { Comment } from '../models/Comment.js';
import { generateAvatarSeed } from '../lib/identity.js';
import { hotScore } from '../lib/ranking.js';

if (config.isProd) {
  console.error('seed:demo is for local development only');
  process.exit(1);
}

await connectDb();
await seedBaseData();

const handles = ['MidnightMaggi_21', 'SleepyOwl_42', 'BrokeTopper_07', 'ChillSamosa_88', 'LostFresher_13'];
const users = [];
for (const handle of handles) {
  users.push(
    await User.findOneAndUpdate(
      { handleLower: handle.toLowerCase() },
      {
        $setOnInsert: {
          emailHash: `demo-${handle}`, handle, avatarSeed: generateAvatarSeed(),
          onboarded: true, rulesAcceptedAt: new Date(), isOG: true, karma: Math.floor(Math.random() * 400),
        },
      },
      { upsert: true, new: true },
    ),
  );
}

const hoursAgo = (h) => new Date(Date.now() - h * 3600e3);
const demo = [
  { space: 'hostel-life', title: 'Which hostel has the worst mess food? Settle this once and for all', type: 'poll', poll: ['Hostel A', 'Hostel B', 'Hostel J', 'Hostel K'], score: 64, h: 3 },
  { space: 'night-canteen', title: 'Is any canteen still making maggi after 1 am?', body: 'Asking for a friend (me). Mid-sems tomorrow.', score: 31, h: 1 },
  { space: 'placements', title: 'OA experience: 2 DSA questions + 15 MCQs, 90 minutes', body: 'Q1 was sliding window, Q2 was a graph BFS with a twist. MCQs were OS and DBMS heavy. Practise the basics, not just hard LC.', score: 112, h: 20 },
  { space: 'confessions', title: "I've attended zero 8 am classes this sem and my attendance is somehow 76%", body: 'Not explaining how.', ghost: true, score: 203, h: 9 },
  { space: 'buy-sell', title: '[Selling] Cooler, used one summer — ₹2500', body: 'Works perfectly. Pick up from hostel. Comment if interested.', score: 9, h: 30 },
  { space: 'courses', title: 'Review: is the ML elective worth it?', body: 'Good if you like maths. Assignments are heavy but grading is fair. Start the project early.', score: 47, h: 50 },
  { space: 'academics', title: 'Library open till 2 am during end-sems — please make this permanent', body: 'It actually helped. Who do we ask?', score: 88, h: 70 },
];

for (const [i, d] of demo.entries()) {
  const exists = await Post.exists({ title: d.title });
  if (exists) continue;
  const createdAt = hoursAgo(d.h);
  const post = await Post.create({
    space: d.space,
    author: users[i % users.length]._id,
    isGhost: !!d.ghost,
    type: d.type || 'text',
    title: d.title,
    body: d.body || '',
    poll: d.poll ? { options: d.poll.map((text) => ({ text, votes: Math.floor(Math.random() * 40) })), totalVotes: 0, closesAt: new Date(Date.now() + 48 * 3600e3) } : undefined,
    ups: d.score,
    score: d.score,
    hotScore: hotScore(d.score, createdAt),
    createdAt,
  });
  if (post.poll) {
    post.poll.totalVotes = post.poll.options.reduce((s, o) => s + o.votes, 0);
    await post.save();
  }
  const c1 = await Comment.create({ post: post._id, author: users[(i + 1) % users.length]._id, path: '000001', depth: 0, body: 'This is so real 😭', ups: 12, score: 12 });
  await Comment.create({ post: post._id, author: users[(i + 2) % users.length]._id, parent: c1._id, path: '000001.000002', depth: 1, body: 'Fr. Someone should raise this with the warden.', ups: 4, score: 4 });
  await Comment.create({ post: post._id, author: users[(i + 3) % users.length]._id, isGhost: true, path: '000003', depth: 0, body: 'Hot take: it was better last year.', ups: 2, score: 2 });
  post.commentSeq = 3;
  post.commentCount = 3;
  await post.save();
}

console.log('Demo content ready.');
await mongoose.disconnect();
