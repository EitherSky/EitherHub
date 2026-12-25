const mongoose = require('mongoose');

const gullakCellSchema = new mongoose.Schema(
  {
    row: { type: Number, required: true, min: 0 },
    col: { type: Number, required: true, min: 0 },
    amount: { type: Number, default: 0, min: 0 },
    verified: { type: Boolean, default: false },
    completedAt: { type: Date, default: null },
  },
  { _id: false }
);

const gullakLogSchema = new mongoose.Schema(
  {
    cellKey: { type: String, required: true, trim: true, maxlength: 32 },
    amount: { type: Number, default: 0 },
    action: { type: String, required: true, trim: true, maxlength: 40 },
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
    rows: {
      type: Number,
      default: 10,
      min: 1,
      max: 20,
    },
    cols: {
      type: Number,
      default: 7,
      min: 1,
      max: 14,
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
