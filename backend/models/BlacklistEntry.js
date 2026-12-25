const mongoose = require('mongoose');

const blacklistEntrySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    phone: {
      type: String,
      default: '',
      trim: true,
      maxlength: 32,
      index: true,
    },
    area: {
      type: String,
      default: '',
      trim: true,
      maxlength: 160,
    },
    reason: {
      type: String,
      default: 'No Response',
      trim: true,
      maxlength: 60,
    },
    strikes: {
      type: Number,
      default: 1,
      min: 1,
    },
    note: {
      type: String,
      default: '',
      trim: true,
      maxlength: 1000,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

blacklistEntrySchema.index({ updatedAt: -1, createdAt: -1 });

module.exports = mongoose.model('BlacklistEntry', blacklistEntrySchema);
