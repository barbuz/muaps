<script>
  import { onMount } from 'svelte';
  import {
    initInstallPrompt,
    getInstallState,
    subscribeInstall,
    promptInstall,
    dismissInstall,
  } from '../lib/install.js';

  let state = $state(getInstallState());
  // Dismissal collapses the banner to an icon; expanding brings the banner
  // back without clearing the remembered dismissal.
  let expanded = $state(false);

  onMount(() => {
    initInstallPrompt();
    const refresh = () => {
      state = getInstallState();
    };
    refresh();
    return subscribeInstall(refresh);
  });

  const installable = $derived(state.canPrompt || state.isIos);
  const visible = $derived(!state.standalone && installable);
  const showBanner = $derived(visible && (expanded || !state.dismissed));

  function hideBanner() {
    expanded = false;
    dismissInstall();
  }
</script>

{#if visible}
  {#if showBanner}
    <div class="install-prompt" role="region" aria-label="Install Muaps">
      <div class="install-prompt__copy">
        {#if state.canPrompt}
          <p><strong>Install Muaps</strong> to keep your maps on this device and use them offline.</p>
        {:else}
          <p><strong>Install Muaps</strong> to keep your saved maps: tap Share, then <strong>Add to Home Screen</strong>.</p>
        {/if}
      </div>
      {#if state.canPrompt}
        <button type="button" class="install-prompt__action" onclick={promptInstall}>
          Install
        </button>
      {/if}
      <button
        type="button"
        class="install-prompt__dismiss"
        aria-label="Hide install prompt"
        onclick={hideBanner}
      >
        ×
      </button>
    </div>
  {:else}
    <div class="install-prompt-collapsed">
      <button
        type="button"
        class="install-prompt__icon"
        aria-label="Show install options"
        title="Show install options"
        onclick={() => (expanded = true)}
      >
        <svg
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3v11" />
          <path d="m7.5 9.5 4.5 4.5 4.5-4.5" />
          <path d="M5 19h14" />
        </svg>
      </button>
    </div>
  {/if}
{/if}

<style>
  .install-prompt {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: var(--space-3);
    margin-bottom: var(--space-5);
    padding: var(--space-3) var(--space-4);
    background: var(--surface-2);
    border: 1px solid var(--line);
    border-radius: 10px;
    color: var(--text);
    font-size: 0.82rem;
    line-height: 1.4;
  }

  .install-prompt__copy {
    flex: 1 1 16rem;
    min-width: 0;
  }

  .install-prompt__copy p {
    margin: 0;
  }

  .install-prompt__action {
    padding: 0.45rem 0.9rem;
    border: 0;
    border-radius: 7px;
    background: var(--accent);
    color: var(--accent-ink);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }

  .install-prompt__action:hover {
    filter: brightness(1.08);
  }

  .install-prompt__dismiss {
    padding: 0 0.25rem;
    border: 0;
    background: transparent;
    color: var(--muted);
    font-size: 1.25rem;
    line-height: 1;
    cursor: pointer;
  }

  .install-prompt__dismiss:hover {
    color: var(--text);
  }

  .install-prompt-collapsed {
    display: flex;
    justify-content: flex-end;
    margin-bottom: var(--space-4);
  }

  .install-prompt__icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2.75rem;
    height: 2.75rem;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 50%;
    background: var(--surface);
    color: var(--muted);
    line-height: 1;
    cursor: pointer;
    transition:
      color var(--dur-fast) var(--ease),
      border-color var(--dur-fast) var(--ease),
      transform var(--dur-fast) var(--ease);
  }

  .install-prompt__icon:hover {
    border-color: var(--accent);
    color: var(--accent);
  }

  .install-prompt__icon:active {
    transform: scale(0.96);
  }
</style>
