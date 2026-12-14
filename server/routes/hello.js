import express from 'express';
import { requireAuth } from '../middleware/auth.js';

// All paths here are relative to where the router is mounted (/api/hello in server.js).
const router = express.Router();

// In-memory storage: resets when the server restarts.
let message = 'hello';

router.get('/', (req, res) => {
  res.json({ message });
});

// Changing the greeting changes it for everyone, so it needs a login token.
// Everyone sees the greeting, so it is short: only { message }, at most
// MESSAGE_MAX characters after trimming.
export const MESSAGE_MAX = 200;

router.put('/', requireAuth, (req, res) => {
  const body = req.body;
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ message: 'Send a JSON object, for example { "message": "hello" }' });
  }
  const unknown = Object.keys(body).filter((key) => key !== 'message');
  if (unknown.length > 0) {
    return res.status(400).json({ message: `Only "message" can be sent (not ${unknown.join(', ')}).` });
  }
  const newMessage = body.message;
  if (typeof newMessage !== 'string' || newMessage.trim() === '') {
    return res.status(400).json({ message: 'Message is required and must be text that is not blank' });
  }
  if (newMessage.trim().length > MESSAGE_MAX) {
    return res.status(400).json({ message: `Message must be ${MESSAGE_MAX} characters or fewer` });
  }

  message = newMessage.trim();
  res.json({ message });
});

export default router;
