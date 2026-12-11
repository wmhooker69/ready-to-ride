import { Link, NavLink } from 'react-router-dom';
import { useAuth } from '../auth/useAuth.js';
import ThemeToggle from './ThemeToggle.jsx';

// The header and footer of the public pages: the landing page, Log in and
// Create account. Same look as the profile page: site name on the left,
// links and the day/night toggle on the right.
export default function PublicLayout({ children }) {
  const { isLoggedIn } = useAuth();

  return (
    <div className="public-page">
      <a className="skip-link" href="#main">Skip to main content</a>
      <header className="site-header">
        {/* Full width, so Log in / Create account sit in the top-right corner. */}
        <div className="site-header-inner">
          <Link to="/" className="brand" aria-label="RideReady home">
            <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2"
                 strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
              <circle cx="5.5" cy="17" r="3.5" />
              <circle cx="18.5" cy="17" r="3.5" />
              <path d="M5.5 17 9 10h6l3.5 7M9 10 7.5 7H5M15 10l1.5-3H19" />
            </svg>
            <span className="brand-name">RideReady</span>
          </Link>
          <nav className="site-nav" aria-label="Main">
            {isLoggedIn ? (
              <Link className="nav-cta" to="/bikes">My garage</Link>
            ) : (
              <>
                <NavLink to="/login">Log in</NavLink>
                <NavLink className="nav-cta" to="/signup">
                  {/* "Sign up" on narrow phones, where the full label won't fit */}
                  <span className="label-long">Create account</span>
                  <span className="label-short" aria-hidden="true">Sign up</span>
                </NavLink>
              </>
            )}
            <ThemeToggle />
          </nav>
        </div>
      </header>

      {children}

      <footer className="site-footer">
        <div className="site-container site-footer-inner">
          <nav aria-label="Footer">
            <ul>
              <li><Link to="/">Home</Link></li>
              {isLoggedIn ? (
                <li><Link to="/bikes">My garage</Link></li>
              ) : (
                <>
                  <li><Link to="/login">Log in</Link></li>
                  <li><Link to="/signup">Create account</Link></li>
                </>
              )}
            </ul>
          </nav>
          <p>&copy; 2026 Eric Hooker. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}

// The header banner, never cropped: its headline and logos run edge to edge.
// The browser picks the 1024px or 2048px file to suit the screen.
export function Banner({ priority = false, className = '' }) {
  return (
    <img className={`hero-banner ${className}`.trim()}
         src="/images/header-banner.jpg"
         srcSet="/images/header-banner-1024.jpg 1024w, /images/header-banner.jpg 2048w"
         sizes="(min-width: 2048px) 2048px, 100vw"
         width="2048" height="768"
         fetchPriority={priority ? 'high' : undefined}
         alt="Banner reading &quot;Your Maintenance Record and Recalls Portal&quot; over a sunset mountain road, with a black Harley-Davidson Road Glide, a blue Harley-Davidson trike, a black Can-Am Spyder and a red Slingshot lined up on the pavement beneath their brand logos." />
  );
}
