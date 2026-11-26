<script>
  import { driver } from '../../stores/driver.svelte.js';
  import { getKeyName, PRCS_MODELS, PRCS_PAIR_PALETTE } from '../../lib/config/key-definitions.js';
  import Icon from '../Icon.svelte';

  const QUICK_PAIRS = [
    { label: 'A + D (Yatay)', k1: 0x04, k2: 0x07, m: 0 },
    { label: 'W + S (Dikey)', k1: 0x1A, k2: 0x16, m: 0 },
    { label: 'Q + E (Peek)', k1: 0x14, k2: 0x08, m: 0 }
  ];
</script>

<section class="tab-fade">
  <div class="card">
    <div class="flex items-start justify-between gap-3 mb-3">
      <div class="flex flex-col gap-[3px]">
        <div class="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-2 flex-wrap">
          <Icon name="priorityBoth" size={16} class="text-[var(--accent)]" />
          <span>PRCS — Prioritized Rapid Counter-Strafing</span>
          <span class="chip font-mono">FN + R_Shift</span>
        </div>
        <p class="text-[12px] text-[var(--text-secondary)] leading-[1.5]">
          Zıt yönlü iki tuşa birlikte basıldığında donanım seviyesinde önceliklendirme uygular. Değişiklikler anında klavyeye yazılır.
        </p>
      </div>

      <label class="switch" data-tip="PRCS Donanımsal Anahtar">
        <input
          type="checkbox"
          checked={driver.prcsEnabled}
          onchange={(e) => driver.togglePrcsGlobal(e.currentTarget.checked)}
        />
        <span class="switch-track"></span>
      </label>
    </div>

    <!-- Yeni Çift Oluşturucu -->
    <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-md)] py-3 px-[14px] mb-3 flex flex-col gap-2.5">
      <div class="flex items-center gap-2.5 flex-wrap">
        <button
          type="button"
          class="key-picker"
          class:listening={driver.listeningTarget === 'prcs1'}
          data-tip="Tıklayıp klavyeden veya yukarıdaki düzenden tuş seçin"
          onclick={(e) => { e.stopPropagation(); driver.togglePickerTarget('prcs1'); }}
        >
          <span class="text-[10px] font-bold tracking-[0.06em] text-[var(--text-muted)]">TUŞ 1</span>
          <span class="font-mono font-bold" style={driver.listeningTarget === 'prcs1' ? 'color:var(--accent);font-size:12px;' : 'color:var(--text-primary);font-size:14px;'}>
            {driver.listeningTarget === 'prcs1' ? 'Tuş Seçin...' : getKeyName(driver.prcsKey1)}
          </span>
        </button>

        <span class="text-[var(--text-muted)] font-bold text-[16px]">+</span>

        <button
          type="button"
          class="key-picker"
          class:listening={driver.listeningTarget === 'prcs2'}
          data-tip="Tıklayıp klavyeden veya yukarıdaki düzenden tuş seçin"
          onclick={(e) => { e.stopPropagation(); driver.togglePickerTarget('prcs2'); }}
        >
          <span class="text-[10px] font-bold tracking-[0.06em] text-[var(--text-muted)]">TUŞ 2</span>
          <span class="font-mono font-bold" style={driver.listeningTarget === 'prcs2' ? 'color:var(--accent);font-size:12px;' : 'color:var(--text-primary);font-size:14px;'}>
            {driver.listeningTarget === 'prcs2' ? 'Tuş Seçin...' : getKeyName(driver.prcsKey2)}
          </span>
        </button>

        <button
          type="button"
          class="btn btn-primary ml-auto h-[44px] px-[18px]"
          onclick={() => driver.addPairDirect(driver.prcsKey1, driver.prcsKey2, driver.selectedBuilderModel)}
        >
          <Icon name="plus" size={15} />
          <span>Ekle ve Uygula</span>
        </button>
      </div>

      <div>
        <span class="field-label">Öncelik Davranışı</span>
        <div class="grid grid-cols-4 gap-2 max-[820px]:grid-cols-2">
          {#each PRCS_MODELS as m}
            {@const active = driver.selectedBuilderModel === m.id}
            <button type="button" class="priority-card" class:active onclick={() => { driver.selectedBuilderModel = m.id; }}>
              <div class="priority-card-head">
                <Icon name={m.icon} size={13} class={active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'} />
                <span>{m.title}</span>
              </div>
              <div class="text-[10.5px] text-[var(--text-muted)] leading-[1.3]">{m.desc}</div>
            </button>
          {/each}
        </div>
      </div>

      <div class="flex flex-wrap gap-1.5 items-center">
        <span class="text-[11px] text-[var(--text-muted)] mr-1">Hızlı Ekle:</span>
        {#each QUICK_PAIRS as q}
          <button type="button" class="preset-pill" onclick={() => driver.addPairDirect(q.k1, q.k2, q.m)}>{q.label}</button>
        {/each}
      </div>
    </div>

    <div class="flex items-center justify-between mb-2.5">
      <span class="text-[13px] font-semibold text-[var(--text-primary)]">Aktif Donanım Çiftleri</span>
      <span class="chip font-mono">{driver.prcsPairs.length} / 20</span>
    </div>

    <div class="flex flex-col gap-1.5 max-h-[210px] overflow-y-auto">
      {#if driver.prcsPairs.length === 0}
        <div class="bg-[var(--bg-input)] border border-dashed border-[var(--border-default)] rounded-[var(--radius-md)] py-6 px-4 text-center text-[var(--text-muted)] text-[13px]">
          Kayıtlı PRCS çifti bulunmuyor. Yukarıdan yeni bir tuş çifti eklediğinizde doğrudan klavyeye yazılır.
        </div>
      {:else}
        {#each driver.prcsPairs as pair, idx}
          {@const color = PRCS_PAIR_PALETTE[idx % PRCS_PAIR_PALETTE.length]}
          <div
            class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-[7px] px-[11px] flex items-center justify-between gap-3 flex-wrap hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] transition-all"
            role="listitem"
            onmouseenter={() => driver.setPrcsHover(idx)}
            onmouseleave={() => driver.setPrcsHover(-1)}
          >
            <div class="flex items-center gap-[9px]">
              <span class="w-2 h-2 rounded-full shrink-0" style={`background:${color};`}></span>
              <span class="font-mono text-[11px] font-bold text-[var(--text-muted)] min-w-[24px]">P{idx + 1}</span>
              <span class="font-mono text-[12px] font-bold text-[var(--text-primary)] bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-[5px] py-1 px-2.5 min-w-[36px] text-center">
                {getKeyName(pair.key1)}
              </span>
              <span class="text-[var(--text-muted)]">+</span>
              <span class="font-mono text-[12px] font-bold text-[var(--text-primary)] bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-[5px] py-1 px-2.5 min-w-[36px] text-center">
                {getKeyName(pair.key2)}
              </span>
            </div>

            <div class="flex items-center gap-2.5">
              <div class="inline-flex bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[6px] p-[2px] gap-[2px]">
                {#each PRCS_MODELS as m}
                  <button
                    type="button"
                    class="pair-mode-btn"
                    class:active={pair.model === m.id}
                    data-tip={`${m.title}: ${m.desc}`}
                    onclick={() => driver.updatePairModel(idx, m.id)}
                  >
                    {m.short}
                  </button>
                {/each}
              </div>
              <button type="button" class="btn-icon-del" data-tip="Çifti kaldır" onclick={() => driver.removePair(idx)}>
                <Icon name="trash" size={14} />
              </button>
            </div>
          </div>
        {/each}
      {/if}
    </div>
  </div>
</section>
