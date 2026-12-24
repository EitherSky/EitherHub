const mongoose = require('mongoose');

const udhaarSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    type: {
      type: String,
      enum: ['lena', 'dena'],
      default: 'lena',
      index: true,
    },
    expression: {
      type: String,
      default: '',
      trim: true,
      maxlength: 5000,
    },
    total: {
      type: Number,
      required: true,
      default: 0,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    versionKey: false,
  }
);

module.exports = mongoose.model('Udhaar', udhaarSchema);
