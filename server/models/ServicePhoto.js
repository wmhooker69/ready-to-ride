import mongoose from 'mongoose';
import { MAX_IMAGE_BYTES } from '../middleware/upload.js';

// The photo of a service's work order, receipt or invoice. One per service
// record. Kept in its own collection (not inside the ServiceRecord) so
// listing services never loads image bytes.
//
// Stored in MongoDB itself: no extra storage service, and nothing lost when
// Render restarts (its disk is wiped on every deploy). Photos are shrunk in
// the browser first (about 1,600 px, roughly 150-300 KB), so the free Atlas
// cluster holds thousands. Served only to the owner, through
// GET /api/bikes/:bikeId/services/:recordId/photo: work orders show names,
// addresses and VINs, so they are never public.
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PHOTO_MAX_BYTES = MAX_IMAGE_BYTES; // the upload cap (5 MB); well under MongoDB's 16 MB per document

const servicePhotoSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Every photo must belong to a user'],
      index: true,
    },
    bike: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Bike',
      required: [true, 'Every photo must be for a bike'],
      index: true,
    },
    record: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ServiceRecord',
      required: [true, 'Every photo must be for a service record'],
      unique: true, // one photo per service; uploading again replaces it
    },
    contentType: {
      type: String,
      required: true,
      enum: { values: PHOTO_TYPES, message: `Photo must be one of ${PHOTO_TYPES.join(', ')}` },
    },
    size: { type: Number, required: true, min: 1, max: PHOTO_MAX_BYTES },
    data: { type: Buffer, required: true },
  },
  { timestamps: true }
);

const ServicePhoto = mongoose.model('ServicePhoto', servicePhotoSchema);
export default ServicePhoto;
