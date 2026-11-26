<script>
  import { driver } from '../stores/driver.svelte.js';
  import Icon from './Icon.svelte';
</script>

<section
  class="fixed inset-0 z-[100] flex items-center justify-center p-6 transition-all duration-[240ms]"
  style="background: radial-gradient(640px circle at 50% 35%, rgba(245, 166, 35, 0.06), transparent 65%), var(--bg-canvas);"
>
  <div class="w-full max-w-[460px] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[16px] pt-9 px-8 pb-8 flex flex-col items-center text-center shadow-[0_24px_64px_rgba(0,0,0,0.55)]">
    <div class="w-16 h-16 rounded-[14px] bg-[var(--bg-elevated)] border border-[var(--border-default)] flex items-center justify-center text-[var(--accent)] mb-5">
      <Icon name="keyboard" size={30} />
    </div>

    <h1 class="text-[20px] font-bold tracking-[-0.02em] text-[var(--text-primary)] mb-1.5">
      KB916L Pro {driver.isTauri ? 'Desktop' : 'WebHID'}
    </h1>
    <p class="text-[13px] text-[var(--text-secondary)] max-w-[340px] mb-6 leading-[1.55]">
      {driver.gateSubtitle}
    </p>

    <div class="inline-flex items-center gap-2 py-1.5 px-3 rounded-full bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[12px] font-medium text-[var(--text-secondary)] mb-6">
      <span
        class="status-dot"
        class:reconnecting={driver.gateMode === 'reconnecting'}
        class:error={driver.gateMode === 'error' || driver.gateMode === 'unsupported'}
      ></span>
      <span>{driver.gateStatusText}</span>
    </div>

    <div class="w-full flex flex-col gap-2.5">
      <button
        type="button"
        class="btn btn-primary btn-lg w-full"
        disabled={driver.gateBtnDisabled}
        onclick={() => driver.connectDevice()}
      >
        <Icon name="zap" size={16} />
        <span>{driver.gateBtnLabel}</span>
      </button>
    </div>

    <div class="mt-[22px] pt-4 border-t border-[var(--border-subtle)] w-full flex justify-center gap-[18px] font-mono text-[11px] text-[var(--text-muted)]">
      <span>VID 0x2E3C</span>
      <span>PID 0xC365</span>
      <span>8000 Hz Hall Effect</span>
    </div>
  </div>
</section>
