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
// writing it to disk, so storeFile decides where it goes.
const upload = multer({
  storage: multer.memoryStorage(),

  // Size cap: one file, at most 5 MB. Over the cap, multer stops reading and
  // raises a MulterError with code LIMIT_FILE_SIZE (→ 413 in errorHandler.js).
  limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },

  // Type whitelist: only the image types in IMAGE_TYPES get through. Anything
  // else raises UNSUPPORTED_FILE_TYPE (→ 400 in errorHandler.js).
  fileFilter: (req, file, cb) => {
    if (IMAGE_TYPES[file.mimetype]) return cb(null, true);
    const error = new Error(`Only ${Object.keys(IMAGE_TYPES).join(', ')} images are allowed (got ${file.mimetype}).`);
    error.code = 'UNSUPPORTED_FILE_TYPE';
    cb(error);
  },
});

// Accepts a single file in the form field "image". Its errors go to the
// central error handler (middleware/errorHandler.js), which turns them into
// clear 4xx answers.
export const uploadImage = upload.single('image');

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
