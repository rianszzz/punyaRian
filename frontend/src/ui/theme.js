import { useState, useSyncExternalStore } from 'react';

const KEY = 'theme';
const THEME_COLOR = { light: '#F5F8F7', dark: '#0B151B' };
const prefersDarkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

export function readSavedTheme() {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null; // storage blocked
  }
}

/** A manual choice wins; otherwise follow the phone. */
export function resolveTheme(saved, prefersDark) {
  return saved ?? (prefersDark ? 'dark' : 'light');
}

/** Forces a theme over prefers-color-scheme; tokens.css does the rest. */
export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => (meta.content = THEME_COLOR[theme]));
}

export function chooseTheme(theme) {
  applyTheme(theme);
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // storage blocked: the choice lasts until reload
  }
}

function subscribe(onChange) {
  const query = prefersDarkQuery();
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** The theme currently on screen, and a setter that remembers the choice. */
export function useTheme() {
  const [saved, setSaved] = useState(readSavedTheme);
  const prefersDark = useSyncExternalStore(subscribe, () => prefersDarkQuery().matches);
  const choose = (theme) => {
    chooseTheme(theme);
    setSaved(theme);
  };
  return [resolveTheme(saved, prefersDark), choose];
}
