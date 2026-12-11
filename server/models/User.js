import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

// Same rule the signup and /users routes use, so all three agree.
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const DISPLAY_NAME_MAX = 100;

// bcrypt cost factor: each +1 doubles the time to hash (and to guess).
// 12 takes a few hundred milliseconds per hash on a typical server.
export const BCRYPT_ROUNDS = 12;

// A rider's account. Bikes, tasks and items point at a user by its _id.
const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true, // a database index: two accounts can never share an email
      lowercase: true,
      trim: true,
      match: [EMAIL_PATTERN, 'Email must be a valid email address, for example ada@example.com'],
    },
    // Only ever a bcrypt hash, never the password itself. Set it with
    // User.hashPassword(plain); check a login with user.checkPassword(plain).
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required'],
    },
    displayName: {
      type: String,
      required: [true, 'Display name is required'],
      trim: true,
      maxlength: [DISPLAY_NAME_MAX, `Display name must be ${DISPLAY_NAME_MAX} characters or fewer`],
    },
    // Put into the login token. Signup always makes a "user".
    role: {
      type: String,
      enum: {
        values: ['user', 'admin'],
        message: 'Role must be "user" or "admin"',
      },
      default: 'user',
    },
    // Mobile number for resetting a forgotten password by text, stored as
    // E.164 (+19105551234; see utils/phone.js). Optional, and no two
    // accounts share one.
    phone: {
      type: String,
      default: undefined,
      match: [/^\+[1-9]\d{7,14}$/, 'Phone must be stored like +19105551234'],
    },
    // Goes up by one when the password is reset, which logs out every
    // device still holding an older login token (see middleware/auth.js).
    tokenVersion: {
      type: Number,
      default: 0,
      min: 0,
    },
    // Forgotten-password link: only a SHA-256 hash of the link's token is
    // kept (so a database leak can't be used to reset anyone), with when it
    // stops working. Cleared once used.
    resetTokenHash: { type: String, default: undefined },
    resetTokenExpires: { type: Date, default: undefined },
    // Seasonal emails (October winterizing, March de-winterizing). Off until
    // the rider turns them on; the unsubscribe link turns them off.
    seasonalEmails: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
    // Whenever a user is turned into JSON (e.g. res.json(user)), drop the
    // hash, so it can't leak out of the API by accident.
    toJSON: {
      transform: (doc, ret) => {
        delete ret.passwordHash;
        delete ret.tokenVersion;
        delete ret.resetTokenHash;
        delete ret.resetTokenExpires;
        return ret;
      },
    },
  }
);

// Turns a plain password into a hash to store in passwordHash.
userSchema.statics.hashPassword = function hashPassword(plain) {
  return bcrypt.hash(plain, BCRYPT_ROUNDS);
};

// True if plain is this user's password.
userSchema.methods.checkPassword = function checkPassword(plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

// Unique only among accounts that have a phone.
userSchema.index({ phone: 1 }, { unique: true, partialFilterExpression: { phone: { $type: 'string' } } });

const User = mongoose.model('User', userSchema);

export default User;
