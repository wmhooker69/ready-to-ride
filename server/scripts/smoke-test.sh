#!/usr/bin/env bash
# Smoke test for the RideReady API, using curl against a running server.
#
#   ./scripts/smoke-test.sh                      # http://localhost:4000
#   ./scripts/smoke-test.sh http://localhost:4099
#   BASE_URL=http://localhost:4099 ./scripts/smoke-test.sh
#
# Signs up two new users (A and B), creates a bike as A, then checks that:
#   - requests without a token get 401
#   - bad input gets 400
#   - B gets 404 on A's bike for GET, PUT and DELETE (and A's bike survives)
# Prints PASS or FAIL for each check and exits 1 if any failed.
#
# It writes to whatever database the server uses: each run leaves two users
# (smoke-a-<time>@example.com, smoke-b-...) behind. The bike is deleted at
# the end. Needs only bash, curl, grep and sed.
#
# The server allows 5 signups a minute from one address and each run uses 2,
# so a third run within the same minute stops with a "wait a minute" note.

set -u

BASE_URL="${1:-${BASE_URL:-http://localhost:4000}}"
BASE_URL="${BASE_URL%/}"
RUN_ID="$(date +%s)-$$"
PASSWORD='smoke-test-password-123'

passed=0
failed=0
BODY_FILE="$(mktemp)"
trap 'rm -f "$BODY_FILE"' EXIT

# request METHOD PATH [TOKEN] [JSON]
# Sets STATUS (e.g. 201, or 000 if the server can't be reached) and BODY.
request() {
  local method="$1" path="$2" token="${3:-}" json="${4:-}"
  local args=(-s -o "$BODY_FILE" -w '%{http_code}' --max-time 10 -X "$method")
  [ -n "$token" ] && args+=(-H "Authorization: Bearer $token")
  [ -n "$json" ] && args+=(-H 'Content-Type: application/json' --data "$json")
  STATUS="$(curl "${args[@]}" "$BASE_URL$path")" || STATUS="${STATUS:-000}"
  BODY="$(cat "$BODY_FILE")"
}

# check LABEL EXPECTED_STATUS
# Compares the last request's STATUS with the expected one.
check() {
  local label="$1" expected="$2"
  if [ "$STATUS" = "$expected" ]; then
    printf 'PASS  %s (%s)\n' "$label" "$STATUS"
    passed=$((passed + 1))
  else
    printf 'FAIL  %s: expected %s, got %s %s\n' "$label" "$expected" "$STATUS" "$BODY"
    failed=$((failed + 1))
  fi
}

# Pulls a string field such as "token" or "_id" out of the last JSON body.
# (Good enough here: tokens and ids never contain quotes.)
json_field() {
  printf '%s' "$BODY" | grep -o "\"$1\":\"[^\"]*\"" | head -n 1 | sed -E "s/^\"$1\":\"(.*)\"$/\1/"
}

echo "Smoke test against $BASE_URL"
echo

# ---- Is the server there? ---------------------------------------------------
request GET /health
if [ "$STATUS" = "000" ]; then
  echo "FAIL  can't reach $BASE_URL. Is the server running? (npm start in server/)"
  exit 1
fi
check "GET /health answers" 200

# ---- Set up: two users and one bike -----------------------------------------
request POST /api/auth/signup "" "{\"email\":\"smoke-a-$RUN_ID@example.com\",\"password\":\"$PASSWORD\",\"displayName\":\"Smoke A\"}"
check "sign up user A" 201
TOKEN_A="$(json_field token)"

request POST /api/auth/signup "" "{\"email\":\"smoke-b-$RUN_ID@example.com\",\"password\":\"$PASSWORD\",\"displayName\":\"Smoke B\"}"
check "sign up user B" 201
TOKEN_B="$(json_field token)"

# The server allows 5 signups per minute from one address (2 per run here).
if [ "$STATUS" = "429" ]; then
  echo "      The server's signup limit was hit (5 per minute). Wait a minute and run it again."
  exit 1
fi

if [ -z "$TOKEN_A" ] || [ -z "$TOKEN_B" ]; then
  echo "FAIL  signup did not return tokens; can't run the bike checks"
  exit 1
fi

request POST /api/bikes "$TOKEN_A" '{"type":"spyder","make":"Can-Am","model":"Spyder RT","year":2021,"odometer":1200}'
check "user A creates a bike" 201
BIKE_ID="$(json_field _id)"

if [ -z "$BIKE_ID" ]; then
  echo "FAIL  bike was not created; can't run the bike checks"
  exit 1
fi

# ---- No token: 401 ----------------------------------------------------------
request GET /api/bikes
check "no token: GET /api/bikes is 401" 401

request GET "/api/bikes/$BIKE_ID"
check "no token: GET /api/bikes/:id is 401" 401

request POST /api/bikes "" '{"type":"trike","make":"Harley-Davidson","model":"Tri Glide","year":2023}'
check "no token: POST /api/bikes is 401" 401

request GET /api/bikes "not-a-real-token"
check "bad token: GET /api/bikes is 401" 401

# ---- Bad input: 400 ---------------------------------------------------------
request POST /api/bikes "$TOKEN_A" '{"type":"spyder","model":"Spyder RT","year":2021}'
check "bad input: bike without a make is 400" 400

request POST /api/bikes "$TOKEN_A" '{"type":"spyder","make":"Can-Am","model":"Spyder RT","year":"2021"}'
check "bad input: year in quotes is 400" 400

request PUT "/api/bikes/$BIKE_ID" "$TOKEN_A" '{"odometer":-5}'
check "bad input: negative odometer on update is 400" 400

request POST /api/bikes "$TOKEN_A" "{\"type\":\"spyder\",\"make\":\"Can-Am\",\"model\":\"Spyder RT\",\"year\":2021,\"owner\":\"$BIKE_ID\"}"
check "bad input: sending owner is 400" 400

request POST /api/auth/login "" '{"email":"not-an-email","password":"smoke-test-password-123"}'
check "bad input: login with an invalid email is 400" 400

# ---- Someone else's bike: 404 -----------------------------------------------
request GET "/api/bikes/$BIKE_ID" "$TOKEN_B"
check "user B: GET user A's bike is 404" 404

request PUT "/api/bikes/$BIKE_ID" "$TOKEN_B" '{"odometer":1}'
check "user B: PUT user A's bike is 404" 404

request DELETE "/api/bikes/$BIKE_ID" "$TOKEN_B"
check "user B: DELETE user A's bike is 404" 404

# B's attempts must not have changed or removed it.
request GET "/api/bikes/$BIKE_ID" "$TOKEN_A"
check "user A's bike is still there" 200
if printf '%s' "$BODY" | grep -q '"odometer":1200'; then
  printf 'PASS  user A'"'"'s bike is unchanged (odometer 1200)\n'
  passed=$((passed + 1))
else
  printf 'FAIL  user A'"'"'s bike changed: %s\n' "$BODY"
  failed=$((failed + 1))
fi

# ---- Clean up ---------------------------------------------------------------
request DELETE "/api/bikes/$BIKE_ID" "$TOKEN_A"
check "clean up: user A deletes the bike" 200

echo
echo "$passed passed, $failed failed"
[ "$failed" -eq 0 ]
