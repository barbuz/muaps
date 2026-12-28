// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  FULL_CROP,
  MAX_OUTPUT_DIMENSION,
  MIN_CROP,
  bakeCrop,
  clampCrop,
  cropOutputSize,
  cropToPixels,
  drawRotatedImage,
  normalizeTurns,
  rotatedSize,
} from './cropImage.js';

function fakeCtx() {
  const calls = [];
  return {
    calls,
    save: () => calls.push(['save']),
    restore: () => calls.push(['restore']),
    translate: (x, y) => calls.push(['translate', x, y]),
    rotate: (angle) => calls.push(['rotate', angle]),
    scale: (x, y) => calls.push(['scale', x, y]),
    drawImage: (...args) => calls.push(['drawImage', ...args]),
  };
}

describe('normalizeTurns', () => {
  it('folds any quarter-turn count into 0..3', () => {
    expect(normalizeTurns(0)).toBe(0);
    expect(normalizeTurns(1)).toBe(1);
    expect(normalizeTurns(3)).toBe(3);
    expect(normalizeTurns(4)).toBe(0);
    expect(normalizeTurns(5)).toBe(1);
    expect(normalizeTurns(-1)).toBe(3);
    expect(normalizeTurns(-5)).toBe(3);
    expect(normalizeTurns(2.4)).toBe(2);
  });

  it('treats junk as no rotation', () => {
    expect(normalizeTurns(undefined)).toBe(0);
    expect(normalizeTurns(NaN)).toBe(0);
    expect(normalizeTurns('x')).toBe(0);
  });
});

describe('rotatedSize', () => {
  it('swaps the axes on odd quarter turns only', () => {
    expect(rotatedSize(800, 600, 0)).toEqual({ width: 800, height: 600 });
    expect(rotatedSize(800, 600, 1)).toEqual({ width: 600, height: 800 });
    expect(rotatedSize(800, 600, 2)).toEqual({ width: 800, height: 600 });
    expect(rotatedSize(800, 600, 3)).toEqual({ width: 600, height: 800 });
  });
});

describe('clampCrop', () => {
  it('keeps the rectangle inside the image', () => {
    expect(clampCrop({ x: -0.5, y: 2, width: 0.5, height: 0.5 })).toEqual({
      x: 0,
      y: 0.5,
      width: 0.5,
      height: 0.5,
    });
  });

  it('enforces the minimum size', () => {
    const rect = clampCrop({ x: 0.5, y: 0.5, width: 0, height: 0 });
    expect(rect.width).toBeCloseTo(MIN_CROP);
    expect(rect.height).toBeCloseTo(MIN_CROP);
    expect(rect.x).toBeLessThanOrEqual(1 - rect.width);
    expect(rect.y).toBeLessThanOrEqual(1 - rect.height);
  });

  it('falls back to the full image for junk fields', () => {
    expect(clampCrop({ x: NaN, y: undefined, width: NaN, height: null })).toEqual(FULL_CROP);
    expect(clampCrop()).toEqual(FULL_CROP);
  });
});

describe('cropToPixels', () => {
  it('scales fractions by the rotated image size', () => {
    expect(cropToPixels({ x: 0.5, y: 0.5, width: 0.5, height: 0.5 }, 800, 600)).toEqual({
      x: 400,
      y: 300,
      width: 400,
      height: 300,
    });
  });
});

describe('cropOutputSize', () => {
  it('keeps a crop under the cap', () => {
    expect(cropOutputSize({ width: 800, height: 600 })).toEqual({ width: 800, height: 600 });
  });

  it('scales a crop whose long edge exceeds the cap', () => {
    expect(cropOutputSize({ width: 6000, height: 3000 }, MAX_OUTPUT_DIMENSION)).toEqual({
      width: 3000,
      height: 1500,
    });
  });

  it('never rounds a dimension below one pixel', () => {
    expect(cropOutputSize({ width: 0.2, height: 0.2 })).toEqual({ width: 1, height: 1 });
  });
});

describe('drawRotatedImage', () => {
  it('draws an unrotated image centred', () => {
    const ctx = fakeCtx();
    const source = { id: 'img' };
    drawRotatedImage(ctx, source, 800, 600, 0);

    expect(ctx.calls).toEqual([
      ['save'],
      ['translate', 400, 300],
      ['rotate', 0],
      ['scale', 1, 1],
      ['drawImage', source, -400, -300, 800, 600],
      ['restore'],
    ]);
  });

  it('rotates about the centre of the swapped frame', () => {
    const ctx = fakeCtx();
    drawRotatedImage(ctx, { id: 'img' }, 800, 600, 1);

    expect(ctx.calls).toContainEqual(['translate', 300, 400]);
    expect(ctx.calls).toContainEqual(['rotate', Math.PI / 2]);
  });

  it('applies the preview scale', () => {
    const ctx = fakeCtx();
    drawRotatedImage(ctx, { id: 'img' }, 800, 600, 1, 0.5);

    expect(ctx.calls).toContainEqual(['translate', 150, 200]);
    expect(ctx.calls).toContainEqual(['scale', 0.5, 0.5]);
  });
});

describe('bakeCrop', () => {
  it('requires a canvas factory', () => {
    expect(() => bakeCrop(null, { width: 1, height: 1 })).toThrow(/canvas factory/);
  });
});
