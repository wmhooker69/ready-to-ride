import { useEffect, useState } from 'react';
import { applyTheme, currentTheme, savedTheme, toggleTheme } from '../theme.js';

// The day/night button from the profile page: a moon in day mode, a sun at
// night. aria-pressed says whether dark mode is on.
export default function ThemeToggle() {
  const [theme, setTheme] = useState(currentTheme);

  // Follow the system setting live, but only until the rider picks one.
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!media) return undefined;
    const onChange = (event) => {
      if (savedTheme()) return;
      const next = event.matches ? 'dark' : 'light';
      applyTheme(next);
      setTheme(next);
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const dark = theme === 'dark';
  return (
    <button type="button" className="theme-toggle" onClick={() => setTheme(toggleTheme())}
            aria-label="Dark mode" aria-pressed={dark} title={dark ? 'Switch to day mode' : 'Switch to night mode'}>
      {dark ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
             strokeLinejoin="round" aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="5" />
          <path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
             strokeLinejoin="round" aria-hidden="true" focusable="false">
          <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
        </svg>
      )}
    </button>
  );
}
