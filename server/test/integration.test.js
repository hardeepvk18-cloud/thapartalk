// Full API flows against a real MongoDB.
// Uses MONGO_URL_TEST if set, otherwise downloads a throwaway MongoDB via mongodb-memory-server.
// If neither is possible (e.g. offline), the suite is skipped rather than failed.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import request from 'supertest';

let mongo = null;
let uri = process.env.MONGO_URL_TEST;
let skip = false;
if (!uri) {
  try {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    mongo = await MongoMemoryServer.create();
    uri = mongo.getUri();
  } catch (err) {
    skip = `no MongoDB available (${err.message.split('\n')[0]})`;
  }
}

const { createApp } = await import('../src/app.js');
const { connectDb, seedBaseData } = await import('../src/db.js');
const { resetRateLimits } = await import('../src/middleware/rateLimit.js');
const { User } = await import('../src/models/User.js');
const { config } = await import('../src/config.js');

const app = createApp();

before(async () => {
  if (skip) return;
  await connectDb(uri);
  await mongoose.connection.db.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  await seedBaseData();
});

after(async () => {
  if (skip) return;
  await mongoose.disconnect();
  await mongo?.stop();
});

let counter = 0;
/** Signs up a fresh user through the real OTP flow and returns a supertest agent holding their session. */
async function newMember({ onboard = true } = {}) {
  resetRateLimits();
  const agent = request.agent(app);
  const email = `student${++counter}_be24@thapar.edu`;
  const r1 = await agent.post('/api/auth/request-otp').send({ email });
  assert.equal(r1.status, 200, JSON.stringify(r1.body));
  const r2 = await agent.post('/api/auth/verify-otp').send({ email, code: r1.body.devCode });
  assert.equal(r2.status, 200, JSON.stringify(r2.body));
  if (onboard) {
    const r3 = await agent.patch('/api/users/me').send({ acceptRules: true });
    assert.equal(r3.status, 200, JSON.stringify(r3.body));
  }
  agent.handle = r2.body.user.handle;
  agent.email = email;
  return agent;
}

async function makePost(agent, overrides = {}) {
  const res = await agent.post('/api/posts').send({ space: 'hostel-life', type: 'text', title: 'Mess food today?', body: 'Thoughts?', ...overrides });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.post;
}

const opts = { skip };

test('signup: OTP login, one-time code, onboarding gate', opts, async () => {
  const agent = request.agent(app);
  const email = 'fresh_be24@thapar.edu';
  const { body } = await agent.post('/api/auth/request-otp').send({ email });
  assert.match(body.devCode, /^\d{6}$/);

  const wrong = await agent.post('/api/auth/verify-otp').send({ email, code: body.devCode === '000000' ? '111111' : '000000' });
  assert.equal(wrong.status, 400);

  const ok = await agent.post('/api/auth/verify-otp').send({ email, code: body.devCode });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.user.onboarded, false);
  assert.equal(ok.body.user.email, undefined);

  const reuse = await request(app).post('/api/auth/verify-otp').send({ email, code: body.devCode });
  assert.equal(reuse.status, 400, 'a code works only once');

  const blocked = await agent.post('/api/posts').send({ space: 'hostel-life', type: 'text', title: 'hello there' });
  assert.equal(blocked.status, 403, 'must accept rules before posting');

  const noRules = await agent.patch('/api/users/me').send({ hostel: 'Hostel J' });
  assert.equal(noRules.status, 400);

  const done = await agent.patch('/api/users/me').send({ acceptRules: true, hostel: 'Hostel J' });
  assert.equal(done.body.user.onboarded, true);
});

test('the raw email is never stored', opts, async () => {
  const agent = await newMember();
  const raw = await mongoose.connection.db.collection('users').findOne({ handleLower: agent.handle.toLowerCase() });
  assert.ok(!JSON.stringify(raw).includes(agent.email));
  assert.ok(!JSON.stringify(raw).includes(agent.email.split('@')[0]));
});

test('handles are unique, case-insensitively', opts, async () => {
  const a = await newMember();
  const b = await newMember();
  const res = await b.patch('/api/users/me').send({ handle: a.handle.toUpperCase() });
  assert.equal(res.status, 409);
});

test('create post, read feed, auto-upvote', opts, async () => {
  const agent = await newMember();
  const post = await makePost(agent, { title: 'Feed test post' });
  assert.equal(post.score, 1);
  assert.equal(post.myVote, 1);
  assert.equal(post.author.handle, agent.handle);

  const feed = await agent.get('/api/posts?sort=new');
  assert.ok(feed.body.posts.some((p) => p.id === post.id));
});

test('automod rejects personal info with highlighted matches', opts, async () => {
  const agent = await newMember();
  const res = await agent.post('/api/posts').send({ space: 'hostel-life', type: 'text', title: 'Call him', body: 'his number is 98765 43210' });
  assert.equal(res.status, 422);
  assert.equal(res.body.matches[0].type, 'phone');
  assert.equal(res.body.matches[0].field, 'body');

  const sell = await agent.post('/api/posts').send({ space: 'buy-sell', type: 'text', title: 'Cooler ₹2500', body: 'call 9876543210' });
  assert.equal(sell.status, 201, 'sellers may share their number in Buy/Sell');

  const ghostSell = await agent.post('/api/posts').send({ space: 'buy-sell', type: 'text', title: 'Cycle ₹1500', body: 'call 9876543210', isGhost: true });
  assert.equal(ghostSell.status, 422, 'but not anonymously');
});

test('mods can block names; automod then rejects them', opts, async () => {
  const mod = await newMember();
  await User.updateOne({ handleLower: mod.handle.toLowerCase() }, { role: 'mod' });
  assert.equal((await mod.post('/api/mod/terms').send({ term: 'Rahul Verma' })).status, 201);
  const user = await newMember();
  const res = await user.post('/api/posts').send({ space: 'hostel-life', type: 'text', title: 'Saw rahul verma at the canteen' });
  assert.equal(res.status, 422);
  assert.equal(res.body.matches[0].type, 'blocked_term');
});

test('ghost posts hide the author everywhere, rate-limited per day', opts, async () => {
  const agent = await newMember();
  const viewer = await newMember();
  const ghost = await makePost(agent, { space: 'confessions', title: 'A ghost confession', isGhost: true });
  assert.equal(ghost.author, null);
  assert.equal(ghost.isMine, true);

  const seen = (await viewer.get(`/api/posts/${ghost.id}`)).body.post;
  assert.equal(seen.author, null);
  assert.equal(seen.isMine, false);
  assert.ok(!JSON.stringify(seen).includes(agent.handle));

  const profile = await viewer.get(`/api/users/${agent.handle}`);
  assert.ok(!profile.body.posts.some((p) => p.id === ghost.id), 'ghost posts are not on the profile');

  for (let i = 1; i < config.ghostPostsPerDay; i++) await makePost(agent, { space: 'confessions', title: `ghost ${i}`, isGhost: true });
  const over = await agent.post('/api/posts').send({ space: 'confessions', type: 'text', title: 'one too many', isGhost: true });
  assert.equal(over.status, 429);
});

test('votes: toggle, switch, idempotent, karma', opts, async () => {
  const author = await newMember();
  const voter = await newMember();
  const post = await makePost(author);
  const vote = (value) => voter.post('/api/votes').send({ targetType: 'post', targetId: post.id, value });

  assert.equal((await vote(1)).body.score, 2);
  assert.equal((await vote(1)).body.score, 2, 'same vote twice counts once');
  assert.equal((await vote(-1)).body.score, 0, 'switching up→down moves by 2');
  assert.equal((await vote(0)).body.score, 1, 'clearing restores');

  await vote(1);
  const me = await author.get('/api/auth/me');
  assert.equal(me.body.user.karma, 1, 'author karma follows other people’s votes only');
});

test('votes: concurrent duplicate requests count once', opts, async () => {
  const author = await newMember();
  const voter = await newMember();
  const post = await makePost(author);
  await Promise.all(Array.from({ length: 10 }, () => voter.post('/api/votes').send({ targetType: 'post', targetId: post.id, value: 1 })));
  const fresh = await voter.get(`/api/posts/${post.id}`);
  assert.equal(fresh.body.post.score, 2);
  assert.equal(fresh.body.post.myVote, 1);
});

test('hot feed ranks a heavily upvoted post above a newer quiet one', opts, async () => {
  const author = await newMember();
  const popular = await makePost(author, { space: 'academics', title: 'Popular one' });
  for (let i = 0; i < 6; i++) {
    const v = await newMember();
    await v.post('/api/votes').send({ targetType: 'post', targetId: popular.id, value: 1 });
  }
  await makePost(author, { space: 'academics', title: 'Quiet newer one' });
  const feed = await author.get('/api/posts?space=academics&sort=hot');
  assert.equal(feed.body.posts[0].id, popular.id);
});

test('feed pagination with cursors has no duplicates', opts, async () => {
  const agent = await newMember();
  for (let i = 0; i < 7; i++) {
    resetRateLimits();
    await makePost(agent, { space: 'courses', title: `Course review ${i}` });
  }
  const seen = new Set();
  let cursor = null;
  for (let page = 0; page < 5; page++) {
    const res = await agent.get(`/api/posts?space=courses&sort=new&limit=3${cursor ? `&cursor=${cursor}` : ''}`);
    for (const p of res.body.posts) {
      assert.ok(!seen.has(p.id), 'duplicate across pages');
      seen.add(p.id);
    }
    cursor = res.body.nextCursor;
    if (!cursor) break;
  }
  assert.equal(seen.size, 7);
});

test('nested comments come back in thread order with OP and ghost handling', opts, async () => {
  const op = await newMember();
  const other = await newMember();
  const post = await makePost(op);
  const c1 = (await other.post(`/api/posts/${post.id}/comments`).send({ body: 'first' })).body.comment;
  const c2 = (await other.post(`/api/posts/${post.id}/comments`).send({ body: 'second' })).body.comment;
  const r1 = (await op.post(`/api/posts/${post.id}/comments`).send({ body: 'reply to first', parentId: c1.id })).body.comment;
  const r2 = (await other.post(`/api/posts/${post.id}/comments`).send({ body: 'ghost reply', parentId: r1.id, isGhost: true })).body.comment;

  assert.equal(r1.depth, 1);
  assert.equal(r2.depth, 2);
  assert.equal(r1.isOP, true);
  assert.equal(r2.author, null);

  const list = (await other.get(`/api/posts/${post.id}/comments`)).body.comments.map((c) => c.id);
  assert.deepEqual(list, [c1.id, r1.id, r2.id, c2.id]);

  const notes = (await other.get('/api/notifications')).body.notifications;
  assert.ok(notes.some((n) => n.type === 'reply' && n.text.startsWith(op.handle)), 'reply notification sent');

  const p = (await op.get(`/api/posts/${post.id}`)).body.post;
  assert.equal(p.commentCount, 4);
});

test('deleting a comment keeps its replies', opts, async () => {
  const a = await newMember();
  const post = await makePost(a);
  const parent = (await a.post(`/api/posts/${post.id}/comments`).send({ body: 'parent' })).body.comment;
  await a.post(`/api/posts/${post.id}/comments`).send({ body: 'child', parentId: parent.id });
  assert.equal((await a.delete(`/api/comments/${parent.id}`)).status, 200);
  const list = (await a.get(`/api/posts/${post.id}/comments`)).body.comments;
  assert.equal(list[0].status, 'deleted');
  assert.equal(list[0].body, null);
  assert.equal(list[1].body, 'child');
});

test('polls: one vote per user, counts update', opts, async () => {
  const author = await newMember();
  const voter = await newMember();
  const post = await makePost(author, { type: 'poll', title: 'Best hostel?', poll: { options: ['A', 'B', 'J'], durationHours: 24 } });
  const r1 = await voter.post(`/api/posts/${post.id}/poll-vote`).send({ option: 2 });
  assert.equal(r1.status, 200);
  assert.equal(r1.body.post.poll.options[2].votes, 1);
  assert.equal(r1.body.post.poll.myVote, 2);
  const r2 = await voter.post(`/api/posts/${post.id}/poll-vote`).send({ option: 0 });
  assert.equal(r2.status, 409);
});

test('flags: auto-hold at threshold, logged publicly, mod removes with a rule', opts, async () => {
  const author = await newMember();
  const post = await makePost(author, { title: 'Spicy take' });

  const flaggers = [];
  for (let i = 0; i < config.flagThreshold; i++) flaggers.push(await newMember());
  for (const [i, f] of flaggers.entries()) {
    const res = await f.post('/api/flags').send({ targetType: 'post', targetId: post.id, reason: 'harassment' });
    assert.equal(res.status, 200);
    assert.equal(res.body.held, i === config.flagThreshold - 1);
  }
  assert.equal((await flaggers[0].post('/api/flags').send({ targetType: 'post', targetId: post.id, reason: 'spam' })).status, 404, 'held posts are out of circulation');

  const outsider = await newMember();
  assert.equal((await outsider.get(`/api/posts/${post.id}`)).status, 404, 'held posts are hidden from others');
  assert.equal((await author.get(`/api/posts/${post.id}`)).body.post.status, 'held', 'but visible to the author');

  const feed = await outsider.get('/api/posts?sort=new&limit=50');
  assert.ok(!feed.body.posts.some((p) => p.id === post.id));

  const mod = await newMember();
  await User.updateOne({ handleLower: mod.handle.toLowerCase() }, { role: 'mod' });
  const queue = await mod.get('/api/mod/queue');
  const item = queue.body.items.find((i) => i.id === post.id);
  assert.equal(item.flags.reasons.harassment, config.flagThreshold);
  assert.equal(item.author, author.handle);

  const noRule = await mod.post('/api/mod/action').send({ targetType: 'post', targetId: post.id, action: 'remove' });
  assert.equal(noRule.status, 400, 'removals must cite a rule');

  const removed = await mod.post('/api/mod/action').send({ targetType: 'post', targetId: post.id, action: 'remove', rule: 2, banDays: 1 });
  assert.equal(removed.status, 200);

  const log = (await request(app).get('/api/modlog')).body.entries;
  assert.equal(log[0].action, 'remove');
  assert.equal(log[0].rule, 2);
  assert.equal(log[0].banned, true);
  assert.ok(log.some((e) => e.action === 'auto_hold' && e.postId === post.id));

  const banned = await author.post('/api/posts').send({ space: 'hostel-life', type: 'text', title: 'am I banned' });
  assert.equal(banned.status, 403);

  const view = (await outsider.get(`/api/posts/${post.id}`)).body.post;
  assert.equal(view.status, 'removed');
  assert.equal(view.body, '');
});

test('mods never see who wrote a ghost post', opts, async () => {
  const author = await newMember();
  const ghost = await makePost(author, { space: 'confessions', title: 'Ghost to be flagged', isGhost: true });
  const f = await newMember();
  await f.post('/api/flags').send({ targetType: 'post', targetId: ghost.id, reason: 'other' });
  const mod = await newMember();
  await User.updateOne({ handleLower: mod.handle.toLowerCase() }, { role: 'mod' });
  const item = (await mod.get('/api/mod/queue')).body.items.find((i) => i.id === ghost.id);
  assert.equal(item.author, null);
  assert.ok(!JSON.stringify(item).includes(author.handle));
});

test('canteen reports: status, confirmations, flip resets, per-user cooldown', opts, async () => {
  const a = await newMember();
  const b = await newMember();
  const c = await newMember();
  const before = (await a.get('/api/canteens')).body.canteens.find((x) => x.slug === 'hostel-j');
  assert.equal(before.status, 'unknown');

  assert.equal((await a.post('/api/canteens/hostel-j/report').send({ status: 'open' })).body.canteen.confirmations, 1);
  assert.equal((await b.post('/api/canteens/hostel-j/report').send({ status: 'open' })).body.canteen.confirmations, 2);
  const flipped = (await c.post('/api/canteens/hostel-j/report').send({ status: 'closed' })).body.canteen;
  assert.deepEqual([flipped.status, flipped.confirmations], ['closed', 1]);
  assert.equal((await a.post('/api/canteens/hostel-j/report').send({ status: 'closed' })).status, 429);
});

test('pinned posts sit on top of Hot, once, and are logged', opts, async () => {
  const mod = await newMember();
  await User.updateOne({ handleLower: mod.handle.toLowerCase() }, { role: 'mod' });
  const author = await newMember();
  const announcement = await makePost(author, { space: 'events', title: 'Fest week megathread' });
  for (let i = 0; i < 3; i++) {
    const v = await newMember();
    await makePost(v, { space: 'events', title: `Event post ${i}` });
  }
  assert.equal((await mod.post('/api/mod/pin').send({ postId: announcement.id, pinned: true })).status, 200);

  const feed = (await author.get('/api/posts?space=events&sort=hot')).body.posts;
  assert.equal(feed[0].id, announcement.id);
  assert.equal(feed[0].pinned, true);
  assert.equal(feed.filter((p) => p.id === announcement.id).length, 1, 'pinned post appears once');

  const log = (await request(app).get('/api/modlog')).body.entries;
  assert.equal(log[0].action, 'pin');

  const notMod = await author.post('/api/mod/pin').send({ postId: announcement.id, pinned: false });
  assert.equal(notMod.status, 403);
  await mod.post('/api/mod/pin').send({ postId: announcement.id, pinned: false });
});

test('search finds posts by title and body words, keeps vote score', opts, async () => {
  const a = await newMember();
  const p = await makePost(a, { space: 'academics', title: 'Thermodynamics end-sem tips', body: 'Focus on entropy numericals' });
  const byTitle = (await a.get('/api/posts/search?q=thermodynamics')).body.posts;
  assert.ok(byTitle.some((x) => x.id === p.id));
  assert.equal(byTitle.find((x) => x.id === p.id).score, 1, 'textScore must not overwrite the vote score');
  const byBody = (await a.get('/api/posts/search?q=entropy')).body.posts;
  assert.ok(byBody.some((x) => x.id === p.id));
  assert.equal((await a.get('/api/posts/search?q=x')).status, 400);
});

test('save and unsave posts', opts, async () => {
  const a = await newMember();
  const b = await newMember();
  const p = await makePost(a, { title: 'Worth saving' });
  await b.post(`/api/posts/${p.id}/save`).send({ saved: true });
  await b.post(`/api/posts/${p.id}/save`).send({ saved: true });
  let saved = (await b.get('/api/posts/saved')).body.posts;
  assert.equal(saved.filter((x) => x.id === p.id).length, 1);
  assert.equal((await b.get(`/api/posts/${p.id}`)).body.post.saved, true);
  await b.post(`/api/posts/${p.id}/save`).send({ saved: false });
  saved = (await b.get('/api/posts/saved')).body.posts;
  assert.ok(!saved.some((x) => x.id === p.id));
});

test('authors can edit their own post and comment, still automodded', opts, async () => {
  const a = await newMember();
  const b = await newMember();
  const p = await makePost(a, { title: 'Editable', body: 'v1' });
  const edited = await a.patch(`/api/posts/${p.id}`).send({ body: 'v2' });
  assert.equal(edited.body.post.body, 'v2');
  assert.ok(edited.body.post.editedAt);
  assert.equal((await b.patch(`/api/posts/${p.id}`).send({ body: 'hijack' })).status, 404);
  assert.equal((await a.patch(`/api/posts/${p.id}`).send({ body: 'call 9876543210' })).status, 422);

  const c = (await a.post(`/api/posts/${p.id}/comments`).send({ body: 'first' })).body.comment;
  const ce = await a.patch(`/api/comments/${c.id}`).send({ body: 'first (edited)' });
  assert.equal(ce.body.body, 'first (edited)');
  assert.equal((await b.patch(`/api/comments/${c.id}`).send({ body: 'nope' })).status, 404);
});

test('wiki: everyone reads, only mods write', opts, async () => {
  const user = await newMember();
  const pages = (await user.get('/api/wiki')).body.pages;
  assert.ok(pages.some((p) => p.slug === 'welcome'));
  assert.equal((await user.put('/api/wiki/freshers').send({ title: 'Freshers', body: 'x' })).status, 403);
  const mod = await newMember();
  await User.updateOne({ handleLower: mod.handle.toLowerCase() }, { role: 'mod' });
  const put = await mod.put('/api/wiki/freshers').send({ title: "Freshers' guide", body: '# Day one\n- Get your ID card' });
  assert.equal(put.status, 200);
  assert.equal((await user.get('/api/wiki/freshers')).body.page.updatedBy, mod.handle);
});

test('community stats count members', opts, async () => {
  const a = await newMember();
  const stats = (await a.get('/api/meta/stats')).body;
  assert.ok(stats.members >= 1);
  assert.ok(stats.online >= 1);
});

test('question of the day: one answer per day, results after voting, streak starts', opts, async () => {
  const a = await newMember();
  const before = (await a.get('/api/campus/qotd')).body.today;
  assert.ok(before.question);
  assert.equal(before.options[0].votes, null, 'results hidden before you answer');
  const voted = await a.post('/api/campus/qotd/vote').send({ option: 1 });
  assert.equal(voted.status, 200);
  assert.equal(voted.body.today.myVote, 1);
  assert.ok(voted.body.today.options[1].votes >= 1);
  assert.equal(voted.body.streak, 1);
  assert.equal((await a.post('/api/campus/qotd/vote').send({ option: 0 })).status, 409);
  assert.equal((await a.get('/api/auth/me')).body.user.streak, 1);
});

test('hostel leaderboard needs 3 contributors and ignores anonymous posts', opts, async () => {
  const join = async (hostel) => {
    const m = await newMember();
    await m.patch('/api/users/me').send({ hostel });
    return m;
  };
  const j = [await join('Hostel J'), await join('Hostel J'), await join('Hostel J')];
  const k = [await join('Hostel K'), await join('Hostel K')];
  for (const m of j) await makePost(m, { space: 'hostel-life', title: 'J represent' });
  for (const m of k) await makePost(m, { space: 'hostel-life', title: 'K represent' });
  await makePost(k[0], { space: 'confessions', title: 'ghost for K', isGhost: true });

  const res = (await j[0].get('/api/campus/leaderboard')).body;
  const hj = res.board.find((b) => b.hostel === 'Hostel J');
  assert.ok(hj, 'Hostel J has 3 contributors');
  assert.ok(!res.board.find((b) => b.hostel === 'Hostel K'), 'Hostel K has only 2 named contributors');
  assert.equal(res.myHostel, 'Hostel J');
});

test('weekly wrapped returns highlights', opts, async () => {
  const a = await newMember();
  await makePost(a, { title: 'Wrapped candidate' });
  const w = (await a.get('/api/campus/wrapped')).body;
  assert.ok(w.numbers.posts >= 1);
  assert.ok(w.topPost);
  assert.ok(Array.isArray(w.hostels));
});

test('OG badges left is public on the login screen', opts, async () => {
  const s = (await request(app).get('/api/meta/stats')).body;
  assert.equal(typeof s.ogLeft, 'number');
});

// ---------- Admin posting tools ----------
const { publishDueScheduledPosts } = await import('../src/lib/scheduler.js');

async function newAdmin() {
  const admin = await newMember();
  await User.updateOne({ handleLower: admin.handle.toLowerCase() }, { role: 'admin' });
  return admin;
}

test('admin tools are admin-only', opts, async () => {
  const student = await newMember();
  assert.equal((await student.get('/api/admin/identities')).status, 403);
  await User.updateOne({ handleLower: student.handle.toLowerCase() }, { role: 'mod' });
  assert.equal((await student.get('/api/admin/identities')).status, 403, 'mods are not admins');
});

test('admin can post as a desk account, and desks are not counted as members', opts, async () => {
  const admin = await newAdmin();
  const ids = (await admin.get('/api/admin/identities')).body.identities.map((i) => i.id);
  assert.deepEqual(ids, ['me', 'ghost', 'campus-desk', 'placement-desk', 'events-desk']);

  const res = await admin.post('/api/admin/posts').send({ as: 'campus-desk', space: 'events', type: 'text', title: 'Fest passes are live' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const post = (await admin.get(`/api/posts/${res.body.post.id}`)).body.post;
  assert.equal(post.author.handle, 'Campus_Desk');
  assert.equal(post.isMine, false);

  const desk = await User.findOne({ desk: 'campus-desk' });
  assert.ok(desk.emailHash.startsWith('desk:'), 'no email can ever log in as a desk');
  // The member count query skips desks.
  assert.equal(await User.countDocuments({ onboarded: true, desk: null, emailHash: /^desk:/ }), 0);
});

test('admin has no daily ghost cap; students do', opts, async () => {
  const admin = await newAdmin();
  for (let i = 0; i < config.ghostPostsPerDay + 2; i += 1) {
    await makePost(admin, { space: 'confessions', title: `Ghost ${i} from admin`, isGhost: true });
  }
  const student = await newMember();
  for (let i = 0; i < config.ghostPostsPerDay; i += 1) await makePost(student, { space: 'confessions', title: `Ghost ${i}`, isGhost: true });
  const over = await student.post('/api/posts').send({ space: 'confessions', type: 'text', title: 'One too many', isGhost: true });
  assert.equal(over.status, 429);
});

test('scheduled posts publish when due, once, and can be cancelled', opts, async () => {
  const admin = await newAdmin();
  const soon = new Date(Date.now() + 60 * 60 * 1000);
  const a = await admin.post('/api/admin/posts').send({ as: 'ghost', space: 'hostel-life', type: 'text', title: 'Scheduled ghost post', publishAt: soon.toISOString() });
  assert.equal(a.status, 201, JSON.stringify(a.body));
  const b = await admin.post('/api/admin/posts').send({ as: 'me', space: 'hostel-life', type: 'text', title: 'Scheduled then cancelled', publishAt: soon.toISOString() });
  assert.equal((await admin.delete(`/api/admin/scheduled/${b.body.scheduled.id}`)).status, 200);

  assert.equal(await publishDueScheduledPosts(new Date()), 0, 'nothing is due yet');
  const later = new Date(soon.getTime() + 1000);
  assert.equal(await publishDueScheduledPosts(later), 1);
  assert.equal(await publishDueScheduledPosts(later), 0, 'never published twice');

  const recent = (await admin.get('/api/admin/scheduled?view=recent')).body.items;
  const done = recent.find((r) => r.id === a.body.scheduled.id);
  assert.equal(done.status, 'published');
  assert.equal(done.as, 'Anonymous');
  const post = (await admin.get(`/api/posts/${done.postId}`)).body.post;
  assert.equal(post.isGhost, true);
  assert.equal(post.author, null);
  assert.equal(recent.find((r) => r.id === b.body.scheduled.id).status, 'cancelled');
});

test('bulk schedule saves nothing if any line is bad', opts, async () => {
  const admin = await newAdmin();
  const bad = await admin.post('/api/admin/scheduled/bulk').send({
    text: '2030-01-01 22:00 | ghost | hostel-life | Fine line\n2030-01-01 22:30 | ghost | hostel-life | Call me 9876543210',
  });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.errors[0].line, 2);
  const ok = await admin.post('/api/admin/scheduled/bulk').send({
    text: '2030-01-01 22:00 | ghost | hostel-life | Fine line\n2030-01-01 22:30 | events-desk | events | Fest? | poll: Yes / No',
  });
  assert.equal(ok.status, 201, JSON.stringify(ok.body));
  assert.equal(ok.body.count, 2);
  // Pasting the same lines again schedules nothing new.
  const again = await admin.post('/api/admin/scheduled/bulk').send({ text: '2030-01-01 22:00 | ghost | hostel-life | Fine line' });
  assert.equal(again.status, 201);
  assert.equal(again.body.count, 0);
});

test('schedule file: past lines are skipped or posted now, never duplicated', opts, async () => {
  const { planBulk } = await import('../src/lib/adminSchedule.js');
  const { ScheduledPost } = await import('../src/models/ScheduledPost.js');
  const adminAgent = await newAdmin();
  const admin = await User.findOne({ handleLower: adminAgent.handle.toLowerCase() });
  const text = '2020-01-01 10:00 | ghost | hostel-life | Old line here\n2031-01-01 10:00 | campus-desk | events | Future line here';
  const skip = await planBulk(admin, text, { past: 'skip' });
  assert.deepEqual(skip.errors, []);
  assert.equal(skip.docs.length, 1);
  assert.equal(skip.skipped[0].reason, 'time already passed');
  const now = await planBulk(admin, text, { past: 'now' });
  assert.equal(now.docs.length, 2);
  await ScheduledPost.insertMany(now.docs);
  const twice = await planBulk(admin, text, { past: 'now' });
  assert.equal(twice.docs.length, 0);
  assert.equal(twice.skipped.length, 2);
});

test('students cannot pick a desk-like handle', opts, async () => {
  const s = await newMember();
  assert.equal((await s.patch('/api/users/me').send({ handle: 'Hostel_Desk' })).status, 400);
});

// ---------- ThaparVoice petitions ----------
const { Petition } = await import('../src/models/Petition.js');

async function livePetition(creator, mod, overrides = {}) {
  const c = await creator.post('/api/petitions').send({ title: 'Keep the library open late', ask: 'Open till 2 am in exam weeks', category: 'academics', ...overrides });
  assert.equal(c.status, 201, JSON.stringify(c.body));
  assert.equal(c.body.petition.status, 'pending');
  const r = await mod.post(`/api/petitions/${c.body.petition.id}/review`).send({ decision: 'approve' });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return c.body.petition.id;
}

test('petitions: pending is hidden, public can read live ones, members sign once', opts, async () => {
  const creator = await newMember();
  const mod = await newMember();
  await User.updateOne({ handleLower: mod.handle.toLowerCase() }, { role: 'mod' });

  const c = await creator.post('/api/petitions').send({ title: 'Hot water every morning please', ask: 'Fix the hostel geysers before winter', category: 'hostel' });
  const pid = c.body.petition.id;
  assert.equal((await request(app).get(`/api/petitions/${pid}`)).status, 404, 'pending is not public');
  assert.equal((await creator.get(`/api/petitions/${pid}`)).status, 200, 'creator sees it');
  await mod.post(`/api/petitions/${pid}/review`).send({ decision: 'approve' });

  const anon = await request(app).get(`/api/petitions/${pid}`);
  assert.equal(anon.status, 200, 'live petitions are public');
  assert.equal(anon.body.petition.signed, false);
  assert.equal(JSON.stringify(anon.body).includes(creator.handle), false, 'creator is never revealed');
  assert.equal((await request(app).post(`/api/petitions/${pid}/sign`).send({})).status, 401, 'signing needs an account');

  const s1 = await creator.post(`/api/petitions/${pid}/sign`).send({ comment: 'Freezing every morning' });
  assert.equal(s1.status, 201);
  assert.equal((await creator.post(`/api/petitions/${pid}/sign`).send({})).status, 409, 'one signature per student');
  const signer = await newMember();
  await signer.post(`/api/petitions/${pid}/sign`).send({});
  const after = (await request(app).get(`/api/petitions/${pid}`)).body;
  assert.equal(after.petition.signatureCount, 2);
  assert.equal(after.comments.length, 1);
  assert.equal(JSON.stringify(after).includes(signer.handle), false, 'signers are never revealed');
});

test('petitions: report unlocks at the goal and verifies publicly', opts, async () => {
  const creator = await newMember();
  const mod = await newMember();
  await User.updateOne({ handleLower: mod.handle.toLowerCase() }, { role: 'mod' });
  const pid = await livePetition(creator, mod);
  await Petition.updateOne({ _id: pid }, { goal: 2 });

  assert.equal((await creator.get(`/api/petitions/${pid}/report.pdf`)).status, 403, 'locked below the goal');
  await creator.post(`/api/petitions/${pid}/sign`).send({});
  await mod.post(`/api/petitions/${pid}/sign`).send({});

  const p = (await creator.get(`/api/petitions/${pid}`)).body.petition;
  assert.ok(p.goalReachedAt);
  assert.match(p.verifyCode, /^[A-F0-9]{8}$/);
  const pdf = await creator.get(`/api/petitions/${pid}/report.pdf`).buffer(true).parse((res, cb) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => cb(null, Buffer.concat(chunks)));
  });
  assert.equal(pdf.status, 200);
  assert.equal(pdf.headers['content-type'], 'application/pdf');
  assert.equal(pdf.body.subarray(0, 5).toString(), '%PDF-');
  assert.equal(pdf.body.toString('latin1').includes(creator.handle), false);

  const v = await request(app).get(`/api/petitions/verify/${p.verifyCode}`);
  assert.equal(v.status, 200);
  assert.equal(v.body.petition.signatureCount, 2);
  assert.equal((await request(app).get('/api/petitions/verify/00000000')).status, 404);
});

test('petitions: status updates notify every signer; students cannot review', opts, async () => {
  const creator = await newMember();
  const mod = await newMember();
  await User.updateOne({ handleLower: mod.handle.toLowerCase() }, { role: 'mod' });
  const pid = await livePetition(creator, mod);
  const signer = await newMember();
  await signer.post(`/api/petitions/${pid}/sign`).send({});

  assert.equal((await signer.post(`/api/petitions/${pid}/updates`).send({ type: 'update', text: 'Not a mod' })).status, 403);
  const u = await mod.post(`/api/petitions/${pid}/updates`).send({ type: 'resolved', text: 'The library will stay open till 2 am.' });
  assert.equal(u.status, 200);
  assert.equal(u.body.petition.status, 'closed');
  const notes = (await signer.get('/api/notifications')).body;
  assert.ok(JSON.stringify(notes).includes('Resolved'));
  assert.equal((await signer.post(`/api/petitions/${pid}/sign`).send({})).status, 404, 'closed petitions take no signatures');
});

// ---------- Phone notifications ----------
const nodeCrypto = await import('node:crypto');
const { PushSubscription, PushSlot } = await import('../src/models/Push.js');
const { initPush, setPushSender } = await import('../src/lib/push.js');
const { runPushSlots, slotTime } = await import('../src/lib/pushSlots.js');
const { istDay } = await import('../src/lib/campus.js');

/** A fake push service: records deliveries, answers 410 Gone for endpoints ending in /gone. */
function fakePushService() {
  const hits = [];
  setPushSender(async (sub, body) => {
    hits.push({ endpoint: sub.endpoint, payload: JSON.parse(body) });
    if (sub.endpoint.endsWith('/gone')) throw Object.assign(new Error('Gone'), { statusCode: 410 });
  });
  return { url: 'https://push.example', hits, close: () => setPushSender(null) };
}
const b64url = (buf) => Buffer.from(buf).toString('base64url');
function fakeKeys() {
  const ecdh = nodeCrypto.createECDH('prime256v1');
  ecdh.generateKeys();
  return { p256dh: b64url(ecdh.getPublicKey()), auth: b64url(nodeCrypto.randomBytes(16)) };
}

test('push: prefs, admin slots, auto 9 pm pick, opt-outs and dead subscriptions', opts, async () => {
  const keys = (await import('web-push')).default.generateVAPIDKeys();
  config.vapid.publicKey = keys.publicKey;
  config.vapid.privateKey = keys.privateKey;
  initPush();
  const svc = fakePushService();

  const admin = await newAdmin();
  const author = await newMember();
  const fan = await newMember();
  const quiet = await newMember();
  const fanUser = await User.findOne({ handleLower: fan.handle.toLowerCase() });
  const quietUser = await User.findOne({ handleLower: quiet.handle.toLowerCase() });

  assert.equal((await quiet.patch('/api/push/prefs').send({ daily: false })).body.prefs.daily, false);
  assert.equal((await quiet.post('/api/push/subscribe').send({ endpoint: 'http://insecure.example/x', keys: fakeKeys() })).status, 400, 'https only');

  await PushSubscription.create([
    { user: fanUser._id, endpoint: `${svc.url}/fan`, keys: fakeKeys() },
    { user: fanUser._id, endpoint: `${svc.url}/gone`, keys: fakeKeys() },
    { user: quietUser._id, endpoint: `${svc.url}/quiet`, keys: fakeKeys() },
  ]);

  // Students can't use the admin tools.
  assert.equal((await fan.get('/api/admin/push')).status, 403);

  const post = await makePost(author, { title: 'Big campus news today' });
  const pick = await admin.post('/api/admin/push').send({ postId: post.id, day: 'tomorrow', slot: '13', headline: 'Read this' });
  assert.equal(pick.status, 200, JSON.stringify(pick.body));
  const info = (await admin.get('/api/admin/push')).body;
  assert.equal(info.enabled, true);
  assert.equal(info.slots.find((s) => s.label === 'Tomorrow 1 pm').post.id, post.id);

  // At 9:05 pm with nothing picked, the top post goes out automatically, once.
  const day = istDay();
  const at = new Date(slotTime(day, '21').getTime() + 5 * 60e3);
  await PushSlot.deleteMany({ day });
  const first = await runPushSlots(at);
  assert.equal(first.length, 1);
  assert.equal(first[0].sent, 1, 'only the fan’s live device; the quiet user opted out of daily picks');
  assert.deepEqual(await runPushSlots(at), [], 'a slot is never sent twice');
  const endpoints = svc.hits.map((h) => h.endpoint);
  assert.ok(endpoints.includes(`${svc.url}/fan`));
  assert.ok(!endpoints.includes(`${svc.url}/quiet`));
  assert.match(svc.hits[0].payload.url, /^\/p\//);
  assert.equal(await PushSubscription.countDocuments({ endpoint: `${svc.url}/gone` }), 0, 'dead subscriptions are removed');
  const sent = await PushSlot.findOne({ day, slot: '21' });
  assert.equal(sent.status, 'sent');
  assert.equal(sent.auto, true);

  // A sent slot can't be re-picked.
  const again = await admin.post('/api/admin/push').send({ postId: post.id, day: 'today', slot: '21' });
  assert.ok([400, 409].includes(again.status), 'passed or already sent');
  svc.close();
  config.vapid.publicKey = '';
  config.vapid.privateKey = '';
});

// ---------- Photo review, analytics, legal ----------
const { Post } = await import('../src/models/Post.js');
const { Visit } = await import('../src/models/Analytics.js');

test('a new account’s photo post is held until a mod approves it', opts, async () => {
  const author = await newMember();
  const mod = await newMember();
  await User.updateOne({ handleLower: mod.handle.toLowerCase() }, { role: 'mod' });
  // Bypass the upload step: a valid-looking stored image path is enough for this flow.
  const img = `/uploads/${'a'.repeat(32)}.webp`;
  const res = await author.post('/api/posts').send({ space: 'memes', type: 'image', title: 'Campus at sunset', imageUrls: [img] });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.post.status, 'held');
  assert.equal(res.body.post.holdReason, 'new-image');

  const other = await newMember();
  assert.equal((await other.get(`/api/posts/${res.body.post.id}`)).status, 404, 'hidden from others');
  const q = (await mod.get('/api/mod/queue')).body.items.find((i) => i.id === res.body.post.id);
  assert.equal(q.holdReason, 'new-image');

  const ok = await mod.post('/api/mod/action').send({ targetType: 'post', targetId: res.body.post.id, action: 'restore' });
  assert.equal(ok.status, 200);
  assert.equal((await other.get(`/api/posts/${res.body.post.id}`)).body.post.status, 'live');
  const u = await User.findOne({ handleLower: author.handle.toLowerCase() });
  assert.equal(u.imagesApproved, 1);
});

test('visits are counted per referral tag, signups remember their tag, stats are admin-only', opts, async () => {
  await request(app).post('/api/meta/visit').send({ ref: 'Reddit' });
  await request(app).post('/api/meta/visit').send({});
  assert.ok((await Visit.findOne({ ref: 'reddit' })).count >= 1);
  assert.ok(await Visit.findOne({ ref: 'direct' }));

  resetRateLimits();
  const agent = request.agent(app);
  const email = 'refuser_be24@thapar.edu';
  const r1 = await agent.post('/api/auth/request-otp').send({ email });
  await agent.post('/api/auth/verify-otp').send({ email, code: r1.body.devCode, ref: 'wa-petition' });
  const u = await User.findOne({}).sort({ _id: -1 });
  assert.equal(u.signupRef, 'wa-petition');

  const student = await newMember();
  assert.equal((await student.get('/api/admin/stats')).status, 403);
  const admin = await newAdmin();
  await admin.get('/api/auth/me'); // activity is recorded in the background
  await new Promise((r) => setTimeout(r, 150));
  const s = (await admin.get('/api/admin/stats')).body;
  assert.equal(s.active.length, 30);
  assert.ok(s.active.at(-1).n >= 1, 'the admin themself is active today');
  assert.ok(s.refs.some((r) => r.ref === 'wa-petition' && r.signups >= 1));
});

test('legal pages info is public in meta', opts, async () => {
  const m = (await request(app).get('/api/meta')).body;
  assert.ok('legal' in m);
  assert.equal(m.legal.updated, '2026-10-15');
});

// ---------- Thapar Pact ----------
const { PactSubmission, PactCycle } = await import('../src/models/Pact.js');
const { runPactReveal, cycleIdFor: pactCycle, revealAtFor } = await import('../src/lib/pact.js');

test('pact: 18+ only, matching at reveal, Instagram only after both connect', opts, async () => {
  const him = await newMember();
  const her = await newMember();
  const base = { lookingFor: 'women', gender: 'man', year: '3rd year', instagram: '@Him.Insta', answers: Array(20).fill(4) };
  const kid = await him.post('/api/pact').send({ ...base, dob: `${new Date().getFullYear() - 17}-01-01` });
  assert.equal(kid.status, 403, 'under 18 is refused');

  assert.equal((await him.post('/api/pact').send({ ...base, dob: '2004-05-05' })).status, 200);
  assert.equal((await her.post('/api/pact').send({ ...base, gender: 'woman', lookingFor: 'men', instagram: 'her_insta', dob: '2005-01-01' })).status, 200);
  const saved = await PactSubmission.findOne({ instagram: 'him.insta' }).lean();
  assert.ok(saved, 'instagram normalised');
  assert.equal(saved.dob, undefined, 'date of birth is never stored');

  // Pretend the cycle is over: reveal it as if it were 8:05 pm on the 1st of next month.
  const id = pactCycle();
  const reveal = new Date(revealAtFor(id).getTime() + 5 * 60e3);
  const r = await runPactReveal(reveal);
  assert.equal(r.cycle, id);
  assert.ok(r.pairs >= 1);
  assert.equal(await runPactReveal(reveal), null, 'runs once');
  assert.equal((await PactCycle.findById(id)).status, 'revealed');

  const hisView = (await him.get('/api/pact')).body.results;
  const match = hisView.matches.find((m) => m.handle === her.handle);
  assert.ok(match, 'he sees her');
  assert.equal(match.score, 100);
  assert.equal(match.instagram, null);

  const first = (await him.post(`/api/pact/matches/${match.id}/connect`)).body.match;
  assert.equal(first.instagram, null, 'one side is not enough');
  const herMatch = (await her.get('/api/pact')).body.results.matches.find((m) => m.handle === him.handle);
  assert.equal(herMatch.theyConnected, true);
  const second = (await her.post(`/api/pact/matches/${herMatch.id}/connect`)).body.match;
  assert.equal(second.instagram, 'him.insta');

  const stranger = await newMember();
  assert.equal((await stranger.post(`/api/pact/matches/${match.id}/connect`)).status, 404);
});

// ---------- Campus Snaps ----------
test('snaps: post, view once, react once, "I\'m in this" hides at once, expired ones are cleaned up', opts, async () => {
  const sharp = (await import('sharp')).default;
  const { Snap } = await import('../src/models/Snap.js');
  const { cleanupExpiredSnaps } = await import('../src/routes/snaps.js');
  const png = await sharp({ create: { width: 40, height: 60, channels: 3, background: '#335577' } }).png().toBuffer();

  const poster = await newMember();
  const viewer = await newMember();
  const created = await poster.post('/api/snaps').field('caption', 'Library at 2 am').attach('image', png, 'snap.png');
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const id = created.body.snap.id;
  assert.equal(created.body.snap.author.handle, poster.handle, 'snaps are never anonymous');

  const list = await viewer.get('/api/snaps');
  assert.ok(list.body.snaps.some((s) => s.id === id && !s.seen));
  assert.equal(list.body.snaps.find((s) => s.id === id).views, undefined, 'only the poster sees view counts');

  await viewer.post(`/api/snaps/${id}/view`);
  await viewer.post(`/api/snaps/${id}/view`);
  await poster.post(`/api/snaps/${id}/view`);
  assert.equal((await Snap.findById(id)).views, 1, 'a view counts once, and the poster\'s own view not at all');

  await viewer.post(`/api/snaps/${id}/react`).send({ reaction: 'fire' });
  const r = await viewer.post(`/api/snaps/${id}/react`).send({ reaction: 'laugh' });
  assert.deepEqual(r.body.snap.reactions, { fire: 0, laugh: 1, heart: 0 }, 'changing a reaction moves it, never doubles it');

  assert.equal((await poster.post(`/api/snaps/${id}/report`).send({ reason: 'in-photo' })).status, 400, 'you delete your own snap instead');
  const rep = await viewer.post(`/api/snaps/${id}/report`).send({ reason: 'in-photo' });
  assert.equal(rep.body.hidden, true);
  assert.ok(!(await viewer.get('/api/snaps')).body.snaps.some((s) => s.id === id), 'hidden snaps leave the story');

  await Snap.updateOne({ _id: id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
  assert.ok((await cleanupExpiredSnaps()) >= 1);
  assert.equal(await Snap.countDocuments({ _id: id }), 0);
});

test('snaps: three separate reports hide a snap; at most 10 a day', opts, async () => {
  const sharp = (await import('sharp')).default;
  const { Snap } = await import('../src/models/Snap.js');
  const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#aa3300' } }).png().toBuffer();
  const poster = await newMember();
  const id = (await poster.post('/api/snaps').attach('image', png, 's.png')).body.snap.id;
  for (let i = 0; i < 3; i++) {
    const other = await newMember();
    await other.post(`/api/snaps/${id}/report`).send({ reason: 'other' });
  }
  assert.equal((await Snap.findById(id)).status, 'hidden');

  const busy = await newMember();
  const user = await User.findOne({ handleLower: busy.handle.toLowerCase() });
  await Snap.insertMany(Array.from({ length: 10 }, () => ({ author: user._id, image: 'snap-x.webp', expiresAt: new Date(Date.now() + 3600e3) })));
  const over = await busy.post('/api/snaps').attach('image', png, 's.png');
  assert.equal(over.status, 429);
});

test('snaps: admin highlights keep a snap for 30 days and out of the live story once it is old', opts, async () => {
  const sharp = (await import('sharp')).default;
  const { Snap, HIGHLIGHT_MS } = await import('../src/models/Snap.js');
  const png = await sharp({ create: { width: 20, height: 20, channels: 3, background: '#0055aa' } }).png().toBuffer();
  const poster = await newMember();
  const admin = await newAdmin();
  const id = (await poster.post('/api/snaps').attach('image', png, 's.png')).body.snap.id;

  assert.equal((await poster.post(`/api/snaps/${id}/highlight`).send({ on: true })).status, 403, 'admins only');
  const h = await admin.post(`/api/snaps/${id}/highlight`).send({ on: true });
  assert.equal(h.status, 200, JSON.stringify(h.body));
  const snap = await Snap.findById(id);
  assert.ok(snap.highlighted && snap.expiresAt - Date.now() > HIGHLIGHT_MS - 60_000);

  // Age it past the normal lifetime: it leaves the live story but stays in Highlights.
  await Snap.updateOne({ _id: id }, { $set: { createdAt: new Date(Date.now() - 10 * 24 * 3600e3) } }, { timestamps: false });
  const list = (await poster.get('/api/snaps')).body;
  assert.ok(!list.snaps.some((s) => s.id === id));
  assert.ok(list.highlights.some((s) => s.id === id && s.highlighted));
  assert.equal(list.canHighlight, false);
});
