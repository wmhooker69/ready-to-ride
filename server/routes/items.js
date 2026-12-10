import { randomUUID } from 'node:crypto';
import express from 'express';
import mongoose from 'mongoose';
import Item from '../models/Item.js';
import { requireAuth } from '../middleware/auth.js';
import { uploadImage, looksLikeImage, IMAGE_TYPES } from '../middleware/upload.js';
import { storeFile } from '../storage/storeFile.js';

// Item routes. Mounted at /api/items in app.js.
const router = express.Router();

const NAME_MAX = 200;

// GET /api/items
// The logged-in user's own items, newest first.
router.get('/', requireAuth, async (req, res) => {
  const items = await Item.find({ userId: req.user.sub }).sort('-createdAt _id');
  res.json(items);
});

// POST /api/items   Body: { "name": "Lamp" }
// Creates an item owned by the logged-in user. Only "name" may be sent: the
// owner comes from the token, and imageUrl is set by the upload route below.
router.post('/', requireAuth, async (req, res) => {
  const body = req.body;
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    return res.status(400).json({ error: 'Send a JSON object, for example { "name": "Lamp" }' });
  }

  const unknown = Object.keys(body).filter((key) => key !== 'name');
  if (unknown.length > 0) {
    return res.status(400).json({
      error: `Only "name" can be sent when creating an item (not ${unknown.join(', ')}). Upload an image with POST /api/items/:id/image.`,
    });
  }

  const { name } = body;
  if (typeof name !== 'string' || name.trim() === '') {
    return res.status(400).json({ error: 'Name is required and must be text that is not blank' });
  }
  if (name.trim().length > NAME_MAX) {
    return res.status(400).json({ error: `Name must be ${NAME_MAX} characters or fewer` });
  }

  const item = await Item.create({ name: name.trim(), userId: req.user.sub });
  res.status(201).json(item);
});

// POST /api/items/:id/image
// Body: multipart/form-data with one file in the field "image".
// requireAuth runs first, so a caller without a valid token is turned away
// before multer reads any of the upload into memory.
router.post('/:id/image', requireAuth, uploadImage, async (req, res) => {
  // 1. A file must have been sent (multer puts it on req.file).
  if (!req.file) {
    return res.status(400).json({ error: 'No file sent. Attach an image in the form field named "image".' });
  }
  if (!looksLikeImage(req.file.buffer, req.file.mimetype)) {
    return res.status(400).json({ error: 'That file is not a valid image of the type it claims to be.' });
  }

  // 2. The item must exist and belong to the logged-in user. Checked before
  //    storing, so a rejected request never leaves a file behind.
  if (!mongoose.isValidObjectId(req.params.id)) {
    return res.status(400).json({ error: 'Item id is not valid' });
  }
  const item = await Item.findById(req.params.id);
  if (!item) {
    return res.status(404).json({ error: 'Item not found' });
  }
  if (item.userId.toString() !== req.user.sub) {
    return res.status(403).json({ error: 'You do not have permission to change this item.' });
  }

  // 3. Save the FILE: its bytes go to storage, and we get its URL back.
  //    The name is ours (item id + random id + extension from the checked
  //    type), never the uploader's, so it can't clash or contain paths.
  const filename = `${item.id}-${randomUUID()}.${IMAGE_TYPES[req.file.mimetype]}`;
  const url = await storeFile(req.file.buffer, filename);

  // 4. Save the URL: only the text address goes into MongoDB, not the file.
  item.imageUrl = url;
  await item.save();

  res.status(200).json(item);
});

export default router;
