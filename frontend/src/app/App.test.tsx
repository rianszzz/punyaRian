import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getData } from '../data';
import { App } from './App';

function renderApp(path = '/', { skipSplash = true, onboarded = true } = {}) {
  if (onboarded) localStorage.setItem('onboarded', '1');
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
  if (skipSplash) fireEvent.click(screen.getByRole('button', { name: /lewati/i }));
}

const title = () => screen.getByRole('heading', { level: 1 }).textContent;
const dock = () => screen.getByRole('navigation', { name: 'Navigasi utama' });
const menu = () => screen.getByRole('dialog', { hidden: true }) as HTMLDialogElement;
const openMenu = () => fireEvent.click(screen.getByRole('button', { name: 'Buka menu' }));

afterEach(() => vi.useRealTimers());

describe('welcome splash', () => {
  it('continues by itself after 2.4 s', () => {
    vi.useFakeTimers();
    renderApp('/', { skipSplash: false });
    act(() => vi.advanceTimersByTime(2399));
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(title()).toBe('Pantau');
  });
});

describe('routing and dock', () => {
  it.each([
    ['/', 'Pantau'],
    ['/riwayat', 'Riwayat Shift'],
    ['/riwayat/1', 'Ringkasan Shift'],
    ['/komunitas', 'Komunitas'],
    ['/komunitas/bagikan', 'Bagikan'],
    ['/koordinator', 'Koordinator'],
    ['/pengaturan', 'Pengaturan'],
    ['/onboarding', 'Pantau paparan PM2.5 selama shift'],
    ['/tidak-ada', 'Pantau'],
  ])('%s shows %s', (path, expected) => {
    renderApp(path);
    expect(title()).toBe(expected);
  });

  it('renders four dock links and marks the current one', () => {
    renderApp();
    const links = within(dock()).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Pantau', 'Riwayat', 'Komunitas', 'Pengaturan']);

    fireEvent.click(within(dock()).getByRole('link', { name: 'Riwayat' }));
    expect(title()).toBe('Riwayat Shift');
    expect(within(dock()).getByRole('link', { name: 'Riwayat' }).getAttribute('aria-current')).toBe('page');
    expect(document.title).toBe('Riwayat Shift · BreathSafe');
  });
});

describe('side menu', () => {
  it('opens from the menu button and closes from its close button', () => {
    renderApp();
    expect(menu().open).toBe(false);
    openMenu();
    expect(menu().open).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Tutup menu' }));
    expect(menu().open).toBe(false);
  });

  it('closes on a backdrop tap but not on a tap inside the panel', () => {
    renderApp();
    openMenu();
    fireEvent.click(screen.getByText('Tampilan'));
    expect(menu().open).toBe(true);
    fireEvent.click(menu());
    expect(menu().open).toBe(false);
  });

  it('navigates and closes', () => {
    renderApp();
    openMenu();
    fireEvent.click(within(menu()).getByRole('link', { name: 'Pengaturan' }));
    expect(menu().open).toBe(false);
    expect(title()).toBe('Pengaturan');
  });

  it('switches the theme and remembers it', () => {
    renderApp();
    openMenu();
    const dark = within(menu()).getByRole('button', { name: 'Gelap' });
    fireEvent.click(dark);
    expect(dark.getAttribute('aria-pressed')).toBe('true');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('theme')).toBe('dark');
  });
});

describe('onboarding gate', () => {
  it.each(['/', '/riwayat', '/pengaturan'])('sends a first visit of %s to onboarding', (path) => {
    renderApp(path, { onboarded: false });
    expect(title()).toBe('Pantau paparan PM2.5 selama shift');
    expect(document.title).toBe('Selamat datang · BreathSafe');
  });

  it('can skip location, and does not come back', () => {
    const request = vi.spyOn(getData().recorder, 'setLocationConsent');
    renderApp('/', { onboarded: false });
    fireEvent.click(screen.getByRole('button', { name: 'Lewati Izin Lokasi' }));
    expect(title()).toBe('Pantau');
    expect(request).not.toHaveBeenCalled();
    expect(localStorage.getItem('onboarded')).toBe('1');
    cleanup();
    renderApp('/', { onboarded: false });
    expect(title()).toBe('Pantau');
    request.mockRestore();
  });

  it('asks for location through the recorder, then goes on even if that fails', async () => {
    const request = vi.spyOn(getData().recorder, 'setLocationConsent').mockRejectedValue(new Error('x'));
    renderApp('/', { onboarded: false });
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /Aktifkan Lokasi/ })));
    expect(request).toHaveBeenCalledWith(true);
    expect(title()).toBe('Pantau');
    request.mockRestore();
  });

  it('still lets the rider in when storage is blocked', () => {
    const blocked = () => {
      throw new Error('SecurityError');
    };
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    renderApp('/', { onboarded: false });
    fireEvent.click(screen.getByRole('button', { name: 'Lewati Izin Lokasi' }));
    expect(title()).toBe('Pantau');
    get.mockRestore();
    set.mockRestore();
  });
});
