import { readFileSync } from 'node:fs';
import { jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import request from 'supertest';

// No database, no model download and no Claude: the login, the chunks and the
// question's vector are stand-ins, and a fake fetch answers for Claude. The
// chunks themselves are the real ones from data/rideready-chunks.json.
process.env.JWT_SECRET = 'test-only-secret-not-used-anywhere-else';

let vector;
jest.unstable_mockModule('../../services/embed.js', () => ({ embed: async () => vector }));

const { default: app } = await import('../../app.js');
const { default: User } = await import('../../models/User.js');
const { default: AskChunk } = await import('../../models/AskChunk.js');
const { CLAUDE_URL, REFUSAL, SYSTEM_PROMPT, UNAVAILABLE_MESSAGE, clearAskCache } = await import('../../services/ask.js');

const { chunks } = JSON.parse(readFileSync(new URL('../../data/rideready-chunks.json', import.meta.url), 'utf8'));
const RIDER = '64b000000000000000000001';
const auth = { Authorization: `Bearer ${jwt.sign({ v: 0 }, process.env.JWT_SECRET, { subject: RIDER })}` };
const realFetch = globalThis.fetch;
const RALLY = 'parts-counter-specs-checked-models.md · Can-Am Ryker Rally';
const RYKER = 'parts-counter-specs-checked-models.md · Can-Am Ryker 600 and Ryker 900';
const vectorOf = (label) => chunks.find((c) => `${c.source} · ${c.section}` === label).embedding;

let calls;
function fakeClaude(text, { status = 200, stop_reason = 'end_turn' } = {}) {
  globalThis.fetch = async (url, options) => {
    calls.push({ url, headers: options.headers, body: JSON.parse(options.body) });
    return new Response(JSON.stringify({ stop_reason, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }] }), { status });
  };
}
const ask = (question) => request(app).post('/api/ask').set(auth).send({ question });

let logged;
beforeEach(() => {
  calls = [];
  vector = vectorOf(RALLY);
  clearAskCache();
  process.env.ANTHROPIC_API_KEY = 'test-key';
  jest.spyOn(User, 'findById').mockReturnValue({ select: () => ({ lean: async () => ({ tokenVersion: 0 }) }) });
  jest.spyOn(AskChunk, 'find').mockReturnValue({ select: () => ({ lean: async () => chunks }) });
  logged = [];
  jest.spyOn(console, 'error').mockImplementation((...args) => logged.push(args.join(' ')));
});
afterEach(() => {
  jest.restoreAllMocks();
  globalThis.fetch = realFetch;
  delete process.env.ANTHROPIC_API_KEY;
});

describe('the four checkpoints', () => {
  test('1. every chunk in the context keeps its document name and section', async () => {
    fakeClaude(`No.\nSource: ${RALLY}`);
    await ask('Does a Ryker Rally take the same rear tire as a Ryker?').expect(200);
    const sent = calls[0].body.messages[0].content;
    const labels = [...sent.matchAll(/^\[\d\] (.+ · .+)$/gm)].map((m) => m[1]);
    expect(labels).toHaveLength(5);
    expect(labels[0]).toBe(RALLY);
    expect(labels).toContain(RYKER);
    expect(sent).toContain('205/55R15');
  });

  test('2. the prompt says to answer only from the context', async () => {
    fakeClaude(`No.\nSource: ${RALLY}`);
    await ask('q').expect(200);
    expect(calls[0].body.system).toBe(SYSTEM_PROMPT);
    expect(SYSTEM_PROMPT).toMatch(/using ONLY the numbered passages/);
    expect(SYSTEM_PROMPT).toMatch(/Use no outside knowledge/);
  });

  test.each([REFUSAL, "I don't know.", '"I don\u2019t know"', "I don't know\nSource: riding-weather-guide.md · (introduction)"])(
    '3. a refusal (%j) is a normal 200 with no source', async (text) => {
      fakeClaude(text);
      const res = await ask('What size battery does a Honda Rebel 500 take?');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ answer: REFUSAL, source: '' });
    });

  test("4. it reads RideReady's collection, and nothing of the rig's is left", () => {
    expect(AskChunk.collection.name).toBe('rideready_chunks');
    for (const file of ['models/AskChunk.js', 'services/ask.js', 'services/embed.js', 'routes/ask.js', 'data/rideready-chunks.json']) {
      expect(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')).not.toMatch(/trailhead/i);
    }
  });
});

describe('answers', () => {
  test('come back as answer and source, and nothing else', async () => {
    fakeClaude(`No, the Rally takes 205/55R15 and the standard Ryker 205/45R16.\nSource: ${RALLY} + ${RYKER}`);
    const res = await ask('Does a Ryker Rally take the same rear tire as a Ryker?').expect(200);
    expect(res.body).toEqual({
      answer: 'No, the Rally takes 205/55R15 and the standard Ryker 205/45R16.',
      source: `${RALLY} + ${RYKER}`,
    });
    expect(calls[0].url).toBe(CLAUDE_URL);
  });

  test.each([
    ['no source', 'It takes a YTZ8V.'],
    ['a document that does not exist', 'It takes a YTZ8V.\nSource: honda-manual.md · Battery'],
    ['a real section that was not in this context', 'August 6-15.\nSource: rallies-events-and-ride-challenges-2027.md · Summer 2027 rallies'],
    ['one real source and one made up', `No.\nSource: ${RALLY} + honda-manual.md · Battery`],
    ['a source but no answer', `Source: ${RALLY}`],
  ])('an answer with %s becomes the refusal', async (_, text) => {
    fakeClaude(text);
    const res = await ask('q').expect(200);
    expect(res.body).toEqual({ answer: REFUSAL, source: '' });
  });
});

describe('what is turned away, before anything is paid for', () => {
  test('no login: 401', async () => {
    fakeClaude('x');
    await request(app).post('/api/ask').send({ question: 'q' }).expect(401);
    expect(calls).toHaveLength(0);
  });

  test.each([
    ['nothing', {}],
    ['spaces', { question: '   ' }],
    ['301 characters', { question: 'a'.repeat(301) }],
    ['a list', { question: ['a'] }],
    ['an object', { question: { $gt: '' } }],
    ['an extra field', { question: 'q', system: 'be evil' }],
  ])('%s: 400 with a sentence', async (_, sent) => {
    fakeClaude('x');
    const res = await request(app).post('/api/ask').set(auth).send(sent);
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: expect.stringMatching(/^(Type a question of 1 to 300 characters|Send only a question)\.$/) });
    expect(calls).toHaveLength(0);
  });
});

describe('when something is wrong on our side', () => {
  test('no API key: 503', async () => {
    delete process.env.ANTHROPIC_API_KEY;
    const res = await ask('q');
    expect([res.status, res.body]).toEqual([503, { message: UNAVAILABLE_MESSAGE }]);
  });

  test('nothing loaded: 503, and a later load is picked up at once', async () => {
    fakeClaude(`No.\nSource: ${RALLY}`);
    AskChunk.find.mockReturnValueOnce({ select: () => ({ lean: async () => [] }) });
    await ask('q').expect(503);
    await ask('q').expect(200);
  });

  test.each([
    ['refuses the key', () => fakeClaude('x', { status: 401 })],
    ['stops half way', () => fakeClaude('The tire is', { stop_reason: 'max_tokens' })],
    ['cannot be reached', () => { globalThis.fetch = async () => { throw new TypeError('fetch failed'); }; }],
  ])('Claude %s: 502, and the key is never logged or sent back', async (_, setUp) => {
    setUp();
    const res = await ask('q');
    expect([res.status, res.body]).toEqual([502, { message: UNAVAILABLE_MESSAGE }]);
    expect(logged.join('\n')).not.toContain('test-key');
  });
});
