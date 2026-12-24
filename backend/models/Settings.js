const mongoose = require('mongoose');

const DEFAULT_FEATURED_SMM_RATES = [
  { key: 'followers', label: 'Instagram Followers', rate: 57 },
  { key: 'comments', label: 'Instagram Comments', rate: 62 },
  { key: 'likes', label: 'Instagram Likes', rate: 58 },
  { key: 'reach', label: 'Instagram Reach', rate: 11 },
  { key: 'views', label: 'Instagram Views', rate: 4 },
  { key: 'reposts', label: 'Instagram Reposts', rate: 53 },
  { key: 'shares', label: 'Instagram Shares', rate: 3 },
];

const featuredRateSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      trim: true,
    },
    label: {
      type: String,
      required: true,
      trim: true,
    },
    rate: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  {
    _id: false,
  }
);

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
    featuredSmmRates: {
      type: [featuredRateSchema],
      default: () => DEFAULT_FEATURED_SMM_RATES.map((item) => ({ ...item })),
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

settingsSchema.statics.DEFAULT_FEATURED_SMM_RATES = DEFAULT_FEATURED_SMM_RATES;

settingsSchema.statics.getSingleton = async function getSingleton() {
  return this.findOneAndUpdate(
    { key: 'global' },
    { $setOnInsert: { key: 'global' } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
};

module.exports = mongoose.model('Settings', settingsSchema);
