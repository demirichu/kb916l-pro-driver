<script>
  import { driver } from '../../stores/driver.svelte.js';
  import { ZONE0_CONFIG, ZONE1_CONFIG, LIVE_EFFECTS_CONFIG, LIVE_PALETTES, FIRE_VARIANTS, AUDIO_VARIANTS, CIRCADIAN_PRESETS, brightnessPctToLevel, levelToBrightnessPct, speedToLevel, levelToSpeed } from '../../lib/config/lighting-modes.js';
  import Icon from '../Icon.svelte';

  const SWATCHES = [
    { hex: '#ffffff', title: 'Saf Beyaz' },
    { hex: '#f5a623', title: 'Amber' },
    { hex: '#00f0ff', title: 'Cyan' },
    { hex: '#3b82f6', title: 'Elektrik Mavi' },
    { hex: '#8b5cf6', title: 'Mor' },
    { hex: '#ff0055', title: 'Kızıl' },
    { hex: '#22c55e', title: 'Zümrüt' },
    { hex: '#ef4444', title: 'Kırmızı' }
  ];

  let isLive = $derived(driver.activeLightZone === 'live');
  let zone = $derived(driver.activeLightZone === 1 ? 1 : 0);
  let zoneMap = $derived(zone === 0 ? ZONE0_CONFIG : ZONE1_CONFIG);
  let zoneEntries = $derived(Object.entries(zoneMap).map(([id, cfg]) => ({ modeId: parseInt(id, 10), cfg })));
  let st = $derived(driver.lightingState[zone]);
  let modeCfg = $derived(zoneMap[st?.mode] || {});

  let webLiveEffects = $derived(LIVE_EFFECTS_CONFIG.filter(e => !e.locked));
  let desktopLiveEffects = $derived(LIVE_EFFECTS_CONFIG.filter(e => e.locked));
  let activeLiveFx = $derived(LIVE_EFFECTS_CONFIG.find(e => e.id === driver.liveParams.effectId) || LIVE_EFFECTS_CONFIG[0]);
  let tipText = $derived(isLive ? (activeLiveFx?.tip || '') : (modeCfg?.tip || ''));
  let liveBrightnessLevel = $derived(brightnessPctToLevel(driver.liveParams.brightness));
  let liveSpeedLevel = $derived(speedToLevel(driver.liveParams.speed));
</script>

<section class="tab-fade">
  <div class="grid grid-cols-[1.32fr_1fr] gap-[14px] items-start max-[1060px]:grid-cols-1">
    <!-- Sol Kart: Bölge, Efekt Kartları & Akış Yönü -->
    <div class="card">
      <div class="flex items-start justify-between gap-3 mb-3">
        <div>
          <div class="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Icon name="sun" size={16} class="text-[var(--accent)]" />
            <span>Efekt Seçimi</span>
          </div>
          <p class="text-[12px] text-[var(--text-secondary)] leading-[1.5] mt-[3px]">
            Yapılan her değişiklik anında klavyeye yansıtılır.
          </p>
        </div>

        {#if driver.lightingSyncState === 'live'}
          <span class="chip chip-accent"><Icon name="spark" size={12} /><span>{driver.isTauri ? 'Rust Akışı' : 'Canlı Akış'}</span></span>
        {:else if driver.lightingSyncState === 'writing'}
          <span class="chip chip-accent"><Icon name="refresh" size={12} /><span>Uygulanıyor...</span></span>
        {:else if driver.lightingSyncState === 'error'}
          <span class="chip"><Icon name="alert" size={12} /><span>Yazılamadı</span></span>
        {:else}
          <span class="chip chip-emerald"><Icon name="check" size={12} /><span>Anlık Senkronize</span></span>
        {/if}
      </div>

      <!-- Bölge Seçici -->
      <div class="seg-bar mb-3">
        <button type="button" class="seg-btn" class:active={driver.activeLightZone === 0} onclick={() => driver.switchLightZone(0)}>
          <Icon name="keyboard" size={15} class={driver.activeLightZone === 0 ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'} />
          <span>Tuş Aydınlatması</span>
        </button>
        <button type="button" class="seg-btn" class:active={driver.activeLightZone === 1} onclick={() => driver.switchLightZone(1)}>
          <Icon name="diffuserBar" size={15} class={driver.activeLightZone === 1 ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'} />
          <span>Sol Işık Barı</span>
        </button>
        <button type="button" class="seg-btn" class:active={isLive} onclick={() => driver.switchLightZone('live')}>
          <Icon name="spark" size={15} class={isLive ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'} />
          <span>Canlı Efektler</span>
        </button>
      </div>

      <span class="field-label">Aydınlatma Efekti</span>

      {#if isLive}
        <div class="grid grid-cols-4 gap-1.5 mb-2.5 max-h-[204px] overflow-y-auto pr-1 max-[820px]:grid-cols-2">
          {#each webLiveEffects as fx}
            {@const active = driver.liveParams.effectId === fx.id}
            <button type="button" class="effect-card" class:active data-tip={fx.tip || fx.name} onclick={() => driver.startLiveShaderLoop(fx.id)}>
              <Icon name={fx.icon} size={15} class={active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'} />
              <span class="text-[12px] font-semibold leading-[1.2] truncate">{fx.name}</span>
            </button>
          {/each}

          <div class="live-section-divider">
            {driver.isTauri ? 'Masaüstü Efektleri (Aktif)' : 'Masaüstü Uygulaması Gerektirenler'}
          </div>

          {#each desktopLiveEffects as fx}
            {@const locked = !driver.isTauri}
            {@const active = driver.isTauri && driver.liveParams.effectId === fx.id}
            <button
              type="button"
              class="effect-card"
              class:active
              class:is-locked={locked}
              aria-disabled={locked}
              data-tip={locked ? (fx.lockReason || 'Uygulama gerekli') : (fx.tip || fx.name)}
              data-tip-icon={locked ? 'lock' : undefined}
              onclick={(e) => {
                if (locked) driver.showCursorTooltip(fx.lockReason || 'Uygulama gerekli', e.clientX, e.clientY, 'lock');
                else driver.startLiveShaderLoop(fx.id);
              }}
            >
              <Icon name={fx.icon} size={15} class={active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'} />
              <span class="text-[12px] font-semibold leading-[1.2] truncate">{fx.name}</span>
              {#if locked}
                <Icon name="lockSmall" size={12} class="ml-auto text-[var(--text-muted)] opacity-85" />
              {/if}
            </button>
          {/each}
        </div>
      {:else}
        <div class="grid grid-cols-4 gap-1.5 mb-2.5 max-[820px]:grid-cols-2">
          {#each zoneEntries as { modeId, cfg }}
            {@const active = st?.mode === modeId}
            <button
              type="button"
              class="effect-card"
              class:active
              data-tip={cfg.tip || cfg.name}
              onclick={() => {
                const nextDir = cfg.dirs?.length
                  ? (cfg.dirs.some(d => d.val === st.direction) ? st.direction : cfg.dirs[0].val)
                  : (st.direction || 0);
                driver.updateLightingField({ mode: modeId, direction: nextDir }, 60);
              }}
            >
              <Icon name={cfg.icon || 'fxStatic'} size={15} class={active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'} />
              <span class="text-[12px] font-semibold leading-[1.2] truncate">{cfg.name}</span>
            </button>
          {/each}
        </div>
      {/if}

      {#if tipText}
        <div class="info-note mb-[14px]">
          <Icon name="info" size={15} class="text-[var(--accent)] mt-[1px]" />
          <span>{tipText}</span>
        </div>
      {/if}

      {#if !isLive && modeCfg?.dirs?.length}
        <div>
          <span class="field-label">Akış Yönü</span>
          <div class="flex flex-wrap gap-[7px]">
            {#each modeCfg.dirs as d}
              {@const active = st.direction === d.val}
              <button type="button" class="dir-pill" class:active onclick={() => driver.updateLightingField({ direction: d.val }, 60)}>
                <Icon name={d.icon} size={14} class={active ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'} />
                <span>{d.label}</span>
              </button>
            {/each}
          </div>
        </div>
      {/if}
    </div>

    <!-- Sağ Kart: Parlaklık, Hız & Renkler / Canlı Akış Ayarları -->
    <div class="card">
      <div class="mb-3">
        <div class="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-2">
          <Icon name="sliders" size={16} class="text-[var(--accent)]" />
          <span>{isLive ? 'Canlı Akış Ayarları' : 'Parlaklık, Hız & Renkler'}</span>
        </div>
        <p class="text-[12px] text-[var(--text-secondary)] leading-[1.5] mt-[3px]">
          {isLive
            ? 'Shader parametreleri anlık olarak hem önizlemeye hem klavyeye akar.'
            : "Önizleme ve donanım LED'leri sürükleme esnasında eş zamanlı güncellenir."}
        </p>
      </div>

      {#if !isLive}
        <!-- Onboard Controls -->
        {#if driver.liveRunning}
          <div class="info-note mb-3 items-center justify-between gap-2.5" style="border-color:var(--accent-border);background:var(--accent-soft);">
            <div class="flex items-start gap-2">
              <Icon name="spark" size={15} class="text-[var(--accent)] mt-[1px] shrink-0" />
              <span class="text-[var(--text-primary)]">
                {zone === 1
                  ? 'Canlı RGB efekti şu an aktif ve sol ışık barını da yönetiyor. Değişiklik yaparken canlı efekti kapatmayı seçebilirsiniz.'
                  : 'Canlı RGB efekti şu an arka planda çalışıyor. Herhangi bir onboard efekt veya ayar uyguladığınızda otomatik durdurulur.'}
              </span>
            </div>
            <button type="button" class="btn btn-secondary btn-sm shrink-0" onclick={() => driver.stopLiveShaderLoop(true)}>
              Durdur
            </button>
          </div>
        {/if}
        <div class="flex flex-col gap-1.5 mb-3">
          <div class="flex items-center justify-between gap-3">
            <span class="text-[13px] font-medium text-[var(--text-primary)]">Parlaklık</span>
            <span class="slider-val">Kademe {st.brightness}</span>
          </div>
          <input type="range" min="0" max="4" step="1" value={st.brightness} oninput={(e) => driver.updateLightingField({ brightness: parseInt(e.currentTarget.value, 10) }, 140)} />
        </div>

        <div class="flex flex-col gap-1.5 mb-3 transition-opacity" class:opacity-38={modeCfg.hasSpeed === false} class:pointer-events-none={modeCfg.hasSpeed === false}>
          <div class="flex items-center justify-between gap-3">
            <span class="text-[13px] font-medium text-[var(--text-primary)]">Efekt Hızı</span>
            <span class="slider-val">Kademe {st.speed}</span>
          </div>
          <input type="range" min="0" max="4" step="1" disabled={modeCfg.hasSpeed === false} value={st.speed} oninput={(e) => driver.updateLightingField({ speed: parseInt(e.currentTarget.value, 10) }, 140)} />
        </div>

        <div class="h-px bg-[var(--border-subtle)] my-3"></div>

        <div class="flex items-center justify-between gap-[14px] mb-[14px] transition-opacity" style={modeCfg.hasFull === false ? 'opacity:0.35;pointer-events:none;' : ''}>
          <div>
            <div class="text-[13px] font-semibold text-[var(--text-primary)]">Full Color RGB Spektrumu</div>
            <div class="text-[12px] text-[var(--text-muted)] mt-[2px]">Sabit renk çifti yerine tam RGB renk geçişi kullanır.</div>
          </div>
          <label class="switch">
            <input type="checkbox" disabled={modeCfg.hasFull === false} checked={st.fullColor} onchange={(e) => driver.updateLightingField({ fullColor: e.currentTarget.checked }, 80)} />
            <span class="switch-track"></span>
          </label>
        </div>

        <div class="flex items-center gap-[14px] flex-wrap">
          <div class="flex items-center gap-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-[7px] px-2.5">
            <input type="color" value={st.primaryColor} oninput={(e) => driver.updateLightingField({ primaryColor: e.currentTarget.value }, 160)} />
            <div class="flex flex-col gap-[1px]">
              <span class="text-[11px] text-[var(--text-muted)] font-semibold">Birincil Renk</span>
              <span class="font-mono text-[12px] text-[var(--text-primary)]">{st.primaryColor.toUpperCase()}</span>
            </div>
          </div>

          <div
            class="flex items-center gap-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-[7px] px-2.5 transition-opacity"
            style={modeCfg.hasBg === false ? 'opacity:0.35;pointer-events:none;' : ''}
          >
            <input type="color" disabled={modeCfg.hasBg === false} value={st.secondaryColor} oninput={(e) => driver.updateLightingField({ secondaryColor: e.currentTarget.value }, 160)} />
            <div class="flex flex-col gap-[1px]">
              <span class="text-[11px] text-[var(--text-muted)] font-semibold">İkincil / Arka Plan</span>
              <span class="font-mono text-[12px] text-[var(--text-primary)]">{st.secondaryColor.toUpperCase()}</span>
            </div>
          </div>
        </div>

        <div class="flex items-center gap-[7px] flex-wrap mt-3">
          {#each SWATCHES as s}
            <button
              type="button"
              class="swatch-dot"
              style={`background:${s.hex};`}
              data-tip={s.title}
              onclick={() => {
                const patch = { primaryColor: s.hex };
                if (modeCfg.hasFull !== false && st.fullColor) patch.fullColor = false;
                driver.updateLightingField(patch, 60);
              }}
            ></button>
          {/each}
        </div>
      {:else}
        <!-- Live Shader Controls -->
        <div class="info-note mb-3">
          <Icon name="info" size={15} class="text-[var(--accent)] mt-[1px]" />
          <span>
            {driver.isTauri
              ? 'Masaüstü modunda canlı efektler arka planda Rust tarafından 7/24 sürdürülür; pencereyi kapatsanız bile sistem tepsisinden çalışmaya devam eder.'
              : 'Canlı efektler tarayıcı açıkken WebHID üzerinden 6x16 matrise ve sol ışık barına anlık aktarılır. Sekme kapatıldığında klavye kendi profiline döner.'}
          </span>
        </div>

        <div class="flex flex-col gap-1.5 mb-3">
          <div class="flex items-center justify-between gap-3">
            <span class="text-[13px] font-medium text-[var(--text-primary)]">Akış Parlaklığı (Onboard Eşli)</span>
            <span class="slider-val">Kademe {liveBrightnessLevel} • %{levelToBrightnessPct(liveBrightnessLevel)}</span>
          </div>
          <input
            type="range"
            min="0"
            max="4"
            step="1"
            value={liveBrightnessLevel}
            oninput={(e) => driver.updateLiveParam({ brightness: levelToBrightnessPct(parseInt(e.currentTarget.value, 10)) })}
          />
        </div>

        <div class="flex flex-col gap-1.5 mb-3 transition-opacity" class:opacity-38={activeLiveFx?.hasSpeed === false} class:pointer-events-none={activeLiveFx?.hasSpeed === false}>
          <div class="flex items-center justify-between gap-3">
            <span class="text-[13px] font-medium text-[var(--text-primary)]">{driver.liveParams.effectId === 'audio_visualizer' ? 'Ses Hassasiyeti / Tepki' : 'Animasyon Hızı (Onboard Eşli)'}</span>
            <span class="slider-val">Kademe {liveSpeedLevel} • {levelToSpeed(liveSpeedLevel).toFixed(2)}x</span>
          </div>
          <input
            type="range"
            min="0"
            max="4"
            step="1"
            disabled={activeLiveFx?.hasSpeed === false}
            value={liveSpeedLevel}
            oninput={(e) => driver.updateLiveParam({ speed: levelToSpeed(parseInt(e.currentTarget.value, 10)) })}
          />
        </div>

        {#if activeLiveFx?.hasPalette}
          <div class="mb-3">
            <span class="field-label">Renk Paleti</span>
            <div class="flex flex-wrap gap-[7px]">
              {#each LIVE_PALETTES as p}
                {@const active = driver.liveParams.palette === p.id}
                <button type="button" class="palette-pill" class:active onclick={() => driver.updateLiveParam({ palette: p.id })}>
                  <span class="w-[14px] h-[14px] rounded-[4px] border border-white/18 shrink-0" style={`background:${p.swatch};`}></span>
                  <span>{p.label}</span>
                </button>
              {/each}
            </div>
          </div>
        {/if}

        {#if activeLiveFx?.hasFireVariant}
          <div class="mb-3">
            <span class="field-label">Alev Varyantı</span>
            <div class="flex flex-wrap gap-[7px]">
              {#each FIRE_VARIANTS as fv}
                {@const active = (driver.liveParams.fireVariant || 'classic') === fv.id}
                <button type="button" class="palette-pill" class:active onclick={() => driver.updateLiveParam({ fireVariant: fv.id })}>
                  <span class="w-[14px] h-[14px] rounded-[4px] border border-white/18 shrink-0" style={`background:${fv.swatch};`}></span>
                  <span>{fv.label}</span>
                </button>
              {/each}
            </div>
          </div>
        {/if}

        {#if activeLiveFx?.hasAudioVariant}
          <div class="mb-3">
            <span class="field-label">Visualizer Modu</span>
            <div class="flex flex-wrap gap-[7px]">
              {#each AUDIO_VARIANTS as av}
                {@const active = (driver.liveParams.audioVariant || 'spectrum_peak') === av.id}
                <button type="button" class="palette-pill" class:active onclick={() => driver.updateLiveParam({ audioVariant: av.id })}>
                  <span class="w-[14px] h-[14px] rounded-[4px] border border-white/18 shrink-0" style={`background:${av.swatch};`}></span>
                  <span>{av.label}</span>
                </button>
              {/each}
            </div>
          </div>
        {/if}

        {#if activeLiveFx?.hasCircadian}
          <div class="mb-3">
            <span class="field-label">Nefes Renk Teması</span>
            <div class="flex flex-wrap gap-[7px] mb-3">
              {#each CIRCADIAN_PRESETS as cp}
                {@const active = driver.liveParams.circadianMode === cp.id}
                <button
                  type="button"
                  class="palette-pill"
                  class:active
                  onclick={() => {
                    if (cp.id === 'auto') {
                      driver.updateLiveParam({ circadianMode: 'auto' });
                    } else {
                      driver.updateLiveParam({ circadianMode: cp.id, circadianColor1: cp.c1, circadianColor2: cp.c2 });
                    }
                  }}
                >
                  <span class="w-[14px] h-[14px] rounded-[4px] border border-white/18 shrink-0" style={`background:${cp.swatch};`}></span>
                  <span>{cp.label}</span>
                </button>
              {/each}
            </div>

            <span class="field-label">Özel Renk Çifti (Kenar → Merkez)</span>
            <div class="flex items-center gap-[14px] flex-wrap">
              <div class="flex items-center gap-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-[7px] px-2.5">
                <input
                  type="color"
                  value={driver.liveParams.circadianColor1}
                  oninput={(e) => driver.updateLiveParam({ circadianMode: 'custom', circadianColor1: e.currentTarget.value })}
                />
                <div class="flex flex-col gap-[1px]">
                  <span class="text-[11px] text-[var(--text-muted)] font-semibold">Kenar Rengi</span>
                  <span class="font-mono text-[12px] text-[var(--text-primary)]">{driver.liveParams.circadianColor1.toUpperCase()}</span>
                </div>
              </div>

              <div class="flex items-center gap-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-[7px] px-2.5">
                <input
                  type="color"
                  value={driver.liveParams.circadianColor2}
                  oninput={(e) => driver.updateLiveParam({ circadianMode: 'custom', circadianColor2: e.currentTarget.value })}
                />
                <div class="flex flex-col gap-[1px]">
                  <span class="text-[11px] text-[var(--text-muted)] font-semibold">Merkez Rengi</span>
                  <span class="font-mono text-[12px] text-[var(--text-primary)]">{driver.liveParams.circadianColor2.toUpperCase()}</span>
                </div>
              </div>
            </div>
          </div>
        {/if}

        {#if activeLiveFx?.hasPainter}
          <div class="mb-3">
            <span class="field-label">Fırça Rengi &amp; Şablonlar (Tuşlara Tıkla)</span>
            <div class="flex items-center gap-2.5 flex-wrap mb-2.5">
              <div class="flex items-center gap-2 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-[6px] px-2.5">
                <input type="color" value={driver.painterColor} oninput={(e) => { driver.painterColor = e.currentTarget.value; driver.painterEraser = false; }} />
                <span class="font-mono text-[12px] text-[var(--text-primary)]">{driver.painterColor.toUpperCase()}</span>
              </div>
              <button
                type="button"
                class="dir-pill"
                class:active={driver.painterEraser}
                onclick={() => { driver.painterEraser = !driver.painterEraser; }}
              >
                <Icon name="trash" size={13} />
                <span>Silgi</span>
              </button>
              <button type="button" class="preset-pill" onclick={() => driver.fillCustomPainter(driver.painterColor)}>Tümünü Boya</button>
              <button type="button" class="preset-pill" onclick={() => driver.applyPainterPreset('clear')}>Temizle</button>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <button type="button" class="preset-pill" onclick={() => driver.applyPainterPreset('fps')}>FPS (WASD + Oklar)</button>
              <button type="button" class="preset-pill" onclick={() => driver.applyPainterPreset('moba')}>MOBA (QWER + DF)</button>
              <button type="button" class="preset-pill" onclick={() => driver.applyPainterPreset('coding')}>Kodlama (IDE)</button>
            </div>
          </div>
        {/if}

        {#if activeLiveFx?.hasText}
          <div class="mb-3">
            <span class="field-label">Kayan Metin (Türkçe Destekli)</span>
            <input
              type="text"
              class="text-input"
              maxlength="40"
              placeholder="Metin yazın..."
              value={driver.liveParams.text}
              oninput={(e) => driver.updateLiveParam({ text: e.currentTarget.value })}
            />
            <div class="flex items-center justify-between gap-2.5 mt-2.5 flex-wrap">
              <div class="flex items-center gap-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-[7px] px-2.5">
                <input type="color" value={driver.liveParams.textColor} oninput={(e) => driver.updateLiveParam({ textColor: e.currentTarget.value })} />
                <div class="flex flex-col gap-[1px]">
                  <span class="text-[11px] text-[var(--text-muted)] font-semibold">Yazı Rengi</span>
                  <span class="font-mono text-[12px] text-[var(--text-primary)]">{driver.liveParams.textColor.toUpperCase()}</span>
                </div>
              </div>
              <div class="flex items-center gap-2">
                <span class="text-[12px] text-[var(--text-secondary)] font-semibold">Gökkuşağı</span>
                <label class="switch">
                  <input type="checkbox" checked={driver.liveParams.textRainbow} onchange={(e) => driver.updateLiveParam({ textRainbow: e.currentTarget.checked })} />
                  <span class="switch-track"></span>
                </label>
              </div>
            </div>
          </div>
        {/if}
      {/if}
    </div>
  </div>
</section>
