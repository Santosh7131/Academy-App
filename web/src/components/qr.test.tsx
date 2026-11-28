// A join link's QR code: the right size for its length at error correction M, the three finder squares and the timing line every
// reader looks for, and a drawing that covers exactly the dark modules and nothing else.
import { describe, expect, it } from 'vitest';
import { qrModules, qrPath } from './qr';

const LINK = 'https://example.test/j/ABCDE12345';

describe('qrModules', () => {
  it('fits a 33-character link in version 3 at level M (29 modules)', () => {
    // Version 2 holds 26 bytes at level M, version 3 holds 42.
    expect(qrModules(LINK).n).toBe(29);
  });

  it('has the three finder squares and the timing lines', () => {
    const { n, dark } = qrModules(LINK);
    for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]] as const) {
      for (let i = 0; i < 7; i++) {
        // The outer ring is dark, the ring inside it light, the 3 by 3 centre dark.
        expect(dark(r0, c0 + i) && dark(r0 + 6, c0 + i) && dark(r0 + i, c0) && dark(r0 + i, c0 + 6)).toBe(true);
      }
      for (let i = 1; i < 6; i++) expect(dark(r0 + 1, c0 + i) || dark(r0 + 5, c0 + i) || dark(r0 + i, c0 + 1) || dark(r0 + i, c0 + 5)).toBe(false);
      for (let r = 2; r < 5; r++) for (let c = 2; c < 5; c++) expect(dark(r0 + r, c0 + c)).toBe(true);
    }
    for (let i = 8; i < n - 8; i++) {
      expect(dark(6, i)).toBe(i % 2 === 0);
      expect(dark(i, 6)).toBe(i % 2 === 0);
    }
  });
});

describe('qrPath', () => {
  it('draws every dark module once, inside a four-module quiet zone', () => {
    const { n, dark } = qrModules(LINK);
    const { size, d } = qrPath(LINK);
    expect(size).toBe(n + 8);
    const covered = new Set<string>();
    for (const m of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
      const [x, y, w] = [Number(m[1]), Number(m[2]), Number(m[3])];
      for (let c = x; c < x + w; c++) {
        const key = `${y - 4},${c - 4}`;
        expect(covered.has(key)).toBe(false);
        covered.add(key);
      }
    }
    let darkCount = 0;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (dark(r, c)) {
      darkCount++;
      expect(covered.has(`${r},${c}`)).toBe(true);
    }
    expect(covered.size).toBe(darkCount);
  });
});
