import mongoose from 'mongoose';

const commentSchema = new mongoose.Schema(
  {
    post: { type: mongoose.Schema.Types.ObjectId, ref: 'Post', required: true },
    author: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    parent: { type: mongoose.Schema.Types.ObjectId, ref: 'Comment', default: null },
    // Materialized path, e.g. "000001.000004.000002". Sorting by path returns the whole tree in thread order.
    path: { type: String, required: true },
    depth: { type: Number, default: 0 },
    isGhost: { type: Boolean, default: false },
    body: { type: String, required: true, maxlength: 5000 },

    ups: { type: Number, default: 0 },
    downs: { type: Number, default: 0 },
    score: { type: Number, default: 0 },
    flagCount: { type: Number, default: 0 },

    status: { type: String, enum: ['live', 'held', 'removed', 'deleted'], default: 'live' },
    removedRule: Number,
    editedAt: Date,
  },
  { timestamps: true },
);

commentSchema.index({ post: 1, path: 1 });
commentSchema.index({ status: 1, flagCount: -1 });

export const Comment = mongoose.model('Comment', commentSchema);
