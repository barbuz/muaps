import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/svelte';
import { FakeImage, getCtxCalls, stubCanvasToBlob } from '../../../tests/setup.js';
import CropRotateDialog from '../CropRotateDialog.svelte';

const OriginalImage = globalThis.Image;

class SizedImage extends FakeImage {
  constructor() {
    super();
    this.width = 800;
    this.height = 600;
  }
}

function mount(props = {}) {
  const onapply = vi.fn();
  const oncancel = vi.fn();
  render(CropRotateDialog, {
    props: { src: 'blob:mock', mimeType: 'image/png', onapply, oncancel, ...props },
  });
  return { onapply, oncancel };
}

function mockOverlayRect() {
  const overlay = document.querySelector('.crop-overlay');
  overlay.getBoundingClientRect = () => ({
    left: 0,
    top: 0,
    width: 200,
    height: 100,
    right: 200,
    bottom: 100,
    x: 0,
    y: 0,
  });
  return overlay;
}

afterEach(() => {
  globalThis.Image = OriginalImage;
  stubCanvasToBlob(null);
});

describe('CropRotateDialog', () => {
  it('renders the title and actions', () => {
    mount();
    expect(screen.getByRole('heading', { name: 'Adjust image' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Apply' })).toBeTruthy();
  });

  it('draws the preview once the image loads', async () => {
    globalThis.Image = SizedImage;
    mount();

    await waitFor(() =>
      expect(getCtxCalls().some(([method]) => method === 'drawImage')).toBe(true),
    );
  });

  it('rotates the preview a quarter turn', async () => {
    globalThis.Image = SizedImage;
    mount();
    await waitFor(() =>
      expect(getCtxCalls().some(([method]) => method === 'drawImage')).toBe(true),
    );

    await fireEvent.click(screen.getByRole('button', { name: 'Rotate right' }));

    await waitFor(() =>
      expect(
        getCtxCalls().some(
          ([method, args]) => method === 'rotate' && Math.abs(args[0] - Math.PI / 2) < 1e-9,
        ),
      ).toBe(true),
    );
  });

  it('crops from a corner handle and resets on rotate', async () => {
    globalThis.Image = SizedImage;
    mount();
    await waitFor(() =>
      expect(getCtxCalls().some(([method]) => method === 'drawImage')).toBe(true),
    );

    mockOverlayRect();
    const handle = document.querySelector('.crop-handle.se');
    await fireEvent.pointerDown(handle, { clientX: 200, clientY: 100 });
    await fireEvent.pointerMove(window, { clientX: 150, clientY: 75 });
    await fireEvent.pointerUp(window);

    const box = document.querySelector('.crop-box');
    expect(box.style.width).toBe('75%');
    expect(box.style.height).toBe('75%');

    await fireEvent.click(screen.getByRole('button', { name: 'Rotate right' }));

    await waitFor(() =>
      expect(document.querySelector('.crop-box').style.width).toBe('100%'),
    );
  });

  it('bakes the crop and hands the blob back', async () => {
    globalThis.Image = SizedImage;
    const { onapply } = mount();

    const apply = screen.getByRole('button', { name: 'Apply' });
    await waitFor(() => expect(apply.disabled).toBe(false));
    await fireEvent.click(apply);

    await waitFor(() => expect(onapply).toHaveBeenCalledTimes(1));
    expect(onapply.mock.calls[0][0]).toBeInstanceOf(Blob);
  });

  it('encodes a JPEG source as JPEG', async () => {
    globalThis.Image = SizedImage;
    let seen = null;
    stubCanvasToBlob((cb, _canvas, type, quality) => {
      seen = { type, quality };
      cb(new Blob(['jpg'], { type }));
    });
    mount({ mimeType: 'image/jpeg' });

    const apply = screen.getByRole('button', { name: 'Apply' });
    await waitFor(() => expect(apply.disabled).toBe(false));
    await fireEvent.click(apply);

    await waitFor(() => expect(seen).not.toBeNull());
    expect(seen.type).toBe('image/jpeg');
    expect(seen.quality).toBeCloseTo(0.92);
  });

  it('reports an encode failure instead of closing', async () => {
    globalThis.Image = SizedImage;
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    stubCanvasToBlob((cb) => cb(null));
    const { onapply } = mount();

    const apply = screen.getByRole('button', { name: 'Apply' });
    await waitFor(() => expect(apply.disabled).toBe(false));
    await fireEvent.click(apply);

    await screen.findByRole('alert');
    expect(onapply).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it('shows a message when the image cannot be loaded', async () => {
    class BrokenImage extends FakeImage {
      set src(_value) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    globalThis.Image = BrokenImage;
    mount();

    await screen.findByText(/load this image/i);
  });

  it('cancels from the button and on Escape', async () => {
    const { oncancel } = mount();

    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(oncancel).toHaveBeenCalledTimes(1);

    await fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(oncancel).toHaveBeenCalledTimes(2);
  });
});
