const mongoose = require('mongoose');

const tradeSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['I2C', 'C2I', 'C2C'],
      required: true,
      uppercase: true,
      trim: true,
    },
    fromCurrency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      maxlength: 16,
    },
    toCurrency: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      maxlength: 16,
    },
    inputAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    outputAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    rateUsed: {
      type: Number,
      required: true,
      min: 0,
    },
    note: {
      type: String,
      default: '',
      trim: true,
      maxlength: 500,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    versionKey: false,
  }
);

module.exports = mongoose.model('Trade', tradeSchema);
