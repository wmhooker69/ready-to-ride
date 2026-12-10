import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { apiFetch, getToken, clearToken, SessionExpiredError } from '../api.js';
import Weather from '../components/Weather.jsx';

export default function Tasks() {
  const token = getToken();
  // Not logged in: go to the login page instead of fetching.
  if (!token) return <Navigate to="/login" replace />;
  return <TaskList token={token} />;
}

function TaskList({ token }) {
  const navigate = useNavigate();
  // One of: { status: 'loading' } | { status: 'error', message } | { status: 'success', tasks }
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0); // bump to retry

  useEffect(() => {
    const controller = new AbortController();

    // apiFetch adds the token and handles 401 (clears it, goes to /login).
    apiFetch('/tasks', { signal: controller.signal })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.message ?? `Server responded ${res.status}`);
        setState({ status: 'success', tasks: body });
      })
      .catch((err) => {
        if (err.name === 'AbortError') return; // left the page before it finished
        if (err instanceof SessionExpiredError) return; // already redirecting
        setState({ status: 'error', message: err.message });
      });

    return () => controller.abort();
  }, [token, attempt]);

  function retry() {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }

  function logOut() {
    clearToken();
    navigate('/login', { replace: true });
  }

  return (
    <main className="card">
      <header className="row">
        <h1>My tasks</h1>
        <nav className="row gap">
          <Link to="/items">Items</Link>
          <button type="button" className="quiet" onClick={logOut}>
            Log out
          </button>
        </nav>
      </header>

      {/* 1. Loading */}
      {state.status === 'loading' && <p aria-busy="true">Loading tasks…</p>}

      {/* 2. Error */}
      {state.status === 'error' && (
        <div role="alert">
          <p className="error">Couldn&apos;t load tasks ({state.message}).</p>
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
