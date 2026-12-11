import { useEffect, useState } from 'react';
import { api } from './api.js';

// Which password-reset ways the server has set up: { email, sms }. Fetched
// once per visit and shared. Phone fields only show when texting works.
let cached = null;
export function loadResetOptions() {
  cached ??= api('/api/auth/reset-options', { auth: false })
    .then((o) => ({ email: Boolean(o?.email), sms: Boolean(o?.sms) }))
    .catch(() => { cached = null; return { email: true, sms: false }; });
  return cached;
}

export function useResetOptions() {
  const [options, setOptions] = useState(null);
  useEffect(() => {
    let live = true;
    loadResetOptions().then((o) => { if (live) setOptions(o); });
    return () => { live = false; };
  }, []);
  return options;
}
