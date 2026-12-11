import { useEffect, useState } from 'react';
import { api } from './api.js';

// The make and model drop-downs, from GET /api/vehicles:
//   [{ make: 'Honda', models: [{ model: 'Gold Wing Tour', type: 'motorcycle' }] }]
// The list is the same for everyone and rarely changes, so it's fetched once
// per visit and shared by every screen that needs it.

// The "Other…" choice in a drop-down, for a vehicle that isn't listed.
export const OTHER = '__other__';

let cached = null; // a promise for the list; cleared if the request fails

export function loadVehicles() {
  if (!cached) {
    cached = api('/api/vehicles', { auth: false })
      .then((data) => {
        if (!Array.isArray(data?.makes)) throw new Error("We couldn't read the list of vehicles.");
        return data.makes;
      })
      .catch((err) => {
        cached = null; // let the next screen try again
        throw err;
      });
  }
  return cached;
}

// For tests.
export function forgetVehicles() {
  cached = null;
}

// { status: 'loading' } | { status: 'error', message } | { status: 'ready', makes },
// plus retry() to ask again after an error.
export function useVehicles() {
  const [state, setState] = useState({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    loadVehicles()
      .then((makes) => live && setState({ status: 'ready', makes }))
      .catch((err) => live && setState({ status: 'error', message: err.message }));
    return () => {
      live = false;
    };
  }, [attempt]);
  const retry = () => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  };
  return { ...state, retry };
}

const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();

// The listed make ("honda" finds Honda), or null.
export const findMake = (makes, make) => makes?.find((m) => same(m.make, make)) ?? null;

// The listed model of a make, or null.
export function findModel(makes, make, model) {
  return findMake(makes, make)?.models.find((m) => same(m.model, model)) ?? null;
}

// The page with a vehicle's sample service records.
export const maintenancePath = (make, model) =>
  `/maintenance?${new URLSearchParams({ make, model })}`;

// Money as "$1,149.99".
export const formatCost = (dollars) =>
  Number(dollars).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

// "2024-07-11" -> "Jul 11, 2024". Read as a calendar date, so the day never
// shifts with the rider's time zone.
export function formatDate(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  if (!y || !m || !d) return String(iso);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
}
