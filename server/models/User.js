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

const User = mongoose.model('User', userSchema);

export default User;
