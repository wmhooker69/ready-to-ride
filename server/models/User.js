import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

// A user owns tasks: the "one" side of a one-to-many relationship.
// Tasks point at a user through task.userId; a user does not list its tasks.
const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [8, 'Password must be at least 8 characters'],
    },
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [100, 'Name must be 100 characters or fewer'],
    },
    role: {
      type: String,
      enum: {
        values: ['user', 'admin'],
        message: 'Role must be "user" or "admin"',
      },
      default: 'user',
    },
  },
  { timestamps: true }
);

// Hash the password before it is stored, so the database never holds it in
// plain text. Validation runs first, so the 8-character minimum is checked
// against what the user typed, not against the hash.
userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;
  this.password = await bcrypt.hash(this.password, 10);
});

const User = mongoose.model('User', userSchema);

export default User;
