import express from 'express';
import User from '../models/User.js';
import { EMAIL_PATTERN } from './users.js';

// Account routes. Mounted at the root in app.js, so '/signup' here is POST /signup.
const router = express.Router();

// SIGNUP - POST /signup
// Creates an account. Only email, password, and name are read; anything else
// in the body (role, _id, ...) is ignored, so nobody can sign up as an admin.
router.post('/signup', async (req, res) => {
  try {
    const { email, password, name } = req.body ?? {};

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
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }
    if (name === undefined || name === null) {
      return res.status(400).json({ error: 'Name is required' });
    }
    if (typeof name !== 'string') {
      return res.status(400).json({ error: 'Name must be text' });
    }
    if (name.trim() === '') {
      return res.status(400).json({ error: 'Name cannot be blank' });
    }

    // Match the model, which stores emails trimmed and lowercased.
    const normalizedEmail = email.trim().toLowerCase();
    if (await User.exists({ email: normalizedEmail })) {
      return res.status(409).json({ error: 'Email already registered.' });
    }

    // The model's pre-save hook hashes the password before it is stored.
    const user = await User.create({ email: normalizedEmail, password, name });

    // Build the response by hand, so the password hash can never slip out.
    res.status(201).json({ id: user._id, email: user.email, name: user.name });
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

export default router;
