import mongoose from 'mongoose';

const expenseSchema = new mongoose.Schema(
  {
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      required: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 200,
    },
    category: {
      type: String,
      trim: true,
      maxlength: 50,
    },
    amountMinor: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'amountMinor must be an integer',
      },
    },
    currency: {
      type: String,
      required: true,
      match: /^[A-Z]{3}$/,
    },
    exchangeRate: {
      type: String,
      required: true,
      match: /^\d+(\.\d{1,10})?$/,
    },
    rateDate: {
      type: Date,
      required: true,
    },
    rateProvider: {
      type: String,
      required: true,
      trim: true,
    },
    amountBaseMinor: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isInteger,
        message: 'amountBaseMinor must be an integer',
      },
    },
    paidBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    splitType: {
      type: String,
      enum: ['equal', 'exact', 'percent'],
      required: true,
    },
    spentOn: {
      type: Date,
      required: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    version: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  },
);

expenseSchema.index({ group: 1, spentOn: 1 });
expenseSchema.index({ group: 1, isDeleted: 1 });

export const Expense = mongoose.model('Expense', expenseSchema);
