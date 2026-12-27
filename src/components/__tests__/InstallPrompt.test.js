import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent, screen } from '@testing-library/svelte';
import InstallPrompt from '../InstallPrompt.svelte';

const installMocks = vi.hoisted(() => ({
  initInstallPrompt: vi.fn(),
  getInstallState: vi.fn(),
  subscribeInstall: vi.fn(),
  promptInstall: vi.fn(),
  dismissInstall: vi.fn(),
}));

vi.mock('../../lib/install.js', () => installMocks);

let state;
let listener;

beforeEach(() => {
  vi.clearAllMocks();
  state = { canPrompt: false, isIos: false, standalone: false, dismissed: false };
  listener = null;

  installMocks.getInstallState.mockImplementation(() => ({ ...state }));
  installMocks.subscribeInstall.mockImplementation((fn) => {
    listener = fn;
    return () => {};
  });
  installMocks.promptInstall.mockResolvedValue('accepted');
  installMocks.dismissInstall.mockImplementation(() => {
    state = { ...state, dismissed: true };
    listener?.();
  });
});

describe('InstallPrompt', () => {
  it('offers Install when Chromium can prompt', async () => {
    state.canPrompt = true;
    render(InstallPrompt);

    expect(screen.getByRole('region', { name: 'Install Muaps' })).toBeTruthy();
    await fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    expect(installMocks.promptInstall).toHaveBeenCalled();
  });

  it('shows Add to Home Screen instructions on iOS', () => {
    state.isIos = true;
    render(InstallPrompt);

    expect(screen.getByText(/Add to Home Screen/)).toBeTruthy();
    // The reason, not just the steps: Safari evicts storage for sites that are
    // not on the home screen, so installing is what keeps the maps.
    expect(screen.getByText(/keep your saved maps/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
  });

  it('collapses to an icon when dismissed, and expands back on a tap', async () => {
    state.canPrompt = true;
    state.dismissed = true;
    render(InstallPrompt);

    expect(screen.queryByRole('region', { name: 'Install Muaps' })).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Show install options' }));

    expect(screen.getByRole('region', { name: 'Install Muaps' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Install' })).toBeTruthy();
    // Expanding reads the remembered dismissal; it does not clear it.
    expect(installMocks.dismissInstall).not.toHaveBeenCalled();
  });

  it('shows nothing when installed or when the browser cannot install', () => {
    state = { canPrompt: true, isIos: false, standalone: true, dismissed: false };
    const first = render(InstallPrompt);
    expect(screen.queryByRole('region', { name: 'Install Muaps' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show install options' })).toBeNull();
    first.unmount();

    state = { canPrompt: true, isIos: false, standalone: true, dismissed: true };
    const second = render(InstallPrompt);
    expect(screen.queryByRole('region', { name: 'Install Muaps' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show install options' })).toBeNull();
    second.unmount();

    state = { canPrompt: false, isIos: false, standalone: false, dismissed: false };
    render(InstallPrompt);
    expect(screen.queryByRole('region', { name: 'Install Muaps' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Show install options' })).toBeNull();
  });

  it('collapses to the icon after the user dismisses it', async () => {
    state.canPrompt = true;
    render(InstallPrompt);

    await fireEvent.click(screen.getByRole('button', { name: 'Hide install prompt' }));
    expect(installMocks.dismissInstall).toHaveBeenCalled();
    expect(screen.queryByRole('region', { name: 'Install Muaps' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Show install options' })).toBeTruthy();
  });

  it('keeps iOS instructions behind the collapsed icon', async () => {
    state.isIos = true;
    state.dismissed = true;
    render(InstallPrompt);

    expect(screen.queryByText(/Add to Home Screen/)).toBeNull();
    await fireEvent.click(screen.getByRole('button', { name: 'Show install options' }));
    expect(screen.getByText(/Add to Home Screen/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Install' })).toBeNull();
  });
});
