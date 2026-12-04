import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakes } from '../../test/fakes';
import { MaskPrompt } from './MaskPrompt';

const data = vi.hoisted(() => ({ current: null }));
vi.mock('../../data', () => ({ getData: () => data.current }));

let fakes;
beforeEach(() => void (data.current = fakes = createFakes()));

/** A shift in a red minute, location on. */
async function redShift() {
  render(<MaskPrompt />);
  await act(async () => {
    await fakes.recorder.setLocationConsent(true);
    await fakes.recorder.start();
  });
  fakes.readings(61, 150);
}

const prompt = () => screen.queryByRole('alertdialog', { name: 'Cek maskermu' });

describe('mask check prompt', () => {
  it('appears once the rider has stopped, with one button, and only once per red episode', async () => {
    await redShift();
    expect(prompt()).toBeNull();
    fakes.standStill(11);
    expect(prompt().open).toBe(true);
    expect(prompt().querySelectorAll('button')).toHaveLength(1);
    expect(prompt().textContent).toContain('Rapatkan. Ganti jika lembap, kotor, atau sudah lama dipakai');
    expect(prompt().textContent).toContain('BAND MERAH • 78,3 µg/m³');
    expect(prompt().textContent).toContain('DATA SIMULASI');
    expect(prompt().textContent).toContain('Muncul setelah berhenti ≥10 detik (<2 km/jam).');

    fireEvent.click(screen.getByRole('button', { name: 'Tutup' }));
    expect(prompt()).toBeNull();
    fakes.standStill(15);
    expect(prompt()).toBeNull();
  });

  it('counts a close by the browser (Escape, Android back) as dismissed', async () => {
    await redShift();
    fakes.standStill(11);
    const dialog = prompt();
    // jsdom has no close watcher: do what the browser does on Escape.
    act(() => {
      dialog.open = false;
      dialog.dispatchEvent(new Event('close'));
    });
    expect(fakes.recorder.getSnapshot().maskPrompt).toBe(false);
    expect(prompt()).toBeNull();
  });

  it('hides when the rider moves off', async () => {
    await redShift();
    fakes.standStill(11);
    expect(prompt()).not.toBeNull();
    fakes.standStill(0, 5);
    expect(prompt()).toBeNull();
  });
});
