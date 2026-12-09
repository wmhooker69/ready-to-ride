import multer from 'multer';

// Image types we accept, and the file extension each is saved with. The
// extension comes from this list, never from the uploaded file's name.
export const IMAGE_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

// multer config: keep the upload in memory (req.file.buffer) instead of
// writing it to disk, so storeFile decides where it goes. One file only,
// at most 5 MB, and only the image types above.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
  fileFilter: (req, file, cb) => {
    if (IMAGE_TYPES[file.mimetype]) return cb(null, true);
    const error = new Error(`Only ${Object.keys(IMAGE_TYPES).join(', ')} images are allowed.`);
    error.status = 400;
    cb(error);
  },
});

// Accepts a single file in the form field "image". multer's errors (too big,
// wrong field name, wrong type) become clear 4xx answers here instead of
// reaching the generic 500 error handler.
export function uploadImage(req, res, next) {
  upload.single('image')(req, res, (error) => {
    if (!error) return next();

    if (error instanceof multer.MulterError) {
      if (error.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: `Image must be ${MAX_IMAGE_BYTES / 1024 / 1024} MB or smaller.` });
      }
      if (error.code === 'LIMIT_UNEXPECTED_FILE' || error.code === 'LIMIT_FILE_COUNT') {
        return res.status(400).json({ error: 'Send exactly one file, in the form field named "image".' });
      }
      return res.status(400).json({ error: `Upload failed: ${error.message}` });
    }
    if (error.status === 400) {
      return res.status(400).json({ error: error.message });
    }
    next(error);
  });
}

// The browser-supplied type (file.mimetype) can be faked, so also check the
// first bytes really are that kind of image before storing anything.
export function looksLikeImage(buffer, mimetype) {
  const starts = (...bytes) => bytes.every((b, i) => buffer[i] === b);
  switch (mimetype) {
    case 'image/jpeg':
      return starts(0xff, 0xd8, 0xff);
    case 'image/png':
      return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case 'image/gif':
      return buffer.subarray(0, 6).toString('ascii').startsWith('GIF8');
    case 'image/webp':
      return buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
    default:
      return false;
  }
}
