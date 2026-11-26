<script>
  import { driver } from '../../stores/driver.svelte.js';
  import { KB916L_KEYS } from '../../lib/config/keyboard-layout.js';
  import { getKeyName } from '../../lib/config/key-definitions.js';
  import Icon from '../Icon.svelte';

  let selKey = $derived(driver.advSelectedKeyId ? KB916L_KEYS.find(k => k.id === driver.advSelectedKeyId) : null);
  let hasTarget = $derived(!!selKey);
  let keyLabel = $derived(selKey ? (selKey.label || 'Space') : 'Seçilmedi');

  function onTopChange(val) {
    let top = parseFloat(val);
    if (top >= driver.dksDraft.bottomMm) {
      driver.dksDraft.bottomMm = Math.min(4.0, Number((top + 0.2).toFixed(1)));
    }
    driver.dksDraft.topMm = top;
  }

  function onBotChange(val) {
    let bot = parseFloat(val);
    if (bot <= driver.dksDraft.topMm) {
      driver.dksDraft.topMm = Math.max(0.2, Number((bot - 0.2).toFixed(1)));
    }
    driver.dksDraft.bottomMm = bot;
  }
</script>

<section class="tab-fade">
  <div class="grid grid-cols-[1.38fr_1fr] gap-4 items-start max-[1060px]:grid-cols-1">
    <!-- Sol Kart: DKS & MT Oluşturucu -->
    <div class="card">
      <div class="mb-2.5">
        <div class="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-2">
          <Icon name="layers" size={16} class="text-[var(--accent)]" />
          <span>DKS, Mod-Tap &amp; TGL Oluşturucu</span>
        </div>
        <p class="text-[12px] text-[var(--text-secondary)] leading-[1.5] mt-[3px]">
          Yukarıdaki klavyeden hedef tuşu seçin; DKS veya MT kuralını doğrudan klavyeye yazın.
        </p>
      </div>

      <!-- Hedef Tuş Çubuğu -->
      <div
        class="flex items-center justify-between gap-2.5 rounded-[var(--radius-sm)] py-2 px-[11px] mb-3 border"
        style={hasTarget
          ? 'border-color:var(--accent-border);background:rgba(245,166,35,0.06);'
          : 'border-color:var(--border-subtle);background:var(--bg-input);'}
      >
        <div class="flex items-center gap-2 min-w-0 text-[12.5px] font-semibold" style={hasTarget ? 'color:var(--text-primary);' : 'color:var(--text-secondary);'}>
          <span
            class="w-[7px] h-[7px] rounded-full shrink-0"
            style={hasTarget ? 'background:var(--cyan);box-shadow:0 0 8px rgba(56,189,248,0.55);' : 'background:var(--accent);'}
          ></span>
          <span>Hedef Tuş:</span>
          <span class="font-mono text-[12px] font-bold text-[var(--accent)] bg-[var(--accent-soft)] border border-[var(--accent-border)] rounded-[5px] py-[2px] px-2 whitespace-nowrap">
            {keyLabel}
          </span>
        </div>
        {#if hasTarget}
          <button type="button" class="scope-pill" onclick={() => driver.clearAdvTarget()}>Temizle</button>
        {/if}
      </div>

      <div class="seg-bar mb-3">
        <button type="button" class="seg-btn" class:active={driver.advMode === 'dks'} onclick={() => { driver.cancelAllKeyListening(); driver.advMode = 'dks'; }}>
          DKS (4 Kademeli Derinlik)
        </button>
        <button type="button" class="seg-btn" class:active={driver.advMode === 'mt'} onclick={() => { driver.cancelAllKeyListening(); driver.advMode = 'mt'; }}>
          MT (Basılı Tut / Dokun)
        </button>
        <button type="button" class="seg-btn" class:active={driver.advMode === 'tgl'} onclick={() => { driver.cancelAllKeyListening(); driver.advMode = 'tgl'; }}>
          TGL (Bas-Kilitle)
        </button>
      </div>

      {#if driver.advMode === 'dks'}
        <!-- DKS Panel -->
        <div class="flex flex-wrap gap-1.5 items-center mb-3">
          <span class="text-[11px] text-[var(--text-muted)] mr-1">Hazır Şablon:</span>
          <button type="button" class="preset-pill" onclick={() => driver.setDksPreset('walkRun')}>Yürü / Koş (W + Shift)</button>
          <button type="button" class="preset-pill" onclick={() => driver.setDksPreset('tapRelease')}>Bas / Bırak Kombo (Q → E)</button>
          <button type="button" class="preset-pill" onclick={() => driver.setDksPreset('clear')}>Temizle</button>
        </div>

        <div class="grid grid-cols-2 gap-3 mb-3">
          <div class="flex flex-col gap-1.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[13px] font-medium text-[var(--text-primary)]">1. Nokta (Yarım)</span>
              <span class="slider-val">{Number(driver.dksDraft.topMm).toFixed(1)} mm</span>
            </div>
            <input type="range" min="0.2" max="3.5" step="0.1" value={driver.dksDraft.topMm} oninput={(e) => onTopChange(e.currentTarget.value)} />
          </div>
          <div class="flex flex-col gap-1.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-[13px] font-medium text-[var(--text-primary)]">2. Nokta (Dip)</span>
              <span class="slider-val">{Number(driver.dksDraft.bottomMm).toFixed(1)} mm</span>
            </div>
            <input type="range" min="0.5" max="4.0" step="0.1" value={driver.dksDraft.bottomMm} oninput={(e) => onBotChange(e.currentTarget.value)} />
          </div>
        </div>

        <!-- 4x4 DKS Matrix -->
        <div class="flex flex-col gap-2 mb-[14px]">
          <div class="grid grid-cols-[92px_repeat(4,1fr)] gap-1.5 items-center">
            <div class="text-center font-mono text-[10.5px] font-bold text-[var(--text-muted)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[5px] py-[5px] px-1 leading-[1.25]">Çıktı Tuşu</div>
            <div class="text-center font-mono text-[10.5px] font-bold text-[var(--text-muted)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[5px] py-[5px] px-1 leading-[1.25]">↓ {Number(driver.dksDraft.topMm).toFixed(1)}mm<br/>İlk Basış</div>
            <div class="text-center font-mono text-[10.5px] font-bold text-[var(--text-muted)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[5px] py-[5px] px-1 leading-[1.25]">↓ {Number(driver.dksDraft.bottomMm).toFixed(1)}mm<br/>Dip Basış</div>
            <div class="text-center font-mono text-[10.5px] font-bold text-[var(--text-muted)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[5px] py-[5px] px-1 leading-[1.25]">↑ {Number(driver.dksDraft.bottomMm).toFixed(1)}mm<br/>Kalkış</div>
            <div class="text-center font-mono text-[10.5px] font-bold text-[var(--text-muted)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[5px] py-[5px] px-1 leading-[1.25]">↑ {Number(driver.dksDraft.topMm).toFixed(1)}mm<br/>Bırakış</div>
          </div>

          {#each driver.dksDraft.rows as row, rIdx}
            {@const listening = driver.listeningDksRowIdx === rIdx}
            <div class="grid grid-cols-[92px_repeat(4,1fr)] gap-1.5 items-center">
              <button
                type="button"
                class="dks-key-btn"
                class:listening
                class:is-empty={row.scancode === null}
                data-tip="Tıklayıp tuş atayın (Silmek için Backspace/Del)"
                onclick={(e) => { e.stopPropagation(); driver.toggleDksKeyCapture(rIdx); }}
              >
                {listening ? 'Tuş Seç...' : (row.scancode !== null ? getKeyName(row.scancode) : `+ Tuş ${rIdx + 1}`)}
              </button>

              {#each row.stages as active, sIdx}
                <button
                  type="button"
                  class="dks-stage-cell"
                  class:active
                  onclick={() => driver.toggleDksStage(rIdx, sIdx)}
                >
                  {active ? '●' : '+'}
                </button>
              {/each}
            </div>
          {/each}
        </div>

        <div class="info-note mb-3">
          <Icon name="info" size={15} class="text-[var(--accent)] mt-[1px]" />
          <span>Yan yana birden fazla aşamayı (ör. ↓1 + ↓2 + ↑3) işaretlediğinizde o tuş ilk noktadan bırakışa kadar kesintisiz basılı tutulur.</span>
        </div>

        <button type="button" class="btn btn-primary w-full" disabled={!hasTarget} onclick={() => driver.saveCurrentDksRule()}>
          <span>{hasTarget ? `${keyLabel} Tuşuna DKS Kaydet` : 'Önce Klavyeden Hedef Tuş Seçin'}</span>
        </button>
      {:else if driver.advMode === 'mt'}
        <!-- MT Panel -->
        <div class="grid grid-cols-2 gap-2.5 mb-[14px]">
          <button
            type="button"
            class="key-picker"
            class:listening={driver.listeningTarget === 'mtHold'}
            data-tip="Tıklayıp basılı tutma (Hold) tuşunu seçin"
            onclick={(e) => { e.stopPropagation(); driver.togglePickerTarget('mtHold'); }}
          >
            <span class="text-[10px] font-bold tracking-[0.06em] text-[var(--text-muted)]">HOLD (BASILI TUT)</span>
            <span class="font-mono font-bold" style={driver.listeningTarget === 'mtHold' ? 'color:var(--accent);font-size:12px;' : 'color:var(--text-primary);font-size:14px;'}>
              {driver.listeningTarget === 'mtHold' ? 'Tuş Seçin...' : getKeyName(driver.mtHold)}
            </span>
          </button>

          <button
            type="button"
            class="key-picker"
            class:listening={driver.listeningTarget === 'mtTap'}
            data-tip="Tıklayıp tek dokunuş (Tap) tuşunu seçin"
            onclick={(e) => { e.stopPropagation(); driver.togglePickerTarget('mtTap'); }}
          >
            <span class="text-[10px] font-bold tracking-[0.06em] text-[var(--text-muted)]">TAP (KISA BASIŞ)</span>
            <span class="font-mono font-bold" style={driver.listeningTarget === 'mtTap' ? 'color:var(--accent);font-size:12px;' : 'color:var(--text-primary);font-size:14px;'}>
              {driver.listeningTarget === 'mtTap' ? 'Tuş Seçin...' : getKeyName(driver.mtTap)}
            </span>
          </button>
        </div>

        <div class="flex flex-col gap-1.5 mb-[14px]">
          <div class="flex items-center justify-between gap-3">
            <div>
              <div class="text-[13px] font-medium text-[var(--text-primary)]">Hold Eşik Süresi</div>
              <div class="text-[11px] text-[var(--text-muted)]">50 ms — 1000 ms (10 ms adım)</div>
            </div>
            <span class="slider-val">{driver.mtDurationMs} ms</span>
          </div>
          <input type="range" min="50" max="1000" step="10" bind:value={driver.mtDurationMs} />
        </div>

        <button type="button" class="btn btn-primary w-full" disabled={!hasTarget} onclick={() => driver.saveCurrentMtRule()}>
          <span>{hasTarget ? `${keyLabel} Tuşuna Mod-Tap Kaydet` : 'Önce Klavyeden Hedef Tuş Seçin'}</span>
        </button>
      {:else}
        <div class="mb-3.5">
          <div
            class="key-picker !w-full !py-3"
            class:listening={driver.listeningTarget === 'tglKey'}
            role="button"
            tabindex="0"
            onclick={(e) => { e.stopPropagation(); driver.togglePickerTarget('tglKey'); }}
            onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); driver.togglePickerTarget('tglKey'); } }}
          >
            <span class="text-[10px] font-bold uppercase tracking-[0.06em] text-[var(--text-muted)]">Basılı Kilitlenecek Tuş</span>
            <span class="font-mono font-bold mt-0.5" style={driver.listeningTarget === 'tglKey' ? 'color:var(--accent);font-size:12px;' : 'color:var(--text-primary);font-size:15px;'}>
              {driver.listeningTarget === 'tglKey' ? 'Tuş Seçin...' : getKeyName(driver.tglKey)}
            </span>
          </div>
        </div>

        <div class="info-note mb-3.5">
          <Icon name="info" size={15} class="text-[var(--accent)] mt-[1px]" />
          <span>
            Hedef tuşa bir kez bastığınızda seçili tuş donanımsal olarak <strong>basılı kilitlenir</strong>; ikinci kez bastığınızda serbest bırakılır.
          </span>
        </div>

        <button type="button" class="btn btn-primary w-full" disabled={!hasTarget} onclick={() => driver.saveCurrentTglRule()}>
          <span>{hasTarget ? `${keyLabel} Tuşuna Toggle (TGL) Kaydet` : 'Önce Klavyeden Hedef Tuş Seçin'}</span>
        </button>
      {/if}
    </div>

    <!-- Sağ Kart: Aktif DKS / MT / TGL Kuralları -->
    <div class="card">
      <div class="flex items-start justify-between gap-3 mb-3">
        <div>
          <div class="text-[15px] font-bold text-[var(--text-primary)]">Aktif Gelişmiş Tuşlar</div>
          <p class="text-[12px] text-[var(--text-secondary)] leading-[1.5] mt-[3px]">
            Donanım belleğinde (40 slot) tanımlı DKS ve MT atamaları.
          </p>
        </div>
        <span class="chip font-mono">{driver.seniorRules.length} / 40</span>
      </div>

      <div class="flex flex-col gap-[7px] max-h-[290px] overflow-y-auto">
        {#if driver.seniorRules.length === 0}
          <div class="bg-[var(--bg-input)] border border-dashed border-[var(--border-default)] rounded-[var(--radius-md)] py-6 px-4 text-center text-[var(--text-muted)] text-[13px]">
            Kayıtlı DKS, Mod-Tap veya TGL kuralı bulunmuyor. Yukarıdan bir tuş seçip soldan kural oluşturabilirsiniz.
          </div>
        {:else}
          {#each driver.seniorRules as rule, idx}
            {@const keyObj = KB916L_KEYS.find(k => k.id === rule.keyId)}
            {@const isSel = driver.advSelectedKeyId === rule.keyId}
            <div
              class="adv-rule-row"
              class:is-selected={isSel}
              data-tip="Düzenlemek için tıklayın"
              role="button"
              tabindex="0"
              onclick={() => driver.selectAdvRule(rule)}
              onkeydown={(e) => { if (e.key === 'Enter') driver.selectAdvRule(rule); }}
            >
              <div class="flex items-center gap-2 min-w-0">
                <span class="font-mono text-[12px] font-bold text-[var(--text-primary)] bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-[5px] py-1 px-2.5 min-w-[36px] text-center">
                  {keyObj?.label || rule.keyId.toUpperCase()}
                </span>
                <span
                  class="font-mono text-[10px] font-bold py-[2px] px-1.5 rounded-[4px] shrink-0 border"
                  style={rule.type === 'dks'
                    ? 'background:rgba(168,85,247,0.16);color:#c084fc;border-color:rgba(168,85,247,0.35);'
                    : rule.type === 'tgl'
                      ? 'background:var(--emerald-soft);color:var(--emerald);border-color:rgba(34,197,94,0.35);'
                      : 'background:var(--cyan-soft);color:var(--cyan);border-color:rgba(56,189,248,0.35);'}
                >
                  {rule.type === 'dks' ? 'DKS' : (rule.type === 'tgl' ? 'TGL' : 'MT')}
                </span>
                <span class="text-[12px] text-[var(--text-secondary)] truncate" data-tip={rule.summary || ''}>{rule.summary || ''}</span>
              </div>
              <button
                type="button"
                class="btn-icon-del"
                data-tip="Kuralı sil ve tuşu sıfırla"
                onclick={(e) => { e.stopPropagation(); driver.removeSeniorRule(idx); }}
              >
                <Icon name="trash" size={14} />
              </button>
            </div>
          {/each}
        {/if}
      </div>

      <div class="info-note mt-3">
        <Icon name="info" size={15} class="text-[var(--accent)] mt-[1px]" />
        <span>Bir kuralı sildiğinizde ilgili slot temizlenir ve fiziksel tuş varsayılan işlevine geri döner.</span>
      </div>
    </div>
  </div>
</section>
