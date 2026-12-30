// Copies the RideReady document chunks into MongoDB, for POST /api/ask.
//
//   node scripts/load-ask-chunks.js --dry-run    checks the file, touches no database
//   node scripts/load-ask-chunks.js              loads it (MONGODB_URI from .env)
//
// Reads data/rideready-chunks.json, made by recipes-site/rag/export_rideready.py.
// Changes only the rideready_chunks collection. Safe to run again: it updates
// chunks by id, then removes ones that are no longer in the file.
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import mongoose from 'mongoose';
import AskChunk, { ASK_COLLECTION, EMBEDDING_SIZE } from '../models/AskChunk.js';

const { chunks } = JSON.parse(readFileSync(new URL('../data/rideready-chunks.json', import.meta.url), 'utf8'));

const ids = chunks.map((c) => c.chunkId);
const files = new Set(chunks.map((c) => c.source));
const bad = chunks.filter((c) => !c.source || !c.section || !c.text || c.embedding?.length !== EMBEDDING_SIZE);
if (chunks.length === 0 || bad.length > 0 || new Set(ids).size !== ids.length) {
  console.error('The chunk file is empty, or has incomplete or repeated chunks. Nothing was loaded.');
  process.exit(1);
}
console.log(`${chunks.length} chunks from ${files.size} files in the file`);

if (process.argv.includes('--dry-run')) {
  console.log('Dry run: no database was touched.');
} else if (!process.env.MONGODB_URI) {
  console.error('MONGODB_URI is not set in server/.env');
  process.exitCode = 1;
} else {
  try {
    // The same database the app uses (see config/db.js).
    await mongoose.connect(process.env.MONGODB_URI, { dbName: 'first-server', serverSelectionTimeoutMS: 10_000 });
    await AskChunk.bulkWrite(
      chunks.map((c) => ({ updateOne: { filter: { chunkId: c.chunkId }, update: { $set: c }, upsert: true } })),
    );
    await AskChunk.deleteMany({ chunkId: { $nin: ids } });
    const count = await AskChunk.countDocuments();
    const sources = await AskChunk.distinct('source');
    console.log(`Store reports ${count} chunks from ${sources.length} files in ${ASK_COLLECTION}`);
    if (count !== chunks.length) process.exitCode = 1;
  } catch (error) {
    // Never print the connection string, which holds the password.
    console.error('Load failed:', String(error.message).replace(/mongodb(\+srv)?:\/\/\S+/g, '<MONGODB_URI>'));
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}
