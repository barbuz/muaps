<script>
  import { onMount, onDestroy } from 'svelte';
  import {
    FULL_CROP,
    MAX_OUTPUT_DIMENSION,
    MIN_CROP,
    bakeCrop,
    clampCrop,
    drawRotatedImage,
    normalizeTurns,
    rotatedSize,
  } from '../lib/cropImage.js';
  import '../styles/CropRotateDialog.css';

  // Backing-store cap for the on-screen preview; the bake always uses the full
  // source resolution, so this only trades preview sharpness for memory.
  const PREVIEW_MAX = 1600;

  let { src, mimeType = 'image/png', onapply, oncancel } = $props();

  let image = $state(null);
  let turns = $state(0);
  let crop = $state({ ...FULL_CROP });
  let loadError = $state(false);
  let busy = $state(false);
  let error = $state(null);

  let backdropEl = $state(null);
  let canvasEl = $state(null);
  let overlayEl = $state(null);

  // The in-flight drag, held outside reactive state: it never needs to render.
  let drag = null;

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  onMount(() => {
    backdropEl?.focus();

    const img = new Image();
    img.onload = () => {
      image = img;
    };
    img.onerror = () => {
      loadError = true;
    };
    img.src = src;

    return () => {
      img.onload = null;
      img.onerror = null;
    };
  });

  onDestroy(() => endDrag());

  // Redraw the preview whenever the image arrives or the image is rotated.
  $effect(() => {
    const img = image;
    const turn = turns;
    const canvas = canvasEl;
    if (!canvas || !img) return;

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) return;

    const rotated = rotatedSize(width, height, turn);
    const scale = Math.min(1, PREVIEW_MAX / Math.max(rotated.width, rotated.height));
    canvas.width = Math.max(1, Math.round(rotated.width * scale));
    canvas.height = Math.max(1, Math.round(rotated.height * scale));

    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawRotatedImage(ctx, img, width, height, turn, scale);
  });

  // A rotation changes the frame the crop is measured in, so start over from
  // the whole image rather than trying to remap a stale rectangle.
  function rotate(delta) {
    turns = normalizeTurns(turns + delta);
    crop = { ...FULL_CROP };
  }

  function resetCrop() {
    crop = { ...FULL_CROP };
  }

  function startDrag(event, mode) {
    if (!overlayEl) return;
    const rect = overlayEl.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    event.preventDefault();
    event.stopPropagation();
    drag = {
      mode,
      rect,
      startCrop: { ...crop },
      startFx: (event.clientX - rect.left) / rect.width,
      startFy: (event.clientY - rect.top) / rect.height,
    };
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', endDrag);
    window.addEventListener('pointercancel', endDrag);
  }

  function onDragMove(event) {
    if (!drag) return;
    const { mode, rect, startCrop, startFx, startFy } = drag;
    const fx = (event.clientX - rect.left) / rect.width;
    const fy = (event.clientY - rect.top) / rect.height;
    const dx = fx - startFx;
    const dy = fy - startFy;

    if (mode === 'move') {
      crop = clampCrop({ ...startCrop, x: startCrop.x + dx, y: startCrop.y + dy });
      return;
    }

    let left = startCrop.x;
    let top = startCrop.y;
    let right = startCrop.x + startCrop.width;
    let bottom = startCrop.y + startCrop.height;

    if (mode.includes('w')) left = clamp(startCrop.x + dx, 0, right - MIN_CROP);
    if (mode.includes('e')) right = clamp(right + dx, left + MIN_CROP, 1);
    if (mode.includes('n')) top = clamp(startCrop.y + dy, 0, bottom - MIN_CROP);
    if (mode.includes('s')) bottom = clamp(bottom + dy, top + MIN_CROP, 1);

    crop = clampCrop({ x: left, y: top, width: right - left, height: bottom - top });
  }

  function endDrag() {
    drag = null;
    window.removeEventListener('pointermove', onDragMove);
    window.removeEventListener('pointerup', endDrag);
    window.removeEventListener('pointercancel', endDrag);
  }

  function handleKeydown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      oncancel();
    }
  }

  function makeCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  }

  async function apply() {
    if (!image || busy) return;
    busy = true;
    error = null;

    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    const type = mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png';

    try {
      const blob = await bakeCrop(
        image,
        {
          width,
          height,
          quarterTurns: turns,
          crop,
          maxEdge: MAX_OUTPUT_DIMENSION,
          type,
          quality: type === 'image/jpeg' ? 0.92 : undefined,
        },
        makeCanvas,
      );
      onapply(blob);
    } catch (err) {
      console.error('Crop failed:', err);
      error = "Couldn't prepare the cropped image. Try again.";
    } finally {
      busy = false;
    }
  }
</script>

<div
  class="crop-dialog-backdrop"
  role="dialog"
  aria-modal="true"
  aria-label="Adjust image"
  tabindex="-1"
  bind:this={backdropEl}
  onkeydown={handleKeydown}
>
  <div class="crop-header">
    <h2>Adjust image</h2>
    <div class="crop-header-actions">
      <button type="button" aria-label="Rotate left" onclick={() => rotate(-1)}>↺</button>
      <button type="button" aria-label="Rotate right" onclick={() => rotate(1)}>↻</button>
      <button type="button" onclick={resetCrop}>Reset crop</button>
    </div>
  </div>

  <div class="crop-stage">
    {#if loadError}
      <p class="crop-error">Couldn't load this image.</p>
    {:else}
      <div class="crop-frame">
        <canvas class="crop-canvas" bind:this={canvasEl}></canvas>
        <div class="crop-overlay" bind:this={overlayEl}>
          <div
            class="crop-box"
            role="presentation"
            style="left:{crop.x * 100}%;top:{crop.y * 100}%;width:{crop.width * 100}%;height:{crop.height * 100}%"
            onpointerdown={(event) => startDrag(event, 'move')}
          >
            <span class="crop-handle nw" role="presentation" onpointerdown={(event) => startDrag(event, 'nw')}></span>
            <span class="crop-handle ne" role="presentation" onpointerdown={(event) => startDrag(event, 'ne')}></span>
            <span class="crop-handle sw" role="presentation" onpointerdown={(event) => startDrag(event, 'sw')}></span>
            <span class="crop-handle se" role="presentation" onpointerdown={(event) => startDrag(event, 'se')}></span>
          </div>
        </div>
      </div>
    {/if}
  </div>

  <div class="crop-footer">
    {#if error}
      <p class="crop-error" role="alert">{error}</p>
    {/if}
    <div class="crop-footer-actions">
      <button type="button" onclick={oncancel}>Cancel</button>
      <button
        type="button"
        class="primary"
        onclick={apply}
        disabled={busy || !image || loadError}
      >
        {busy ? 'Working…' : 'Apply'}
      </button>
    </div>
  </div>
</div>
