// Reddit-style "hot" ranking.
//   hot = sign(score) * log10(max(|score|, 1)) + (createdAtSeconds - EPOCH) / 45000
// The log means the first 10 votes count as much as the next 90; the time term means a post
// needs ~10x the votes to beat one posted 12.5 hours later.

export const HOT_EPOCH = 1767225600; // 2026-01-01T00:00:00Z
export const HOT_DECAY = 45000;

export function hotScore(score, createdAt) {
  const order = Math.log10(Math.max(Math.abs(score), 1));
  const sign = score > 0 ? 1 : score < 0 ? -1 : 0;
  const seconds = new Date(createdAt).getTime() / 1000 - HOT_EPOCH;
  return sign * order + seconds / HOT_DECAY;
}

// The same formula as a MongoDB aggregation expression, so a vote can update score and hotScore
// in one atomic update. Recomputing hotScore in Node after a separate read would let two
// concurrent votes write a stale value.
export function hotScoreExpr(scoreField = '$score', createdField = '$createdAt') {
  return {
    $add: [
      {
        $multiply: [
          { $cond: [{ $gt: [scoreField, 0] }, 1, { $cond: [{ $lt: [scoreField, 0] }, -1, 0] }] },
          { $log10: { $max: [{ $abs: scoreField }, 1] } },
        ],
      },
      { $divide: [{ $subtract: [{ $divide: [{ $toLong: createdField }, 1000] }, HOT_EPOCH] }, HOT_DECAY] },
    ],
  };
}

export const UPVOTE_MILESTONES = [10, 25, 50, 100, 250, 500];

export function crossedMilestone(oldUps, newUps) {
  return UPVOTE_MILESTONES.filter((m) => oldUps < m && newUps >= m).pop() ?? null;
}
