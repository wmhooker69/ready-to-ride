// Day/night mode, carried over from the profile page. The choice is saved in
// localStorage; with no saved choice the system setting is used. The inline
// script in index.html sets data-theme on <html> before the first paint, so
// there's no flash of the wrong colors; this file handles the toggle.

export const THEME_KEY = 'theme';
export const THEMES = ['light', 'dark'];

export function savedTheme(storage = globalThis.localStorage) {
  try {
    const value = storage?.getItem(THEME_KEY);
    return THEMES.includes(value) ? value : null;
  } catch {
    return null; // storage blocked, e.g. some private modes
  }
}

export function systemTheme(win = globalThis.window) {
  return win?.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export const currentTheme = (root = globalThis.document?.documentElement) =>
  root?.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';

export function applyTheme(theme, root = globalThis.document?.documentElement) {
  root?.setAttribute('data-theme', theme);
}

// Switch and remember. Returns the new theme.
export function toggleTheme({ root = globalThis.document?.documentElement, storage = globalThis.localStorage } = {}) {
  const next = currentTheme(root) === 'dark' ? 'light' : 'dark';
  applyTheme(next, root);
  try {
    storage?.setItem(THEME_KEY, next);
  } catch {
    // Not saved, but the switch still works for this visit.
  }
  return next;
}
