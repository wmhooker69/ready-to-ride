import { useEffect, useRef, useState } from 'react';
import { apiFetch, SessionExpiredError } from '../api.js';

// Same limits as the server (middleware/upload.js), checked here first so the
// user hears about a wrong file right away instead of after uploading it.
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const MAX_BYTES = 5 * 1024 * 1024;

// File input + Upload button for one item. Sends the file as multipart form
// data in the field "image" to POST /api/items/:id/image, then hands the
// updated item (with its new imageUrl) to onUploaded.
export default function ImageUpload({ itemId, onUploaded }) {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef(null);
  const inFlight = useRef(false);

  // Free each preview's memory once it's replaced or the form goes away.
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  function choose(event) {
    const chosen = event.target.files?.[0] ?? null;
    setError(null);
    setPreview(null);
    if (chosen && !ACCEPTED.includes(chosen.type)) {
      setError('Choose a JPG, PNG, WebP or GIF image.');
      setFile(null);
      event.target.value = '';
      return;
    }
    if (chosen && chosen.size > MAX_BYTES) {
      setError('Image must be 5 MB or smaller.');
      setFile(null);
      event.target.value = '';
      return;
    }
    setFile(chosen);
    // Local preview of the chosen file, before anything is uploaded.
    if (chosen) setPreview(URL.createObjectURL(chosen));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!file) {
      setError('Choose an image first.');
      return;
    }
    if (inFlight.current) return; // no double uploads
    inFlight.current = true;
    setUploading(true);
    setError(null);

    try {
      const form = new FormData();
      form.append('image', file); // field name the server's multer expects

      // No Content-Type header: the browser sets multipart/form-data with the
      // right boundary itself. apiFetch adds the login token.
      const res = await apiFetch(`/api/items/${itemId}/image`, { method: 'POST', body: form });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        // 400 bad file, 403 not yours, 404 gone, 413 too big: the server's words.
        setError(body?.message ?? `Upload failed (${res.status}).`);
        return;
      }

      onUploaded(body);
      setFile(null);
      setPreview(null);
      if (inputRef.current) inputRef.current.value = '';
    } catch (err) {
      if (err instanceof SessionExpiredError) return; // already going to /login
      setError("Couldn't reach the server. Is it running?");
    } finally {
      inFlight.current = false;
      setUploading(false);
    }
  }

  const inputId = `image-${itemId}`;
  return (
    <form className="upload" onSubmit={handleSubmit}>
      <label htmlFor={inputId} className="visually-hidden">Image for this item</label>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        name="image"
        accept={ACCEPTED.join(',')}
        onChange={choose}
        disabled={uploading}
      />
      {preview && <img className="preview" src={preview} alt="Preview of the chosen image" />}
      <button type="submit" disabled={!file || uploading}>
        {uploading ? 'Uploading…' : 'Upload'}
      </button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
