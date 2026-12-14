import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth.js';
import { api } from '../api.js';
import { US_STATES } from '../data/states.js';
import { dateRange, RALLIES_CHECKED, upcomingRallies } from '../data/rallies.js';
import { CHALLENGES } from '../data/challenges.js';

// The three boxes under the landing page's banner: Local Events (posted by
// riders, GET /api/events), Motorcycle Rallies and Ride Challenges (from
// src/data). Each shows the first few, with "Show all".
const SHOW = 4;
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// The API is on Render's free plan, which sleeps when nobody has visited for
// a while and takes up to about a minute to wake. Past SLOW_MS the box says
// so; past TIMEOUT_MS it gives up and offers Try again.
export const SLOW_MS = 5000;
export const TIMEOUT_MS = 75000;
// Events leave the list when they start, so it reloads itself quietly this
// often, and as soon as the rider comes back to the tab or app.
export const REFRESH_MS = 60000;
export const WAKING_MESSAGE = 'Waking up the server. The first visit in a while can take up to a minute.';

const KIND_LABELS = { 'bike-night': 'Bike night', 'group-ride': 'Group ride', anniversary: 'Anniversary party', other: 'Event' };

function formatTime(hhmm) {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}
function formatDay(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function Box({ id, title, icon, intro, children, footer }) {
  return (
    <section className="info-box" aria-labelledby={id}>
      <div className="info-box-head">
        <span className="info-box-icon" aria-hidden="true">{icon}</span>
        <h2 id={id}>{title}</h2>
      </div>
      {intro && <p className="info-box-intro">{intro}</p>}
      {children}
      {footer && <div className="info-box-foot">{footer}</div>}
    </section>
  );
}

function ShowAll({ total, open, onToggle, noun }) {
  if (total <= SHOW) return null;
  return (
    <button type="button" className="quiet small show-all" aria-expanded={open} onClick={onToggle}>
      {open ? 'Show fewer' : `Show all ${total} ${noun}`}
    </button>
  );
}

// Logged out, the link explains that posting needs an account and comes
// back to the form after logging in or signing up.
export const ADD_EVENT_REASON = 'Log in or create a free account to post a local event.';
function AddEventLink() {
  const { isLoggedIn } = useAuth();
  return isLoggedIn
    ? <Link className="box-action" to="/events/new">Add an event</Link>
    : <Link className="box-action" to="/login" state={{ from: '/events/new', reason: ADD_EVENT_REASON }}>Add an event</Link>;
}

export function LocalEvents({ state, onStateChange }) {
  const [result, setResult] = useState({ status: 'loading', events: [] });
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const [slow, setSlow] = useState(false); // still waiting after SLOW_MS
  const [refresh, setRefresh] = useState(0);
  const quiet = useRef(false); // this load is a background refresh

  // Every REFRESH_MS while the page is on screen, and on coming back to it.
  useEffect(() => {
    const again = () => {
      if (document.visibilityState !== 'visible') return;
      quiet.current = true;
      setRefresh((n) => n + 1);
    };
    const timer = setInterval(again, REFRESH_MS);
    document.addEventListener('visibilitychange', again);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', again); };
  }, []);

  useEffect(() => {
    // A background refresh shows no "Loading" or "Waking up", and if it
    // fails the list on screen stays; the next one tries again.
    const background = quiet.current;
    quiet.current = false;
    const controller = new AbortController();
    const slowTimer = background ? null : setTimeout(() => setSlow(true), SLOW_MS);
    const done = () => { clearTimeout(slowTimer); setSlow(false); };
    api(`/api/events${state ? `?state=${state}` : ''}`, { auth: false, signal: controller.signal, timeout: TIMEOUT_MS })
      .then((events) => { done(); setResult({ status: 'success', events: Array.isArray(events) ? events : [] }); })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        done();
        if (!background) setResult({ status: 'error', events: [], message: err.message });
      });
    return () => { clearTimeout(slowTimer); controller.abort(); };
  }, [state, attempt, refresh]);

  const shown = open ? result.events : result.events.slice(0, SHOW);
  const where = state ? US_STATES[state] : 'all states';

  return (
    <Box id="events-heading" title="Local Events" icon="📍"
         intro="Bike nights, group rides and anniversary parties, posted by riders."
         footer={<AddEventLink />}>
      <label className="state-pick">
        <span>Show events in</span>
        <select value={state} onChange={(e) => onStateChange(e.target.value)} aria-label="Show events in">
          <option value="">All states</option>
          {Object.entries(US_STATES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </label>
      {slow && <p className="muted" role="status" aria-busy="true">{WAKING_MESSAGE}</p>}
      {result.status === 'loading' && !slow && <p className="muted" aria-busy="true">Loading events…</p>}
      {result.status === 'error' && (
        <div role="alert">
          <p className="error">Couldn&apos;t load events. {result.message}</p>
          <button type="button" className="small" onClick={() => { setResult({ status: 'loading', events: [] }); setAttempt((n) => n + 1); }}>Try again</button>
        </div>
      )}
      {result.status === 'success' && result.events.length === 0 && (
        <p className="muted box-empty">No upcoming events in {where} yet. Know a bike night or group ride? Add it so other riders can find it.</p>
      )}
      {shown.length > 0 && (
        <ul className="box-list">
          {shown.map((e) => (
            <li key={e._id}>
              <p className="box-date">{formatDay(e.date)}{e.time && ` · ${formatTime(e.time)}`}</p>
              <h3>{e.link ? <a href={e.link} target="_blank" rel="noopener noreferrer nofollow">{e.title}</a> : e.title}</h3>
              <p className="box-meta"><span className="tag">{KIND_LABELS[e.kind] ?? 'Event'}</span> {e.venue}, {e.city}, {e.state}</p>
            </li>
          ))}
        </ul>
      )}
      <ShowAll total={result.events.length} open={open} onToggle={() => setOpen((o) => !o)} noun="events" />
    </Box>
  );
}

export function Rallies({ state }) {
  const [open, setOpen] = useState(false);
  const all = upcomingRallies(todayIso());
  // Rallies in the rider's state first, then the rest by date.
  const list = state ? [...all.filter((r) => r.state === state), ...all.filter((r) => r.state !== state)] : all;
  const shown = open ? list : list.slice(0, SHOW);

  return (
    <Box id="rallies-heading" title="Motorcycle Rallies" icon="🏁"
         intro="National and regional rallies coming up."
         footer={<p className="muted">Dates checked {RALLIES_CHECKED}. Confirm with the organizer before you go.</p>}>
      {list.length === 0 ? (
        <p className="muted box-empty">No upcoming rallies on the list right now. Check back soon.</p>
      ) : (
        <ul className="box-list">
          {shown.map((r) => (
            <li key={r.name}>
              <p className="box-date">{r.start ? dateRange(r.start, r.end) : r.usual}</p>
              <h3><a href={r.url} target="_blank" rel="noopener noreferrer">{r.name}</a></h3>
              <p className="box-meta">
                <span className="tag">{r.scope}</span>
                {state && r.state === state && <span className="tag tag-here">In your state</span>} {r.city}, {r.state}
              </p>
            </li>
          ))}
        </ul>
      )}
      <ShowAll total={list.length} open={open} onToggle={() => setOpen((o) => !o)} noun="rallies" />
    </Box>
  );
}

export function Challenges() {
  const [open, setOpen] = useState(false);
  const shown = open ? CHALLENGES : CHALLENGES.slice(0, SHOW);
  return (
    <Box id="challenges-heading" title="Ride Challenges" icon="🏆"
         intro="Bucket-list roads and long-distance rides to test yourself."
         footer={<p className="muted">Ride within your limits and obey local laws.</p>}>
      <ul className="box-list">
        {shown.map((c) => (
          <li key={c.name}>
            <h3><a href={c.url} target="_blank" rel="noopener noreferrer">{c.name}</a></h3>
            <p className="box-meta">{c.where}</p>
            <p className="box-about">{c.about}</p>
          </li>
        ))}
      </ul>
      <ShowAll total={CHALLENGES.length} open={open} onToggle={() => setOpen((o) => !o)} noun="challenges" />
    </Box>
  );
}
