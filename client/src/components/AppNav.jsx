import { NavLink, useNavigate } from 'react-router-dom';
import { clearToken } from '../api.js';

// The menu at the top of every logged-in page. NavLink marks the current
// page with aria-current="page" (and the "active" class).
export default function AppNav() {
  const navigate = useNavigate();

  function logOut() {
    clearToken();
    navigate('/login', { replace: true });
  }

  return (
    <nav className="row gap app-nav" aria-label="Main">
      <NavLink to="/bikes">Bikes</NavLink>
      <NavLink to="/tasks">Tasks</NavLink>
      <NavLink to="/items">Items</NavLink>
      <button type="button" className="quiet" onClick={logOut}>Log out</button>
    </nav>
  );
}
