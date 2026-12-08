import crypto from 'node:crypto';
import mongoose from 'mongoose';

const INVITE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const INVITE_LENGTH = 10;

function generateInviteCode() {
  let code = '';
  while (code.length < INVITE_LENGTH) {
    const bytes = crypto.randomBytes(INVITE_LENGTH);
    for (const byte of bytes) {
      // Rejection sampling avoids modulo bias across the 62-char alphabet
      if (byte < 248 && code.length < INVITE_LENGTH) {
        code += INVITE_ALPHABET[byte % INVITE_ALPHABET.length];
      }
    }
  }
  return code;
}

const groupSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 500,
    },
    baseCurrency: {
      type: String,
      required: true,
      default: 'USD',
      match: /^[A-Z]{3}$/,
    },
    startDate: {
      type: Date,
    },
    endDate: {
      type: Date,
      validate: {
        validator(value) {
          if (!value || !this.startDate) return true;
          return value.getTime() >= this.startDate.getTime();
        },
        message: 'endDate must be on or after startDate',
      },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    inviteCode: {
      type: String,
      required: true,
      match: /^[A-Za-z0-9]{10}$/,
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    toJSON: {
      transform(_doc, ret) {
        delete ret.__v;
        return ret;
      },
    },
  },
);

groupSchema.index({ inviteCode: 1 }, { unique: true });

groupSchema.statics.generateInviteCode = generateInviteCode;

groupSchema.pre('validate', function assignInviteCode() {
  if (!this.inviteCode) {
    this.inviteCode = generateInviteCode();
  }
});

export const Group = mongoose.model('Group', groupSchema);
