import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './useAuth.js';

// Wraps the routes that need a login (see App.jsx). Without a token it
// sends the rider to /login, remembering where they were going so login can
// bring them back there. Not after a deliberate "Log out", though: the next
// person to log in should start in their own garage, not on the page the
// last person left.
export default function ProtectedRoute() {
  const { isLoggedIn, endedBy } = useAuth();
  const location = useLocation();

  if (!isLoggedIn) {
    const state = endedBy === 'logout' ? undefined : { from: `${location.pathname}${location.search}` };
    return <Navigate to="/login" replace state={state} />;
  }
  return <Outlet />;
}
