import { NavLink } from 'react-router-dom';
import { useAuth } from '../auth/useAuth.js';
import NotificationBell from './NotificationBell.jsx';
import ThemeToggle from './ThemeToggle.jsx';

// The menu at the top of every logged-in page. Home goes back to the landing
// page (local events, rallies, Add event). NavLink marks the current
// page with aria-current="page" (and the "active" class). Logging out ends
// the session; ProtectedRoute then sends the rider to /login.
export default function AppNav() {
  const { logout } = useAuth();

  return (
    <nav className="row gap app-nav" aria-label="Main">
      <NavLink to="/" end>Home</NavLink>
      <NavLink to="/bikes">Bikes</NavLink>
      <NavLink to="/maintenance">Maintenance</NavLink>
      <NavLink to="/documents">Documents</NavLink>
      <NavLink to="/parts">Parts &amp; specs</NavLink>
      <NavLink to="/ask">Ask</NavLink>
      <NotificationBell />
      <ThemeToggle />
      <button type="button" className="quiet" onClick={logout}>Log out</button>
    </nav>
  );
}
