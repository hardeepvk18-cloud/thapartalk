// Fills a LOCAL database with demo content so you can test the UI: every flair gets 5-10 posts
// spread over the past 14 days, with comment threads of varied size and depth.
//
//   npm run seed:demo            add demo content (safe to re-run: it clears old demo data first)
//   npm run seed:demo -- --clear remove all demo content and demo users
//
// Guards: never runs with NODE_ENV=production, and refuses remote databases (Atlas etc.) unless
// SEED_DEMO_REMOTE=yes is set — demo content must never reach the real platform.
import mongoose from 'mongoose';
import { config } from '../config.js';
import { connectDb, seedBaseData } from '../db.js';
import { User } from '../models/User.js';
import { Post } from '../models/Post.js';
import { Comment } from '../models/Comment.js';
import { Vote, PollVote, Save, Notification } from '../models/misc.js';
import { Petition, Signature } from '../models/Petition.js';
import { generateAvatarSeed } from '../lib/identity.js';
import { hotScore } from '../lib/ranking.js';

if (config.isProd) {
  console.error('seed:demo is for local development only');
  process.exit(1);
}
const isLocal = /^mongodb:\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(config.mongoUri);
if (!isLocal && process.env.SEED_DEMO_REMOTE !== 'yes') {
  console.error(
    'Refusing to seed demo content into a remote database.\n' +
      'Point MONGO_URI at a local MongoDB (mongodb://127.0.0.1:27017/thapartalk-dev) for testing.\n' +
      'If this remote database is a throwaway test database, re-run with SEED_DEMO_REMOTE=yes.',
  );
  process.exit(1);
}

const DEMO_PREFIX = 'demo-';

async function clearDemo() {
  const users = await User.find({ emailHash: { $regex: `^${DEMO_PREFIX}` } }, { _id: 1 }).lean();
  const ids = users.map((u) => u._id);
  const posts = await Post.find({ author: { $in: ids } }, { _id: 1 }).lean();
  const postIds = posts.map((p) => p._id);
  await Promise.all([
    Comment.deleteMany({ $or: [{ author: { $in: ids } }, { post: { $in: postIds } }] }),
    Vote.deleteMany({ $or: [{ user: { $in: ids } }, { target: { $in: postIds } }] }),
    PollVote.deleteMany({ $or: [{ user: { $in: ids } }, { post: { $in: postIds } }] }),
    Save.deleteMany({ post: { $in: postIds } }),
    Notification.deleteMany({ user: { $in: ids } }),
  ]);
  const petitions = await Petition.find({ createdBy: { $in: ids } }, { _id: 1 }).lean();
  await Signature.deleteMany({ $or: [{ user: { $in: ids } }, { petition: { $in: petitions.map((p) => p._id) } }] });
  await Petition.deleteMany({ _id: { $in: petitions.map((p) => p._id) } });
  await Post.deleteMany({ _id: { $in: postIds } });
  await User.deleteMany({ _id: { $in: ids } });
  return { users: ids.length, posts: postIds.length };
}

await connectDb();

if (process.argv.includes('--clear')) {
  const r = await clearDemo();
  console.log(`Removed ${r.posts} demo posts and ${r.users} demo users.`);
  await mongoose.disconnect();
  process.exit(0);
}

await seedBaseData();
await clearDemo();

// Deterministic randomness, so every run produces the same demo board.
let seed = 20261014;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (min, max) => min + Math.floor(rand() * (max - min + 1));
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const chance = (p) => rand() < p;

// ---------- Demo users ----------
const HANDLES = [
  'NightOwl_99', 'TIET_Coder', 'HostelJ_Ghost', 'COS_Watcher', 'MidnightMaggi_21', 'SleepyOwl_42', 'BrokeTopper_07',
  'ChillSamosa_88', 'LostFresher_13', 'LabRat_404', 'ProxyKing_00', 'CGPA_Survivor', 'ChaiAddict_77', 'BackbencherPro',
  'DeadlineDodger', 'MessCritic_5', 'LibraryLurker', 'PlacementPanic', 'Fresher_2029', 'SeniorWisdom_4', 'CycleThief_Victim',
  'QuietCoder_31', 'RainyPatiala', 'GhostOfHostelK',
];
const users = [];
for (const handle of HANDLES) {
  users.push(
    await User.create({
      emailHash: `${DEMO_PREFIX}${handle}`, handle, avatarSeed: generateAvatarSeed(), onboarded: true,
      rulesAcceptedAt: new Date(), isOG: chance(0.4), karma: int(5, 1400),
      hostel: pick(['Hostel A', 'Hostel B', 'Hostel J', 'Hostel K', 'Hostel M', '']), year: pick(['1st year', '2nd year', '3rd year', '4th year']),
    }),
  );
}

// ---------- Posts per flair (5-10 each) ----------
// Each entry: [title, body] or { title, body, poll: [...], ghost }
const POSTS = {
  query: [
    ['How do I get my ID card reissued?', 'Lost mine last week. Which office and what do I need to carry?'],
    ['Is the gym open on Sundays?', ''],
    ['Can 2nd years change their elective after registration closes?', 'Picked something by mistake, panicking a bit.'],
    ['Best way to get to Chandigarh airport for an early flight?', 'Flight at 7 am. Cab, bus, or just stay up all night?'],
    ['Where do I submit the scholarship form?', 'The notice says "concerned office" which is not helpful.'],
    ['Does the library let you take more than 3 books?', ''],
    ['Any printing shop open after 10 pm?', 'Assignment due at 9 am, printer in my wing is dead.'],
  ],
  discussion: [
    ['What is the darkest thing freshers are never told about Thapar?', 'Funny or painful, both welcome. No names.'],
    ['Things this college taught me that no syllabus does', 'One lesson per comment.'],
    ['Most overrated thing on campus?', 'Say it in one line. Fight in the replies.'],
    ['Most underrated thing on campus?', 'Yesterday was overrated, today be nice.'],
    { title: 'Where does most of your day actually go?', poll: ['Classes', 'Labs', 'Hostel room', 'Canteen', 'Phone 💀'] },
    ['If you ran the college for one day, what is your first order?', ''],
    ['Unpopular opinion thread', 'One take per comment. Vote on the takes, do not fight over them.'],
    ['Did anyone else hear that loud bang near the main gate last night?', 'Thought it was thunder but the sky was clear.'],
  ],
  academics: [
    { title: 'Mid-sem prep status, honestly?', poll: ['Done, revising', 'Halfway there', 'Just started', 'What mid-sems?'] },
    ['8 am class people, what is your record from bed to bench?', 'Mine is 6 minutes. Not proud.'],
    ['Which subject is scaring you the most this sem?', 'And if you cracked it, drop tips.'],
    ['Attendance is at 73%. How cooked am I?', 'Two weeks left in the cycle.'],
    ['Group project horror stories', 'Every group has that one person. No names.'],
    ['Anyone have a good way to study for open-book exams?', 'Turns out open book is harder.'],
  ],
  placements: [
    ['What is the placement scene this year? Honest updates only', 'Companies, cutoffs, roles. Label rumours as rumours.'],
    ['OA experience: 2 DSA + 15 MCQs in 90 minutes', 'Q1 sliding window, Q2 BFS with a twist. MCQs heavy on OS and DBMS.'],
    ['Low CGPA, what actually works?', 'Seniors who got through with under 7, how did you do it?'],
    ['Resume doubts thread', 'Ask here. Leave out names, roll numbers and phone numbers.'],
    { title: 'How many DSA problems a day are you doing?', poll: ['0 (it is fine)', '1-2', '3-5', '5+ (built different)'] },
    ['Interview went badly. How do you bounce back?', 'Froze on a question I had solved a week ago.'],
    ['Off-campus referrals: how did you ask?', 'Cold messaging feels awkward. What worked for you?'],
  ],
  'hostel-life': [
    { title: 'Worst hostel rule?', poll: ['Curfew timing', 'Guest entry', 'Mess timing', 'Cooking ban', 'All of them'] },
    ['Rate tonight’s mess dinner out of 5', 'Paneer was there, I will allow it.'],
    ['Weirdest roommate habit you have seen?', 'Funniest one wins. No names.'],
    ['Geyser has been cold for three days', 'Anyone else in the same wing?'],
    ['Best hostel room hack you have discovered', 'Storage, cooling, sleep, anything.'],
    ['WiFi in the hostel tonight is unusable', 'Speedtest gave me 0.4 Mbps. Is it just me?'],
  ],
  confessions: [
    { title: 'Haven’t seen the top floor of the library in three years', body: 'Not planning to either.', ghost: true },
    { title: 'Moment I thought I chose the wrong college, and the moment I knew I didn’t', body: 'Both happened in the same week.', ghost: true },
    { title: 'Closest proxy call ever', body: 'Prof looked up right as my friend said "present" in my voice.', ghost: true },
    { title: 'Late night overthinking thread', body: 'Say what is on your mind. Nobody judges here.', ghost: true },
    { title: 'I still don’t know what my branch actually does', body: '2nd year. Please do not tell my parents.', ghost: true },
    { title: 'Owe someone an apology but never said it', body: 'Writing it here helps a little.', ghost: true },
    { title: 'Spent my entire month’s budget in the first week', body: 'Living on maggi and hope.', ghost: true },
  ],
  memes: [
    ['Describe your semester in one movie title', 'Best answer gets pinned.'],
    ['Caption this: 8 am lab, then a 9 am quiz', ''],
    ['Thapar life as a meme template', 'Name the template or post the meme.'],
    ['When the attendance portal finally loads at 74.9%', ''],
    ['Me explaining to my parents why the CGPA dropped', ''],
  ],
  events: [
    ['Which clubs are actually worth joining?', 'Name the club, what you do, how much time it takes.'],
    ['What is happening on campus this weekend?', 'Post events, matches, club programs.'],
    ['Best fest memory?', 'Seniors, share. Photos of the crowd only, no single faces.'],
    { title: 'Going to the fest this year?', poll: ['Every day', 'Only the main night', 'Maybe', 'Going home'] },
    ['Inter-hostel cricket: who is winning this year?', 'Predictions in the comments.'],
  ],
  'night-canteen': [
    ['It is 11:30 and I am hungry. What is open right now?', ''],
    { title: 'Your go-to night canteen order?', poll: ['Maggi', 'Paratha', 'Sandwich', 'Cold coffee', 'Momos'] },
    ['The 2 am truth', 'Studying, reels, or staring at the ceiling?'],
    ['Is the queue at the night canteen always this long?', 'Waited 35 minutes for a paratha.'],
    ['Underrated night canteen item?', 'Not maggi. Everyone knows maggi.'],
  ],
  'buy-sell': [
    ['[Selling] Cooler, used one summer — ₹2500', 'Works perfectly. Pick up from hostel.'],
    ['[Buying] Drafter for ED, cheap', 'Any first-year leftovers?'],
    ['[Selling] Cycle with lock — ₹1800', 'Brakes fixed last month.'],
    ['Buy/Sell megathread: what are you selling, what do you need?', 'Price in the comment.'],
    ['[Selling] Mattress and pillow — ₹600', 'Graduating, need it gone by Sunday.'],
  ],
  'lost-found': [
    ['Lost: black umbrella near the library', 'Has a small tear on one side.'],
    ['Found: ID card outside the canteen', 'Kept it at the hostel desk.'],
    ['Lost & Found megathread', 'What, where, when. Talk in the comments.'],
    ['Lost: AirPods case in LT', 'Left it after the 10 am lecture.'],
    ['Strangest thing you have ever lost on campus?', 'An entire cycle, for me.'],
  ],
  courses: [
    ['Review: is the ML elective worth it?', 'Good if you like maths. Assignments heavy, grading fair.'],
    ['Which elective surprised you, good or bad?', 'Workload, grading, would you take it again.'],
    ['Heaviest course this sem?', 'Assignments, quizzes, labs. Warn the juniors.'],
    ['Review: technical writing course', 'Easy if you attend. Painful if you do not.'],
    ['Free-CGPA electives, do they exist?', 'Asking for the whole batch.'],
  ],
};

const COMMENTS = [
  'This is so real 😭', 'Same here, thought it was just me.', 'Strongly disagree, but respect.', 'Seniors please answer this one',
  'Bookmarking this thread.', 'Happened to me last sem too.', 'Underrated post.', 'Who else is reading this at 2 am',
  'This deserves to be pinned.', 'Ask at the hostel office, they sorted it for me.', 'Hard agree.', 'Can confirm.',
  'Okay but why is this so accurate', 'The comments are better than the post 😂', 'Lol no.', 'Someone should raise this officially.',
  'Bro said it like it is', 'Respectfully, skill issue.', 'Adding to this: start early.', 'Following for updates.',
];
const REPLIES = [
  'Exactly what I was thinking.', 'Nah, it was better last year.', 'Source?', 'Fr fr', 'This 👆', 'Same thing happened to my roommate.',
  'Not always, depends on the sem.', 'Ok this made me laugh', 'Agreed, but it is getting better.', 'Where do I sign up',
];

// ---------- Build ----------
const DAY = 864e5;
const now = Date.now();
let posts = 0;
let comments = 0;

for (const [space, entries] of Object.entries(POSTS)) {
  for (const raw of entries) {
    const e = Array.isArray(raw) ? { title: raw[0], body: raw[1] } : raw;
    const createdAt = new Date(now - rand() * 14 * DAY);
    const author = pick(users);
    // Mostly small numbers, a few big ones.
    const score = chance(0.15) ? int(80, 260) : chance(0.4) ? int(15, 80) : int(1, 15);
    const ghost = e.ghost || (space !== 'buy-sell' && chance(0.12));

    const post = await Post.create({
      space, author: author._id, isGhost: !!ghost, type: e.poll ? 'poll' : 'text', title: e.title, body: e.body || '',
      poll: e.poll ? { options: e.poll.map((text) => ({ text, votes: int(3, 60) })), totalVotes: 0, closesAt: new Date(createdAt.getTime() + (chance(0.5) ? 1 : 30) * DAY) } : undefined,
      ups: score, score, hotScore: hotScore(score, createdAt), createdAt, updatedAt: createdAt,
    });
    if (post.poll) post.poll.totalVotes = post.poll.options.reduce((s, o) => s + o.votes, 0);

    // 2 comments for most, 4-5 for some, 8-10 for a few busy threads.
    const n = chance(0.15) ? int(8, 10) : chance(0.45) ? int(4, 5) : 2;
    const made = [];
    let seq = 0;
    for (let i = 0; i < n; i += 1) {
      seq += 1;
      const segment = seq.toString(36).padStart(6, '0');
      const parent = made.length && chance(0.45) ? pick(made.filter((c) => c.depth < 3)) : null;
      const at = new Date(Math.min(now - 60e3, createdAt.getTime() + rand() * 2 * DAY + i * 60e3));
      const cScore = int(0, 40);
      const c = await Comment.create({
        post: post._id, author: pick(users)._id, parent: parent?._id ?? null,
        path: parent ? `${parent.path}.${segment}` : segment, depth: parent ? parent.depth + 1 : 0,
        isGhost: chance(0.1), body: parent ? pick(REPLIES) : pick(COMMENTS), ups: cScore, score: cScore, createdAt: at, updatedAt: at,
      });
      made.push(c);
    }
    post.commentSeq = seq;
    post.commentCount = n;
    await post.save();
    posts += 1;
    comments += n;
  }
}

// ---------- Petitions (display counts only: demo has 24 users, so counts are set directly) ----------
const PETITIONS = [
  { title: 'Keep the library open till 2 am during end-sems', ask: 'Extend library hours to 2 am for the two weeks before and during end-semester exams.', category: 'academics', count: 642, status: 'live' },
  { title: 'Hot water in all hostel wings from 6 to 9 am', ask: 'Fix the geysers before winter and keep hot water running every morning.', category: 'hostel', count: 1184, status: 'live', reached: true, updates: [{ type: 'submitted', text: 'Report submitted to the DOAA office.' }] },
  { title: 'Publish the mess menu a week in advance', ask: 'Put the weekly mess menu on the notice board and online every Sunday.', category: 'mess', count: 87, status: 'live' },
  { title: 'More dustbins near the canteens', ask: 'Add covered dustbins outside every canteen.', category: 'facilities', count: 1020, status: 'closed', reached: true, updates: [{ type: 'resolved', text: 'New dustbins were installed this week.' }] },
  { title: 'Allow cooking in hostel common rooms', ask: 'Let each wing have one induction cooktop in the common room.', category: 'hostel', count: 0, status: 'pending' },
];
for (const [i, d] of PETITIONS.entries()) {
  const createdAt = new Date(now - (i + 2) * 2 * DAY);
  const pet = await Petition.create({
    title: d.title, ask: d.ask, body: '', category: d.category, createdBy: users[i]._id, status: d.status, reviewedBy: 'demo',
    signatureCount: d.count, goalReachedAt: d.reached ? new Date(now - DAY) : undefined, verifyCode: `DE${String(i).padStart(2, '0')}C0DE`.slice(0, 8),
    updates: (d.updates || []).map((u) => ({ ...u, by: 'demo', at: new Date(now - DAY / 2) })), createdAt,
  });
  if (d.status !== 'pending') {
    for (const u of users.slice(0, int(3, 8))) {
      await Signature.create({ petition: pet._id, user: u._id, hostel: u.hostel, year: u.year, comment: chance(0.5) ? pick(COMMENTS) : undefined });
    }
  }
}

console.log(`Demo board ready: ${users.length} demo users, ${posts} posts across ${Object.keys(POSTS).length} flairs, ${comments} comments, ${PETITIONS.length} petitions.`);
console.log('Remove it any time with: npm run seed:demo -- --clear');
await mongoose.disconnect();
