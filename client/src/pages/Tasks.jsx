import { useEffect, useState } from 'react';
import { api, isSessionExpired } from '../api.js';
import AppNav from '../components/AppNav.jsx';
import Weather from '../components/Weather.jsx';

// ProtectedRoute (App.jsx) keeps logged-out visitors away.
export default function Tasks() {
  // One of: { status: 'loading' } | { status: 'error', message } | { status: 'success', tasks }
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0); // bump to retry

  useEffect(() => {
    const controller = new AbortController();

    // api() adds the token; a 401 logs the rider out and ProtectedRoute
    // sends them to /login.
    api('/tasks', { signal: controller.signal })
      .then((tasks) => setState({ status: 'success', tasks }))
      .catch((err) => {
        if (err.name === 'AbortError') return; // left the page before it finished
        if (isSessionExpired(err)) return; // already going to /login
        setState({ status: 'error', message: err.message });
      });

    return () => controller.abort();
  }, [attempt]);

  function retry() {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }

  return (
    <main className="card">
      <header className="row">
        <h1>My tasks</h1>
        <AppNav />
      </header>

      {/* 1. Loading */}
      {state.status === 'loading' && <p aria-busy="true">Loading tasks…</p>}

      {/* 2. Error */}
      {state.status === 'error' && (
        <div role="alert">
          <p className="error">Couldn&apos;t load your tasks. {state.message}</p>
          <button type="button" onClick={retry}>
            Try again
          </button>
        </div>
      )}

      {/* 3. Data */}
      {state.status === 'success' &&
        (state.tasks.length === 0 ? (
          <p>No tasks yet.</p>
        ) : (
          <ul className="tasks">
            {state.tasks.map((task) => (
              <li key={task._id} className={task.done ? 'done' : undefined}>
                <span>{task.title}</span>
                <span className="muted">{task.priority}</span>
              </li>
            ))}
          </ul>
        ))}

      <Weather />
    </main>
  );
}
