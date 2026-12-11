import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, isSessionExpired } from '../api.js';
import { bikeTitle } from '../bikes.js';
import AppNav from '../components/AppNav.jsx';
import Field from '../components/Field.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import {
  DOCUMENT_KINDS, blankDocument, describeDocumentDue, documentFormValues, kindLabel,
  toDocumentBody, validateDocument,
} from '../schedule.js';

// /documents: registration, insurance, inspection and other papers that
// expire, soonest first, each with how long it has left. /documents/:id
// opens that one for editing (the monthly summary links there).
export default function Documents() {
  const { id: openId } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api('/api/documents', { signal: controller.signal }),
      api('/api/bikes', { signal: controller.signal }),
    ])
      .then(([documents, bikes]) => setState({ status: 'success', documents, bikes }))
      .catch((err) => {
        if (err.name === 'AbortError' || isSessionExpired(err)) return;
        setState({ status: 'error', message: err.message });
      });
    return () => controller.abort();
  }, [attempt]);

  function reload() {
    setAttempt((n) => n + 1);
  }

  function retry() {
    setState({ status: 'loading' });
    reload();
  }

  function closeEditor() {
    navigate('/documents');
  }

  function done(message, removedId) {
    // Take a deleted one off the list straight away; the reload confirms it.
    if (removedId) setState((st) => ({ ...st, documents: st.documents.filter((d) => d._id !== removedId) }));
    setAdding(false);
    setNotice(message);
    if (openId) closeEditor();
    reload();
  }

  const docs = state.documents ?? [];
  const bikes = state.bikes ?? [];
  const bikeName = (id) => {
    const bike = bikes.find((b) => b._id === id);
    return bike ? bikeTitle(bike) : null;
  };
  const missing = state.status === 'success' && openId && !docs.some((d) => d._id === openId);

  return (
    <main className="card wide">
      <header className="row">
        <h1>Documents</h1>
        <AppNav />
      </header>
      <p className="muted">Registration, insurance, inspections and licenses. We&apos;ll warn you 30 days before one expires.</p>

      {notice && <p className="success" role="status">{notice}</p>}

      {state.status === 'loading' && <p aria-busy="true">Loading documents…</p>}

      {state.status === 'error' && (
        <div role="alert">
          <p className="error">Couldn&apos;t load your documents. {state.message}</p>
          <button type="button" onClick={retry}>Try again</button>
        </div>
      )}

      {missing && (
        <p className="error" role="alert">
          We couldn&apos;t find that document. It may have been deleted. <Link to="/documents">See all documents</Link>
        </p>
      )}

      {state.status === 'success' && !adding && docs.length > 0 && (
        <p><button type="button" onClick={() => { setAdding(true); setNotice(null); }}>Add a document</button></p>
      )}

      {adding && (
        <DocumentForm bikes={bikes} onCancel={() => setAdding(false)}
                      onSaved={(doc) => done(`Added ${doc.title}.`)} />
      )}

      {state.status === 'success' && docs.length === 0 && !adding && (
        <div className="empty-state">
          <h2>No documents yet</h2>
          <p className="muted">Add your registration or insurance to be reminded before it runs out.</p>
          <button type="button" onClick={() => setAdding(true)}>Add your first document</button>
        </div>
      )}

      {docs.length > 0 && (
        <ul className="doc-list">
          {docs.map((doc) =>
            doc._id === openId ? (
              <li key={doc._id} className="doc-card editing">
                <DocumentForm bikes={bikes} doc={doc} onCancel={closeEditor}
                              onSaved={(d) => done(`Saved ${d.title}.`)} />
              </li>
            ) : (
              <DocumentCard key={doc._id} doc={doc} bikeName={bikeName(doc.bike)}
                            onEdit={() => { setNotice(null); setAdding(false); navigate(`/documents/${doc._id}`); }}
                            onDeleted={() => done(`Deleted ${doc.title}.`, doc._id)} />
            ),
          )}
        </ul>
      )}
    </main>
  );
}

function DocumentCard({ doc, bikeName, onEdit, onDeleted }) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState(null);

  async function remove() {
    if (!window.confirm(`Delete ${doc.title}?`)) return;
    setDeleting(true);
    setError(null);
    try {
      await api(`/api/documents/${doc._id}`, { method: 'DELETE' });
      onDeleted();
    } catch (err) {
      if (isSessionExpired(err)) return;
      if (err.status === 404) return onDeleted();
      setError(err.message);
      setDeleting(false);
    }
  }

  return (
    <li className={`doc-card status-${doc.due.status}`}>
      <div className="service-head">
        <h2>{doc.title}</h2>
        <StatusBadge status={doc.due.status} kind="document" />
      </div>
      <p className="due-line">{describeDocumentDue(doc.due)}</p>
      <p className="muted">{kindLabel(doc.kind)}{bikeName ? ` · ${bikeName}` : ''}</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="card-actions">
        <button type="button" className="quiet small" onClick={onEdit} aria-label={`Edit ${doc.title}`}>Edit</button>
        <button type="button" className="quiet danger small" onClick={remove} disabled={deleting} aria-label={`Delete ${doc.title}`}>
          {deleting ? 'Deleting…' : 'Delete'}
        </button>
      </div>
    </li>
  );
}

function DocumentForm({ bikes, doc, onSaved, onCancel }) {
  const [values, setValues] = useState(() => (doc ? documentFormValues(doc) : blankDocument()));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);

  function update(event) {
    const { name, value } = event.target;
    setValues((v) => {
      const next = { ...v, [name]: value };
      // Choosing a kind fills in the name, unless the rider already typed one.
      if (name === 'kind' && (v.title === '' || v.title === kindLabel(v.kind))) next.title = kindLabel(value);
      return next;
    });
    setErrors((e) => ({ ...e, [name]: undefined, ...(name === 'kind' ? { title: undefined } : {}) }));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (inFlight.current) return;
    const problems = validateDocument(values);
    setErrors(problems);
    setError(null);
    if (Object.keys(problems).length > 0) return;

    inFlight.current = true;
    setSaving(true);
    try {
      const path = doc ? `/api/documents/${doc._id}` : '/api/documents';
      onSaved(await api(path, { method: doc ? 'PUT' : 'POST', body: toDocumentBody(values) }));
    } catch (err) {
      if (!isSessionExpired(err)) setError(err.message);
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <form className="doc-form" onSubmit={handleSubmit} noValidate aria-label={doc ? `Edit ${doc.title}` : 'Add a document'}>
      <div className="form-row">
        <Field label="Kind" error={errors.kind}>
          <select name="kind" value={values.kind} onChange={update}>
            <option value="" disabled>Choose…</option>
            {DOCUMENT_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
          </select>
        </Field>
        <Field label="Name" error={errors.title}>
          <input name="title" placeholder="Insurance" maxLength={100} value={values.title} onChange={update} />
        </Field>
      </div>
      <div className="form-row">
        <Field label="Expires on" error={errors.expiresOn} hint="The last day it's valid">
          <input type="date" name="expiresOn" value={values.expiresOn} onChange={update} />
        </Field>
        <Field label="For which bike" hint="Optional">
          <select name="bike" value={values.bike} onChange={update}>
            <option value="">Not for a bike (e.g. a license)</option>
            {bikes.map((b) => <option key={b._id} value={b._id}>{bikeTitle(b)}</option>)}
          </select>
        </Field>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="row gap actions">
        <button type="button" className="quiet" onClick={onCancel}>Cancel</button>
        <button type="submit" disabled={saving} aria-busy={saving}>
          {saving ? 'Saving…' : doc ? 'Save document' : 'Add document'}
        </button>
      </div>
    </form>
  );
}
