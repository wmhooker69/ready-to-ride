import { useEffect, useRef, useState } from 'react';
import { api, isSessionExpired } from '../api.js';
import AppNav from '../components/AppNav.jsx';

const MAX_QUESTION = 300; // the server's limit (server/routes/ask.js)
const REFUSAL = "I don't know";
// The free Render server can take about a minute to wake up, and the first
// question after that also loads the search model.
const TIMEOUT_MS = 150_000;

// /ask: type a question, get an answer from RideReady's own guides with the
// document and section it came from. "I don't know" is a normal answer: it
// means the guides don't cover it. If asking fails, the question stays in the
// box so it can be sent again.
export default function Ask() {
  const [question, setQuestion] = useState('');
  const [state, setState] = useState({ status: 'idle' });
  const request = useRef(null);

  useEffect(() => () => request.current?.abort(), []);

  async function handleSubmit(event) {
    event.preventDefault();
    const asked = question.trim();
    if (!asked || state.status === 'loading') return;

    const controller = new AbortController();
    request.current = controller;
    setState({ status: 'loading' });
    try {
      const reply = await api('/api/ask', {
        method: 'POST', body: { question: asked }, signal: controller.signal, timeout: TIMEOUT_MS,
      });
      if (typeof reply?.answer !== 'string') throw new Error("We got an answer we couldn't read. Please try again.");
      setState({ status: 'success', asked, answer: reply.answer, source: reply.source });
    } catch (err) {
      if (err.name === 'AbortError' || isSessionExpired(err)) return;
      setState({ status: 'error', message: err.message });
    }
  }

  const loading = state.status === 'loading';

  return (
    <main className="card wide">
      <header className="row">
        <h1>Ask RideReady</h1>
        <AppNav />
      </header>
      <p className="muted">Answers come only from RideReady&apos;s own guides. Always confirm specs in your owner&apos;s manual.</p>

      <form onSubmit={handleSubmit}>
        <label>
          Your question
          <textarea
            rows={3}
            required
            maxLength={MAX_QUESTION}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            placeholder="Can I put my trike on a motorcycle stand?"
          />
        </label>
        <button type="submit" disabled={loading}>{loading ? 'Asking…' : 'Ask'}</button>
      </form>

      <div className="ask-reply" aria-live="polite" aria-busy={loading}>
        {loading && <p>Looking through the guides… The first question can take a minute or two.</p>}

        {state.status === 'error' && <p role="alert" className="error">{state.message}</p>}

        {state.status === 'success' && (
          <section className="ask-answer">
            <p className="muted">{state.asked}</p>
            <p className="ask-text">{state.answer}</p>
            {state.answer === REFUSAL ? (
              <p className="muted">RideReady&apos;s guides don&apos;t cover that. Try your owner&apos;s manual or a dealer.</p>
            ) : (
              <p className="ask-source"><strong>Source:</strong> {state.source}</p>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
