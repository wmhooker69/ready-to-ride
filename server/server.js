// Load .env into process.env before anything else reads it.
import 'dotenv/config';
import { loadConfig, connectDB } from './config/db.js';
import app from './app.js';
import mongoose from 'mongoose';
import { backfillEventEnds } from './models/Event.js';

// Entry point for `npm start`: connects to the real database and listens.
// The app itself is built in app.js so tests can use it without this file.
const { port: PORT } = loadConfig();
// Each time the database connects: give older events their end time, so
// past ones leave the list and get deleted (see models/Event.js).
mongoose.connection.on('connected', () => {
  backfillEventEnds()
    .then((n) => { if (n) console.log(`Gave ${n} older event(s) an end time.`); })
    .catch((err) => console.error('Could not give older events an end time:', err.message));
});
connectDB();

// Express 5 calls this callback with an error if the server can't start.
app.listen(PORT, (error) => {
  if (error) {
    if (error.code === 'EADDRINUSE') {
      console.error(`Port ${PORT} is already in use. Stop the other server or set a different PORT in .env.`);
    } else {
      console.error('Server failed to start:', error);
    }
    process.exit(1);
  }

  console.log(`Server running at http://localhost:${PORT}`);
});
