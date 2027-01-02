const mongoose = require('mongoose');

const gullakCellSchema = new mongoose.Schema(
  {
    row: { type: Number, required: true, min: 0 },
    col: { type: Number, required: true, min: 0 },
    cellKey: { type: String, default: '', trim: true, maxlength: 32 },
    dayNumber: { type: Number, default: null },
    dateStr: { type: String, default: '', trim: true, maxlength: 16 },
    amount: { type: Number, default: 0, min: 0 },
    actualAmount: { type: Number, default: null },
    proofNote: { type: String, default: '', trim: true, maxlength: 500 },
    utr: { type: String, default: '', trim: true, maxlength: 32 },
    cashType: {
      type: String,
      enum: ['note', 'coin', 'plain'],
      default: 'plain',
    },
    serialNumber: { type: String, default: '', trim: true, uppercase: true, maxlength: 16 },
    proofId: { type: mongoose.Schema.Types.ObjectId, ref: 'GullakProof', default: null },
    hasProofImage: { type: Boolean, default: false },
    proofHash: { type: String, default: '', trim: true, maxlength: 128 },
    status: {
      type: String,
      enum: ['pending', 'verified', 'mismatch'],
      default: 'pending',
    },
    mismatchDiff: { type: Number, default: 0 },
    verified: { type: Boolean, default: false },
    completedAt: { type: Date, default: null },
  },
  { _id: false }
);

const gullakLogSchema = new mongoose.Schema(
  {
    cellKey: { type: String, required: true, trim: true, maxlength: 32 },
    amount: { type: Number, default: 0 },
    actualAmount: { type: Number, default: null },
    mismatchDiff: { type: Number, default: 0 },
    action: { type: String, required: true, trim: true, maxlength: 40 },
    proofNote: { type: String, default: '', trim: true, maxlength: 500 },
    utr: { type: String, default: '', trim: true, maxlength: 32 },
    cashType: {
      type: String,
      enum: ['note', 'coin', 'plain'],
      default: 'plain',
    },
    serialNumber: { type: String, default: '', trim: true, uppercase: true, maxlength: 16 },
    proofId: { type: mongoose.Schema.Types.ObjectId, ref: 'GullakProof', default: null },
    hasProofImage: { type: Boolean, default: false },
    proofHash: { type: String, default: '', trim: true, maxlength: 128 },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const gullakStateSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      default: 'Default Gullak',
      trim: true,
      maxlength: 120,
    },
    mode: {
      type: String,
      enum: ['matrix', 'challenge365'],
      default: 'matrix',
    },
    challengeStartDate: {
      type: String,
      default: '',
      trim: true,
      maxlength: 16,
    },
    rows: {
      type: Number,
      default: 10,
      min: 1,
      max: 400,
    },
    cols: {
      type: Number,
      default: 7,
      min: 1,
      max: 14,
    },
    targetAmount: {
      type: Number,
      default: 20000,
      min: 1,
    },
    allowedDenominations: {
      type: [Number],
      default: [500, 400, 300, 200, 100],
    },
    cells: {
      type: [gullakCellSchema],
      default: [],
    },
    logs: {
      type: [gullakLogSchema],
      default: [],
    },
    nagEnabled: {
      type: Boolean,
      default: true,
    },
    discordWebhookUrl: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    discordUserId: {
      type: String,
      default: '',
      trim: true,
      maxlength: 32,
    },
    mentionMode: {
      type: String,
      enum: ['user', 'everyone'],
      default: 'user',
    },
    nagStartTime: {
      type: String,
      default: '21:00',
      trim: true,
      maxlength: 10,
    },
    nagEndTime: {
      type: String,
      default: '22:30',
      trim: true,
      maxlength: 10,
    },
    nagIntervalMinutes: {
      type: Number,
      default: 5,
      min: 1,
      max: 1440,
    },
    nagMessageTemplate: {
      type: String,
      default:
        "🔔 **Digital Gullak Reminder** — Today's deposit is still pending!\nNext cell: **{cell}** (₹{amount})\nVerify now: {url}",
      trim: true,
      maxlength: 1000,
    },
    depositMessageTemplate: {
      type: String,
      default:
        '✅ **Gullak Deposit Verified — {day}**\nAmount Paid: **{amount}**\nMethod: **{method}** (Ref: `{ref}`)\nProgress: **{done} / {total}** · **{saved} / {goal}**\nTime: {time}',
      trim: true,
      maxlength: 1000,
    },
    nagPausedDate: {
      type: String,
      default: '',
      trim: true,
      maxlength: 16,
    },
    lastNagAt: {
      type: Date,
      default: null,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
);

module.exports = mongoose.model('GullakState', gullakStateSchema);
