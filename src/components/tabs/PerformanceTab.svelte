<script>
  import { driver } from '../../stores/driver.svelte.js';
  import { KB916L_KEYS } from '../../lib/config/keyboard-layout.js';
  import Icon from '../Icon.svelte';

  const PRESETS = [
    { label: 'Ultra 0.10 mm', travelMm: 0.10, rapidTrigger: true, separateSens: false, pressSensitivityMm: 0.01, releaseSensitivityMm: 0.01 },
    { label: 'FPS 0.40 mm', travelMm: 0.40, rapidTrigger: true, separateSens: false, pressSensitivityMm: 0.05, releaseSensitivityMm: 0.05 },
    { label: 'Dengeli 1.20 mm', travelMm: 1.20, rapidTrigger: true, separateSens: true, pressSensitivityMm: 0.15, releaseSensitivityMm: 0.20 },
    { label: 'Yazı 2.00 mm', travelMm: 2.00, rapidTrigger: false, separateSens: false, pressSensitivityMm: 0.20, releaseSensitivityMm: 0.20 }
  ];

  const RATES = [
    { hz: 1000, ms: '1.000 ms gecikme' },
    { hz: 2000, ms: '0.500 ms gecikme' },
    { hz: 4000, ms: '0.250 ms gecikme' },
    { hz: 8000, ms: '0.125 ms gecikme' }
  ];

  let selCount = $derived(driver.perfSelectedKeyIds.size);
  let isPerKey = $derived(selCount > 0);
  let customCount = $derived(Object.keys(driver.perKeyActuation).length);
  let hasCustomInSel = $derived([...driver.perfSelectedKeyIds].some(id => !!driver.perKeyActuation[id]));
  let isWasd = $derived(selCount === 4 && ['w', 'a', 's', 'd'].every(id => driver.perfSelectedKeyIds.has(id)));
  let isArrows = $derived(selCount === 4 && ['up', 'lft', 'dwn', 'rgt'].every(id => driver.perfSelectedKeyIds.has(id)));
  let isCustomGroup = $derived(
    customCount > 0 &&
    selCount === customCount &&
    Object.keys(driver.perKeyActuation).every(id => driver.perfSelectedKeyIds.has(id))
  );

  let scopeLabel = $derived.by(() => {
    if (!isPerKey) {
      return customCount > 0 ? `Hedef: Global Tuşlar (${customCount} özel tuş korunur)` : 'Hedef: Tüm Tuşlar (Global)';
    }
    const names = [...driver.perfSelectedKeyIds].slice(0, 6).map(id => KB916L_KEYS.find(k => k.id === id)?.label || id.toUpperCase());
    return `Seçili (${selCount}): ${names.join(', ')}${selCount > 6 ? ` +${selCount - 6}` : ''}`;
  });

  // Switch travel gauge SVG coordinates
  let actY = $derived(18 + (Number(driver.actForm.travelMm) / 4.0) * 110);
  let fillH = $derived(Math.max(2, actY - 18));
  let rtBandH = $derived(Math.max(6, Math.min(110 - (actY - 18), ((Number(driver.actForm.pressSensitivityMm) + (driver.actForm.separateSens ? Number(driver.actForm.releaseSensitivityMm) : Number(driver.actForm.pressSensitivityMm))) * 0.5 / 4.0) * 110 * 2.5)));
  let rtBandY = $derived(Math.min(18 + 110 - rtBandH, actY));

  let calPct = $derived(Math.min(100, Math.round((driver.calibratedKeyIds.size / KB916L_KEYS.length) * 100)));
  let rateChanged = $derived(driver.selectedPollingRate !== driver.hardwarePollingRate);
</script>

<section class="tab-fade">
  <div class="grid grid-cols-[1.35fr_1fr] gap-[18px] items-start max-[1060px]:grid-cols-1">
    <!-- Sol Kart: Manyetik Switch & Rapid Trigger -->
    <div class="card">
      <div class="flex items-start justify-between gap-3 mb-3">
        <div class="flex flex-col gap-[3px]">
          <div class="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Icon name="sliders" size={16} class="text-[var(--accent)]" />
            <span>Çalıştırma Noktası & Rapid Trigger</span>
          </div>
          <p class="text-[12px] text-[var(--text-secondary)] leading-[1.5]">
            0.01 mm hassasiyetle tüm klavyeye veya tıklayıp sürükleyerek seçtiğiniz tuşlara özel tetikleme atayın.
          </p>
        </div>

      </div>

      <!-- Hedef Kapsam Çubuğu -->
      <div class="flex items-center justify-between gap-2 flex-wrap bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-[7px] px-2.5 mb-3">
        <div class="flex items-center gap-[7px] text-[12px] font-semibold text-[var(--text-primary)]">
          <span
            class="w-[7px] h-[7px] rounded-full shrink-0"
            style={isPerKey ? 'background:var(--cyan);box-shadow:0 0 8px rgba(56,189,248,0.55);' : 'background:var(--accent);'}
          ></span>
          <span>{scopeLabel}</span>
        </div>
        <div class="flex items-center gap-[5px] flex-wrap">
          {#if isPerKey && hasCustomInSel}
            <button
              type="button"
              class="scope-pill border-[var(--accent-border)] text-[var(--accent)] hover:bg-[var(--accent-soft)]"
              data-tip="Seçili tuşları global tetikleme ayarına döndür"
              onclick={() => driver.resetSelectedPerfToGlobal()}
            >Sıfırla</button>
            <span class="w-px h-3.5 bg-[var(--border-default)] mx-[1px]" aria-hidden="true"></span>
          {/if}
		  {#if customCount > 0}
            <button
              type="button"
              class="scope-pill"
              class:active={isCustomGroup}
              data-tip="Özel ayarı olan tüm tuşları tek tıkla seç"
              onclick={() => driver.selectPerfGroup(Object.keys(driver.perKeyActuation))}
            >Özel ({customCount})</button>
          {/if}
          <button type="button" class="scope-pill" class:active={isWasd} onclick={() => driver.selectPerfGroup(['w', 'a', 's', 'd'])}>WASD</button>
          <button type="button" class="scope-pill" class:active={isArrows} onclick={() => driver.selectPerfGroup(['up', 'lft', 'dwn', 'rgt'])}>Yön</button>
          <button type="button" class="scope-pill" class:active={!isPerKey} data-tip="Özel ayarı olmayan tüm global tuşları hedef al (özel tuşlar korunur)" onclick={() => driver.selectPerfGroup([])}>Tüm Klavye</button>
        </div>
      </div>

      <!-- Hazır Presetler -->
      <div class="flex flex-wrap gap-1.5 mb-4">
        {#each PRESETS as p}
          <button type="button" class="preset-pill" onclick={() => driver.applyActuationPreset(p)}>{p.label}</button>
        {/each}
      </div>

      <div class="grid grid-cols-[112px_1fr] gap-5 items-stretch max-[820px]:grid-cols-1">
        <!-- Switch Travel Gauge -->
        <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-md)] py-[14px] px-2.5 flex flex-col items-center justify-between gap-2.5">
          <svg class="w-[76px] h-[146px]" viewBox="0 0 76 146">
            <text x="4" y="21" fill="#71717a" font-size="8" font-family="JetBrains Mono, monospace">0.0</text>
            <text x="4" y="76" fill="#71717a" font-size="8" font-family="JetBrains Mono, monospace">2.0</text>
            <text x="4" y="131" fill="#71717a" font-size="8" font-family="JetBrains Mono, monospace">4.0</text>
            <rect x="28" y="18" width="34" height="110" rx="5" fill="#121318" stroke="#272a34" stroke-width="1.2" />
            <rect x="29" y="18" width="32" height={fillH.toFixed(1)} rx="4" fill="rgba(245, 166, 35, 0.16)" />
            <rect x="31" y={rtBandY.toFixed(1)} width="28" height={rtBandH.toFixed(1)} rx="2" fill="#38bdf8" opacity={driver.actForm.rapidTrigger ? '0.45' : '0'} />
            <line x1="25" y1={actY.toFixed(1)} x2="65" y2={actY.toFixed(1)} stroke="#f5a623" stroke-width="2" stroke-linecap="round" />
          </svg>
          <span class="font-mono text-[11px] text-[var(--text-muted)] text-center">{Number(driver.actForm.travelMm).toFixed(2)} mm</span>
        </div>

        <!-- Sliders & Toggles -->
        <div>
          <div class="flex flex-col gap-1.5 mb-3">
            <div class="flex items-center justify-between gap-3">
              <div>
                <div class="text-[13px] font-medium text-[var(--text-primary)]">İlk Aktivasyon Noktası</div>
                <div class="text-[11px] text-[var(--text-muted)]">0.10 mm — 4.00 mm (0.01 mm adım)</div>
              </div>
              <span class="slider-val">{Number(driver.actForm.travelMm).toFixed(2)} mm</span>
            </div>
            <input type="range" min="0.10" max="4.00" step="0.01" bind:value={driver.actForm.travelMm} oninput={() => driver.onActuationInput()} />
          </div>

          <div class="h-px bg-[var(--border-subtle)] my-3"></div>

          <div class="flex items-center justify-between gap-[14px] mb-2.5">
            <div>
              <div class="text-[13px] font-semibold text-[var(--text-primary)]">Rapid Trigger (Dinamik Sıfırlama)</div>
              <div class="text-[12px] text-[var(--text-muted)] mt-[2px]">Tuş yukarı hareket ettiği anda sıfırlanır ve yeniden tetiklenir.</div>
            </div>
            <label class="switch">
              <input type="checkbox" bind:checked={driver.actForm.rapidTrigger} onchange={() => driver.onActuationInput()} />
              <span class="switch-track"></span>
            </label>
          </div>

          <div class:opacity-38={!driver.actForm.rapidTrigger} class:pointer-events-none={!driver.actForm.rapidTrigger} class="transition-opacity">
            <div class="flex items-center justify-between gap-[14px] mb-3">
              <div>
                <div class="text-[13px] font-semibold text-[var(--text-primary)]">Ayrı Basma / Bırakma Hassasiyeti</div>
                <div class="text-[12px] text-[var(--text-muted)] mt-[2px]">Basma (Trigger) ve bırakma (Reset) mesafelerini bağımsız ayarlar.</div>
              </div>
              <label class="switch">
                <input type="checkbox" bind:checked={driver.actForm.separateSens} disabled={!driver.actForm.rapidTrigger} onchange={() => driver.onActuationInput()} />
                <span class="switch-track"></span>
              </label>
            </div>

            <div class="flex flex-col gap-1.5 mb-3">
              <div class="flex items-center justify-between gap-3">
                <span class="text-[13px] font-medium text-[var(--text-primary)]">
                  {driver.actForm.separateSens ? 'Basma (Trigger) Hassasiyeti' : 'RT Hassasiyeti (Basma & Bırakma)'}
                </span>
                <span class="slider-val">{Number(driver.actForm.pressSensitivityMm).toFixed(2)} mm</span>
              </div>
              <input type="range" min="0.01" max="2.00" step="0.01" disabled={!driver.actForm.rapidTrigger} bind:value={driver.actForm.pressSensitivityMm} oninput={() => driver.onActuationInput()} />
            </div>

            {#if driver.actForm.separateSens}
              <div class="flex flex-col gap-1.5 mb-4">
                <div class="flex items-center justify-between gap-3">
                  <span class="text-[13px] font-medium text-[var(--text-primary)]">Bırakma (Reset) Hassasiyeti</span>
                  <span class="slider-val">{Number(driver.actForm.releaseSensitivityMm).toFixed(2)} mm</span>
                </div>
                <input type="range" min="0.01" max="2.00" step="0.01" disabled={!driver.actForm.rapidTrigger} bind:value={driver.actForm.releaseSensitivityMm} oninput={() => driver.onActuationInput()} />
              </div>
            {/if}
          </div>

          <button type="button" class="btn btn-primary w-full" onclick={() => driver.saveActuation()}>
            <Icon name="save" size={15} />
            <span>{isPerKey ? `${selCount} Seçili Tuşa Kaydet` : (customCount > 0 ? `Global Tuşlara Kaydet (${customCount} özel korunur)` : 'Tüm Klavyeye Kaydet')}</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Sağ Sütun: Polling Rate + Kalibrasyon -->
    <div class="flex flex-col gap-[14px]">
      <!-- USB Polling Rate -->
      <div class="card">
        <div class="mb-3">
          <div class="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Icon name="zap" size={16} class="text-[var(--accent)]" />
            <span>USB Polling Rate</span>
          </div>
          <p class="text-[12px] text-[var(--text-secondary)] leading-[1.5] mt-[3px]">
            Raporlama frekansını belirleyin. Mevcut değer arka planda otomatik izlenir.
          </p>
        </div>

        <div class="grid grid-cols-2 gap-2.5 mb-4">
          {#each RATES as r}
            {@const sel = driver.selectedPollingRate === r.hz}
            {@const isHw = driver.hardwarePollingRate === r.hz}
            <button type="button" class="rate-card" class:selected={sel} onclick={() => { driver.selectedPollingRate = r.hz; }}>
              {#if isHw}
                <span class="absolute top-2.5 right-2.5 text-[10px] font-bold uppercase tracking-[0.04em] text-[var(--emerald)] bg-[var(--emerald-soft)] py-[2px] px-1.5 rounded-[4px]">
                  Aktif
                </span>
              {/if}
              <span class="rate-card-hz">{r.hz} Hz</span>
              <span class="font-mono text-[11px] text-[var(--text-muted)]">{r.ms}</span>
            </button>
          {/each}
        </div>

        <div class="info-note mb-2.5">
          <Icon name="info" size={15} class="text-[var(--accent)] mt-[1px]" />
          <span>Frekans değişikliği sırasında klavye ~1 saniyelik USB yeniden başlatma uygular ve sürücü otomatik tekrar bağlanır.</span>
        </div>

        <button type="button" class="btn btn-primary w-full" disabled={!rateChanged} onclick={() => driver.applyPollingRate()}>
          <Icon name="zap" size={15} />
          <span>{rateChanged ? `${driver.selectedPollingRate} Hz Uygula (USB Reset)` : `Aktif Hız: ${driver.hardwarePollingRate} Hz`}</span>
        </button>
      </div>

      <!-- Hall Effect Kalibrasyon -->
      <div class="card">
        <div class="mb-2">
          <div class="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Icon name="target" size={16} class="text-[var(--accent)]" />
            <span>Hall Effect Kalibrasyon</span>
          </div>
          <p class="text-[12px] text-[var(--text-secondary)] leading-[1.5] mt-[3px]">
            Switch değişimi veya hassasiyet sapması sonrası tüm manyetik sensörleri sıfırdan kalibre edin.
          </p>
        </div>

        <div class="flex items-center justify-between text-[12px] text-[var(--text-secondary)]">
          <span>{driver.isCalibrating ? 'Kalibre ediliyor — tuşlara dibe kadar basıp bırakın' : 'Hazır — Başlatıp tuşlara dibe kadar basın'}</span>
          <span class="font-mono font-bold text-[var(--emerald)]">{driver.calibratedKeyIds.size} / {KB916L_KEYS.length}</span>
        </div>
        <div class="w-full h-[7px] rounded-full bg-[var(--bg-input)] border border-[var(--border-subtle)] overflow-hidden mt-2.5 mb-3">
          <div class="h-full transition-[width] duration-[160ms]" style={`width:${calPct}%;background:linear-gradient(90deg,#22c55e,#4ade80);`}></div>
        </div>

        <button
          type="button"
          class={`btn w-full ${driver.isCalibrating ? 'btn-primary' : 'btn-secondary'}`}
          onclick={() => driver.toggleCalibration()}
        >
          <span>{driver.isCalibrating ? 'Kalibrasyonu Kaydet ve Bitir' : 'Kalibrasyonu Başlat'}</span>
        </button>
      </div>
    </div>
  </div>
</section>
