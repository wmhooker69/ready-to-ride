import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Where files are written for now: <project>/uploads, served by app.js at
// /uploads. UPLOAD_DIR overrides it (the tests use a temporary folder).
// Read on every call, so .env and tests can change them.
const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const uploadDir = () => process.env.UPLOAD_DIR || path.join(PROJECT_ROOT, 'uploads');

// The address the server is reached at, for building full URLs.
// Set PUBLIC_URL in .env when the API is hosted somewhere else.
const publicUrl = () => process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 4000}`;

/**
 * Saves a file and returns the public URL it can be fetched from.
 *
 * This is the only place that knows files live on the local disk. To move to
 * S3 or Cloudinary, replace the body of this function with their upload call
 * and return the URL they give back. Nothing else in the app has to change.
 *
 * @param {Buffer} buffer    the file's bytes (multer's req.file.buffer)
 * @param {string} filename  the name to store it under; the caller makes it unique and safe
 * @returns {Promise<string>} the file's public URL
 */
export async function storeFile(buffer, filename) {
  // path.basename strips any folders, so a name like "../../x" can't escape the upload folder.
  const safeName = path.basename(filename);
  const dir = uploadDir();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, safeName), buffer);
  return `${publicUrl()}/uploads/${encodeURIComponent(safeName)}`;
}
