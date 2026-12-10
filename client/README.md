# first-server-client

A React frontend for [first-server](https://github.com/wmhooker69/first-server): sign up, log in, see your own tasks, and check the weather, without the browser ever holding an API key.

## What it does

- **Sign up** (`/signup`): display name, email and password, checked with the same rules as the server before sending.
- **Log in** (`/login`): saves the server's JWT in `localStorage` and goes to your tasks. Wrong details show "Invalid email or password" and keep the email you typed.
- **My garage** (`/bikes`): your motorcycles, Can-Am Spyders, Polaris Slingshots and trikes, with Edit and Delete (asks first). Login and signup land here.
- **Add / edit a bike** (`/bikes/new`, `/bikes/:id/edit`): type, make, model, year, plus optional nickname, VIN and odometer. Checked with the same rules as the server before sending (`src/bikes.js`); the server's `{ message }` is shown if it still refuses. Another rider's bike, or a made-up id, shows "Bike not found".
- **Tasks** (`/tasks`): your tasks only, with loading, error and data states.
- **Weather**: type a city to get the temperature and description. It calls the server's `/api/weather` route, which holds the OpenWeatherMap key, so the key never reaches the browser.

All requests go through `apiFetch` in `src/api.js`, which adds the API's base URL and the login token, sets `Content-Type: application/json` for JSON bodies, and sends you back to the login page when a session expires (401).

## Run it

You need Node 20.19+ or 22.12+ and first-server running on port 4000.

1. In first-server's `.env`, allow this app's origin:
   ```
   CLIENT_URL=http://localhost:5173
   ```
2. Start the server (`npm start` in first-server), then this app:
   ```bash
   npm install
   npm run dev
   ```
3. Open http://localhost:5173.

To use a different API address, create `.env` here with `VITE_API_URL=https://your-api.example.com`.
