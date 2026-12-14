// Rules for the Add a local event form (same as the server's routes/events.js).

export const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const nowLocalTime = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

// When an event comes off the list (the server works it out in the event's
// own state's time zone; see server/utils/eventTime.js).
export const EVENT_ENDS_HINT = 'Local time where the event is. It comes off the list when it starts.';

export function validateEvent(v, today = todayLocal(), now = nowLocalTime()) {
  const e = {};
  if (!v.title.trim()) e.title = 'Event name is required';
  else if (v.title.trim().length > 100) e.title = 'Event name must be 100 characters or fewer';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date)) e.date = 'Choose the date';
  else if (v.date < today) e.date = 'The date has already passed';
  if (!v.time) e.time = 'Choose a start time';
  else if (v.date === today && v.time <= now) e.time = 'That time has already passed';
  if (!v.venue.trim()) e.venue = 'Place is required';
  if (!v.city.trim()) e.city = 'City is required';
  if (!v.state) e.state = 'Choose a state';
  if (v.link.trim() && !/^https?:\/\/\S+\.\S+/.test(v.link.trim())) e.link = 'Link must be a web address starting with https://';
  return e;
}
