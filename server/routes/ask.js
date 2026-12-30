import express from 'express';
import { body, checkExact } from 'express-validator';
import { requireAuth } from '../middleware/auth.js';
import { askLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import { answerQuestion } from '../services/ask.js';

// Ask routes. Mounted at /api/ask in app.js:
//   POST /api/ask   { question }  ->  { answer, source }
//
// Answers from RideReady's own documents (see services/ask.js). When they
// don't hold the answer the reply is still 200: { answer: "I don't know",
// source: "" }. Login needed, and 10 questions a minute per rider, because
// each question costs money.
const router = express.Router();

export const MAX_QUESTION = 300;
const LENGTH_MESSAGE = `Type a question of 1 to ${MAX_QUESTION} characters.`;

const rules = checkExact(
  [
    body('question')
      .isString().withMessage(LENGTH_MESSAGE).bail()
      .trim()
      .isLength({ min: 1, max: MAX_QUESTION }).withMessage(LENGTH_MESSAGE),
  ],
  { message: 'Send only a question.' },
);

// requireAuth comes before the limiter, which counts by rider.
router.post('/', requireAuth, askLimiter, rules, validate, async (req, res) => {
  res.json(await answerQuestion(req.body.question));
});

export default router;
