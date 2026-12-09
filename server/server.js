// Load .env into process.env before anything else reads it.
import 'dotenv/config';
import { loadConfig, connectDB } from './config/db.js';
import app from './app.js';

// Entry point for `npm start`: connects to the real database and listens.
// The app itself is built in app.js so tests can use it without this file.
const { port: PORT } = loadConfig();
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
