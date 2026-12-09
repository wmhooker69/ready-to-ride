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

Browsers may call this API only from one origin, set by `CLIENT_URL` (default `https://rem-app-five.vercel.app`). To use it from a frontend running locally, add to `.env`:

```
CLIENT_URL=http://localhost:3000
```

## Run

```bash
npm start
```

You should see:

```
Server running at http://localhost:4000
```

## API

All request and response bodies are JSON. Send `Content-Type: application/json` with POST and PUT requests.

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

### Hello

| Method | Path | Body | Success | Errors |
|---|---|---|---|---|
| GET | `/api/hello` | | `200` `{ "message": "hello" }` | |
| PUT | `/api/hello` | `{ "message": "..." }` | `200` the new message | `400` missing/empty message |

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
