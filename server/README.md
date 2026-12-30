# first-server

A minimal Express server with a tasks CRUD API. Data is stored in memory, so it resets every time the server restarts.

## Requirements

- Node.js 18 or newer (required by Express 5)

## Setup

```bash
git clone https://github.com/wmhooker69/first-server.git
cd first-server
npm install
```

Optionally create a `.env` file in the project root to choose the port:

```
PORT=4000
```

The server loads `.env` with [dotenv](https://www.npmjs.com/package/dotenv) when it starts. If there's no `.env` (or no `PORT` in it), the server uses port 4000. `.env` is git-ignored, so it's never committed.

### CORS

Browsers may call this API only from the web client's own address, set by `CLIENT_URL` (default `http://localhost:5173`, the Vite dev client). Several are allowed, comma-separated; the first is also where links in emails point. Trailing slashes are ignored, and `*` is refused: the API never allows every website.

```
CLIENT_URL=https://ready-to-ride-six.vercel.app,http://localhost:5173
```

## Deploy on Render

A Render **Web Service** with root directory `server`, build command `npm install`, start command `npm start` (`node server.js`). Render sets `PORT` itself; locally the server falls back to 4000. In MongoDB Atlas, allow Render under Network Access (`0.0.0.0/0`). After a deploy, `GET /health` should say `"database": "connected"`.

Set these under the service's **Environment**:

| Variable | Needed | What to put |
|---|---|---|
| `MONGODB_URI` | yes | The Atlas connection string (`mongodb+srv://…`). |
| `JWT_SECRET` | yes | A long random string, e.g. `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`. Changing it logs everyone out. |
| `CLIENT_URL` | yes | The deployed frontend, `https://ready-to-ride-six.vercel.app` (add `,http://localhost:5173` to also use the local client). |
| `NODE_ENV` | recommended | `production`. **Never `test`**: that turns off the login, signup and reset rate limits (meant only for Jest) and the request log. |
| `JOB_SECRET` | for the monthly job | A long random string; the same value as the GitHub Actions secret that calls `POST /api/jobs/monthly`. |
| `PUBLIC_API_URL` | for emails | `https://ready-to-ride.onrender.com`, for unsubscribe links. |
| `RESEND_API_KEY`, `EMAIL_FROM` | for emails | Resend API key and sender, e.g. `RideReady <reminders@your-domain.com>`. Without them, reminder and password-reset emails are off. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` | for texts | Twilio Verify, for password reset by text. Without them, that route says it isn't set up. |
| `OWM_KEY` | for weather | OpenWeatherMap API key for `/api/weather`. |
| `PORT` | no | Render sets it. |

Every one of these stays on the server: none is ever sent to the browser.

## Run

```bash
npm start
```

You should see:

```
Server running at http://localhost:4000
```

## Smoke test

With the server running, check the main rules end to end with curl:

```bash
./scripts/smoke-test.sh                        # against http://localhost:4000
./scripts/smoke-test.sh http://localhost:4099  # or another address
```

It signs up two new users, creates a bike as the first, and checks that requests without a token get `401`, bad input gets `400`, and the second user gets `404` on the first user's bike for GET, PUT and DELETE (and that the bike survives). It prints `PASS` or `FAIL` per check and exits with `1` if anything failed.

It uses whatever database the server is connected to: each run leaves two `smoke-...@example.com` users behind (the bike is deleted). Signup allows 5 tries a minute per address and each run uses 2, so a third run within a minute stops and asks you to wait.

## Postman collection

`postman/RideReady.postman_collection.json` calls every route with a test on each request (1,262 requests): CRUD on bikes, service records, maintenance tasks, documents, events and the course `/tasks`; clean `400 { message }` on bad input; rider B getting `404` on rider A's data; admin-only and job-secret routes; a folder that checks the data is still there after a server restart; and `15 No Authorization header`, which calls all 41 login-only routes with no Authorization header at all (a read and a valid write on bikes first) and expects `401 { message }` with no data from each. Folder 15 creates nothing, so it is safe against any server, including production:

```
npx newman run postman/RideReady.postman_collection.json --folder "15 No Authorization header: 401 on every protected route" --env-var baseUrl=https://ready-to-ride.onrender.com
```

To confirm the write was refused in the database too, look for bikes with nickname `noauth-<run>` (the run id newman used): there should be none.

`16 Rider B vs rider A's record` is a self-contained ownership check: rider A logs in, creates a bike and grabs its ID; rider B logs in (valid token) and GETs, PUTs and DELETEs that ID. Each must be `404 { message: "Bike not found" }`, the same reply as for an ID that doesn't exist, so B can't even tell the bike is there. A then reads it back unchanged, and both riders are deleted. It cleans up after itself, so it is also safe against production (2 signups and 2 logins, within the 5-a-minute limit).

`17 Tampered token` logs in for real, copies the token and changes exactly one character in it: in the header, in the payload (which holds the user id), in the middle of the signature, and the very last character. Each must get `401 { message: "Your login token is not valid. Please log in again." }`, including a POST that tries to create a bike; the real token works before and after and shows nothing was created. It deletes its account at the end.

`18 Garbage input` (1,080 requests, built by `postman/build-garbage-folder.py`; run that again after changing a route's rules) sends garbage at every POST and PUT route, one change at a time from a valid body: required fields missing; wrong types (numbers, lists, objects and booleans where text goes, text where numbers, dates, lists or true/false go); oversized values (20,000-character text, 10,000-item lists, a 150 KB body); MongoDB operators (`{"$gt": ""}`, `{"$ne": null}`, `{"$where": "sleep(5000)"}`, `{"$regex": ".*"}`); injection-shaped text (SQL, `<script>`, template, path and shell strings, a null byte); malformed JSON, arrays and text/plain bodies; extra fields (`owner`, `role`, `__proto__`); and bad ids in the URL. Every reply must be a 4xx with only `{ message }`: never a 5xx, a stack trace, database error text or a token, and nothing slow. Injection-shaped text may be accepted only if it is stored exactly as sent, as plain text. It ends by checking the rider is still an ordinary user and its bike unchanged, and deletes everything it made. On a server without email settings, forgot-password-email answers 503 "isn't set up on this server" before reading the body; that is allowed. Against the live server, Render's Cloudflare blocks about 50 of the injection-shaped requests (SQL like `"; DROP TABLE`, `../` paths, `' OR 1=1` in the URL) before they reach the app, with its own HTML 400/403 page; the folder counts those as refusals too.

In Postman: Import the file, set the collection variable `baseUrl` (default `http://localhost:4000`), then run folders 1-11 in order. Folder 12 needs an `adminToken` variable (an account with role `admin`), and the dry-run job needs `jobSecret`. Restart the server, then run `13 After restart` and `14 Cleanup` (deletes the two `pm-...@example.com` riders). Use a local or test database: it creates real records. Signup and login allow 5 tries a minute, so run it against a server started with `NODE_ENV=test` or wait between runs.

From the terminal: `npx newman run postman/RideReady.postman_collection.json --env-var baseUrl=http://localhost:4000 --folder "1 Public" ...`, with `--export-environment env.json` on the first run and `-e env.json` after the restart so the saved ids carry over.

## API

All request and response bodies are JSON. Send `Content-Type: application/json` with POST and PUT requests.

### Health

| Method | Path | Body | Success | Errors |
|---|---|---|---|---|
| GET | `/health` | | `200` `{ "status": "ok", "database": "connected", "uptime": 42 }` | `503` `{ "status": "error", "database": "disconnected", ... }` when MongoDB can't be reached |

When it's 503, the reply says why, as one word with a hint (never the address or password):

```json
{ "status": "error", "database": "disconnected", "reason": "blocked-by-atlas",
  "hint": "MongoDB Atlas refused this server's IP address. ...", "retrying": true, "attempts": 3, "uptime": 95 }
```

| `reason` | Fix |
|---|---|
| `not-configured` | Set `MONGODB_URI` on the server and restart |
| `bad-address` | `MONGODB_URI` has quotes, spaces or a typo; fix it and restart |
| `wrong-password` | The database user or password in `MONGODB_URI` is wrong |
| `blocked-by-atlas` | Atlas → Network Access: allow `0.0.0.0/0` (Render has no fixed IP) |
| `unreachable` | The database server didn't answer |

The server keeps retrying the connection (after 5s, 10s, 20s, 40s, then every 60s), so once the cause is fixed it connects without a restart, except for `not-configured` and a malformed address, which need a restart with the new value.

No login needed, so hosting platforms and uptime monitors can call it.

### Errors

Every error, from any route, has the same shape, sent by the central error handler (`middleware/errorHandler.js`):

```json
{ "message": "Password must be at least 8 characters long (yours has 3)." }
```

The status code says what kind of problem it is: `400` bad input, `401` not logged in, `403` not allowed, `404` not found, `409` already exists, `413` too large, `429` too many tries, `500` server problem (the details are only logged on the server).

### Accounts

| Method | Path | Body | Success | Errors |
|---|---|---|---|---|
| POST | `/api/auth/signup` | `{ "email", "password", "displayName" }` | `201` `{ "token", "user": { "id", "email", "displayName", "role" } }` | `400` a missing or invalid field; `409` email already registered; `429` |
| POST | `/api/auth/login` | `{ "email", "password" }` | `200` `{ "token", "user": { ... } }` | `400` missing or invalid field; `401` wrong email or password; `429` |

Rules, checked with express-validator: `email` must be a real email address (stored trimmed and lowercase); `password` must be 8 to 72 characters at signup; `displayName` is required, 100 characters max. Only the first problem is reported, as `{ "message" }`.

The password is never stored: the User model keeps only a bcrypt hash (cost 12) in `passwordHash`, and it is left out of every response. The token is a JWT signed with `JWT_SECRET` that lasts **7 days**. Send it on protected routes as `Authorization: Bearer <token>`; the auth middleware checks it and gives the route the user's id as `req.userId`.

Each IP address can try signup and login 5 times a minute.

### Tasks

A task looks like:

```json
{ "id": 1, "title": "Learn Express", "done": true }
```

| Method | Path | Body | Success | Errors |
|---|---|---|---|---|
| GET | `/tasks` | | `200` all tasks | |
| GET | `/tasks/:id` | | `200` the task | `404` not found |
| POST | `/tasks` | `{ "title": "...", "done": false }` | `201` the new task | `400` missing/empty title or non-boolean `done` |
| PUT | `/tasks/:id` | `{ "title": "...", "done": true }` (either or both) | `200` the updated task | `400` empty title or non-boolean `done`; `404` not found |
| DELETE | `/tasks/:id` | | `204` no content | `404` not found |

New task ids are generated with `Date.now()`. The server starts with three example tasks.

### Bikes

Every bike route needs a login token (`Authorization: Bearer <token>` from `POST /api/auth/login`) and only ever sees the logged-in user's own bikes. Another rider's bike gets the same `404` as one that doesn't exist.

A bike looks like:

```json
{
  "_id": "6b1acbf67c180466f3263b64",
  "type": "spyder",
  "make": "Can-Am",
  "model": "Spyder RT",
  "year": 2021,
  "nickname": "Red Rocket",
  "vin": "57XAAUFF8J8131234",
  "odometer": 12500,
  "owner": "6b1acbf67c180466f3263b63",
  "createdAt": "2026-12-10T15:57:42.782Z",
  "updatedAt": "2026-12-10T15:57:42.782Z"
}
```

| Field | Rule |
|---|---|
| `type` | Required: `motorcycle`, `spyder`, `slingshot` or `trike` |
| `make`, `model` | Required text, 50 characters max |
| `year` | Required whole number (not in quotes), 1900 to next year |
| `nickname` | Optional text, 50 characters max |
| `vin` | Optional: 17 letters and digits without I, O or Q, saved uppercase. Leave blank for bikes made before 1981 |
| `odometer` | Optional whole number of miles, 0 to 1,000,000 (default 0) |

`owner` (or `userId`) and any other field are refused: the owner always comes from the token.

Create and update are checked with express-validator (first problem only, as `{ "message" }`); updates also run the Mongoose schema validators (`runValidators`) as a second check. Every query is filtered by `owner`, so another rider's bike can't be read, changed or deleted.

| Method | Path | Body | Success | Errors |
|---|---|---|---|---|
| GET | `/api/bikes` | | `200` my bikes, newest first | `401` no or bad token |
| GET | `/api/bikes/:id` | | `200` the bike | `400` bad id; `401`; `404` not found or not mine |
| POST | `/api/bikes` | `type`, `make`, `model`, `year` (+ optional fields) | `201` the new bike | `400` a rule above; `401` |
| PUT | `/api/bikes/:id` | any fields to change | `200` the updated bike | `400` a rule above or nothing to update; `401`; `404` |
| DELETE | `/api/bikes/:id` | | `200` `{ "message": "Bike deleted", "id": "..." }` | `401`; `404` |

## Examples

```bash
# List tasks
curl http://localhost:4000/tasks

# Create a task
curl -X POST http://localhost:4000/tasks \
  -H "Content-Type: application/json" \
  -d '{"title":"Write tests"}'

# Mark task 2 done
curl -X PUT http://localhost:4000/tasks/2 \
  -H "Content-Type: application/json" \
  -d '{"done":true}'

# Delete task 1
curl -X DELETE http://localhost:4000/tasks/1
```

## Users

All need a login token.

| Method | Path | Who | What |
|---|---|---|---|
| GET | `/users/me` | anyone | Your own profile (never the password hash) |
| DELETE | `/users/me` | anyone | Deletes your account and your bikes, items and tasks. Body: `{ "password": "..." }`; wrong password is 403 |
| GET | `/users` | admins | List accounts |
| GET | `/users/:id` | admins | One account |
| DELETE | `/users/:id` | admins | Delete an account and everything it owns (not your own: use `/users/me`) |

Anyone else gets 403 "Only admins can do that." The admin check reads the role from the database, not the token, so removing someone's admin role takes effect at once. Accounts are created only through `/api/auth/signup`. To make someone an admin, set `role: "admin"` on their user in the database.

## Recalls

`GET /api/recalls/:bikeId` (login required) looks up safety recalls for one of your bikes in NHTSA's free recall database, by the bike's make, model and year. Only your own bikes: someone else's bike is 404 "Bike not found", the same as a missing one.

```json
{ "vehicle": { "make": "Polaris", "model": "Slingshot R", "year": 2016 },
  "count": 1,
  "results": [{ "campaignNumber": "18V809000", "component": "...", "summary": "...",
                "consequence": "...", "remedy": "...", "reportDate": "2018-11-15" }] }
```

- NHTSA matches the model name exactly ("Slingshot R" finds recalls; "Slingshot" alone may not). The route asks for every name NHTSA may use (`recallLookups` in `data/vehicles.js`): its own name or factory code when we know it (Street Glide Special is `FLHXS`, Gold Wing is `GL1800`), and the name as typed. The answers are put together, one per campaign.
- `doNotRide` is true when NHTSA says not to use the vehicle until it is repaired. Those come first.
- No recalls is `count: 0`. (NHTSA itself says "none" with HTTP 400; the route treats that as a normal answer.)
- Answers are reused for 12 hours per make, model and year, in memory.
- If NHTSA fails: 502 "The recall service (NHTSA) is unavailable right now…"; no answer within 8 seconds: 504.


## Vehicles and sample maintenance records

No login needed: the same for everyone, nothing personal. The data is in `data/vehicles.js`.

- `GET /api/vehicles`: the make and model drop-downs, `{ makes: [{ make, models: [{ model, type }] }] }`. Harley-Davidson (motorcycles and trikes), Can-Am Spyder and Ryker, Polaris Slingshot, Honda, Yamaha and Ducati.
- `GET /api/vehicles/maintenance?make=Can-Am&model=Spyder%20RT`: a sample service history, newest first:

```json
{ "vehicle": { "make": "Can-Am", "model": "Spyder RT", "type": "spyder" },
  "sample": true,
  "records": [{ "id": "can-am-spyder-rt-5", "date": "2025-09-13", "odometer": 22100,
                "service": "Battery replaced", "work": ["..."], "cost": 219.95, "shop": "Can-Am dealer" }] }
```

The records follow each maker's published service intervals and change with the vehicle: chain, belt or shaft drive, two rear tires on a Harley trike, and Ducati's desmo valve service only where it falls due at 18,000 miles. They are examples, not a real bike's history, and costs are typical dealer prices. Make and model ignore capitals; a vehicle not on the list is 404, and a missing make or model is 400.

### Specs

`GET /api/vehicles/specs?make=Honda&model=Rebel%20500` (no login): the quick-reference sheet for the Parts & specs page, from `data/specs.js`:

```json
{ "vehicle": { "make": "Honda", "model": "Rebel 500", "type": "motorcycle" },
  "specs": { "oil": { "grade": "Pro Honda GN4 10W-30", "capacity": null, "filter": null },
             "fluids": [], "tires": { "front": "130/90-16", "rear": "150/80-16", "pressures": null },
             "drive": "520 chain", "sparkPlug": "NGK CPR8EA-9", "battery": null,
             "torque": [] },
  "note": "Typical values for recent model years. Always confirm in your owner's or service manual, ..." }
```

`null` (or an empty `torque` list) means "not listed": values are only filled in where we're confident of them, and the app tells the rider to check their manual instead. These are typical values for recent model years and must still be confirmed against the owner's or service manual. 404 for a vehicle without a sheet; 400 without make or model.

## Due items and the monthly summary

Models: `MaintenanceTask` (owner, bike, title, `intervalMiles`, `intervalMonths`, `lastDoneOdometer`, `lastDoneDate`, all required), `Document` (owner, optional bike, kind, title, `expiresOn`) and `Notification` (user, title, body, type `monthly|seasonal`, level `info|warning|danger`, link, `dedupeKey` unique per user, `readAt`, timestamps). Deleting a bike deletes its tasks and documents; deleting an account deletes all three.

**`services/dueItems.js`**: `dueItems(userId, { now, soonDays = 30, soonMiles = 500, urgentDays = 7 })` returns `{ tasks, documents, items }` for one user, most serious first. A task is due at `lastDoneDate + intervalMonths` or `lastDoneOdometer + intervalMiles` (against the bike's odometer), whichever comes first. Status:

| Status | When |
|---|---|
| `expired` | past its date, or at/past its mileage |
| `urgent` | 7 days or less to go |
| `soon` | within 30 days, or (tasks) within 500 miles |

**`POST /api/jobs/monthly`**: header `x-job-secret: <JOB_SECRET>` (401 without it; 503 if `JOB_SECRET` isn't set on the server). Makes one summary per rider with something due, sections "Expired or overdue" (level danger) and "Due before next month" (within 45 days or 500 miles; level warning if nothing is overdue). `dedupeKey` is `monthly-<userId>-<YYYY-MM>`, so running it again in the same month creates nothing. Replies `{ "created": 2 }` and never anything about users; if some riders failed it replies 500 with the count, and running it again is safe.

```bash
curl -X POST https://ready-to-ride.onrender.com/api/jobs/monthly -H "x-job-secret: $JOB_SECRET"
```

## Service records (the rider's own maintenance log)

Login required; only your own bikes (someone else's bike is 404 "Bike not found").

| Method | Path | |
|---|---|---|
| GET | `/api/bikes/:bikeId/services` | Your records for that bike, newest first |
| POST | `/api/bikes/:bikeId/services` | Log a completed service |
| DELETE | `/api/bikes/:bikeId/services/:recordId` | Delete one |

```json
{ "services": ["Oil and filter change", "Brake fluid flush"], "date": "2026-12-11",
  "odometer": 12400, "cost": 429.99, "shop": "Can-Am dealer", "notes": "XPS 5W-40" }
```

`services` (1 to 20 names, any text), `date` (YYYY-MM-DD, not in the future) and `odometer` (whole miles) are required; `cost`, `shop` and `notes` are optional; anything else is refused. If the odometer is higher than the bike's, the bike's odometer is moved up to it (never down) and the reply has `odometerUpdated: true`. Deleting a bike or an account deletes its records.

Logging a service also marks any maintenance task on that bike with the same name (capitals and spaces ignored) as done at the service's date and odometer, but only if the service is newer than the task's last-done date (or the same day at a higher mileage), so an old service never winds a task back. The reply lists them in `tasksUpdated: [{ _id, title }]`.

`GET /api/vehicles/services?make=&model=` (no login) lists the services to offer on the form, suited to the vehicle; an unknown vehicle gets the full list.

## Maintenance tasks and documents

Login required; only your own (someone else's is 404).

| Method | Path | |
|---|---|---|
| GET / POST | `/api/bikes/:bikeId/tasks` | A bike's schedule (most pressing first) / add a task |
| PUT / DELETE | `/api/bikes/:bikeId/tasks/:taskId` | Change (e.g. new `lastDoneDate` and `lastDoneOdometer` for "done today") / delete |
| GET / POST | `/api/documents` | Your documents (soonest to expire first) / add one |
| GET / PUT / DELETE | `/api/documents/:id` | One document |

Task body: `title`, `intervalMiles` (1 to 100,000), `intervalMonths` (1 to 120), `lastDoneOdometer`, `lastDoneDate` (YYYY-MM-DD, not in the future); all required on POST, any on PUT. Each task comes back with `due: { dueDate, dueOdometer, daysLeft, milesLeft, status }`.

Document body: `kind` (registration, insurance, inspection, license, warranty, other), `title`, `expiresOn` (YYYY-MM-DD), and optional `bike` (one of your bike ids, or null). Each comes back with `due: { dueDate, daysLeft, status }`.

`status` is `ok`, `soon`, `urgent` or `expired`, by the same rules as `services/dueItems.js`.

## Seasonal emails and notifications

`POST /api/jobs/monthly` (header `x-job-secret`) also sends seasonal emails:

- **October 1:** "Thinking about winterizing <bikes>?" (campaign `winterize-<year>`)
- **March 1:** "Did you winterize <bikes>? Here's how to de-winterize" (campaign `dewinterize-<year>`)

Each opted-in rider who has bikes gets one email listing all their bikes. A bike is named by its nickname, or by year, make and model if it has none. The checklists change with the bike: chain, belt or shaft drive; air- or liquid-cooled; motorcycle, Spyder, Slingshot or trike. Templates are in `emails/seasonal.js`, as HTML and plain text.

How sends are tracked:

- Each send is recorded in `SeasonalSend`, which is unique per user and campaign, so nobody gets the same campaign twice.
- A send that fails is not recorded, so the next run tries it again.
- Each email also creates an in-app notification.

Testing options, in the query string:

- `?dryRun=true` saves and sends nothing, and replies with counts only.
- `?date=YYYY-MM-DD` runs the job as if it were that day.

```
curl -X POST -H "x-job-secret: $JOB_SECRET" \
  "https://ready-to-ride.onrender.com/api/jobs/monthly?dryRun=true&date=2026-10-01"
```

The reply contains counts only, never names or email addresses.

Settings: `RESEND_API_KEY`, `EMAIL_FROM` and `PUBLIC_API_URL` (see `.env.example`). Without them, nothing is emailed and the reply says `emailConfigured: false`.

Other routes:

- **Opt-in:** `PUT /users/me/preferences {"seasonalEmails": true|false}`. Seasonal emails are off by default.
- **Unsubscribe:** `GET`/`POST /api/email/unsubscribe?u=&t=`. The link is signed, and no login is needed. `GET` shows a button; `POST`, which is also the mail app's one-click unsubscribe, turns the emails off.
- **Notifications (the bell):**
  - `GET /api/notifications` returns `{unread, notifications}`, newest 30. The first time, it also adds two starter reminders, **Check tires** and **Check battery** (type `reminder`, link `/maintenance`), once per rider. They're placeholders, kept in `services/starterNotes.js`.
  - `POST /api/notifications/:id/read` marks one as read.
  - `POST /api/notifications/read-all` marks them all as read.

## Forgotten password: reset by email (the simple way)

The Log in page's **Forgot password?** link asks for the account email.

1. `POST /api/auth/forgot-password-email {email}`
   - If an account has that email, it is sent a link to `<CLIENT_URL>/reset-password?token=…`, through Resend (the same settings as the seasonal emails).
   - The reply is the same, and just as fast, whether or not the email has an account.
2. `POST /api/auth/reset-password-email {token, password}`
   - It sets the new password, ends every other login, and logs this device in with `{token, user}`.
   - The link works once, for 30 minutes. Only a SHA-256 hash of its token is stored, and asking again replaces the earlier link.

Other routes:
- `GET /api/auth/reset-options` replies `{email, sms}`: which ways of resetting work on this server. The app only shows the ones that do; phone fields appear only when texting is set up.
- `PUT /users/me/password {currentPassword, newPassword}` changes the password while logged in. It ends other logins and replies `{token, user}`, so this device stays logged in.

Rate limits per IP address: 3 reset emails per 15 minutes.

## Forgotten password: reset by text (optional)

A rider can add a mobile number, either at signup (`phone` is optional) or later with `PUT /users/me/phone {phone, password}`. Changing the number needs the current password, and `""` removes it. Numbers are stored as `+19105551234`, and no two accounts share one.

1. `POST /api/auth/forgot-password {phone}`
   - If an account has that number, Twilio Verify texts it a 6-digit code.
   - The reply is the same whether or not the number has an account, and it comes back at the same speed, so this can't be used to find out which numbers are registered.
2. `POST /api/auth/reset-password {phone, code, password}`
   - With the right code, it sets the new password and replies `{token, user}`, which logs that device in.
   - It also ends every older login: `tokenVersion` goes up by one, and `middleware/auth.js` refuses tokens made before the reset with "Your password was changed. Please log in again."
   - A wrong, expired or used-up code, or a number with no account, all get the same 400.

Codes expire after 10 minutes and allow 5 tries; Twilio enforces both, so codes are never stored here.

Rate limits per IP address: 3 code requests per 15 minutes, and 10 reset attempts per 15 minutes.

Settings: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` and `TWILIO_VERIFY_SERVICE_SID` (see `.env.example`). Without them, both routes answer 503 "Resetting a password by text isn't set up on this server yet."

Tests replace Twilio with a fake `fetch`, so no texts are ever sent.

## Local events

Riders post bike nights, group rides, anniversary parties and other events for the landing page's Local Events box. Mounted at `/api/events`:

- Event name, place, city and link are checked for profanity, slurs and insults, including disguised spellings like `sh1t`. A post that fails gets 400 with, for example, `Event name: Please keep it friendly: no profanity, slurs or insults.` The word list comes from the [obscenity](https://www.npmjs.com/package/obscenity) library plus a few everyday insults, with real names such as Dick's Sporting Goods allowed (`utils/cleanText.js`).
- `GET /api/events?state=NC` (no login): upcoming events, soonest first, at most 50. The reply never says who posted an event.
- `GET /api/events/mine`: the events you posted.
- `POST /api/events {title, kind, date, time?, venue, city, state, link?}`
  - `kind` is one of bike-night, group-ride, anniversary or other.
  - `date` must be within the next two years.
  - `link` must be an http(s) address.
  - Each rider can have at most 20 upcoming events at once.
- `DELETE /api/events/:id`: your own events only; admins can delete any. Deleting an account deletes its events too.
