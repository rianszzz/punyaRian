import { afterEach, describe, expect, it, vi } from 'vitest';
import { chooseTheme, readSavedTheme, resolveTheme } from './theme';

afterEach(() => vi.restoreAllMocks());

describe('theme choice', () => {
  it('follows the phone until the user picks', () => {
    expect(resolveTheme(null, true)).toBe('dark');
    expect(resolveTheme(null, false)).toBe('light');
  });

  it('lets a manual choice override the phone', () => {
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });

  it('saves the choice and sets data-theme', () => {
    chooseTheme('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(readSavedTheme()).toBe('dark');
  });

  it('ignores unknown stored values', () => {
    localStorage.setItem('theme', 'purple');
    expect(readSavedTheme()).toBeNull();
  });

  it('survives blocked storage', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(readSavedTheme()).toBeNull();
    expect(() => chooseTheme('light')).not.toThrow();
    expect(document.documentElement.dataset.theme).toBe('light');
  });
});
