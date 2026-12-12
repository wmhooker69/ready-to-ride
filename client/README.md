# first-server-client

A React frontend for [first-server](https://github.com/wmhooker69/first-server): sign up, log in, see your own tasks, and check the weather, without the browser ever holding an API key.

## What it does

- **Landing page** (`/`): the public front page, built from the profile page. It has the header banner, "Keep every ride road-ready." with **Create a free account** and **Log in** (or **Go to my garage** when logged in), what RideReady does, About Me with a photo, the quote, and a footer. Images are in `public/images/`.
- **Landing page boxes and weather** (all on `/`):
  - **Log in** and **Create account** sit in the header's top-right corner.
  - Three boxes sit under the banner, side by side and centered from 960px wide, stacked on phones:
    - **Local Events:** bike nights, group rides and anniversary parties posted by riders. Read with `GET /api/events?state=` (no login needed); post at `/events/new`. Logged out, **Add an event** goes to log in (or sign up) with a note saying why, then back to the form. Posts with profanity, slurs or insults are refused by the server. The state filter is remembered on this device.
    - **Motorcycle Rallies:** from `src/data/rallies.js`. Dates were checked on the official sites on Dec 11, 2026; rallies with no announced dates say "usually …". Past rallies drop off by themselves. Rallies in your state come first.
    - **Ride Challenges:** from `src/data/challenges.js`, for example the Four Corners Tour (SCMA), Tail of the Dragon, Back of the Dragon and the Overseas Highway to Key West.
  - **Current weather** is at the bottom, for "Use my location" or a city search. It comes from Open-Meteo straight from the browser, with no key, and positions are rounded to about 1 km. It also shows a riding note. Searching a US city sets the Local Events state if none is chosen yet.
- **Day/night mode**: the moon/sun button in the header of every page, public and logged-in. The choice is saved in `localStorage` (`theme`). With no saved choice it follows the system setting, live. An inline script in `index.html` sets `data-theme` before the first paint, so the wrong colors never flash. `src/theme.js` handles the toggle. Every color in `src/index.css` is a variable, and `:root[data-theme="dark"]` swaps them all.
- **Sign up** (`/signup`, "Create your account"; same header and banner as the landing page): display name, email and password, checked with the same rules as the server before sending.
- **Forgot password** (`/forgot-password`, linked under the password box on Log in):
  1. Enter your email, and a reset link arrives. It opens `/reset-password`.
  2. Type the new password twice, and you're logged in. Every other device is logged out.

  If the server also has texting (Twilio) set up, **Reset by text message instead** offers a code sent to the account's phone, and only then do phone fields appear: at signup and in My garage.
- **Change password** (My garage, logged in): your current password and a new one. Other devices are logged out; this one stays in.
- **Log in** (`/login`, "Welcome back"; same header and banner): saves the server's JWT in `localStorage` and goes to your tasks. Wrong details show "Invalid email or password" and keep the email you typed.
- **My garage** (`/bikes`): your motorcycles, Can-Am Spyders, Polaris Slingshots and trikes, with Edit and Delete (asks first). Each card shows the logo of the make entered for that bike on the right (`src/components/MakeLogo.jsx`, matching in `src/logos.js`): Harley-Davidson, Can-Am, Slingshot (or Polaris + a Slingshot model), Honda, Yamaha, Ducati or Indian. A make with no logo file in `public/images/logos` shows no logo. Login and signup land here.
- **Add / edit a bike** (`/bikes/new`, `/bikes/:id/edit`): type, make, model, year, plus optional nickname, VIN and odometer. Checked with the same rules as the server before sending (`src/bikes.js`); the server's `{ message }` is shown if it still refuses. Another rider's bike, or a made-up id, shows "Bike not found".
- **Tasks** (`/tasks`): your tasks only, with loading, error and data states.
- **Weather**: type a city to get the temperature and description. It calls the server's `/api/weather` route, which holds the OpenWeatherMap key, so the key never reaches the browser.

### How it's put together

- **`src/api.js`**: every request goes through `api(path, { method, body })`. It uses `VITE_API_URL`, adds `Authorization: Bearer <token>` from `localStorage`, sends plain objects as JSON, and resolves to the parsed reply. Any failure throws an `ApiError` whose `message` is always a plain sentence for the rider (the server's `{ message }` for 4xx, a generic sentence for 5xx and network failures), never an object. A 401 on a logged-in request clears the token and logs the rider out.
- **`src/auth/AuthContext.jsx`**: `<AuthProvider>` holds who is logged in; `useAuth()` gives `user`, `isLoggedIn`, `login(email, password)`, `signup({ displayName, email, password })` and `logout()`. The session survives a reload and ends when the token expires.
- **`src/components/AppNav.jsx`**: the menu on every logged-in page: Home (the landing page, with Local Events and Add event), Bikes, Maintenance, Documents, Parts & specs, the notification bell, day/night and Log out.
- **`src/auth/ProtectedRoute.jsx`**: wraps every logged-in page. Without a token it sends you to `/login`, and logging in brings you back to the page you were going to (unless you logged out on purpose).

Run the unit tests for `api.js` with `npm test`.

### Screens and layout

Every screen that loads data shows a loading line, a friendly error with **Try again**, and an empty state with a button to get started (the garage says "Your garage is empty" with **Add your first bike**). Errors are always the sentence from `api.js`, never a raw object.

`src/index.css` is mobile-first: one column on phones, every tap target at least 44px tall, and 16px inputs (smaller makes iPhones zoom in). From 700px wide, form rows and the bike list switch to two columns.

### Make and model drop-downs, and Maintenance records

- **`src/vehicles.js`**: loads the make and model list from `GET /api/vehicles` once per visit (`useVehicles()`), and shares it between screens.
- **Bike form**: Make and Model are drop-downs (Harley-Davidson, Can-Am, Polaris, Honda, Yamaha, Ducati). Picking a model fills in Type (trike, Spyder, Slingshot or motorcycle). **Other make…** / **Other model…** switch to a text box for anything not listed, and a bike that was typed in before opens that way. If the list can't load, the form falls back to text boxes.
- **`/maintenance`** (was Tasks; `/tasks` now redirects here): choose one of your bikes (`?bike=<id>`), tick the services that were done (the list suits the bike: chain, belt or shaft work, "tires" where it has two, no coolant on air-cooled engines), add the date, odometer and optionally cost, shop and notes, and **Save to my records**. Your records are listed below, newest first, with Delete; a service logged at a higher mileage moves the bike's odometer up. The model's typical schedule (sample) is folded away underneath. With no bike chosen, the page offers the sample schedules by make and model.
- **Garage**: each bike card has a **Service history** section with its latest three services and the total, so the records stay with the vehicle, plus **Log a service** to add one.
- **`/parts`** (was Items; `/items` now redirects here): **Parts & specs**, one quick-reference card per bike in the garage, for the parts counter: engine oil (grade, capacity, filter, other fluids), tire sizes and pressures, chain size or belt/shaft, spark plug, battery and torque specs, from `GET /api/vehicles/specs`. Each card loads on its own, so one failure shows **Try again** on that card only. Anything not on file says "Not listed: check your manual", and a bike not in the list gets a plain note instead of an error.
- **Maintenance schedule** (top of `/maintenance` for a chosen bike): recurring jobs, e.g. "Oil and filter change every 9,300 mi or 12 months, last done ... at ...". Each shows when it's next due, by date or mileage, whichever comes first, with a badge: OK, Due soon (30 days or 500 mi), Due this week, or Overdue; the most pressing come first. **Add a task** (job names are suggested for the bike), **Edit**, **Delete**, and **Done today** (restarts the countdown from today and the bike's odometer). Logging a service at a higher mileage updates the statuses, and logging a service with the same name as a task (e.g. "Oil and filter change") marks that task done.
- **`/documents`**: registration, insurance, inspection, license, warranty or other papers, each with its expiry date, optional bike, and a badge (OK, Expires soon, Expires this week, Expired), soonest first. Add, edit and delete. `/documents/:id` opens that document for editing; it's where the monthly summary's links go.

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
