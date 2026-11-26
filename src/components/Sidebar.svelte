<script>
  import { driver } from '../stores/driver.svelte.js';
  import Icon from './Icon.svelte';

  let newProfileName = $state('');
  let editingExeId = $state(null);
  let exeDraft = $state('');
  let fileInputEl = $state(null);

  const NAV_ITEMS = [
    { id: 'performance', label: 'Performans', icon: 'gauge' },
    { id: 'prcs', label: 'PRCS / Snap Tap', icon: 'priorityBoth' },
    { id: 'advanced', label: 'DKS / MT / TGL', icon: 'layers', badge: () => driver.seniorRules.length },
    { id: 'keymap', label: 'Tuş Atama', icon: 'grid', badge: () => driver.totalKeyMapCount },
    { id: 'lighting', label: 'RGB Aydınlatma', icon: 'sun' },
    { id: 'winlock', label: 'WinLock Ayarları', icon: 'lock' },
    { id: 'misc', label: 'Oyunlar', icon: 'gamepad' }
  ];

  function submitProfile() {
    if (!newProfileName.trim()) return;
    driver.createProfile(newProfileName);
    newProfileName = '';
  }

  function shortUuid(u) {
    return u.length > 12 ? `${u.slice(0, 6)}...${u.slice(-4)}` : u;
  }
</script>

<aside class="bg-[var(--bg-sidebar)] border-r border-[var(--border-subtle)] flex flex-col py-[18px] px-[14px] sticky top-0 h-screen overflow-y-auto max-[760px]:relative max-[760px]:h-auto max-[760px]:border-r-0 max-[760px]:border-b">
  <!-- Brand Header -->
  <div class="flex items-center gap-[11px] px-2 pt-1 pb-[18px] border-b border-[var(--border-subtle)] mb-4">
    <div class="w-[34px] h-[34px] rounded-[8px] bg-[var(--accent-soft)] border border-[var(--accent-border)] text-[var(--accent)] flex items-center justify-center shrink-0">
      <Icon name="keyboard" size={18} />
    </div>
    <div class="flex flex-col min-w-0">
      <span class="text-[14px] font-bold tracking-[-0.01em] text-[var(--text-primary)]">KB916L Pro</span>
      <span class="text-[11px] font-mono text-[var(--text-muted)]">{driver.isTauri ? 'Desktop Driver' : 'WebHID Driver'}</span>
    </div>
  </div>

  <!-- Device Status Pill Card -->
  <div class="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[var(--radius-md)] py-2.5 px-3 mb-[18px] flex flex-col gap-[7px]">
    <div class="flex items-center justify-between gap-2">
      <div class="flex items-center gap-[7px] text-[12px] font-semibold text-[var(--text-primary)] min-w-0">
        <span class="status-dot connected"></span>
        <span class="truncate">{driver.deviceName}</span>
      </div>
      <span class="font-mono text-[11px] font-semibold text-[var(--accent)] bg-[var(--accent-soft)] py-[2px] px-[7px] rounded-[4px] shrink-0">
        {driver.hardwarePollingRate} Hz
      </span>
    </div>

    <div class="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
      <span
        class="w-1.5 h-1.5 rounded-full bg-[var(--emerald)] opacity-70 shrink-0 transition-all duration-200"
        style={driver.watchdogPulse === 'changed'
          ? 'background:var(--accent);transform:scale(1.6);opacity:1;'
          : driver.watchdogPulse === 'tick'
            ? 'transform:scale(1.45);opacity:1;'
            : ''}
      ></span>
      <span>{driver.watchdogLabel}</span>
    </div>

    <div class="flex items-center justify-between font-mono text-[10.5px] text-[var(--text-muted)] pt-1 border-t border-[var(--border-subtle)]">
      <span>Firmware</span>
      <span data-tip={driver.fwVersionTitle}>{driver.fwVersion}</span>
    </div>

    {#if driver.fwBuildDate}
      <div class="flex items-center justify-between font-mono text-[10.5px] text-[var(--text-muted)] pt-1 border-t border-[var(--border-subtle)]">
        <span>Derleme</span>
        <span class="text-[10px]" data-tip={`Derleme: ${driver.fwBuildDate}`}>{driver.fwBuildDate}</span>
      </div>
    {/if}

    {#if driver.deviceUuid}
      <div class="flex items-center justify-between font-mono text-[10.5px] text-[var(--text-muted)] pt-1 border-t border-[var(--border-subtle)]">
        <span>UUID</span>
        <button
          type="button"
          class="text-[9.5px] tracking-[-0.2px] cursor-pointer hover:text-[var(--accent)] transition-colors bg-transparent border-0 text-inherit p-0"
          data-tip={`Cihaz UUID: ${driver.deviceUuid} (Kopyalamak için tıkla)`}
          onclick={() => driver.copyUuid()}
        >
          {shortUuid(driver.deviceUuid)}
        </button>
      </div>
    {/if}
  </div>

  <!-- Navigation -->
  <div class="text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)] px-2.5 mb-2">
    Klavye Yapılandırma
  </div>
  <nav class="flex flex-col gap-1 flex-1">
    {#each NAV_ITEMS as item}
      {@const active = driver.activeTab === item.id}
      {@const count = item.badge ? item.badge() : 0}
      <button type="button" class="nav-btn" class:active onclick={() => driver.switchTab(item.id)}>
        <Icon name={item.icon} size={16} class={active ? 'text-[var(--accent)] opacity-100' : 'opacity-78'} />
        <span>{item.label}</span>
        {#if count > 0}
          <span class="ml-auto font-mono text-[10px] font-bold py-[1px] px-1.5 rounded-full bg-[var(--accent-soft)] text-[var(--accent)]">
            {count}
          </span>
        {/if}
      </button>
    {/each}

    {#if driver.isTauri}
      {@const settingsActive = driver.activeTab === 'settings'}
      <div class="h-px bg-[var(--border-subtle)] my-1.5 mx-1"></div>
      <button type="button" class="nav-btn" class:active={settingsActive} onclick={() => driver.switchTab('settings')}>
        <Icon name="sliders" size={16} class={settingsActive ? 'text-[var(--accent)] opacity-100' : 'opacity-78'} />
        <span>Uygulama Ayarları</span>
      </button>
    {/if}
  </nav>

  <!-- Profiles Quick-Swap -->
  <div class="mt-3 pt-3 border-t border-[var(--border-subtle)] flex flex-col gap-[7px]">
    <div class="flex items-center justify-between px-1">
      <span class="text-[10px] font-bold uppercase tracking-[0.08em] text-[var(--text-muted)]">Profiller</span>
    </div>

    <div class="flex flex-col gap-1 max-h-[152px] overflow-y-auto">
      {#if driver.profileStore.profiles.length === 0}
        <div class="text-[11px] text-[var(--text-muted)] py-1.5 px-2 bg-[var(--bg-surface)] border border-dashed border-[var(--border-subtle)] rounded-[var(--radius-sm)] text-center">
          Kayıtlı profil yok — aşağıdan isim yazıp mevcut ayarları kaydedin.
        </div>
      {:else}
        {#each driver.profileStore.profiles as prof (prof.id)}
          {@const isActive = driver.profileStore.activeProfileId === prof.id}
          <div class="flex flex-col gap-1">
            <div class="profile-item" class:active={isActive}>
              <button
                type="button"
                class="flex-1 min-w-0 bg-transparent border-0 text-[var(--text-primary)] text-[12px] font-semibold text-left cursor-pointer py-1 px-[2px] flex items-center gap-1.5 overflow-hidden"
                data-tip={prof.autoApps ? `"${prof.name}" (Otomatik: ${prof.autoApps})` : `"${prof.name}" profilini tek tıkla klavyeye uygula`}
                onclick={() => driver.quickSwapProfile(prof.id)}
              >
                <span
                  class="w-1.5 h-1.5 rounded-full shrink-0"
                  style={isActive ? 'background:var(--accent);box-shadow:0 0 6px rgba(245,166,35,0.55);' : 'background:var(--border-strong);'}
                ></span>
                <span class="truncate">{prof.name}</span>
                {#if prof.autoApps}
                  <span class="text-[9px] font-mono text-[var(--cyan)] shrink-0">.exe</span>
                {/if}
              </button>
              {#if driver.isTauri}
                <button
                  type="button"
                  class="w-6 h-6 rounded-[5px] border-0 bg-transparent cursor-pointer flex items-center justify-center shrink-0 hover:bg-[var(--bg-hover)]"
                  class:text-[var(--cyan)]={!!prof.autoApps}
                  class:text-[var(--text-muted)]={!prof.autoApps}
                  data-tip="Otomatik .exe eşleştir (örn. valorant.exe)"
                  onclick={() => {
                    if (editingExeId === prof.id) { editingExeId = null; }
                    else { editingExeId = prof.id; exeDraft = prof.autoApps || ''; }
                  }}
                >
                  <Icon name="zap" size={11} />
                </button>
              {/if}
              <button
                type="button"
                class="w-6 h-6 rounded-[5px] border-0 bg-transparent text-[var(--text-muted)] cursor-pointer flex items-center justify-center shrink-0 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                data-tip="Mevcut ayarları bu profilin üzerine yaz"
                onclick={() => driver.overwriteProfile(prof.id)}
              >
                <Icon name="check" size={12} />
              </button>
              <button
                type="button"
                class="w-6 h-6 rounded-[5px] border-0 bg-transparent text-[var(--text-muted)] cursor-pointer flex items-center justify-center shrink-0 hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                data-tip="Profili sil"
                onclick={() => driver.deleteProfile(prof.id)}
              >
                <Icon name="trash" size={12} />
              </button>
            </div>
            {#if editingExeId === prof.id}
              <div class="flex gap-1 items-center px-1">
                <input
                  type="text"
                  class="text-input !py-[4px] !px-2 !text-[11px]"
                  placeholder="valorant.exe, cs2.exe"
                  bind:value={exeDraft}
                  onkeydown={(e) => {
                    if (e.key === 'Enter') { e.preventDefault(); driver.setProfileAutoApps(prof.id, exeDraft); editingExeId = null; }
                    else if (e.key === 'Escape') editingExeId = null;
                  }}
                />
                <button
                  type="button"
                  class="btn btn-primary btn-sm !py-[4px] !px-2 !text-[11px]"
                  onclick={() => { driver.setProfileAutoApps(prof.id, exeDraft); editingExeId = null; }}
                >
                  Kaydet
                </button>
              </div>
            {/if}
          </div>
        {/each}
      {/if}
    </div>
  <div class="flex gap-[5px] items-center pt-1.5 border-t border-[var(--border-subtle)]">
      <input
        type="text"
        class="text-input !py-[5px] !px-2 !text-[12px] !font-sans"
        maxlength="24"
        placeholder="Yeni profil adı..."
        bind:value={newProfileName}
        onkeydown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); submitProfile(); }
        }}
      />
      <button
        type="button"
        class="btn btn-primary btn-sm !py-[5px] !px-[9px] shrink-0"
        disabled={!newProfileName.trim()}
        onclick={submitProfile}
      >
        Ekle
      </button>
    </div>
  </div>

  <!-- Footer -->
  <div class="mt-2 pt-3 border-t border-[var(--border-subtle)] flex flex-col gap-2">
    <div class="grid grid-cols-2 gap-1.5">
      <button type="button" class="btn btn-secondary btn-sm" data-tip="Tüm ayarları JSON olarak yedekle" onclick={() => driver.exportProfileJson()}>
        Dışa Aktar
      </button>
      <button type="button" class="btn btn-secondary btn-sm" data-tip="JSON profil yedeğini yükle" onclick={() => fileInputEl?.click()}>
        İçe Aktar
      </button>
    </div>
    <input
      bind:this={fileInputEl}
      type="file"
      accept=".json,application/json"
      class="hidden"
      onchange={(e) => {
        const f = e.currentTarget.files?.[0];
        if (f) driver.importProfileJson(f);
        e.currentTarget.value = '';
      }}
    />
    <button
      type="button"
      class="btn btn-danger-outline btn-sm w-full"
      data-tip="Klavyeyi fabrika ayarlarına sıfırla"
      onclick={() => driver.openFactoryResetModal()}
    >
      <Icon name="refresh" size={14} />
      <span>Fabrika Sıfırla</span>
    </button>
    <button type="button" class="btn btn-ghost btn-sm w-full" onclick={() => driver.disconnectDevice()}>
      <Icon name="logout" size={15} />
      <span>Bağlantıyı Kes</span>
    </button>
  </div>
</aside>
