import mongoose from 'mongoose';

const expenseShareSchema = new mongoose.Schema({
  expense: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Expense',
    required: true,
  },
  group: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Group',
    required: true,
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  shareBaseMinor: {
    type: Number,
    required: true,
    min: 0,
    validate: {
      validator: Number.isInteger,
      message: 'shareBaseMinor must be an integer',
    },
  },
});

expenseShareSchema.index({ expense: 1, user: 1 }, { unique: true });
expenseShareSchema.index({ group: 1, user: 1 });

export const ExpenseShare = mongoose.model('ExpenseShare', expenseShareSchema);
