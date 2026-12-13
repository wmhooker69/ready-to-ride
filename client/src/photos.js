// Work order photos for service records.
//
//   shrinkPhoto(file)                  phone photo -> small JPEG Blob
//   uploadServicePhoto(bike, record, file)  shrink + PUT .../photo, resolves to the updated record
//   removeServicePhoto(bike, record)   DELETE .../photo, resolves to the updated record
//   loadPhotoUrl(bike, record, signal) GET .../photo with the login token -> an object URL for <img>
//
// The photo is only served to its owner, so <img src> can't point at the API
// directly (it would send no token). loadPhotoUrl fetches it with the token
// and hands back a blob: URL; callers revoke it when done.
import { API_URL, ApiError, NETWORK_MESSAGE, api, friendlyMessage, getToken } from './api.js';

export const PHOTO_MAX_SIDE = 1600; // pixels on the long side: still readable, about 150-300 KB
export const PHOTO_QUALITY = 0.7;

const photoPath = (bikeId, recordId) => `/api/bikes/${bikeId}/services/${recordId}/photo`;

// Draws the photo at most PHOTO_MAX_SIDE px wide or tall and re-saves it as
// JPEG. A 4 MB phone photo comes out around 200 KB. Re-encoding also drops
// the camera's hidden data (EXIF), including the GPS location.
export async function shrinkPhoto(file, maxSide = PHOTO_MAX_SIDE, quality = PHOTO_QUALITY) {
  if (!file?.type?.startsWith('image/')) {
    throw new ApiError('Choose a photo (JPEG, PNG or WebP).', 400);
  }
  let source;
  try {
    // imageOrientation keeps portrait phone photos the right way up.
    source = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new ApiError("That photo couldn't be opened. Try taking it again, or choose a JPEG or PNG.", 400);
  }
  const scale = Math.min(1, maxSide / Math.max(source.width, source.height));
  const width = Math.round(source.width * scale);
  const height = Math.round(source.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff'; // PNGs with transparency get a white background, not black
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  source.close?.();

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new ApiError("That photo couldn't be prepared for upload. Please try again.", 400);
  return blob;
}

export async function uploadServicePhoto(bikeId, recordId, file) {
  const small = await shrinkPhoto(file);
  const form = new FormData();
  form.append('image', small, 'work-order.jpg');
  return api(photoPath(bikeId, recordId), { method: 'PUT', body: form });
}

export async function removeServicePhoto(bikeId, recordId) {
  const reply = await api(photoPath(bikeId, recordId), { method: 'DELETE' });
  return reply?.record;
}

export async function loadPhotoUrl(bikeId, recordId, signal) {
  let res;
  try {
    res = await fetch(`${API_URL}${photoPath(bikeId, recordId)}`, {
      headers: { Authorization: `Bearer ${getToken()}` },
      signal,
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new ApiError(NETWORK_MESSAGE, 0);
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(friendlyMessage(res.status, data), res.status);
  }
  return URL.createObjectURL(await res.blob());
}
