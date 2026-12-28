import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/svelte';
import MapNameDialog from '../MapNameDialog.svelte';

function mount(props = {}) {
  const onconfirm = vi.fn();
  const oncancel = vi.fn();
  render(MapNameDialog, {
    props: { initialName: 'Old town', onconfirm, oncancel, ...props },
  });
  return { onconfirm, oncancel };
}

describe('MapNameDialog', () => {
  it('renders the title, subtitle and initial name, and focuses the field', () => {
    mount({ title: 'Name this map', subtitle: 'Imported from IMG_1.jpg' });

    expect(screen.getByRole('heading', { name: 'Name this map' })).toBeTruthy();
    expect(screen.getByText('Imported from IMG_1.jpg')).toBeTruthy();
    const input = screen.getByRole('textbox', { name: 'Name' });
    expect(input.value).toBe('Old town');
    expect(document.activeElement).toBe(input);
  });

  it('submits the trimmed name', async () => {
    const { onconfirm } = mount({ initialName: '  Old town  ' });

    await fireEvent.click(screen.getByRole('button', { name: 'Save' }));

    expect(onconfirm).toHaveBeenCalledWith('Old town');
  });

  it('disables confirm while the name is blank', async () => {
    mount({ initialName: '' });
    const input = screen.getByRole('textbox', { name: 'Name' });
    const save = screen.getByRole('button', { name: 'Save' });

    expect(save.disabled).toBe(true);

    await fireEvent.input(input, { target: { value: '   ' } });
    expect(save.disabled).toBe(true);

    await fireEvent.input(input, { target: { value: 'Town' } });
    expect(save.disabled).toBe(false);
  });

  it('cancels from the button', async () => {
    const { oncancel } = mount();

    await fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(oncancel).toHaveBeenCalledTimes(1);
  });

  it('cancels on Escape', async () => {
    const { oncancel } = mount();

    await fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });

    expect(oncancel).toHaveBeenCalledTimes(1);
  });

  it('cancels on a backdrop click but not on a click inside', async () => {
    const { oncancel } = mount();

    await fireEvent.click(document.querySelector('.name-dialog'));
    expect(oncancel).not.toHaveBeenCalled();

    await fireEvent.click(screen.getByRole('dialog'));
    expect(oncancel).toHaveBeenCalledTimes(1);
  });

  it('uses custom button labels', () => {
    mount({ confirmLabel: 'Import', cancelLabel: 'Skip' });

    expect(screen.getByRole('button', { name: 'Import' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Skip' })).toBeTruthy();
  });

  it('shows a preview and an Edit button that carries the typed name', async () => {
    const onedit = vi.fn();
    mount({ previewUrl: 'blob:mock', onedit, initialName: 'Harbour' });

    const img = screen.getByRole('img', { name: 'Map preview' });
    expect(img.getAttribute('src')).toBe('blob:mock');

    await fireEvent.click(screen.getByRole('button', { name: 'Edit image' }));
    expect(onedit).toHaveBeenCalledWith('Harbour');
  });

  it('omits the Edit button when no edit handler is given', () => {
    mount({ previewUrl: 'blob:mock' });

    expect(screen.queryByRole('button', { name: 'Edit image' })).toBeNull();
  });

  it('does not render a preview without a preview URL', () => {
    mount();

    expect(screen.queryByRole('img')).toBeNull();
  });

  it('hides the cancel action and ignores dismissal when cancelLabel is null', async () => {
    const { oncancel } = mount({ confirmLabel: 'Import', cancelLabel: null });

    expect(screen.getByRole('button', { name: 'Import' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Cancel' })).toBeNull();

    const dialog = screen.getByRole('dialog');
    await fireEvent.keyDown(dialog, { key: 'Escape' });
    await fireEvent.click(dialog);

    expect(oncancel).not.toHaveBeenCalled();
  });
});
