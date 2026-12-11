import { describe, expect, test } from 'vitest';
import { currentTheme, savedTheme, systemTheme, toggleTheme } from './theme.js';

const fakeRoot = (theme) => {
  const attrs = theme ? { 'data-theme': theme } : {};
  return { getAttribute: (k) => attrs[k] ?? null, setAttribute: (k, v) => { attrs[k] = v; } };
};
const fakeStorage = (initial = {}) => {
  const data = { ...initial };
  return { data, getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } };
};

describe('theme', () => {
  test('savedTheme accepts only light or dark', () => {
    expect(savedTheme(fakeStorage({ theme: 'dark' }))).toBe('dark');
    expect(savedTheme(fakeStorage({ theme: 'purple' }))).toBeNull();
    expect(savedTheme(fakeStorage())).toBeNull();
    expect(savedTheme({ getItem: () => { throw new Error('blocked'); } })).toBeNull();
  });

  test('systemTheme follows prefers-color-scheme', () => {
    expect(systemTheme({ matchMedia: () => ({ matches: true }) })).toBe('dark');
    expect(systemTheme({ matchMedia: () => ({ matches: false }) })).toBe('light');
  });

  test('toggle switches, applies and remembers', () => {
    const root = fakeRoot('light');
    const storage = fakeStorage();
    expect(toggleTheme({ root, storage })).toBe('dark');
    expect(currentTheme(root)).toBe('dark');
    expect(storage.data.theme).toBe('dark');
    expect(toggleTheme({ root, storage })).toBe('light');
    expect(storage.data.theme).toBe('light');
  });

  test('toggle still works when storage is blocked', () => {
    const root = fakeRoot('dark');
    expect(toggleTheme({ root, storage: { setItem: () => { throw new Error('blocked'); } } })).toBe('light');
    expect(currentTheme(root)).toBe('light');
  });
});
