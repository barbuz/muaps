// Crop and rotate geometry for the import editor. The maths is pure; the
// canvas work takes a canvas factory so it can run under the test stub.
//
// The crop rectangle is stored in fractions of the *rotated* image, so it is
// resolution-independent and survives the preview being scaled to fit.

// Long-edge cap for the baked output. A cropped phone photo must not exhaust
// canvas memory, matching the PDF renderer's own cap.
export const MAX_OUTPUT_DIMENSION = 3000;

// Smallest crop, as a fraction of each axis, so a handle cannot collapse the
// selection to nothing.
export const MIN_CROP = 0.08;

export const FULL_CROP = Object.freeze({ x: 0, y: 0, width: 1, height: 1 });

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function finite(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

/** Fold a quarter-turn count into 0..3. */
export function normalizeTurns(quarterTurns) {
  const turns = Math.round(finite(Number(quarterTurns), 0)) % 4;
  return turns < 0 ? turns + 4 : turns;
}

/** Size of the image after a whole number of quarter turns. */
export function rotatedSize(width, height, quarterTurns) {
  return normalizeTurns(quarterTurns) % 2 === 0
    ? { width, height }
    : { width: height, height: width };
}

/** Keep a fractional crop inside the image and at least `minSize` on each axis. */
export function clampCrop(rect, minSize = MIN_CROP) {
  const min = clamp(finite(minSize, MIN_CROP), 0, 1);
  const width = clamp(finite(rect?.width, 1), min, 1);
  const height = clamp(finite(rect?.height, 1), min, 1);
  const x = clamp(finite(rect?.x, 0), 0, 1 - width);
  const y = clamp(finite(rect?.y, 0), 0, 1 - height);
  return { x, y, width, height };
}

/** Convert a fractional crop to pixels of the rotated image. */
export function cropToPixels(rect, width, height) {
  return {
    x: rect.x * width,
    y: rect.y * height,
    width: rect.width * width,
    height: rect.height * height,
  };
}

/** Output pixel size of a crop, scaled down if its long edge exceeds `maxEdge`. */
export function cropOutputSize(crop, maxEdge = MAX_OUTPUT_DIMENSION) {
  const long = Math.max(crop.width, crop.height);
  const scale = long > maxEdge ? maxEdge / long : 1;
  return {
    width: Math.max(1, Math.round(crop.width * scale)),
    height: Math.max(1, Math.round(crop.height * scale)),
  };
}

/**
 * Draw `source` rotated by whole quarter turns into `ctx`, centred on a canvas
 * whose size is the rotated size times `scale`. Shared by the preview and the
 * bake so both use the same rotation.
 */
export function drawRotatedImage(ctx, source, width, height, quarterTurns, scale = 1) {
  const turns = normalizeTurns(quarterTurns);
  const { width: rw, height: rh } = rotatedSize(width, height, turns);
  ctx.save();
  ctx.translate((rw * scale) / 2, (rh * scale) / 2);
  ctx.rotate((turns * Math.PI) / 2);
  ctx.scale(scale, scale);
  ctx.drawImage(source, -width / 2, -height / 2, width, height);
  ctx.restore();
}

/**
 * Rotate then crop `source` and encode the result as a blob.
 *
 * @param {CanvasImageSource} source - decoded image or bitmap
 * @param {{ width:number, height:number, quarterTurns?:number, crop?:object,
 *           maxEdge?:number, type?:string, quality?:number }} options
 * @param {(width:number, height:number) => HTMLCanvasElement} makeCanvas
 * @returns {Promise<Blob>}
 */
export function bakeCrop(source, options, makeCanvas) {
  if (typeof makeCanvas !== 'function') {
    throw new Error('bakeCrop requires a canvas factory');
  }

  const {
    width,
    height,
    quarterTurns = 0,
    crop = FULL_CROP,
    maxEdge = MAX_OUTPUT_DIMENSION,
    type = 'image/png',
    quality,
  } = options;

  const turns = normalizeTurns(quarterTurns);
  const { width: rw, height: rh } = rotatedSize(width, height, turns);

  const rotated = makeCanvas(rw, rh);
  drawRotatedImage(rotated.getContext('2d'), source, width, height, turns);

  const pixels = cropToPixels(clampCrop(crop), rw, rh);
  const output = cropOutputSize(pixels, maxEdge);
  const canvas = makeCanvas(output.width, output.height);
  canvas
    .getContext('2d')
    .drawImage(
      rotated,
      pixels.x,
      pixels.y,
      pixels.width,
      pixels.height,
      0,
      0,
      output.width,
      output.height,
    );

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Could not encode the cropped image'))),
      type,
      quality,
    );
  });
}
