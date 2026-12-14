import { jest } from '@jest/globals';
import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { errorHandler } from '../../middleware/errorHandler.js';
import app from '../../app.js';

// Every error reply is { message } for people: no stack traces, model names,
// raw values, file paths or connection strings.
const Thing = mongoose.model('ErrorHandlerThing', new mongoose.Schema({
  year: Number,
  kind: { type: String, enum: ['a', 'b'] },
  size: { type: Number, min: 1 },
  make: { type: String, required: [true, 'Make is required'] },
}));

const t = express();
t.get('/cast', () => { throw new Thing({ year: { $gt: 1 }, make: 'x' }).validateSync(); });
t.get('/enum', () => { throw new Thing({ kind: 'rocket', make: 'x' }).validateSync(); });
t.get('/min', () => { throw new Thing({ size: 0, make: 'x' }).validateSync(); });
t.get('/ours', () => { throw new Thing({}).validateSync(); });
t.get('/unexpected', () => { throw new Error('ENOENT /Users/someone/server/secret.js mongodb+srv://user:pw@cluster0'); });
t.get('/type-error', () => { const x = undefined; return x.boom; });
t.use(errorHandler);

const LEAKS = /Cast to|for model|ErrorHandlerThing|\$gt|Path `|    at |node_modules|\/Users\/|mongodb\+srv|ENOENT|TypeError/;

let quiet;
beforeAll(() => { quiet = jest.spyOn(console, 'error').mockImplementation(() => {}); });
afterAll(() => quiet.mockRestore());

test.each([
  ['/cast', 400, 'The year value is not valid'],
  ['/enum', 400, 'The kind value is not valid'],
  ['/min', 400, 'The size value is not valid'],
  ['/ours', 400, 'Make is required'],
  ['/unexpected', 500, 'Internal server error'],
  ['/type-error', 500, 'Internal server error'],
])('%s -> %i %s', async (path, status, message) => {
  const res = await request(t).get(path);
  expect(res.status).toBe(status);
  expect(res.body).toEqual({ message });
  expect(res.text).not.toMatch(LEAKS);
});

test('no X-Powered-By header', async () => {
  const res = await request(app).get('/api/nope');
  expect(res.status).toBe(404);
  expect(res.headers['x-powered-by']).toBeUndefined();
});
