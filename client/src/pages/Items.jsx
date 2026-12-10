import { useEffect, useRef, useState } from 'react';
import { api, isSessionExpired } from '../api.js';
import AppNav from '../components/AppNav.jsx';
import ImageUpload from '../components/ImageUpload.jsx';

// ProtectedRoute (App.jsx) keeps logged-out visitors away.
export default function Items() {
  // One of: loading | error (message) | success (items)
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api('/api/items', { signal: controller.signal })
      .then((items) => setState({ status: 'success', items }))
      .catch((err) => {
        if (err.name === 'AbortError' || isSessionExpired(err)) return;
        setState({ status: 'error', message: err.message });
      });
    return () => controller.abort();
  }, [attempt]);

  // Put the server's updated item in place of the old one.
  function replaceItem(updated) {
    setState((s) => ({ ...s, items: s.items.map((item) => (item._id === updated._id ? updated : item)) }));
  }

  function addItem(created) {
    setState((s) => ({ ...s, items: [created, ...s.items] }));
  }

  return (
    <main className="card wide">
      <header className="row">
        <h1>My items</h1>
        <AppNav />
      </header>

      <NewItemForm onCreated={addItem} />

      {state.status === 'loading' && <p aria-busy="true">Loading items…</p>}

      {state.status === 'error' && (
        <div role="alert">
          <p className="error">Couldn&apos;t load your items. {state.message}</p>
          <button type="button" onClick={() => { setState({ status: 'loading' }); setAttempt((n) => n + 1); }}>
            Try again
          </button>
        </div>
      )}

      {state.status === 'success' &&
        (state.items.length === 0 ? (
          <p className="muted">No items yet. Add one above.</p>
        ) : (
          <ul className="items">
            {state.items.map((item) => (
              <li key={item._id} className="item">
                {item.imageUrl ? (
                  <img className="thumb" src={item.imageUrl} alt={item.name} />
                ) : (
                  <div className="thumb empty" aria-hidden="true">No image</div>
                )}
                <div className="item-body">
                  <h2>{item.name}</h2>
                  <ImageUpload itemId={item._id} onUploaded={replaceItem} />
                </div>
              </li>
            ))}
          </ul>
        ))}
    </main>
  );
}

// POST /api/items with { name }.
function NewItemForm({ onCreated }) {
  const [name, setName] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (name.trim() === '') {
      setError('Give the item a name.');
      return;
    }
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      onCreated(await api('/api/items', { method: 'POST', body: { name: name.trim() } }));
      setName('');
    } catch (err) {
      if (isSessionExpired(err)) return;
      setError(err.message);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <form className="weather-form new-item" onSubmit={handleSubmit}>
      <label htmlFor="new-item-name" className="visually-hidden">New item name</label>
      <input id="new-item-name" placeholder="New item, e.g. Lamp" maxLength={200} value={name}
             onChange={(e) => setName(e.target.value)} />
      <button type="submit" disabled={saving}>{saving ? 'Adding…' : 'Add item'}</button>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
