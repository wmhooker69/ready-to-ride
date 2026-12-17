# Security Review Docs

## 12 Security checklist

1. No hardcoded secrets anywhere — every API key, connection string, and credential lives in an environment variable, not in a source file
   - **For your write-up:** "All secrets live in server/.env locally and in the Render, Vercel and GitHub Actions settings when deployed. .env is git-ignored and has never been committed. .env.example lists every variable with placeholder values."
2. Your .env file is listed in .gitignore, and it has never been committed to the repo
   - our server/.env is listed in .gitignore: line 1 of server/.gitignore ignores it, and the root .gitignore does too. It has also never been committed. Zero commits on any branch have touched it, and GitHub only has server/.env.example, which holds placeholders.
3. Passwords are hashed — open the database and look at the user records: you should see bcrypt hashes, never plaintext
   - Yes, passwords are hashed. In Atlas (first-server → users), every account that has a password stores a bcrypt hash, and no plaintext password appears anywhere.
4. The JWT secret comes from an environment variable, not from a string in your code
   - The JWT secret comes only from an environment variable. There's no secret written into the code, and no default value to fall back on.
5. Tokens have an expiration set — a stolen token that never expires is a permanent key to that account
   - Yes, every login token expires 7 days after it's issued, and the server rejects expired tokens.
6. Every POST and PUT route validates its input on the server before touching the database
   - Every write route validates on the server before the database. The bike, service, task, document, event, auth and account routes use express-validator with checkExact, which accepts only known fields, each with a type and length rule. The one older course route still in use, /tasks, uses hand-written checks with the same rules; the other course routes (items and hello) were removed in step 50. The owner always comes from the login token.
7. Auth middleware sits on every protected route — check each one, because one unprotected route undoes all the others
   - Every route that touches a rider's data requires a login.
8. Users can only access their own data — queries are scoped to the logged-in user, not just gated by login
   - Every query for a rider's data filters by the logged-in user, and another rider's record answers 404. The only riders' data anyone can see is the public Local Events list, which shows each event but never who posted it. The Ride challenges and the vehicle catalogue are also public, but they're reference data in the code, not anyone's records.
9. CORS is locked to a specific origin in production — no wildcard that lets any site on the internet call your API
   - CORS only controls browsers. Tools like Postman or curl ignore it, which is why your Postman tests work. That's expected. Against those, your other protections apply: the login token, the owner filter on every query, and input validation.
10. Error messages don’t leak stack traces or internals — users get a clean message, not a map of your codebase
    - The 2 leaks, fixed:

    1. Mongoose's own wording slipped through. When a Mongoose validation error contained a type mismatch, the backstop passed its text on, e.g. Cast to Number failed for value "{ '$gt': 1 }" (type Object) at path "year" for model "LeakBike". That reveals the model name, the field and the raw value. Step 47 had closed the routes where this could happen; now the backstop handles it too:

    Mongoose's type-mismatch, invalid-choice and min/max messages become "The year value is not valid". Your schemas' own messages, like "Make is required", still pass through unchanged.

    2. The X-Powered-By: Express header, which the live server sends on every reply, telling anyone what the server runs on. app.js now turns it off.

11. Nothing sensitive is logged — no console.log of passwords, tokens, or request bodies that contain them
   - Nothing sensitive is logged. Requests are logged as method, path and status only; bodies and query strings are never logged. Unexpected errors are logged on the server, but the client only sees 'Internal server error'. The database address is replaced with `<MONGODB_URI>` in connection errors."
12. Running npm audit shows no known critical vulnerabilities in your dependencies

**Which audit line failed and how did you fix them:**

The 3 critical issues were all one problem: an old MongoDB driver (mongodb@7.5.0) bundled inside **mongodb-memory-server@11.4.0**, the test-only database Jest uses. The three advisories:

- SRV lookup could send database traffic to the wrong domain
- a timeout could return another user's database reply
- an OIDC setting could leak login tokens

The live app was never exposed: npm audit --omit=dev showed 0, because Mongoose uses the newer mongodb@7.9.1.

**How it was fixed:** mongodb-memory-server was upgraded to version 12, which uses the patched driver, mongodb@7.9.1: the same copy Mongoose uses, so the old 7.5.0 is gone. After the upgrade, npm audit shows 0 critical findings and all tests still pass. The 18 moderate findings left are inside Jest (glob and minimatch). npm's only fix for those would move Jest to an older version, and they run only on a developer's computer, never on the server.

**Attack log:**

1. No token → status 401 (all 16 protected routes, GET and POST /api/bikes), DB effect none: 0 bikes created (no NO-AUTH-TEST record in Atlas)

2. Tampered token → status 401 "Your login token is not valid" (one character changed in the header, payload, signature or last character), DB effect none

3. Another user's data → status 404 "Bike not found" on read and update (owner-scoped queries; delete uses the same owner filter), DB effect none: A's bike unchanged

4. Bad input → status 400 with a clear message (413 for a 1.5 MB body), DB effect none: 0 junk records saved, PUT target unchanged; Cloudflare blocked the DROP TABLE pattern with 403

5. Oversized upload → status 413 "File is too large. The limit is 5 MB." (6 MB, 5 MB + 1 byte, 25 MB); wrong type (PDF, TXT, SVG, HTML, EXE, GIF, fake JPEG) → 400; DB effect none: only the valid control photo was saved
