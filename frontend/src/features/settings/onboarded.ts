const KEY = 'onboarded';

export function readOnboarded(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false; // storage blocked: shown again on each visit
  }
}

export function saveOnboarded() {
  try {
    localStorage.setItem(KEY, '1');
  } catch {
    // storage blocked: App still remembers it until reload
  }
}
