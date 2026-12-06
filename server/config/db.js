// Loads .env into process.env as soon as this file is imported.
// server.js imports this file first, so every later import sees the values.
import 'dotenv/config';

// Returns the app's settings, read from the environment with defaults.
// No database yet; connection setup will go here when one is added.
export function loadConfig() {
  return {
    port: process.env.PORT || 4000,
  };
}
