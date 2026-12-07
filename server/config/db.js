// Loads .env into process.env as soon as this file is imported.
// server.js imports this file first, so every later import sees the values.
import 'dotenv/config';
import mongoose from 'mongoose';

// Returns the app's settings, read from the environment with defaults.
export function loadConfig() {
  return {
    port: process.env.PORT || 4000,
    mongoUri: process.env.MONGODB_URI,
  };
}

// Connects to MongoDB using MONGODB_URI from .env.
// The tasks routes still use the in-memory array, so the server keeps running
// even if the database is unreachable; it just logs why.
export async function connectDB() {
  const { mongoUri } = loadConfig();

  if (!mongoUri) {
    console.error('MONGODB_URI is not set in .env; skipping database connection.');
    return;
  }

  try {
    await mongoose.connect(mongoUri, {
      dbName: 'first-server',
      serverSelectionTimeoutMS: 5000,
    });
    console.log(`MongoDB connected: ${mongoose.connection.host}/${mongoose.connection.name}`);
  } catch (error) {
    console.error(`MongoDB connection failed: ${error.message}`);
  }
}
