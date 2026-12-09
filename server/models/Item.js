import mongoose from 'mongoose';

// An item that belongs to one user and can have one image.
const itemSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [200, 'Name must be 200 characters or fewer'],
    },
    // Public URL of the item's image, set by POST /api/items/:id/image.
    // Empty until an image is uploaded.
    imageUrl: {
      type: String,
      default: '',
    },
    // The owner. Only they can change the item's image.
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'Every item must belong to a user'],
    },
  },
  { timestamps: true }
);

const Item = mongoose.model('Item', itemSchema);

export default Item;
