import { KARMA_TIERS } from '../constants.js';
import { currentStreak, istDay } from './campus.js';

// Every API response goes through these functions. They whitelist fields, so a new field added
// to a model never leaks by accident — in particular, author ids and emailHash never leave the server.

export function badgesFor(user) {
  const badges = [];
  if (user.role === 'admin' || user.role === 'mod') badges.push('Mod');
  if (user.isOG) badges.push('OG');
  if (currentStreak({ count: user.streakCount, day: user.streakDay }, istDay()) >= 7) badges.push('On fire');
  badges.push(KARMA_TIERS.find((t) => (user.karma || 0) >= t.min).name);
  return badges;
}

export function publicAuthor(user) {
  if (!user || !user.handle) return { handle: '[deleted]', avatarSeed: null, karma: 0, badges: [] };
  return { handle: user.handle, avatarSeed: user.avatarSeed, karma: user.karma, badges: badgesFor(user) };
}

export function serializeMe(user, extra = {}) {
  return {
    handle: user.handle,
    avatarSeed: user.avatarSeed,
    karma: user.karma,
    role: user.role,
    badges: badgesFor(user),
    onboarded: user.onboarded,
    hostel: user.hostel || '',
    year: user.year || '',
    branch: user.branch || '',
    bannedUntil: user.bannedUntil && user.bannedUntil > new Date() ? user.bannedUntil : null,
    canChangeHandle: canChangeHandle(user),
    streak: currentStreak({ count: user.streakCount, day: user.streakDay }, istDay()),
    createdAt: user.createdAt,
    ...extra,
  };
}

export function canChangeHandle(user) {
  if (!user.onboarded) return true;
  if (!user.handleChangedAt) return true;
  return Date.now() - user.handleChangedAt.getTime() > 30 * 24 * 60 * 60 * 1000;
}

const sameId = (a, b) => !!a && !!b && String(a._id ?? a) === String(b._id ?? b);

export function serializePost(post, { viewer, myVote = 0, myPollVote = null, saved = false } = {}) {
  const isMine = sameId(post.author, viewer);
  const hidden = post.status === 'removed' || post.status === 'deleted';
  const base = {
    id: String(post._id),
    space: post.space,
    status: post.status,
    removedRule: post.status === 'removed' ? post.removedRule ?? null : null,
    createdAt: post.createdAt,
    commentCount: post.commentCount,
    score: post.score,
    myVote,
    isMine,
    isGhost: !!post.isGhost,
    pinned: !!post.pinned,
    saved,
    editedAt: post.editedAt || null,
    holdReason: post.status === 'held' && isMine ? post.holdReason || 'flags' : null,
  };
  if (hidden) {
    return { ...base, type: 'text', title: post.status === 'deleted' ? '[deleted by author]' : '[removed by moderators]', body: '', imageUrls: [], link: null, poll: null, author: null };
  }
  return {
    ...base,
    type: post.type,
    title: post.title,
    body: post.body,
    imageUrls: post.imageUrls || [],
    link: post.link || null,
    poll: post.poll?.options?.length
      ? {
          options: post.poll.options.map((o) => ({ text: o.text, votes: o.votes })),
          totalVotes: post.poll.totalVotes,
          closesAt: post.poll.closesAt,
          closed: !!post.poll.closesAt && post.poll.closesAt < new Date(),
          myVote: myPollVote,
        }
      : null,
    author: post.isGhost ? null : publicAuthor(post.author),
  };
}

export function serializeComment(comment, { viewer, post, myVote = 0 } = {}) {
  const hidden = comment.status === 'removed' || comment.status === 'deleted';
  const isOP = sameId(comment.author, post?.author);
  return {
    id: String(comment._id),
    parentId: comment.parent ? String(comment.parent) : null,
    path: comment.path,
    depth: comment.depth,
    status: comment.status,
    removedRule: comment.status === 'removed' ? comment.removedRule ?? null : null,
    body: hidden ? null : comment.body,
    score: comment.score,
    myVote,
    isMine: sameId(comment.author, viewer),
    isGhost: !!comment.isGhost,
    // Showing "OP" on a named comment under a ghost post would unmask the ghost poster.
    isOP: !hidden && isOP && (!post?.isGhost || !!comment.isGhost),
    author: hidden || comment.isGhost ? null : publicAuthor(comment.author),
    createdAt: comment.createdAt,
    editedAt: comment.editedAt || null,
  };
}
