const mongoose = require('mongoose');

const gullakProofSchema = new mongoose.Schema(
  {
    cellKey: {
      type: String,
      required: true,
      trim: true,
      maxlength: 32,
      index: true,
    },
    proofHash: {
      type: String,
      required: true,
      trim: true,
      maxlength: 128,
      unique: true,
      index: true,
    },
    utr: {
      type: String,
      default: '',
      trim: true,
      maxlength: 32,
      index: true,
    },
    cashType: {
      type: String,
      enum: ['note', 'coin', 'plain'],
      default: 'plain',
    },
    serialNumber: {
      type: String,
      default: '',
      trim: true,
      uppercase: true,
      maxlength: 16,
      index: { sparse: true },
    },
    mimeType: {
      type: String,
      required: true,
      trim: true,
      maxlength: 40,
    },
    imageData: {
      type: String,
      required: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  {
    versionKey: false,
  }
);

module.exports = mongoose.model('GullakProof', gullakProofSchema);
