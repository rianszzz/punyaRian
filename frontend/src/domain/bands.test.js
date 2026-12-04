import { describe, expect, it } from 'vitest';
import { BAND_COPY, bandOf, formatPm25, MASK_PROMPT_COPY } from './bands';

describe('bandOf (F-04)', () => {
  it.each([
    [0, 'green'],
    [15.5, 'green'],
    [15.6, 'yellow'],
    [55.4, 'yellow'],
    [55.5, 'red'],
    [900, 'red'],
    // rounded to 1 decimal first
    [15.5499, 'green'],
    [15.55, 'yellow'],
    [55.4499, 'yellow'],
    [55.45, 'red'],
  ])('%d is %s', (value, band) => {
    expect(bandOf(value)).toBe(band);
  });
});

describe('copy', () => {
  it('formats with one decimal and a comma', () => {
    expect(formatPm25(68.44)).toBe('68,4');
    expect(formatPm25(15)).toBe('15,0');
  });

  // "berhenti aman" (a safe place to stop) is the only allowed use of the word.
  it('never calls a band safe', () => {
    const copy = JSON.stringify([BAND_COPY, MASK_PROMPT_COPY]);
    expect(copy.replaceAll('berhenti aman', '')).not.toMatch(/aman/i);
  });
});
