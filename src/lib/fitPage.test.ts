import { describe, expect, it } from 'vitest';
import { fitScale } from './fitPage';

describe('fitScale', () => {
  it('keeps the original size when the sheet already fits one page', () => {
    expect(fitScale((s) => 900 * s, 1000)).toBe(1);
  });
  it('shrinks only as much as needed', () => {
    expect(fitScale((s) => 1250 * s, 1000)).toBe(0.8);
  });
  it('stops at the smallest scale when it can never fit', () => {
    expect(fitScale(() => 5000, 1000)).toBe(0.4);
  });
});
