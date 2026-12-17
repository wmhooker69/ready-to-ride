# RideReady architecture

RideReady is a maintenance and recall tracker for motorcycle, trike, Can-Am Spyder and Polaris Slingshot owners: a React app on Vercel, an Express API on Render, and MongoDB Atlas for data. It is live and in daily use by test riders. This document describes what shipped as of step 52, and marks every place where the build moved away from the Day 1 design.

| What | Where |
| --- | --- |
| Website | [ready-to-ride-six.vercel.app](https://ready-to-ride-six.vercel.app) |
| API | [ready-to-ride.onrender.com](https://ready-to-ride.onrender.com) (health check: [/health](https://ready-to-ride.onrender.com/health)) |
| Code | [github.com/wmhooker69/ready-to-ride](https://github.com/wmhooker69/ready-to-ride), folders client/ and server/ |
| Stack | React + Vite, Express 5, Mongoose 9, MongoDB Atlas, JSON Web Tokens, bcrypt, express-validator |
| Tests | 615 automated tests (509 on the server with Jest, Supertest and an in-memory MongoDB; 106 on the client with Vitest) plus a Postman collection of 1,262 requests run against the live API |

The starting draft was the Day 1 design and the backend design cards of December 11 (step 30). Each section below says what changed since then and why.

## System diagram

In production RideReady runs on three hosts: Vercel serves the React app, Render runs the Express API behind Cloudflare, and MongoDB Atlas holds the data. A push to main on GitHub redeploys both the site and the API.

![RideReady in production · 3 hosts, 5 outside services](docs/architecture-diagram.png)

RideReady in production · 3 hosts, 5 outside services

The browser downloads the app from Vercel, then talks to the API directly over HTTPS with the login token in every request. Only the API reaches the database, NHTSA and Resend; the browser calls Open-Meteo itself, because it needs no key.

| Piece | Runs on | Settings it needs |
| --- | --- | --- |
| React app (client/) | Vercel, built with Vite on every push | VITE\_API\_URL = the Render address, baked in at build time, so changing it needs a redeploy |
| Express API (server/) | Render web service, Node, npm start, health check /health | MONGODB\_URI, JWT\_SECRET, CLIENT\_URL, JOB\_SECRET, RESEND\_API\_KEY, EMAIL\_FROM, PUBLIC\_API\_URL; TWILIO\_\* left empty |
| Database | MongoDB Atlas, free shared cluster | Network access open to Render; one database user |
| Monthly job | GitHub Actions, 17 13 1 \* \* (13:17 UTC on the 1st) | Repository secrets API\_URL, JOB\_SECRET; wakes the API with /health, then calls POST /api/jobs/monthly |

**Changes from the Day 1 diagram.** The plan showed one browser, one API, one database and NHTSA. Shipped, it adds Vercel and Render as separate hosts, Cloudflare in front of Render, Resend for email, Open-Meteo from the browser, and GitHub Actions to run the monthly job. Access also grew from logged-in or not to five kinds (see the API reference).

## Data model

Nine collections in one Atlas database (first-server) carry the app; two more are course leftovers. Every record except a User points at its owner, and every query filters on that owner. Mongoose adds \_id, createdAt and updatedAt to all of them.

**User**: one account. The password is stored only as a bcrypt hash, and replies never include it.

| Field | Type | Rules |
| --- | --- | --- |
| email | String | required, unique, lowercase, valid email |
| passwordHash | String | required; bcrypt, cost 12; never returned |
| displayName | String | required, at most 100 characters |
| role | String | user or admin, default user; signup cannot set it |
| phone | String | optional, stored as +19105551234, unique when set |
| tokenVersion | Number | default 0; raised on a password change or reset, which logs out every other session |
| resetTokenHash, resetTokenExpires | String, Date | SHA-256 of the emailed reset token, valid 30 minutes; never returned |
| seasonalEmails | Boolean | opt-in, default false |

**Bike**: the main resource. A rider's motorcycle, Spyder, Slingshot or trike.

| Field | Type | Rules |
| --- | --- | --- |
| owner | ObjectId → User | required |
| type | String | motorcycle, spyder, slingshot or trike |
| make, model | String | required, at most 50 characters each |
| year | Number | required, whole, 1900 to next year |
| nickname | String | optional, at most 50 characters |
| vin | String | optional, uppercase, 17 characters without I, O or Q |
| odometer | Number | whole miles, 0 to 1,000,000; logging a service raises it, never lowers it |

**Everything that hangs off a bike or a rider**

| Collection | Belongs to | Key fields | Indexes and limits |
| --- | --- | --- | --- |
| MaintenanceTask | owner → User, bike → Bike | title; intervalMiles; intervalMonths (1 to 120); lastDoneOdometer; lastDoneDate | due by miles or months, whichever comes first |
| ServiceRecord | owner → User, bike → Bike | services: 1 to 20 names; date (not in the future); odometer; cost (optional, up to $100,000); shop; notes (up to 1,000 characters) | {bike, date, odometer}, newest first; logging one marks the matching task done |
| ServicePhoto | owner → User, bike → Bike, record → ServiceRecord | contentType (image/jpeg, image/png or image/webp); size (at most 5 MB); data (Buffer) | record is unique: one photo per service; uploading again replaces it |
| Document | owner → User, bike → Bike (optional) | kind (registration, insurance, inspection, license, warranty, other); title; expiresOn | sorted soonest to expire; the bike must be one of the rider's own |
| Notification | user → User | title; body; type (monthly, seasonal, reminder); level (info, warning, danger); link; dedupeKey; readAt | {user, dedupeKey} unique, so a job run twice notifies once |
| SeasonalSend | user → User | campaign (such as winterize-2026); status (sending, sent); bikeCount; emailId; sentAt | {user, campaign} unique: one seasonal email per rider per season |
| Event | owner → User (never shown publicly) | title; kind (bike-night, group-ride, anniversary, other); date (today to two years ahead); time (HH:MM); venue; city; state (US code); link; endsAt | {state, date}, {date}, {owner, date}; at most 20 upcoming per rider; profanity refused |

### Changes from the design

| Day 1 design | Shipped | Why |
| --- | --- | --- |
| Bike, MaintenanceTask, Document, User | Those four, plus ServiceRecord, ServicePhoto, Notification, SeasonalSend and Event | Riders needed a history of work done, not only a schedule; reminders and seasonal emails needed somewhere to record what was sent |
| A third area called Items | Replaced by Documents and a Parts & specs page built from data in the code | "Items" meant nothing to a rider; expiring paperwork and parts numbers did |
| Daily reminders | Monthly summaries plus two seasonal emails (October 1, March 1), with dedupe keys | Daily notices would be noise for a vehicle serviced a few times a year |
| Photos not planned | ServicePhoto, stored in MongoDB, kept apart from ServiceRecord | Riders keep paper work orders; a separate collection means listing services never loads image bytes |
| Password only on User | Also tokenVersion and reset-token fields | So a password change or reset ends every other login, and reset links work once |

## API reference

The API has 60 endpoints at https://ready-to-ride.onrender.com: 54 that the app uses and 6 course leftovers. Bodies and replies are JSON unless noted. Auth is one of five:

- **Public**: no token.
- **Login**: Authorization: Bearer &lt;token&gt; from signup or login, valid 7 days.
- **Admin**: login plus role: admin, read from the database.
- **Job secret**: an x-job-secret header matching JOB\_SECRET.
- **Signed link**: a user id and an HMAC signature in the address.

Every error is { "message": "..." } in plain English: 400 for a bad body (unknown fields refused), 401 for a missing, bad or outdated token, 403 for admin-only, 404 for anything not found **or owned by someone else**, 409 for a duplicate email or phone, 413 for a body over 100 KB or a file over 5 MB, 429 for too many attempts, 500 with no details.

### Server

| Method | URL | Body | Response | Auth |
| --- | --- | --- | --- | --- |
| GET | / | none | 200 {name, status, message, website, health, docs} | Public |
| GET | /health | none | 200 {status: "ok", database: "connected", uptime}; 503 with a reason when the database is down | Public |

### Sign-up, login and password reset (/api/auth)

| Method | URL | Body | Response | Auth |
| --- | --- | --- | --- | --- |
| POST | /api/auth/signup | {email, password (8+), displayName, phone?} | 201 {token, user: {id, email, displayName, role}}; 409 if the email is taken | Public, 5 a minute per IP |
| POST | /api/auth/login | {email, password} | 200 {token, user}; 401 "Invalid email or password." | Public, 5 a minute per IP |
| GET | /api/auth/reset-options | none | 200 {email: true/false, sms: true/false} | Public |
| POST | /api/auth/forgot-password-email | {email} | 200 {message}, the same whether or not the account exists | Public, 3 per 15 minutes |
| POST | /api/auth/reset-password-email | {token, password} | 200 {token, user}; other sessions end | Public, 10 per 15 minutes |
| POST | /api/auth/forgot-password | {phone} | 200 {message}; 503 because texting is off | Public |
| POST | /api/auth/reset-password | {phone, code, password} | 200 {token, user}; 503 while texting is off | Public |

### Your account (/users)

| Method | URL | Body | Response | Auth |
| --- | --- | --- | --- | --- |
| GET | /users/me | none | 200 your profile, never the hash | Login |
| PUT | /users/me/preferences | {seasonalEmails: true/false} | 200 the updated user | Login |
| PUT | /users/me/phone | {phone, password} (an empty phone removes it) | 200 the updated user; 403 for a wrong password | Login |
| PUT | /users/me/password | {currentPassword, newPassword} | 200 {token, user}; other devices are logged out | Login |
| DELETE | /users/me | {password} | 200 {message}; deletes the account and everything it owns | Login |
| GET | /users | none | 200 up to 100 users | Admin |
| GET | /users/:id | none | 200 one user | Admin |
| DELETE | /users/:id | none | 200 {message, id}, with cascade | Admin |

### Bikes (/api/bikes)

| Method | URL | Body | Response | Auth |
| --- | --- | --- | --- | --- |
| GET | /api/bikes | none | 200 your bikes, newest first | Login |
| POST | /api/bikes | {type, make, model, year, odometer?, nickname?, vin?}; owner refused | 201 the bike | Login |
| GET | /api/bikes/:id | none | 200 the bike; 404 if not yours | Login |
| PUT | /api/bikes/:id | any of the POST fields | 200 the updated bike | Login |
| DELETE | /api/bikes/:id | none | 200 {message, id}; its tasks, services, photos and documents go too | Login |

### Maintenance schedule (/api/bikes/:bikeId/tasks)

| Method | URL | Body | Response | Auth |
| --- | --- | --- | --- | --- |
| GET | /api/bikes/:bikeId/tasks | none | 200 tasks with due date, miles to go and status, most pressing first | Login |
| POST | /api/bikes/:bikeId/tasks | {title, intervalMiles, intervalMonths, lastDoneOdometer, lastDoneDate} | 201 the task | Login |
| POST | /api/bikes/:bikeId/tasks/apply-schedule | none | 201 {added, skipped, note} from the maker's schedule; 200 when nothing new; 404 for an unknown model | Login |
| PUT | /api/bikes/:bikeId/tasks/:taskId | any task field | 200 the task | Login |
| DELETE | /api/bikes/:bikeId/tasks/:taskId | none | 200 {message, id} | Login |

### Service history and work-order photos (/api/bikes/:bikeId/services)

| Method | URL | Body | Response | Auth |
| --- | --- | --- | --- | --- |
| GET | /api/bikes/:bikeId/services | none | 200 records, newest first, each with photo: null or {contentType, size, updatedAt} | Login |
| POST | /api/bikes/:bikeId/services | {services: [..], date, odometer, cost?, shop?, notes?} | 201 the record plus odometerUpdated, tasksUpdated | Login |
| DELETE | /api/bikes/:bikeId/services/:recordId | none | 200 {message, id}; its photo goes too | Login |
| PUT | /api/bikes/:bikeId/services/:recordId/photo | multipart, one file in field image: JPEG, PNG or WebP, 5 MB at most | 200 the record with its photo info; 413 too big; 400 wrong type or fake image | Login |
| GET | /api/bikes/:bikeId/services/:recordId/photo | none | 200 the image bytes, Cache-Control: private, no-store | Login |
| DELETE | /api/bikes/:bikeId/services/:recordId/photo | none | 200 {message, record} | Login |

### Documents (/api/documents)

| Method | URL | Body | Response | Auth |
| --- | --- | --- | --- | --- |
| GET | /api/documents | none | 200 your documents, soonest to expire first | Login |
| POST | /api/documents | {kind, title, expiresOn, bike?}; the bike must be yours | 201 the document | Login |
| GET | /api/documents/:id | none | 200 the document | Login |
| PUT | /api/documents/:id | any of the POST fields | 200 the document | Login |
| DELETE | /api/documents/:id | none | 200 {message, id} | Login |

### Recalls, vehicle data, notifications

| Method | URL | Body | Response | Auth |
| --- | --- | --- | --- | --- |
| GET | /api/recalls/:bikeId | none | 200 {vehicle, recalls} from NHTSA, cached; 502 when NHTSA is down | Login |
| GET | /api/vehicles | none | 200 {makes} with their models, for the drop-downs | Public |
| GET | /api/vehicles/schedule?make=&model= | none | 200 the maker's recommended intervals; 404 if unknown | Public |
| GET | /api/vehicles/maintenance?make=&model= | none | 200 a sample service history, sample: true | Public |
| GET | /api/vehicles/services?make=&model= | none | 200 {services} to tick when logging work | Public |
| GET | /api/vehicles/specs?make=&model= | none | 200 the Parts & specs card | Public |
| GET | /api/notifications | none | 200 {unread, notifications}, newest 30 | Login |
| POST | /api/notifications/:id/read | none | 200 {\_id, readAt} | Login |
| POST | /api/notifications/read-all | none | 200 {updated} | Login |

### Local events, email and the monthly job

| Method | URL | Body | Response | Auth |
| --- | --- | --- | --- | --- |
| GET | /api/events?state=NC | none | 200 upcoming events, at most 50, without the poster | Public |
| GET | /api/events/mine | none | 200 your events | Login |
| POST | /api/events | {title, kind, date, time, venue, city, state, link?} | 201 the event; 400 for profanity or a past date | Login |
| DELETE | /api/events/:id | none | 200 {message}; your own only (admins: any) | Login |
| GET | /api/email/unsubscribe?u=&t= | none | 200 an HTML confirm page | Signed link |
| POST | /api/email/unsubscribe?u=&t= | none | 200 an HTML "You're unsubscribed" page | Signed link |
| POST | /api/jobs/monthly?dryRun=&date= | none | 200 {created, seasonal}, counts only | Job secret |

### Course leftovers (not used by the app)

| Method | URL | Body | Response | Auth |
| --- | --- | --- | --- | --- |
| GET, POST | /tasks | {title, description?, done?, priority?} on POST | 200 your tasks (paged) / 201 the task | Login |
| GET, PUT, DELETE | /tasks/:id | task fields on PUT | 200 / 404 if not yours | Login |
| GET | /api/weather?city= | none | 500 on Render: OWM\_KEY is not set there; the app's weather comes from Open-Meteo in the browser | Public |

## Key technical decisions

The core of the Day 1 plan held: a React app calling an Express API with a Bearer token, every query filtered by owner, MongoDB on Atlas. The decisions below are the ones that shaped the build; the last column says where the shipped version differs from the plan.

| Decision | Why | Changed from the plan? |
| --- | --- | --- |
| **Three hosts**: the React app on Vercel, the API on Render, data on MongoDB Atlas | Each free tier does one job well: Vercel serves a static site from a CDN, Render runs a long-lived Node server, Atlas keeps data off Render's disk, which is wiped on every deploy | No. Added: a vercel.json rewrite so refreshing /bikes doesn't 404 |
| **Login token in the Authorization header**, a 7-day JWT kept in localStorage | The site and the API are on different domains, so a header is simpler and more reliable than cross-site cookies. The trade-off is that script injected into the page could read the token; React escapes all text, and the pen test found no way to inject script | No. Added: a tokenVersion check on every request, so a password change or reset logs out every other device |
| **Every query filters by owner; someone else's record answers 404** | A valid login is not permission. findOne({ \_id, owner }) makes another rider's data unreachable, and 404 doesn't confirm it exists | No |
| **Server-side validation on every write**, with checkExact | The browser's checks can be skipped (Postman skips them). Refusing unknown fields stops anyone from setting owner, role or \_id, and requiring real strings blocks MongoDB operators like {"$gt": ""} | Tightened after the garbage-input tests: list values, oversized bodies and Mongoose's internal error wording are now refused with plain messages |
| **CORS locked to one origin** (CLIENT\_URL) | Only the RideReady site may call the API from a browser. With no setting, only localhost:5173 is allowed, never \* | No. A trailing slash in CLIENT\_URL broke it once, so the value is now cleaned before use |
| **Work-order photos stored in MongoDB**, shrunk in the browser first | Render's disk is wiped on every deploy, and a separate storage service adds cost and keys. A 1,600 px JPEG is about 150 to 300 KB, so the free Atlas tier holds thousands. Photos are served only to their owner, never cached | **Yes.** Photos were not in the plan; the course's image route saved files to a public /uploads folder, which has been removed |
| **Reminders run monthly, from a GitHub Actions schedule** calling a secret-protected endpoint | A vehicle is serviced a few times a year, so daily notices would be noise. GitHub Actions is free; Render's cron jobs are not. Unique dedupe keys mean a job run twice sends nothing twice | **Yes.** The plan had daily reminders and no scheduler; the design cards listed the scheduler as an open item |
| **Email through Resend; texted password reset built but switched off** | Resend has a free tier and a simple API. Twilio texting costs money per message, so the server reports it as "not set up" and the app offers the email reset instead | **Yes.** Seasonal emails (October 1 and March 1) and both reset routes were added after Day 1 |
| **Recalls go through the API; weather comes straight from the browser** | NHTSA's replies are reshaped and cached on the server, and the bike is checked for ownership first. Open-Meteo needs no key, so the browser calls it directly | **Yes.** The course exercise built a server proxy to OpenWeatherMap, which needs a key Render doesn't have. The app uses Open-Meteo in the browser instead; the old proxy is still live and returns 500 |
| **Vehicle catalogue, schedules and specs live in code**, not the database | It is reference data that changes only with a release, so it is reviewed and versioned with the code that uses it | **Yes.** The third area was planned as generic "Items"; it became Documents and Parts & specs |
| **Login state in one React context** (AuthContext), one fetch helper (api.js), one guard (ProtectedRoute) | Every page reads the same login state; every request gets the token and the same friendly errors; every private page bounces to /login the same way | No |
| **Request logs record method, path and status only** | Query strings can carry secrets: unsubscribe links include a signed token. A regression test fails if a query string or body reaches a log line | **Yes.** The pen test on December 14 found morgan('dev') logging full addresses; fixed the same day |
| **Course leftovers removed** | Every public route is something to defend. /api/hello let any user change a greeting everyone sees, and the items image route revealed that other riders' items existed | **Yes.** /api/hello, /api/items and /uploads were removed on December 14; /tasks and /api/weather remain |

Two things were not chosen but shape production. Render sits behind **Cloudflare**, which blocks some SQL-shaped text (such as '; DROP TABLE) with a 403 before it reaches the API; a rider typing that would see "Couldn't reach the server". And the free Atlas tier has **no backups**, so deleted data cannot be recovered.
