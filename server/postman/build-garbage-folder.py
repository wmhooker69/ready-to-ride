#!/usr/bin/env python3
"""Builds Postman folder "18 Garbage input" in RideReady.postman_collection.json.

Every POST and PUT route gets a valid body with one thing broken at a time:
missing fields, wrong types, oversized values, MongoDB operators and
injection-shaped strings, plus broken bodies (malformed JSON, arrays, 150 KB,
extra fields such as owner and __proto__). Run it again after changing a
route's rules:  python3 postman/build-garbage-folder.py
"""
import json
from pathlib import Path

COLLECTION = Path(__file__).with_name('RideReady.postman_collection.json')
FOLDER = '18 Garbage input'

# ---- Garbage ------------------------------------------------------------------

OPERATORS = [{'$gt': ''}, {'$ne': None}, {'$where': 'sleep(5000) || true'}, {'$regex': '.*'}]
WRONG_FOR_TEXT = [12345, True, [], ['a', 'b'], {}] + OPERATORS
# Big values are placeholders, expanded by the folder's pre-request script so
# the collection file stays small.
HUGE_TEXT = '__HUGE_20000__'                 # 20,000 characters: over every text limit, under the 100 KB body limit
INJECTION_TEXT = [                           # may be stored, but only as plain text
    "' OR '1'='1' --",
    '"; DROP TABLE bikes; --',
    '{"$gt": ""}',
    '$where: function() { return true }',
    '<script>alert(document.cookie)</script>',
    '<img src=x onerror=alert(1)>',
    '${7*7} {{7*7}} #{7*7}',
    '../../../../etc/passwd',
    '; rm -rf / #',
    'null\u0000byte',
    '‮RTL override‬',
]

BY_TYPE = {
    'text':     WRONG_FOR_TEXT + [HUGE_TEXT],
    'name':     WRONG_FOR_TEXT + [HUGE_TEXT],     # text whose injection-shaped values are tried too
    'email':    WRONG_FOR_TEXT + ['not-an-email', '__EMAIL_300__', "' OR '1'='1"],
    'password': [12345678, True, [], {}] + OPERATORS + ['x' * 100],
    'phone':    WRONG_FOR_TEXT + ['<script>', "' OR '1'='1", '9' * 500],
    'int':      ['12000', 'abc', -1, 1.5, 1e308, [1], True] + OPERATORS,
    'year':     ['2023', 1700, 99999, 1.5, [2023], True] + OPERATORS,
    'money':    ['129.99', -5, 1e308, [1], True] + OPERATORS,
    'date':     ['2026-13-45', 'yesterday', 20260101, '2026-01-01; DROP', HUGE_TEXT, [], True] + OPERATORS,
    'past':     ['2026-13-45', 'yesterday', 20260101, '2999-01-01', HUGE_TEXT, [], True] + OPERATORS,
    'time':     ['25:99', '7pm', 1830, '18:30; DROP', [], True] + OPERATORS,
    'bool':     ['true', 1, 0, 'yes', [], {}] + OPERATORS,
    'list':     ['Oil change', [], [123], [''], [{'$gt': ''}], '__LIST_10000__', [HUGE_TEXT], {}] + OPERATORS[:2],
    'mongoid':  ['not-an-id', 123, "' OR 1=1", [], {}] + OPERATORS,
    'vin':      ['<script>alert(1)</script>', 'I' * 17, 'A' * 500, 12345, []] + OPERATORS,
    'url':      ['javascript:alert(1)', 'not a url', 'https://' + 'a' * 400 + '.com', 12345, []] + OPERATORS,
}

def enum(values):
    return ['rocket', values[0].upper(), ' ' + values[0], 1, [values[0]], {'$in': values}, {'$ne': None}, HUGE_TEXT]

# ---- Routes -------------------------------------------------------------------
# fields: name -> type (or list of allowed values). required: must be on a POST.

ROUTES = [
    dict(label='Sign up', method='POST', path='/api/auth/signup', token=None,
         valid={'displayName': 'Fuzz Rider', 'email': 'pm-fuzz-signup-{{run}}@example.com', 'password': '{{password}}'},
         fields={'displayName': 'name', 'email': 'email', 'password': 'password'}, required=['email', 'password'], creates_user=True),
    dict(label='Log in', method='POST', path='/api/auth/login', token=None,
         valid={'email': 'pm-fuzz-{{run}}@example.com', 'password': '{{password}}'},
         fields={'email': 'email', 'password': 'password'}, required=['email', 'password'], login=True),
    dict(label='Forgot password (email)', method='POST', path='/api/auth/forgot-password-email', token=None,
         valid={'email': 'nobody-{{run}}@example.com'}, fields={'email': 'email'}, required=['email']),
    dict(label='Change phone', method='PUT', path='/users/me/phone', token='fuzzToken',
         valid={'phone': '', 'password': '{{password}}'}, fields={'phone': 'phone', 'password': 'password'}, required=['phone', 'password']),
    dict(label='Email preferences', method='PUT', path='/users/me/preferences', token='fuzzToken',
         valid={'seasonalEmails': True}, fields={'seasonalEmails': 'bool'}, required=['seasonalEmails']),
    dict(label='Change password', method='PUT', path='/users/me/password', token='fuzzToken',
         valid={'currentPassword': 'wrong-password-on-purpose', 'newPassword': 'never-gets-set-1'},
         fields={'currentPassword': 'password', 'newPassword': 'password'}, required=['currentPassword', 'newPassword']),
    dict(label='Add bike', method='POST', path='/api/bikes', token='fuzzToken',
         valid={'type': 'trike', 'make': 'Harley-Davidson', 'model': 'Tri Glide Ultra', 'year': 2023, 'nickname': 'Fuzz', 'vin': '', 'odometer': 12000},
         fields={'type': ['motorcycle', 'spyder', 'slingshot', 'trike'], 'make': 'name', 'model': 'name', 'year': 'year', 'nickname': 'name', 'vin': 'vin', 'odometer': 'int'},
         required=['type', 'make', 'model', 'year']),
    dict(label='Edit bike', method='PUT', path='/api/bikes/{{fuzzBikeId}}', token='fuzzToken', id_param='fuzzBikeId',
         valid={'nickname': 'Fuzz'}, fields={'type': ['motorcycle', 'spyder', 'slingshot', 'trike'], 'make': 'name', 'model': 'name', 'year': 'year', 'nickname': 'name', 'vin': 'vin', 'odometer': 'int'},
         required=[]),
    dict(label='Log a service', method='POST', path='/api/bikes/{{fuzzBikeId}}/services', token='fuzzToken', id_param='fuzzBikeId',
         valid={'services': ['Oil and filter change'], 'date': '2026-11-02', 'odometer': 12400, 'cost': 129.99, 'shop': 'Dealer', 'notes': 'ok'},
         fields={'services': 'list', 'date': 'past', 'odometer': 'int', 'cost': 'money', 'shop': 'name', 'notes': 'name'},
         required=['services', 'date', 'odometer']),
    dict(label='Add maintenance task', method='POST', path='/api/bikes/{{fuzzBikeId}}/tasks', token='fuzzToken', id_param='fuzzBikeId',
         valid={'title': 'Rear tire check', 'intervalMiles': 3000, 'intervalMonths': 6, 'lastDoneOdometer': 12000, 'lastDoneDate': '2026-10-01'},
         fields={'title': 'name', 'intervalMiles': 'int', 'intervalMonths': 'int', 'lastDoneOdometer': 'int', 'lastDoneDate': 'past'},
         required=['title']),
    dict(label='Edit maintenance task', method='PUT', path='/api/bikes/{{fuzzBikeId}}/tasks/{{fuzzTaskId}}', token='fuzzToken', id_param='fuzzTaskId',
         valid={'title': 'Rear tire check'},
         fields={'title': 'name', 'intervalMiles': 'int', 'intervalMonths': 'int', 'lastDoneOdometer': 'int', 'lastDoneDate': 'past'}, required=[]),
    dict(label='Add document', method='POST', path='/api/documents', token='fuzzToken',
         valid={'kind': 'insurance', 'title': 'Insurance', 'expiresOn': '2027-06-01', 'bike': '{{fuzzBikeId}}'},
         fields={'kind': ['registration', 'insurance', 'inspection', 'license', 'warranty', 'other'], 'title': 'name', 'expiresOn': 'date', 'bike': 'mongoid'},
         required=['kind', 'title']),
    dict(label='Edit document', method='PUT', path='/api/documents/{{fuzzDocId}}', token='fuzzToken', id_param='fuzzDocId',
         valid={'title': 'Insurance'},
         fields={'kind': ['registration', 'insurance', 'inspection', 'license', 'warranty', 'other'], 'title': 'name', 'expiresOn': 'date', 'bike': 'mongoid'}, required=[]),
    dict(label='Post event', method='POST', path='/api/events', token='fuzzToken',
         valid={'title': 'Fuzz Bike Night', 'kind': 'bike-night', 'date': '2027-05-14', 'time': '18:30', 'venue': 'Main St', 'city': 'Raleigh', 'state': 'NC', 'link': ''},
         fields={'title': 'name', 'kind': ['bike-night', 'group-ride', 'anniversary', 'other'], 'date': 'date', 'time': 'time', 'venue': 'name', 'city': 'name', 'state': ['NC', 'SC', 'CA'], 'link': 'url'},
         required=['title', 'kind', 'date', 'time', 'venue', 'city', 'state']),
    dict(label='Add /tasks task', method='POST', path='/tasks', token='fuzzToken',
         valid={'title': 'Fuzz task', 'description': 'ok', 'done': False, 'priority': 'high'},
         fields={'title': 'name', 'description': 'name', 'done': 'bool', 'priority': ['low', 'medium', 'high']}, required=['title']),
    dict(label='Edit /tasks task', method='PUT', path='/tasks/{{fuzzCourseTaskId}}', token='fuzzToken', id_param='fuzzCourseTaskId',
         valid={'done': True}, fields={'title': 'name', 'description': 'name', 'done': 'bool', 'priority': ['low', 'medium', 'high']}, required=[]),
    dict(label='Add item', method='POST', path='/api/items', token='fuzzToken',
         valid={'name': 'Lamp'}, fields={'name': 'name'}, required=['name']),
    dict(label='Change greeting', method='PUT', path='/api/hello', token='fuzzToken',
         valid={'message': 'hello'}, fields={'message': 'name'}, required=['message']),
]

BAD_IDS = ["' OR 1=1 --", '{"$gt":""}', '../../etc/passwd', 'not-an-id', '<script>', '0' * 500]

# ---- Postman items -------------------------------------------------------------

def short(v):
    s = json.dumps(v, ensure_ascii=True)
    if len(s) > 40:
        s = s[:28] + f'... ({len(s)} chars)'
    return s

def request(name, method, path, token, raw, content_type='application/json', expect='4xx', field=None):
    headers = []
    if content_type:
        headers.append({'key': 'Content-Type', 'value': content_type})
    if token:
        headers.append({'key': 'Authorization', 'value': 'Bearer {{' + token + '}}'})
    req = {'method': method, 'header': headers, 'url': '{{baseUrl}}' + path}
    if raw is not None:
        req['body'] = {'mode': 'raw', 'raw': raw}
    pre = [f"pm.variables.set('expect', {json.dumps(expect)});", f"pm.variables.set('field', {json.dumps(field or '')});"]
    return {'name': name, 'request': req, 'event': [{'listen': 'prerequest', 'script': {'type': 'text/javascript', 'exec': pre}}]}

def body(d):
    return json.dumps(d, ensure_ascii=False)

def route_items(r):
    out = []
    m, path, tok, valid = r['method'], r['path'], r['token'], r['valid']
    tag = f"{r['label']} ({m} {path.replace('{{baseUrl}}', '')})"
    # whole-body garbage
    out.append(request(f'{tag}: empty body {{}}', m, path, tok, '{}'))
    out.append(request(f'{tag}: body is an array', m, path, tok, '[]'))
    out.append(request(f'{tag}: body is a string', m, path, tok, '"garbage"'))
    out.append(request(f'{tag}: malformed JSON', m, path, tok, '{"' + next(iter(valid)) + '": '))
    out.append(request(f'{tag}: JSON sent as text/plain', m, path, tok, body(valid) if r.get('login') or r.get('creates_user') else '{"x":1}', content_type='text/plain'))
    out.append(request(f'{tag}: 150 KB body', m, path, tok, body({**valid, 'padding': '__PAD_150000__'}), expect='413'))
    if not r.get('login'):
        extra = '4xx-or-ignored' if r.get('creates_user') else '4xx'   # signup keeps only the fields it checked
        out.append(request(f'{tag}: extra field owner', m, path, tok, body({**valid, 'owner': '000000000000000000000001'}), expect=extra))
        out.append(request(f'{tag}: extra field __proto__', m, path, tok, body({**valid, '__proto__': {'role': 'admin', 'isAdmin': True}}), expect=extra))
        out.append(request(f'{tag}: extra field role=admin', m, path, tok, body({**valid, 'role': 'admin'}), expect=extra))
    # missing required fields
    for f in r['required']:
        out.append(request(f'{tag}: missing {f}', m, path, tok, body({k: v for k, v in valid.items() if k != f})))
    # field by field
    for f, kind in r['fields'].items():
        values = enum(kind) if isinstance(kind, list) else BY_TYPE[kind]
        for v in values:
            out.append(request(f'{tag}: {f} = {short(v)}', m, path, tok, body({**valid, f: v}), field=f))
        if kind == 'name':
            for v in INJECTION_TEXT:
                out.append(request(f'{tag}: {f} = {short(v)} (injection-shaped text)', m, path, tok, body({**valid, f: v}),
                                   expect='4xx-or-literal', field=f))
    # garbage in the URL id
    if r.get('id_param'):
        for bad in BAD_IDS:
            from urllib.parse import quote
            out.append(request(f'{tag}: id in the URL = {short(bad)}', m, path.replace('{{' + r['id_param'] + '}}', quote(bad, safe='')), tok, body(valid)))
    return out

# Expands the big-value placeholders just before each request is sent.
FOLDER_PRE = r"""
const body = pm.request.body;
if (body && body.raw && body.raw.includes('__')) {
  body.update(body.raw
    .replace(/"__HUGE_20000__"/g, JSON.stringify('A'.repeat(20000)))
    .replace(/"__EMAIL_300__"/g, JSON.stringify('a'.repeat(300) + '@example.com'))
    .replace(/"__LIST_10000__"/g, JSON.stringify(Array(10000).fill('x')))
    .replace(/"__PAD_150000__"/g, JSON.stringify('P'.repeat(150000))));
}
""".strip().split('\n')

# Checks run on every request in the folder (folder-level test script).
FOLDER_TESTS = r"""
const expect = pm.variables.get('expect');
const code = pm.response.code;
let json = null; try { json = pm.response.json(); } catch (e) {}
const text = pm.response.text();

// On Render, Cloudflare stops some injection-shaped requests (SQL, ../ paths)
// before they reach the app, with its own HTML 400/403 page. That is a refusal too.
const edgeBlocked = (code === 400 || code === 403) && json === null && /cloudflare|<title>Blocked<\/title>/i.test(text + JSON.stringify(pm.response.headers.toObject()));
const notSetUp = code === 503 && json && /isn't set up on this server/.test(json.message || '');
pm.test('never a server error (5xx)', () => pm.expect(code < 500 || notSetUp, `got ${code}: ${text.slice(0, 120)}`).to.be.true);
if (edgeBlocked) {
  pm.test('blocked by Cloudflare before reaching the app (a refusal, no data)', () => pm.expect(text).to.not.include('"_id"'));
  return;
}
pm.test('reply is JSON', () => pm.expect(json).to.not.equal(null));
pm.test('no stack trace or database error text', () => {
  for (const leak of ['    at ', 'MongoServerError', 'MongoError', 'CastError', 'ValidationError', 'E11000', 'Cast to ', 'node_modules', 'SyntaxError: ']) pm.expect(text).to.not.include(leak);
});
pm.test('answers quickly ($where sleep never runs)', () => pm.expect(pm.response.responseTime).to.be.below(4000));

// The login rate limit (5 a minute on the live server) may answer first: still a refusal.
const refused = (c) => (c >= 400 && c < 500);
if (notSetUp) {
  pm.test('email not set up here: refused before reading the body', () => pm.expect(Object.keys(json)).to.eql(['message']));
} else if (expect === '4xx') {
  pm.test('refused with 4xx', () => pm.expect(refused(code), `got ${code}: ${text.slice(0, 120)}`).to.be.true);
  pm.test('only { message }, a plain sentence', () => { pm.expect(Object.keys(json)).to.eql(['message']); pm.expect(json.message).to.be.a('string').and.not.empty; });
  pm.test('no token handed out', () => pm.expect(text).to.not.include('"token"'));
} else if (expect === '4xx-or-ignored') {
  if (refused(code)) pm.test('refused with only { message }', () => pm.expect(Object.keys(json)).to.eql(['message']));
  else pm.test('accepted, but the extra fields were ignored: an ordinary user', () => { pm.expect(code).to.eql(201); pm.expect(json.user.role).to.eql('user'); pm.expect(json.user).to.not.have.property('owner'); pm.expect(json.user).to.not.have.property('isAdmin'); });
} else if (expect === '413') {
  pm.test('413 or another 4xx', () => pm.expect(refused(code), `got ${code}`).to.be.true);
} else if (expect === '4xx-or-literal') {
  if (refused(code)) {
    pm.test('refused with only { message }', () => pm.expect(Object.keys(json)).to.eql(['message']));
  } else {
    pm.test('accepted (2xx)', () => pm.expect(code).to.be.within(200, 299));
    const field = pm.variables.get('field');
    const sent = JSON.parse(pm.request.body.raw)[field];
    const back = json && (json.user ? json.user[field] : json[field]);
    pm.test(`stored as plain text, exactly as sent: ${field}`, () => pm.expect(back).to.eql(typeof sent === 'string' ? sent.trim() : sent));
  }
}

// A signup that got through made a real account: delete it straight away.
if (expect !== 'setup' && code === 201 && json && json.token && pm.request.url.toString().includes('/api/auth/signup')) {
  pm.sendRequest({ url: pm.variables.replaceIn('{{baseUrl}}/users/me'), method: 'DELETE',
    header: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + json.token },
    body: { mode: 'raw', raw: JSON.stringify({ password: pm.variables.replaceIn('{{password}}') }) } }, () => {});
}
// Anything else that got created is deleted with the fuzz account at the end.
""".strip().split('\n')

def plain(name, method, path, token, raw=None, tests=()):
    headers = [{'key': 'Content-Type', 'value': 'application/json'}]
    if token:
        headers.append({'key': 'Authorization', 'value': 'Bearer {{' + token + '}}'})
    req = {'method': method, 'header': headers, 'url': '{{baseUrl}}' + path}
    if raw is not None:
        req['body'] = {'mode': 'raw', 'raw': raw}
    return {'name': name, 'request': req, 'event': [
        {'listen': 'prerequest', 'script': {'type': 'text/javascript', 'exec': ["pm.variables.set('expect', 'setup');"]}},
        {'listen': 'test', 'script': {'type': 'text/javascript', 'exec': list(tests)}}]}

def save(var, expr='pm.response.json()._id'):
    return [f"pm.test('saved {var}', () => pm.expect(pm.response.code).to.be.within(200, 201));", f"pm.collectionVariables.set('{var}', {expr});"]

EMAIL = 'pm-fuzz-{{run}}@example.com'
setup = [
    plain('Setup: sign up the fuzz rider', 'POST', '/api/auth/signup', None, body({'displayName': 'Fuzz', 'email': EMAIL, 'password': '{{password}}'}),
          save('fuzzToken', 'pm.response.json().token')),
    plain('Setup: remember the greeting', 'GET', '/api/hello', None, None, save('fuzzGreeting', 'pm.response.json().message')),
    plain('Setup: a bike', 'POST', '/api/bikes', 'fuzzToken', body(ROUTES[6]['valid']), save('fuzzBikeId')),
    plain('Setup: a maintenance task', 'POST', '/api/bikes/{{fuzzBikeId}}/tasks', 'fuzzToken', body(ROUTES[9]['valid']), save('fuzzTaskId')),
    plain('Setup: a document', 'POST', '/api/documents', 'fuzzToken', body(ROUTES[11]['valid']), save('fuzzDocId')),
    plain('Setup: a /tasks task', 'POST', '/tasks', 'fuzzToken', body(ROUTES[14]['valid']), save('fuzzCourseTaskId')),
]
after = [
    plain('After: the rider is still an ordinary user (no role=admin, no __proto__)', 'GET', '/users/me', 'fuzzToken', None, [
        "pm.test('status 200', () => pm.response.to.have.status(200));",
        "pm.test('role is user', () => pm.expect(pm.response.json().role).to.eql('user'));",
        "pm.test('no isAdmin', () => pm.expect(pm.response.json()).to.not.have.property('isAdmin'));"]),
    plain('After: the bike was not changed by any garbage', 'GET', '/api/bikes/{{fuzzBikeId}}', 'fuzzToken', None, [
        "const b = pm.response.json();",
        "pm.test('status 200, owned by the fuzz rider', () => pm.response.to.have.status(200));",
        "pm.test('type, year and vin unchanged by garbage', () => pm.expect([b.type, b.year, b.vin]).to.eql(['trike', 2023, '']));",
        "pm.test('odometer is 12000, or 12400 from the valid service logs (never a garbage value)', () => pm.expect([12000, 12400]).to.include(b.odometer));",
        "pm.test('every text field is still a string (no object or list stored)', () => ['make', 'model', 'nickname', 'vin'].forEach((k) => pm.expect(b[k]).to.be.a('string')));"]),
    plain('After: an operator login gets no token', 'POST', '/api/auth/login', None, body({'email': {'$gt': ''}, 'password': {'$gt': ''}}), [
        "pm.test('4xx', () => pm.expect(pm.response.code).to.be.within(400, 499));",
        "pm.test('no token', () => pm.expect(pm.response.text()).to.not.include('token'));"]),
    plain('After: put the greeting back', 'PUT', '/api/hello', 'fuzzToken', '{"message": "{{fuzzGreeting}}"}',
          ["pm.test('restored', () => pm.expect(pm.response.json().message).to.eql(pm.collectionVariables.get('fuzzGreeting')));"]),
    plain('Cleanup: delete the fuzz rider and everything it made', 'DELETE', '/users/me', 'fuzzToken', '{"password": "{{password}}"}',
          ["pm.test('status 200', () => pm.response.to.have.status(200));"]),
]

items = setup + [i for r in ROUTES for i in route_items(r)] + after
folder = {
    'name': FOLDER,
    'description': 'Garbage at every POST and PUT route: required fields missing, wrong types, oversized values, MongoDB operators and injection-shaped strings, malformed and oversized bodies, extra fields (owner, role, __proto__) and bad ids in the URL. Every reply must be a 4xx with only { message } (no 5xx, no stack trace or database error text, no token, no slow $where); injection-shaped text may be accepted only if it is stored exactly as sent. Ends by checking the rider is not an admin and its bike is unchanged, restores the greeting and deletes everything it made. Built by postman/build-garbage-folder.py.',
    'event': [{'listen': 'prerequest', 'script': {'type': 'text/javascript', 'exec': FOLDER_PRE}},
              {'listen': 'test', 'script': {'type': 'text/javascript', 'exec': FOLDER_TESTS}}],
    'item': items,
}

collection = json.loads(COLLECTION.read_text())
collection['item'] = [f for f in collection['item'] if f['name'] != FOLDER] + [folder]
COLLECTION.write_text(json.dumps(collection, indent=2, ensure_ascii=False) + '\n')
print(f'{FOLDER}: {len(items)} requests')
