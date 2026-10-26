import { Vote, PollVote, Save } from '../models/misc.js';
import { serializePost } from './serialize.js';

/** Serialize posts with the viewer's own votes attached, using two batched queries for the whole page. */
export async function serializePostsFor(posts, viewer) {
  if (!posts.length) return [];
  const ids = posts.map((p) => p._id);
  const pollIds = posts.filter((p) => p.type === 'poll').map((p) => p._id);
  const [votes, pollVotes, saves] = viewer
    ? await Promise.all([
        Vote.find({ user: viewer._id, target: { $in: ids } }, { target: 1, value: 1 }).lean(),
        pollIds.length ? PollVote.find({ user: viewer._id, post: { $in: pollIds } }, { post: 1, option: 1 }).lean() : [],
        Save.find({ user: viewer._id, post: { $in: ids } }, { post: 1 }).lean(),
      ])
    : [[], [], []];
  const savedSet = new Set(saves.map((s) => String(s.post)));
  const voteMap = new Map(votes.map((v) => [String(v.target), v.value]));
  const pollMap = new Map(pollVotes.map((v) => [String(v.post), v.option]));
  return posts.map((p) =>
    serializePost(p, {
      viewer,
      myVote: voteMap.get(String(p._id)) || 0,
      myPollVote: pollMap.get(String(p._id)) ?? null,
      saved: savedSet.has(String(p._id)),
    }),
  );
}
