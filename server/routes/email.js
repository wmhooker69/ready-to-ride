import express from 'express';
import User from '../models/User.js';
import { isValidUnsubscribeToken } from '../services/unsubscribe.js';

// Unsubscribe from seasonal emails, straight from the link in an email (no
// login: the signed token in the link says which account it's for).
//   GET  /api/email/unsubscribe?u=<id>&t=<token>  a page with a button
//   POST /api/email/unsubscribe?u=<id>&t=<token>  turns the emails off
// GET only shows the button, so mail scanners that open links can't
// unsubscribe anyone by accident. Mail apps' one-click unsubscribe (RFC
// 8058) sends the POST directly.
const router = express.Router();

const page = (title, body) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title></head>
<body style="margin:0;background:#f4f5f7;font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1f2328;">
<main style="max-width:480px;margin:40px auto;padding:24px;background:#fff;border-radius:10px;">
<h1 style="margin:0 0 12px;font-size:22px;">${title}</h1>${body}</main></body></html>`;

const BAD_LINK = page('This link doesn\'t work',
  '<p>This unsubscribe link is incomplete or has been changed. Use the link from the email exactly as it is, or turn seasonal emails off on the Garage page in RideReady.</p>');

const valid = (req) => isValidUnsubscribeToken(req.query.u, req.query.t);

router.get('/unsubscribe', (req, res) => {
  if (!valid(req)) return res.status(400).type('html').send(BAD_LINK);
  const action = `?${new URLSearchParams({ u: req.query.u, t: req.query.t })}`;
  res.type('html').send(page('Unsubscribe from seasonal emails?',
    `<p>You'll stop getting the October winterizing and March de-winterizing emails from RideReady.</p>
<form method="post" action="${action}"><button type="submit" style="min-height:44px;padding:0 18px;border:0;border-radius:8px;background:#2f6feb;color:#fff;font-size:16px;font-weight:600;cursor:pointer;">Unsubscribe</button></form>`));
});

router.post('/unsubscribe', async (req, res) => {
  if (!valid(req)) return res.status(400).type('html').send(BAD_LINK);
  // An account that's gone is already unsubscribed: same answer.
  await User.updateOne({ _id: req.query.u }, { seasonalEmails: false });
  res.type('html').send(page('You\'re unsubscribed',
    '<p>You won\'t get seasonal emails from RideReady any more. You can turn them back on any time on the Garage page.</p>'));
});

export default router;
