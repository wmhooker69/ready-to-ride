import mongoose from 'mongoose';

// One section of a RideReady help document, with the numbers (embedding) that
// place its meaning, so a rider's question can be matched to it. Read by
// services/ask.js; filled by scripts/load-ask-chunks.js, never by a route.
//
// The collection is named here in full, so there is one place to check that
// questions search RideReady's documents and nothing else.
export const ASK_COLLECTION = 'rideready_chunks';
export const EMBEDDING_SIZE = 384; // all-MiniLM-L6-v2, see services/embed.js

const askChunkSchema = new mongoose.Schema(
  {
    chunkId: { type: String, required: true, unique: true }, // riding-weather-guide-003
    source: { type: String, required: true }, // riding-weather-guide.md
    section: { type: String, required: true }, // the heading in that document
    text: { type: String, required: true },
    embedding: {
      type: [Number],
      required: true,
      validate: {
        validator: (numbers) => numbers.length === EMBEDDING_SIZE,
        message: `An embedding must have ${EMBEDDING_SIZE} numbers`,
      },
    },
  },
  { timestamps: true, collection: ASK_COLLECTION }
);

const AskChunk = mongoose.model('AskChunk', askChunkSchema);

export default AskChunk;
