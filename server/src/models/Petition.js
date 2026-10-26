import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

export const PETITION_CATEGORIES = ['academics', 'hostel', 'mess', 'facilities', 'administration', 'other'];
export const PETITION_UPDATE_TYPES = ['submitted', 'responded', 'resolved', 'update'];

// ThaparVoice: a student petition. Pages are public (shareable on WhatsApp/Instagram), signing
// needs a verified college account, and the creator and signers are never shown.
const petitionSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, maxlength: 120 },
    ask: { type: String, required: true, maxlength: 300 }, // the one concrete change requested
    body: { type: String, default: '', maxlength: 5000 }, // why it matters
    category: { type: String, enum: PETITION_CATEGORIES, required: true },
    createdBy: { type: ObjectId, ref: 'User', required: true }, // never sent to clients
    status: { type: String, enum: ['pending', 'live', 'rejected', 'closed'], default: 'pending' },
    rejectReason: String,
    reviewedBy: String, // mod handle
    goal: { type: Number, default: 1000 },
    signatureCount: { type: Number, default: 0 },
    goalReachedAt: Date,
    // Printed on the PDF so anyone (e.g. the DOAA office) can check the report online.
    verifyCode: { type: String, required: true, unique: true },
    updates: [
      {
        type: { type: String, enum: PETITION_UPDATE_TYPES, required: true },
        text: { type: String, required: true, maxlength: 1000 },
        by: String,
        at: { type: Date, default: Date.now },
        _id: false,
      },
    ],
  },
  { timestamps: true },
);
petitionSchema.index({ status: 1, signatureCount: -1, _id: -1 });
petitionSchema.index({ status: 1, _id: -1 });
petitionSchema.index({ createdBy: 1, createdAt: -1 });

export const Petition = mongoose.model('Petition', petitionSchema);

const signatureSchema = new mongoose.Schema(
  {
    petition: { type: ObjectId, ref: 'Petition', required: true },
    user: { type: ObjectId, ref: 'User', required: true }, // never sent to clients
    // Snapshots for the report's breakdown. Only shown as totals, and only for groups of 10+.
    hostel: String,
    year: String,
    comment: { type: String, maxlength: 280 },
    commentHidden: { type: Boolean, default: false },
  },
  { timestamps: true },
);
// One signature per student per petition, enforced by the database.
signatureSchema.index({ petition: 1, user: 1 }, { unique: true });
signatureSchema.index({ petition: 1, createdAt: -1 });

export const Signature = mongoose.model('Signature', signatureSchema);
