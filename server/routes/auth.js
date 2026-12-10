import 'dotenv/config';
import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User, { EMAIL_PATTERN, DISPLAY_NAME_MAX } from '../models/User.js';
import { loginLimiter, signupLimiter } from '../middleware/rateLimit.js';

// Account routes. Mounted at the root in app.js, so '/signup' here is POST /signup.
const router = express.Router();

// SIGNUP - POST /signup
// Creates an account. Only email, password, and displayName are read; anything else
// in the body (role, _id, ...) is ignored, so nobody can sign up as an admin.
router.post('/signup', signupLimiter, async (req, res) => {
  try {
    const { email, password, displayName } = req.body ?? {};

    if (email === undefined || email === null || email === '') {
      return res.status(400).json({ error: 'Email is required' });
    }
    if (typeof email !== 'string' || !EMAIL_PATTERN.test(email.trim())) {
      return res.status(400).json({ error: 'Email must be a valid email address, for example ada@example.com' });
    }
    if (password === undefined || password === null || password === '') {
      return res.status(400).json({ error: 'Password is required' });
    }
    if (typeof password !== 'string') {
      return res.status(400).json({ error: 'Password must be text, in quotes' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: `Password must be at least 8 characters long (yours has ${password.length}).` });
    }
    // bcrypt only uses the first 72 bytes, so anything longer would be
    // silently ignored when checking the password. Refuse it instead.
    if (Buffer.byteLength(password, 'utf8') > 72) {
      return res.status(400).json({ error: 'Password must be 72 characters or fewer' });
    }
    if (displayName === undefined || displayName === null) {
      return res.status(400).json({ error: 'Display name is required' });
    }
    if (typeof displayName !== 'string') {
      return res.status(400).json({ error: 'Display name must be text' });
    }
    if (displayName.trim() === '') {
      return res.status(400).json({ error: 'Display name cannot be blank' });
    }
    if (displayName.trim().length > DISPLAY_NAME_MAX) {
      return res.status(400).json({ error: `Display name must be ${DISPLAY_NAME_MAX} characters or fewer` });
    }

    // Match the model, which stores emails trimmed and lowercased.
    const normalizedEmail = email.trim().toLowerCase();
    if (await User.exists({ email: normalizedEmail })) {
      return res.status(409).json({ error: 'Email already registered.' });
    }

    // Only the bcrypt hash is stored, never the password itself.
    const passwordHash = await User.hashPassword(password);
    const user = await User.create({ email: normalizedEmail, passwordHash, displayName: displayName.trim() });

    // Build the response by hand, so the password hash can never slip out.
    res.status(201).json({ id: user._id, email: user.email, displayName: user.displayName });
  } catch (error) {
    // Two signups with the same email at the same moment can both pass the
    // check above; the database's unique index stops the second one here.
    if (error.code === 11000) {
      return res.status(409).json({ error: 'Email already registered.' });
    }
    // Rules checked only by the model, such as the 100-character name limit.
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map((e) => e.message);
      return res.status(400).json({ error: messages.join('. ') });
    }
    console.error(error);
    res.status(500).json({ error: 'Something went wrong while creating your account. Please try again.' });
  }
});

// One message for both "no such email" and "wrong password", so a caller
// can't use this route to find out which emails have accounts.
const INVALID_LOGIN = 'Invalid email or password.';

// A real bcrypt hash of a random value. When no user matches, we still run
// bcrypt.compare against this, so a wrong email takes as long as a wrong
// password and the response time doesn't give the answer away either.
const DUMMY_HASH = bcrypt.hashSync('no-user-has-this-password', 10);

// LOGIN - POST /login
// Checks email and password and, if they match, returns a token valid for 1 hour.
router.post('/login', loginLimiter, async (req, res) => {
  try {
    const { email, password } = req.body ?? {};

    // Both must be text. This also blocks query tricks such as
    // { "email": { "$ne": "" } }, which would otherwise match any user.
    if (typeof email !== 'string' || email.trim() === '' || typeof password !== 'string' || password === '') {
      return res.status(400).json({ error: 'Email and password are required, as text' });
    }

    // Emails are stored trimmed and lowercased, so look them up the same way.
    const user = await User.findOne({ email: email.trim().toLowerCase() });

    if (!user || !user.passwordHash) {
      await bcrypt.compare(password, DUMMY_HASH);
      return res.status(401).json({ error: INVALID_LOGIN });
    }

    const passwordMatches = await user.checkPassword(password);
    if (!passwordMatches) {
      return res.status(401).json({ error: INVALID_LOGIN });
    }

    const token = jwt.sign(
      { sub: user._id, email: user.email, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    // Build the user object by hand, so the password hash never leaves the server.
    res.status(200).json({
      token,
      user: { id: user._id, email: user.email, displayName: user.displayName, role: user.role },
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Something went wrong while logging in. Please try again.' });
  }
});

export default router;
