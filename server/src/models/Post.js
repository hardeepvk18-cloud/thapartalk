import mongoose from 'mongoose';

const pollSchema = new mongoose.Schema(
  {
    options: [{ text: { type: String, required: true }, votes: { type: Number, default: 0 }, _id: false }],
    totalVotes: { type: Number, default: 0 },
    closesAt: Date,
  },
  { _id: false },
);

const postSchema = new mongoose.Schema(
  {
    space: { type: String, required: true },
    // Kept for ghost posts too, so bans and rate limits still work. Never sent to clients for ghost posts.
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    isGhost: { type: Boolean, default: false },
    type: { type: String, enum: ['text', 'image', 'poll', 'link'], required: true },
    title: { type: String, required: true, maxlength: 200 },
    body: { type: String, default: '', maxlength: 10000 },
    imageUrls: [String],
    link: String,
    poll: pollSchema,

    ups: { type: Number, default: 0 },
    downs: { type: Number, default: 0 },
    score: { type: Number, default: 0 },
    hotScore: { type: Number, default: 0 },

    commentCount: { type: Number, default: 0 },
    commentSeq: { type: Number, default: 0 },
    flagCount: { type: Number, default: 0 },

    status: { type: String, enum: ['live', 'held', 'removed', 'deleted'], default: 'live' },
    removedRule: Number,
  },
  { timestamps: true },
);

// One index per feed sort, with and without a space filter.
postSchema.index({ status: 1, hotScore: -1, _id: -1 });
postSchema.index({ status: 1, score: -1, _id: -1 });
postSchema.index({ status: 1, _id: -1 });
postSchema.index({ space: 1, status: 1, hotScore: -1, _id: -1 });
postSchema.index({ space: 1, status: 1, score: -1, _id: -1 });
postSchema.index({ space: 1, status: 1, _id: -1 });
postSchema.index({ author: 1, createdAt: -1 });
postSchema.index({ status: 1, flagCount: -1 });

export const Post = mongoose.model('Post', postSchema);
