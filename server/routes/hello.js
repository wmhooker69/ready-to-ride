import express from 'express';

// All paths here are relative to where the router is mounted (/api/hello in server.js).
const router = express.Router();

// In-memory storage: resets when the server restarts.
let message = 'hello';

router.get('/', (req, res) => {
  res.json({ message });
});

router.put('/', (req, res) => {
  const newMessage = req.body?.message;

  if (typeof newMessage !== 'string' || newMessage.trim() === '') {
    return res.status(400).json({ error: 'Message is required and must be text that is not blank' });
  }

  message = newMessage;
  res.json({ message });
});

export default router;
