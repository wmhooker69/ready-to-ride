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
// If the database is unreachable the server keeps running and logs why;
// the /tasks routes will fail until it connects.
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
