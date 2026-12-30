import AskChunk from '../models/AskChunk.js';
import { HttpError } from '../utils/httpError.js';
import { embed as embedText } from './embed.js';

// Answers a rider's question from RideReady's own documents, and only those.
// Ported from the Week 8 engine (recipes-site/rag/answer.py):
//   1. find the 5 chunks closest in meaning to the question
//   2. put them in a context block, each labelled "document · section"
//   3. ask Claude to answer from that block only, and to name its source
//   4. check the source it named is one of those 5; if not, "I don't know"

export const TOP_K = 5;
export const REFUSAL = "I don't know";
export const CLAUDE_URL = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-sonnet-5-6';
const TIMEOUT_MS = 45_000;

export const UNAVAILABLE_MESSAGE = 'Ask is unavailable right now. Please try again later.';
export const TIMEOUT_MESSAGE = 'Ask took too long to answer. Please try again.';

export const SYSTEM_PROMPT = `You answer riders' questions about RideReady, a maintenance app for motorcycles, trikes, Can-Am Spyders and Rykers, and Polaris Slingshots, using ONLY the numbered passages in the context block.

Rules:
- Use no outside knowledge. If a fact is not stated in a passage, you do not know it.
- If the passages do not contain the answer, reply with exactly: ${REFUSAL}
  Nothing before it, nothing after it, no source line.
- A figure for one make, model or trim is not an answer about a different one.
- Otherwise, answer in 1-2 sentences, leading with the specific figure or rule. No preamble. Plain text, no Markdown.
- Then, on its own last line, name the document and section of the passage that holds the answer, copied exactly from that passage's label:
  Source: <document> · <section>
  If the answer needs two passages: Source: <document> · <section> + <document> · <section>`;

// ---- 1. Find the closest chunks -------------------------------------------------
// There are under 100 chunks, so every one is compared: exact, and no vector
// index to set up. They change only when scripts/load-ask-chunks.js runs, so
// they are kept in memory for 10 minutes instead of re-read for each question.
const CACHE_MS = 10 * 60 * 1000;
let cached = null; // { chunks, savedAt }

// For tests: start each one with nothing remembered.
export function clearAskCache() {
  cached = null;
}

async function allChunks() {
  if (cached && Date.now() - cached.savedAt <= CACHE_MS) return cached.chunks;
  const chunks = await AskChunk.find().select('source section text embedding -_id').lean();
  if (chunks.length === 0) {
    console.error('Ask: no chunks in the database. Run scripts/load-ask-chunks.js');
    throw new HttpError(503, UNAVAILABLE_MESSAGE); // not remembered, so a load is picked up at once
  }
  cached = { chunks, savedAt: Date.now() };
  return chunks;
}

// The vectors all have length 1, so this is cosine similarity: 1 means the
// same meaning, 0 means unrelated.
const similarity = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0);

export async function retrieve(question, embed = embedText) {
  const chunks = await allChunks();
  const vector = await embed(question);
  return chunks
    .map(({ source, section, text, embedding }) => ({ source, section, text, score: similarity(vector, embedding) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, TOP_K);
}

// ---- 2. The context block --------------------------------------------------------
const label = ({ source, section }) => `${source} · ${section}`;

export function contextBlock(passages) {
  return passages.map((p, i) => `[${i + 1}] ${label(p)}\n${p.text}`).join('\n\n');
}

// ---- 3. Ask Claude ---------------------------------------------------------------
async function askClaude(question, context) {
  const key = process.env.ANTHROPIC_API_KEY?.trim();
  if (!key) {
    console.error('Ask: ANTHROPIC_API_KEY is not set');
    throw new HttpError(503, UNAVAILABLE_MESSAGE);
  }

  let reply;
  try {
    const upstream = await fetch(CLAUDE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      // This model thinks before it answers, and that counts toward
      // max_tokens, so the limit is far above the answer's length.
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 4096,
        output_config: { effort: 'low' },
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: `<context>\n${context}\n</context>\n\nQuestion: ${question}` }],
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!upstream.ok) {
      // The status only: the body can repeat parts of the request.
      console.error(`Ask: Claude responded ${upstream.status}`);
      throw new HttpError(502, UNAVAILABLE_MESSAGE);
    }
    reply = await upstream.json();
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (error.name === 'TimeoutError') {
      console.error(`Ask: Claude did not answer within ${TIMEOUT_MS / 1000} seconds`);
      throw new HttpError(504, TIMEOUT_MESSAGE);
    }
    console.error('Ask: the request to Claude failed:', error.message);
    throw new HttpError(502, UNAVAILABLE_MESSAGE);
  }

  const blocks = Array.isArray(reply?.content) ? reply.content : [];
  const text = blocks.filter((b) => b?.type === 'text').map((b) => b.text).join('').trim();
  if (reply?.stop_reason !== 'end_turn' || !text) {
    console.error(`Ask: Claude did not finish an answer (stop reason: ${reply?.stop_reason})`);
    throw new HttpError(502, UNAVAILABLE_MESSAGE);
  }
  return text;
}

// ---- 4. Check the reply ------------------------------------------------------------
// Separates the answer from its "Source:" line. Anything that isn't an answer
// with a source we really gave it becomes the refusal, so a rider never sees
// an answer without a true receipt.
export function readReply(text, passages) {
  const refused = { answer: REFUSAL, source: '' };
  const lines = text.split('\n').map((line) => line.trim());
  const at = lines.findLastIndex((line) => line.startsWith('Source:'));
  const answer = (at === -1 ? lines : lines.slice(0, at)).join('\n').trim();

  // The refusal, even with a period, quotes or a curly apostrophe added.
  const plain = answer.replace(/\u2019/g, "'").replace(/^[\s."']+|[\s."']+$/g, '').toLowerCase();
  if (plain === REFUSAL.toLowerCase()) return refused;

  const source = at === -1 ? '' : lines[at].slice('Source:'.length).trim();
  const given = new Set(passages.map(label));
  const cited = source.split(' + ').map((s) => s.trim()).filter(Boolean);
  if (!answer || cited.length === 0 || !cited.every((c) => given.has(c))) {
    console.error('Ask: the reply named no source, or one it was not given; answered "I don\'t know"');
    return refused;
  }
  return { answer, source: cited.join(' + ') };
}

// The whole trip: question in, { answer, source } out.
export async function answerQuestion(question, { embed } = {}) {
  const passages = await retrieve(question, embed);
  return readReply(await askClaude(question, contextBlock(passages)), passages);
}
