import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, isSessionExpired } from '../api.js';

// The bell in the top bar: how many unread notifications there are (the
// monthly summary, seasonal checklists, starter reminders), and a panel listing them.
// GET /api/notifications; POST .../:id/read and .../read-all.
const when = (iso) =>
  new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export default function NotificationBell() {
  const [state, setState] = useState({ status: 'loading', unread: 0, notifications: [] });
  const [open, setOpen] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [actionError, setActionError] = useState(null); // marking read failed
  const wrapper = useRef(null);

  // Loads on every page (the bar is on every page), and again when opened.
  useEffect(() => {
    const controller = new AbortController();
    api('/api/notifications', { signal: controller.signal })
      .then((data) => setState({ status: 'success', unread: data?.unread ?? 0, notifications: data?.notifications ?? [] }))
      .catch((err) => {
        if (err.name === 'AbortError' || isSessionExpired(err)) return;
        setState((s) => ({ ...s, status: 'error', message: err.message }));
      });
    return () => controller.abort();
  }, [attempt]);

  // Close on Escape or a click outside the panel.
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && setOpen(false);
    const onClick = (e) => wrapper.current && !wrapper.current.contains(e.target) && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  function toggle() {
    if (!open) setAttempt((n) => n + 1); // fresh list each time it opens
    setOpen((o) => !o);
  }

  function markedRead(id) {
    setState((s) => ({
      ...s,
      unread: Math.max(0, s.unread - (s.notifications.find((n) => n._id === id && !n.readAt) ? 1 : 0)),
      notifications: s.notifications.map((n) => (n._id === id && !n.readAt ? { ...n, readAt: new Date().toISOString() } : n)),
    }));
  }

  // Shown as read at once; if the server refuses, it goes back to unread
  // and the panel says why (instead of quietly coming back after a reload).
  function read(note) {
    if (note.readAt) return;
    setActionError(null);
    markedRead(note._id);
    api(`/api/notifications/${note._id}/read`, { method: 'POST' }).catch((err) => {
      if (isSessionExpired(err)) return;
      setState((s) => ({
        ...s,
        unread: s.unread + 1,
        notifications: s.notifications.map((n) => (n._id === note._id ? { ...n, readAt: null } : n)),
      }));
      setActionError(`Couldn't mark "${note.title}" as read. ${err.message}`);
    });
  }

  async function readAll() {
    const before = state;
    setActionError(null);
    setState((s) => ({ ...s, unread: 0, notifications: s.notifications.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })) }));
    try {
      await api('/api/notifications/read-all', { method: 'POST' });
    } catch (err) {
      if (isSessionExpired(err)) return;
      setState(before); // put the unread ones back
      setActionError(`Couldn't mark them as read. ${err.message}`);
    }
  }

  const { unread } = state;
  const label = unread === 0 ? 'Notifications' : `Notifications, ${unread} unread`;

  return (
    <div className="bell" ref={wrapper}>
      <button type="button" className="bell-button" onClick={toggle} aria-label={label} aria-expanded={open}
              aria-controls="notification-panel">
        <svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor"
             strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unread > 0 && <span className="bell-count" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
      </button>

      {open && (
        <section id="notification-panel" className="bell-panel" aria-label="Notifications">
          <div className="bell-head">
            <h2>Notifications</h2>
            {unread > 0 && <button type="button" className="quiet small" onClick={readAll}>Mark all read</button>}
          </div>
          {actionError && <p className="error" role="alert">{actionError}</p>}
          {state.status === 'loading' && <p aria-busy="true" className="muted">Loading…</p>}
          {state.status === 'error' && (
            <div role="alert">
              <p className="error">Couldn&apos;t load notifications. {state.message}</p>
              <button type="button" className="small" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
            </div>
          )}
          {state.status === 'success' && state.notifications.length === 0 && (
            <p className="muted">No notifications yet. Reminders, monthly summaries and seasonal checklists will show up here.</p>
          )}
          {state.notifications.length > 0 && (
            <ul className="bell-list">
              {state.notifications.map((n) => (
                <NoteItem key={n._id} note={n} onRead={() => read(n)} onOpen={() => { read(n); setOpen(false); }} />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

function NoteItem({ note, onRead, onOpen }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <li className={`bell-item level-${note.level}${note.readAt ? '' : ' unread'}`}>
      <div className="bell-item-head">
        {!note.readAt && <span className="dot" aria-label="Unread" />}
        <h3>{note.title}</h3>
      </div>
      <p className="muted bell-date">{when(note.createdAt)}</p>
      <p className={`bell-body${expanded ? ' expanded' : ''}`}>{note.body}</p>
      <div className="card-actions">
        <button type="button" className="quiet small" aria-expanded={expanded}
                onClick={() => { setExpanded((e) => !e); onRead(); }}>
          {expanded ? 'Show less' : 'Show all'}
        </button>
        {note.link && <Link className="bell-link" to={note.link} onClick={onOpen}>Open</Link>}
      </div>
    </li>
  );
}
