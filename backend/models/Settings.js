const mongoose = require('mongoose');

const settingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'global',
      unique: true,
      immutable: true,
    },
    i2cRate: {
      type: Number,
      default: 105,
      min: 0.0001,
    },
    c2iRate: {
      type: Number,
      default: 102,
      min: 0.0001,
    },
    c2cFeePercent: {
      type: Number,
      default: 6,
      min: 0,
      max: 99.99,
    },
    baseMarketRate: {
      type: Number,
      default: 94,
      min: 0.0001,
    },
    followCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    vouchCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    smmMarkupPercent: {
      type: Number,
      default: 20,
      min: 0,
      max: 1000,
    },
    smmCustomRates: {
      type: Map,
      of: Number,
      default: () => ({}),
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

settingsSchema.statics.getSingleton = async function getSingleton() {
  return this.findOneAndUpdate(
    { key: 'global' },
    { $setOnInsert: { key: 'global' } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
};

module.exports = mongoose.model('Settings', settingsSchema);
