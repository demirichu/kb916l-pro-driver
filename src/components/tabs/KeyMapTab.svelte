<script>
  import { driver } from '../../stores/driver.svelte.js';
  import { KB916L_KEYS } from '../../lib/config/keyboard-layout.js';
  import { KEYMAP_CATEGORIES, getKeyName } from '../../lib/config/key-definitions.js';
  import { KEYMAP_LAYER_DEFAULT, KEYMAP_LAYER_FN } from '../../lib/hid/protocol.js';
  import { showToast } from '../../lib/ui/terminal-logger.js';
  import Icon from '../Icon.svelte';

  const MODS = [
    { code: 0xE0, label: 'Ctrl' },
    { code: 0xE1, label: 'Shift' },
    { code: 0xE2, label: 'Alt' },
    { code: 0xE3, label: 'Win' }
  ];

  let keyObj = $derived(driver.selectedKeyMapId ? KB916L_KEYS.find(k => k.id === driver.selectedKeyMapId) : null);
  let activeBindings = $derived(driver.getActiveKeyMapBindings());
  let advOnKey = $derived(keyObj && driver.activeKeyMapLayer === KEYMAP_LAYER_DEFAULT ? driver.getRulesByKeyId()[keyObj.id] : null);
  let currentBind = $derived(keyObj ? activeBindings[keyObj.id] : null);
  let activeCat = $derived(KEYMAP_CATEGORIES.find(c => c.id === driver.activeKeyMapCat) || KEYMAP_CATEGORIES[0]);

  let origDisplay = $derived(!keyObj ? '—' : `${driver.activeKeyMapLayer === KEYMAP_LAYER_FN ? 'FN + ' : ''}${keyObj.label || 'Space'}`);
  let assignedDisplay = $derived(!keyObj ? 'Tuş Seçin' : advOnKey ? `${advOnKey.type.toUpperCase()} (${advOnKey.summary})` : (currentBind ? currentBind.label : 'Varsayılan'));
  let comboPreview = $derived([...driver.comboMods].map(c => getKeyName(c).replace('L_', '')).concat(getKeyName(driver.comboKeyScancode)).join(' + '));
</script>

<section class="tab-fade">
  <div class="grid grid-cols-[310px_1fr] gap-[18px] items-start max-[1060px]:grid-cols-1">
    <!-- Sol Kart: Katman, Seçili Tuş & Kombinasyon -->
    <div class="card">
      <div class="mb-2.5">
        <div class="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-2">
          <Icon name="grid" size={16} class="text-[var(--accent)]" />
          <span>Tuş & Katman</span>
        </div>
        <p class="text-[12px] text-[var(--text-secondary)] leading-[1.5] mt-[3px]">
          Düzenlemek istediğiniz katmanı ve tuşu seçin. Değişiklikler klavye belleğine yazılır.
        </p>
      </div>

      <div class="seg-bar mb-3">
        <button type="button" class="seg-btn" class:active={driver.activeKeyMapLayer === KEYMAP_LAYER_DEFAULT} onclick={() => driver.switchKeyMapLayer(KEYMAP_LAYER_DEFAULT)}>
          Varsayılan (L0)
        </button>
        <button type="button" class="seg-btn" class:active={driver.activeKeyMapLayer === KEYMAP_LAYER_FN} onclick={() => driver.switchKeyMapLayer(KEYMAP_LAYER_FN)}>
          FN Katmanı
        </button>
      </div>

      <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-md)] p-4 flex flex-col gap-[14px]">
        <div class="flex items-center justify-between gap-2.5">
          <div class="flex-1 bg-[var(--bg-surface)] border border-[var(--border-default)] rounded-[var(--radius-sm)] p-2.5 text-center">
            <div class="text-[10px] font-bold tracking-[0.06em] text-[var(--text-muted)] uppercase mb-1">Fiziksel</div>
            <div class="font-mono text-[14px] font-bold text-[var(--text-primary)]">{origDisplay}</div>
          </div>

          <Icon name="dirRight" size={16} class="text-[var(--text-muted)]" />

          <div
            class="flex-1 rounded-[var(--radius-sm)] p-2.5 text-center border"
            style={(currentBind || advOnKey)
              ? 'border-color:var(--accent-border);background:var(--accent-soft);'
              : 'border-color:var(--border-default);background:var(--bg-surface);'}
          >
            <div class="text-[10px] font-bold tracking-[0.06em] text-[var(--text-muted)] uppercase mb-1">Atanan</div>
            <div class="font-mono text-[14px] font-bold" style={(currentBind || advOnKey) ? 'color:var(--accent);' : 'color:var(--text-primary);'}>
              {assignedDisplay}
            </div>
          </div>
        </div>

        <button
          type="button"
          class={`btn w-full ${driver.listeningKeyMapBind ? 'btn-primary' : 'btn-secondary'}`}
          disabled={!keyObj}
          onclick={() => {
            if (!keyObj) return showToast('Önce yukarıdaki klavyeden bir tuş seçin.', 'info', 2000);
            const next = !driver.listeningKeyMapBind;
            driver.cancelAllKeyListening();
            driver.listeningKeyMapBind = next;
          }}
        >
          <Icon name="keyboard" size={15} />
          <span>{driver.listeningKeyMapBind ? 'Atanacak Tuşa Basın...' : 'Klavyeden Tek Tuş Ata'}</span>
        </button>

        <!-- Özel Kombinasyon (Maks 3 Tuş) -->
        <div class="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] p-2.5 flex flex-col gap-2">
          <span class="field-label !mb-0">Özel Kombinasyon (Maks. 3 Tuş)</span>
          <div class="grid grid-cols-4 gap-[5px]">
            {#each MODS as m}
              {@const active = driver.comboMods.has(m.code)}
              <button type="button" class="mod-pill" class:active onclick={() => driver.toggleComboMod(m.code)}>
                {m.label}
              </button>
            {/each}
          </div>

          <div class="flex gap-1.5 items-center">
            <button
              type="button"
              class={`btn btn-sm flex-1 ${driver.listeningComboKey ? 'btn-primary' : 'btn-secondary'}`}
              onclick={() => {
                const next = !driver.listeningComboKey;
                driver.cancelAllKeyListening();
                driver.listeningComboKey = next;
              }}
            >
              <span>{driver.listeningComboKey ? 'Tuşa Basın...' : `Tuş: ${getKeyName(driver.comboKeyScancode)}`}</span>
            </button>
            <button type="button" class="btn btn-primary btn-sm" disabled={!keyObj} onclick={() => driver.applyCurrentComboBinding()}>
              Uygula
            </button>
          </div>
          <div class="font-mono text-[11px] text-[var(--text-muted)] text-center">Önizleme: {comboPreview}</div>
        </div>

        <div class="flex gap-2">
          <button type="button" class="btn btn-secondary btn-sm flex-1" disabled={!(currentBind || advOnKey)} onclick={() => driver.resetSelectedKeyMap()}>
            Tuşu Sıfırla
          </button>
          <button type="button" class="btn btn-danger-outline btn-sm flex-1" onclick={() => driver.resetAllKeyMaps()}>
            Fabrika Sıfırla
          </button>
        </div>
      </div>
    </div>

    <!-- Sağ Kart: İşlev Paleti -->
    <div class="card">
      <div class="flex items-start justify-between gap-3 mb-3">
        <div>
          <div class="text-[15px] font-bold text-[var(--text-primary)]">İşlev Seçimi</div>
          <p class="text-[12px] text-[var(--text-secondary)] leading-[1.5] mt-[3px]">
            Seçili tuşa atanan işlevler anında klavye belleğine yazılır.
          </p>
        </div>

        {#if driver.keymapSyncState === 'writing'}
          <span class="chip chip-accent"><Icon name="refresh" size={12} /><span>Yazılıyor...</span></span>
        {:else if driver.keymapSyncState === 'error'}
          <span class="chip"><Icon name="alert" size={12} /><span>Yazılamadı</span></span>
        {:else if driver.keymapSyncState === 'saved'}
          <span class="chip chip-emerald"><Icon name="check" size={12} /><span>Klavyeye Yazıldı</span></span>
        {:else}
          <span class="chip chip-emerald"><Icon name="check" size={12} /><span>Donanım Hazır</span></span>
        {/if}
      </div>

      <div class="seg-bar mb-[14px]">
        {#each KEYMAP_CATEGORIES as cat}
          <button type="button" class="seg-btn" class:active={driver.activeKeyMapCat === cat.id} onclick={() => { driver.activeKeyMapCat = cat.id; }}>
            {cat.label}
          </button>
        {/each}
      </div>

      <div class="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-[7px] max-h-[248px] overflow-y-auto pr-[2px]">
        {#each activeCat.items as item}
          {@const locked = !!item.locked && !driver.isTauri}
          {@const active = currentBind && currentBind.id === item.id}
          <button
            type="button"
            class="bind-chip"
            class:active
            class:is-locked={locked}
            class:is-no-key={!driver.selectedKeyMapId && !locked}
            data-tip={locked ? (item.lockReason || 'Masaüstü uygulaması gerektirir') : item.desc}
            data-tip-icon={locked ? 'lock' : undefined}
            onclick={() => {
              if (locked) showToast(item.lockReason || 'Bu özellik için masaüstü uygulaması gereklidir.', 'warn');
              else driver.applyKeyMapBinding(item);
            }}
          >
            <span class="bind-chip-name">{item.label}</span>
            <span class="font-mono text-[10px] text-[var(--text-muted)]">{item.desc}</span>
          </button>
        {/each}
      </div>

      {#if driver.activeKeyMapLayer === KEYMAP_LAYER_FN}
        <div class="info-note mt-3">
          <Icon name="info" size={15} class="text-[var(--accent)] mt-[1px]" />
          <span>Kırmızı çerçeveli 27 tuş (F1–F12, ESC, ok tuşları vb.) FN katmanında donanımsal olarak kilitlidir ve değiştirilemez.</span>
        </div>
      {/if}
    </div>
  </div>
</section>
