<script>
  import { driver } from '../stores/driver.svelte.js';
  import Icon from './Icon.svelte';

  let tipEl = $state(null);

  $effect(() => {
    const { visible, text, x: cx, y: cy } = driver.tooltip;
    if (!tipEl || !visible || !text) return;
    const pad = 14;
    const w = tipEl.offsetWidth || 160;
    const h = tipEl.offsetHeight || 34;
    let x = cx + pad;
    let y = cy + pad;
    if (x + w > window.innerWidth - 10) x = cx - w - 12;
    if (y + h > window.innerHeight - 10) y = cy - h - 12;
    x = Math.max(10, Math.round(x));
    y = Math.max(10, Math.round(y));
    tipEl.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  });
</script>

<!-- Hardware Busy Lock Overlay -->
<div
  class="fixed inset-0 z-[800] bg-[#09090b]/52 backdrop-blur-[2px] flex items-center justify-center transition-all duration-[140ms]"
  class:opacity-100={driver.busyLocked}
  class:visible={driver.busyLocked}
  class:pointer-events-auto={driver.busyLocked}
  class:cursor-wait={driver.busyLocked}
  class:opacity-0={!driver.busyLocked}
  class:invisible={!driver.busyLocked}
  class:pointer-events-none={!driver.busyLocked}
  aria-live="polite"
>
  <div class="inline-flex items-center gap-3 bg-[var(--bg-surface)] border border-[var(--accent-border)] rounded-[12px] py-[14px] px-[22px] shadow-[0_20px_56px_rgba(0,0,0,0.65)] text-[13px] font-semibold text-[var(--text-primary)]">
    <span class="hw-spinner"></span>
    <span>{driver.busyText}</span>
  </div>
</div>

<!-- Cursor-Following Live Tooltip -->
<div
  bind:this={tipEl}
  class="fixed left-0 top-0 z-[950] pointer-events-none inline-flex items-center gap-[7px] py-1.5 px-[11px] rounded-[7px] bg-[#14161d] border border-[var(--accent-border)] text-[var(--text-primary)] text-[12px] font-medium leading-[1.35] w-max max-w-[360px] shadow-[0_10px_28px_rgba(0,0,0,0.58)] transition-opacity duration-[110ms]"
  class:opacity-100={driver.tooltip.visible}
  class:visible={driver.tooltip.visible}
  class:opacity-0={!driver.tooltip.visible}
  class:invisible={!driver.tooltip.visible}
  style="will-change: transform;"
  role="tooltip"
>
  {#if driver.tooltip.icon === 'lock'}
    <Icon name="lockSmall" size={13} class="text-[var(--accent)] shrink-0" />
  {/if}
  <span class="break-words">{driver.tooltip.text}</span>
</div>

<!-- Toast Container -->
<div class="fixed bottom-[22px] right-6 z-[900] flex flex-col gap-2 pointer-events-none">
  {#each driver.toasts as t (t.id)}
    <div
      class="toast-anim pointer-events-auto flex items-center gap-2.5 bg-[var(--bg-elevated)] border border-[var(--border-default)] border-l-[3px] text-[var(--text-primary)] py-2.5 px-[14px] rounded-[var(--radius-sm)] text-[13px] font-medium shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
      style={`border-left-color: ${t.type === 'success' ? 'var(--emerald)' : t.type === 'error' ? 'var(--danger)' : 'var(--accent)'};`}
    >
      <span style={`color: ${t.type === 'success' ? 'var(--emerald)' : t.type === 'error' ? 'var(--danger)' : 'var(--accent)'}; display:flex;`}>
        <Icon name={t.type === 'success' ? 'check' : t.type === 'error' ? 'alert' : 'info'} size={15} />
      </span>
      <span>{t.msg}</span>
    </div>
  {/each}
</div>

<!-- Factory Reset Confirmation Modal (Opcode 0x14 Subcmd 0x03) -->
{#if driver.factoryResetModalOpen}
  <div
    class="fixed inset-0 z-[850] bg-[#09090b]/72 backdrop-blur-[4px] flex items-center justify-center p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="factoryResetTitle"
    onclick={(e) => { if (e.target === e.currentTarget) driver.closeFactoryResetModal(); }}
    onkeydown={(e) => { if (e.key === 'Escape') driver.closeFactoryResetModal(); }}
  >
    <div class="w-full max-w-[420px] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[14px] p-6 shadow-[0_24px_64px_rgba(0,0,0,0.65)] flex flex-col gap-4">
      <div class="flex items-start gap-3">
        <div class="w-10 h-10 rounded-[10px] bg-[var(--danger-soft)] border border-[rgba(239,68,68,0.35)] text-[var(--danger)] flex items-center justify-center shrink-0">
          <Icon name="alert" size={20} />
        </div>
        <div class="flex flex-col gap-1">
          <h3 id="factoryResetTitle" class="text-[15px] font-bold text-[var(--text-primary)]">
            Donanımsal Fabrika Sıfırlama
          </h3>
          <p class="text-[12.5px] text-[var(--text-secondary)] leading-[1.5]">
            Klavyenin Flash belleğindeki tüm <strong>KeyMap (L0/FN)</strong>, <strong>DKS/MT</strong>, <strong>PRCS / Snap Tap</strong> ve özel <strong>RGB</strong> ayarları kalıcı olarak silinecek.
          </p>
        </div>
      </div>

      <div class="info-note">
        <Icon name="info" size={14} class="text-[var(--accent)] mt-[1px]" />
        <span>LED'ler ~0.5 saniyeliğine sönüp fabrika gökkuşağı modunda yeniden yanar; USB bağlantısı kopmaz. Kayıtlı tarayıcı/uygulama profilleriniz silinmez.</span>
      </div>

      <div class="flex items-center justify-end gap-2 pt-1">
        <button type="button" class="btn btn-secondary btn-sm" onclick={() => driver.closeFactoryResetModal()}>
          İptal
        </button>
        <button
          type="button"
          class="btn btn-sm"
          style="background:var(--danger);color:#fff;font-weight:700;"
          onclick={() => driver.confirmFactoryReset()}
        >
          <Icon name="refresh" size={14} />
          <span>Evet, Sıfırla</span>
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- Sol Işık Barı vs Canlı Efekt Onay Modalı -->
{#if driver.liveZone1ModalOpen}
  <div
    class="fixed inset-0 z-[860] bg-[#09090b]/72 backdrop-blur-[4px] flex items-center justify-center p-4"
    role="dialog"
    aria-modal="true"
    aria-labelledby="zone1LiveTitle"
    onclick={(e) => { if (e.target === e.currentTarget) driver.cancelZone1Modal(); }}
    onkeydown={(e) => { if (e.key === 'Escape') driver.cancelZone1Modal(); }}
  >
    <div class="w-full max-w-[440px] bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[14px] p-6 shadow-[0_24px_64px_rgba(0,0,0,0.65)] flex flex-col gap-4">
      <div class="flex items-start gap-3">
        <div class="w-10 h-10 rounded-[10px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] flex items-center justify-center shrink-0">
          <Icon name="spark" size={20} />
        </div>
        <div class="flex flex-col gap-1">
          <h3 id="zone1LiveTitle" class="text-[15px] font-bold text-[var(--text-primary)]">
            Canlı efekt kapatılsın mı?
          </h3>
          <p class="text-[12.5px] text-[var(--text-secondary)] leading-[1.5]">
            Aktif <strong>Canlı RGB</strong> efekti şu anda <strong>Sol Işık Barı</strong>'nı da yönetiyor. Yaptığınız bar ayarını hemen görmek için canlı efektin kapatılması gerekir.
          </p>
        </div>
      </div>

      <div class="info-note">
        <Icon name="info" size={14} class="text-[var(--accent)] mt-[1px]" />
        <span>İsterseniz canlı efekti kapatmadan sadece donanımın onboard belleğine kaydedebilirsiniz; canlı efekt durdurulduğunda bu bar ayarı otomatik devreye girer.</span>
      </div>

      <div class="flex items-center justify-end gap-2 flex-wrap pt-1">
        <button type="button" class="btn btn-ghost btn-sm" onclick={() => driver.cancelZone1Modal()}>
          İptal
        </button>
        <button type="button" class="btn btn-secondary btn-sm" onclick={() => driver.confirmZone1KeepLive()}>
          Sadece Kaydet (Canlı Sürsün)
        </button>
        <button type="button" class="btn btn-primary btn-sm" onclick={() => driver.confirmZone1StopLive()}>
          Canlı Efekti Kapat
        </button>
      </div>
    </div>
  </div>
{/if}
