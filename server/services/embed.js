// Turns text into 384 numbers with all-MiniLM-L6-v2: the same model, settings
// and full precision (fp32) that embedded the document chunks, so a question
// and a chunk can be compared. Runs inside this server; no API key.
//
// The model (about 90 MB) downloads on the first question after a start, and
// adds roughly 200 MB of memory. The library is imported only then, so the
// rest of the API starts as fast as before.
let model;

async function load() {
  const { env, pipeline } = await import('@huggingface/transformers');
  // For tests or an offline copy: a folder that already holds the model.
  if (process.env.EMBED_MODEL_DIR) {
    env.localModelPath = process.env.EMBED_MODEL_DIR;
    env.allowRemoteModels = false;
  }
  return pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', { dtype: 'fp32' });
}

export async function embed(text) {
  if (!model) {
    model = load();
    model.catch(() => { model = undefined; }); // try again next time if the download failed
  }
  const output = await (await model)(text, { pooling: 'mean', normalize: true });
  return Array.from(output.data);
}
