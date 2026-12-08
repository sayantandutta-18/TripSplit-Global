import mongoose from 'mongoose';

const settlementSchema = new mongoose.Schema(
  {
    group: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Group',
      required: true,
    },
    fromUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    toUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      validate: {
        validator(value) {
          if (!value || !this.fromUser) return true;
          return String(value) !== String(this.fromUser);
        },
        message: 'fromUser and toUser must not be equal',
      },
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
    note: {
      type: String,
      trim: true,
      maxlength: 200,
    },
    spentOn: {
      type: Date,
      required: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    idempotencyKey: {
      type: String,
      required: true,
    },
  },
  {
    timestamps: true,
  },
);

settlementSchema.index({ group: 1, idempotencyKey: 1 }, { unique: true });

export const Settlement = mongoose.model('Settlement', settlementSchema);
