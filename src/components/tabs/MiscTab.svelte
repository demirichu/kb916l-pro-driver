<script>
  import { driver } from '../../stores/driver.svelte.js';
  import Icon from '../Icon.svelte';

  const GAMES = [
    { id: 'snake',     name: 'Nokia Snake',   icon: 'fxSnake',   desc: '6x16 matriste klasik yılan + altın elma.' },
    { id: 'reflex',    name: 'Refleks / Aim', icon: 'target',    desc: 'Yanan tuşa en hızlı ms\'de bas.' },
    { id: 'simon',     name: 'Simon Says',    icon: 'brain',     desc: 'Renkli ışık sırasını aklında tut.' },
    { id: 'pong',      name: 'Pong (2P / AI)',icon: 'gamepad',   desc: 'W/S vs ↑/↓ veya yapay zeka.' },
    { id: 'rhythm',    name: 'Ritim 4-Şerit', icon: 'music',     desc: 'D · F · J · K akan notalar.' },
    { id: 'lightsout', name: 'Lights Out',    icon: 'lightbulb', desc: 'Tüm ışıkları söndürme bulmacası.' }
  ];

  const SNAKE_DIFFS = [
    { id: 'chill', label: 'Rahat' }, { id: 'classic', label: 'Klasik' }, { id: 'turbo', label: 'Turbo' }
  ];
  const SNAKE_WALLS = [
    { id: 'wrap', label: 'Sınırsız Kenar' }, { id: 'solid', label: 'Klasik Duvar' }
  ];
  const REFLEX_MODES = [
    { id: 'sprint30', label: '30 Hedef Sprint' }, { id: 'rush30', label: '30 Saniye Rush' }
  ];
  const REFLEX_AREAS = [
    { id: 'alpha', label: 'Harfler (26)' }, { id: 'alphanum', label: 'Harf+Sayı' }, { id: 'full', label: 'Tüm Klavye' }
  ];
  const SIMON_MODES = [
    { id: 'classic4', label: 'Klasik 4 (QEAD)' }, { id: 'pro6', label: 'Pro 6 (QWEASD)' }
  ];
  const PONG_MODES = [
    { id: 'ai', label: 'Tek Kişilik (AI)' }, { id: '2p', label: '2 Kişilik (W/S vs ↑/↓)' }
  ];

  let game = $derived(driver.activeMiscGame);
  let sn = $derived(driver.snakeState);
  let rx = $derived(driver.reflexState);
  let sm = $derived(driver.simonState);
  let pg = $derived(driver.pongState);
  let rh = $derived(driver.rhythmState);
  let lo = $derived(driver.lightsOutState);
  let pomo = $derived(driver.pomodoro);

  function fmtTime(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }
</script>

<section class="tab-fade flex flex-col gap-[14px]">
  <div class="grid grid-cols-[1.32fr_1fr] gap-[14px] items-start max-[1060px]:grid-cols-1">
    <!-- Sol Kart: 6 Klavye Arcade Oyunu -->
    <div class="card">
      <div class="flex items-start justify-between gap-3 mb-3">
        <div>
          <div class="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Icon name="gamepad" size={16} class="text-[var(--accent)]" />
            <span>Klavye Arcade (6 Oyun)</span>
          </div>
          <p class="text-[12px] text-[var(--text-secondary)] leading-[1.5] mt-[3px]">
            Tüm oyunlar güvenli Canlı RGB akışıyla fiziksel klavyede ve önizlemede 60 FPS oynanır.
          </p>
        </div>
        <span class="chip" class:chip-emerald={driver.miscGameActive}>
          <Icon name={driver.miscGameActive ? 'spark' : 'gamepad'} size={12} />
          <span>{driver.miscGameActive ? 'Oynanıyor' : 'Hazır'}</span>
        </span>
      </div>

      <div class="grid grid-cols-3 gap-1.5 mb-3.5 max-[720px]:grid-cols-2">
        {#each GAMES as g}
          <button
            type="button"
            class="effect-card !py-2 !px-2.5 !items-start flex-col !gap-0.5"
            class:active={game === g.id}
            onclick={() => driver.selectMiscGame(g.id)}
          >
            <div class="flex items-center gap-1.5 w-full">
              <Icon name={g.icon} size={14} class={game === g.id ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'} />
              <span class="text-[12px] font-bold text-[var(--text-primary)] truncate">{g.name}</span>
            </div>
            <span class="text-[10.5px] text-[var(--text-muted)] leading-[1.3]">{g.desc}</span>
          </button>
        {/each}
      </div>

      <!-- Skor / Durum Kutuları -->
      {#if game === 'snake'}
        <div class="grid grid-cols-3 gap-2 mb-3">
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-3">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">Skor</div>
            <div class="font-mono text-[19px] font-bold text-[var(--accent)]">{sn.score}</div>
          </div>
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-3">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">Rekor</div>
            <div class="font-mono text-[19px] font-bold text-[var(--emerald)]">{sn.highScore}</div>
          </div>
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-3">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">Uzunluk</div>
            <div class="font-mono text-[19px] font-bold text-[var(--text-primary)]">{sn.length}</div>
          </div>
        </div>
      {:else if game === 'reflex'}
        <div class="grid grid-cols-4 gap-2 mb-3 max-[640px]:grid-cols-2">
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-2.5">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">Son Tepki</div>
            <div class="font-mono text-[17px] font-bold text-[var(--accent)]">{rx.lastMs ? `${rx.lastMs}ms` : '—'}</div>
          </div>
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-2.5">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">Ortalama</div>
            <div class="font-mono text-[17px] font-bold text-[var(--emerald)]">{rx.avgMs ? `${rx.avgMs}ms` : '—'}</div>
          </div>
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-2.5">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">{rx.mode === 'sprint30' ? 'Hedef' : 'Süre'}</div>
            <div class="font-mono text-[17px] font-bold text-[var(--text-primary)]">{rx.mode === 'sprint30' ? `${rx.hits}/${rx.targetGoal}` : `${rx.remainingSec.toFixed(1)}s`}</div>
          </div>
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-2.5">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">İsabet</div>
            <div class="font-mono text-[17px] font-bold text-[var(--cyan)]">{rx.accuracy}%</div>
          </div>
        </div>
      {:else if game === 'simon'}
        <div class="grid grid-cols-3 gap-2 mb-3">
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-3">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">Seviye</div>
            <div class="font-mono text-[19px] font-bold text-[var(--accent)]">{sm.level}</div>
          </div>
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-3">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">Rekor</div>
            <div class="font-mono text-[19px] font-bold text-[var(--emerald)]">{sm.highLevel}</div>
          </div>
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-3">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">Durum</div>
            <div class="text-[13px] font-bold mt-1 text-[var(--text-primary)]">{sm.status === 'showing' ? 'İzle...' : sm.status === 'input' ? `Sıran (${sm.progress}/${sm.totalSteps})` : sm.status === 'gameover' ? 'Hata!' : 'Hazır'}</div>
          </div>
        </div>
      {:else if game === 'pong'}
        <div class="grid grid-cols-3 gap-2 mb-3">
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-3">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">Sol (Cyan)</div>
            <div class="font-mono text-[19px] font-bold text-[var(--cyan)]">{pg.scoreL}</div>
          </div>
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-3">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">Hedef</div>
            <div class="font-mono text-[19px] font-bold text-[var(--text-primary)]">{pg.winScore}</div>
          </div>
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-3">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">{pg.mode === 'ai' ? 'AI (Kızıl)' : 'Sağ (Kızıl)'}</div>
            <div class="font-mono text-[19px] font-bold text-[#ff2d78]">{pg.scoreR}</div>
          </div>
        </div>
      {:else if game === 'rhythm'}
        <div class="grid grid-cols-4 gap-2 mb-3 max-[640px]:grid-cols-2">
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-2.5">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">Skor</div>
            <div class="font-mono text-[17px] font-bold text-[var(--accent)]">{rh.score}</div>
          </div>
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-2.5">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">Kombo</div>
            <div class="font-mono text-[17px] font-bold text-[var(--emerald)]">{rh.combo}x</div>
          </div>
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-2.5">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">Can (HP)</div>
            <div class="font-mono text-[17px] font-bold text-[var(--text-primary)]">{rh.hp}/5</div>
          </div>
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-2.5">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">Karar</div>
            <div class="font-mono text-[14px] font-bold mt-0.5 text-[var(--cyan)]">{rh.lastJudge || '—'}</div>
          </div>
        </div>
      {:else}
        <div class="grid grid-cols-3 gap-2 mb-3">
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-3">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">Seviye</div>
            <div class="font-mono text-[19px] font-bold text-[var(--accent)]">{lo.level}</div>
          </div>
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-3">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">Kalan Işık</div>
            <div class="font-mono text-[19px] font-bold text-[var(--emerald)]">{lo.litCount}</div>
          </div>
          <div class="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-3">
            <div class="text-[10px] font-bold uppercase text-[var(--text-muted)]">Hamle</div>
            <div class="font-mono text-[19px] font-bold text-[var(--text-primary)]">{lo.moves}</div>
          </div>
        </div>
      {/if}

      <div class="flex items-center gap-2 flex-wrap">
        <button type="button" class="btn btn-primary" onclick={() => driver.startCurrentMiscGame()}>
          <Icon name="gamepad" size={15} />
          <span>{driver.miscGameActive ? 'Yeniden Başlat' : 'Oyunu Başlat'}</span>
        </button>
        {#if driver.miscGameActive}
          {#if game === 'snake'}
            <button type="button" class="btn btn-secondary" onclick={() => driver.toggleSnakePause()}>
              <span>{sn.status === 'paused' ? 'Devam Et' : 'Duraklat'}</span>
            </button>
          {/if}
          <button type="button" class="btn btn-danger-outline" onclick={() => driver.stopMiscGame()}>
            <span>Oyunu Kapat (Esc)</span>
          </button>
        {/if}
      </div>
    </div>

    <!-- Sağ Kart: Oyun Ayarları + Pomodoro Odak Sayacı -->
    <div class="flex flex-col gap-[14px]">
      <div class="card">
        <div class="text-[14px] font-bold text-[var(--text-primary)] flex items-center gap-2 mb-3">
          <Icon name="sliders" size={15} class="text-[var(--accent)]" />
          <span>Oyun Ayarları</span>
        </div>

        {#if game === 'snake'}
          <div class="flex flex-wrap gap-1.5 mb-2.5">
            {#each SNAKE_DIFFS as d}
              <button type="button" class="dir-pill" class:active={sn.difficulty === d.id} onclick={() => driver.updateSnakeOptions({ difficulty: d.id })}>{d.label}</button>
            {/each}
          </div>
          <div class="flex flex-wrap gap-1.5 mb-3">
            {#each SNAKE_WALLS as w}
              <button type="button" class="dir-pill" class:active={sn.wallMode === w.id} onclick={() => driver.updateSnakeOptions({ wallMode: w.id })}>{w.label}</button>
            {/each}
          </div>
        {:else if game === 'reflex'}
          <div class="flex flex-wrap gap-1.5 mb-2.5">
            {#each REFLEX_MODES as m}
              <button type="button" class="dir-pill" class:active={rx.mode === m.id} onclick={() => driver.updateReflexOptions({ mode: m.id })}>{m.label}</button>
            {/each}
          </div>
          <div class="flex flex-wrap gap-1.5 mb-3">
            {#each REFLEX_AREAS as a}
              <button type="button" class="dir-pill" class:active={rx.area === a.id} onclick={() => driver.updateReflexOptions({ area: a.id })}>{a.label}</button>
            {/each}
          </div>
        {:else if game === 'simon'}
          <div class="flex flex-wrap gap-1.5 mb-3">
            {#each SIMON_MODES as m}
              <button type="button" class="dir-pill" class:active={sm.padMode === m.id} onclick={() => driver.updateSimonOptions({ padMode: m.id })}>{m.label}</button>
            {/each}
          </div>
        {:else if game === 'pong'}
          <div class="flex flex-wrap gap-1.5 mb-3">
            {#each PONG_MODES as m}
              <button type="button" class="dir-pill" class:active={pg.mode === m.id} onclick={() => driver.updatePongOptions({ mode: m.id })}>{m.label}</button>
            {/each}
          </div>
        {:else if game === 'rhythm'}
          <div class="flex flex-col gap-1 mb-3">
            <div class="flex items-center justify-between text-[12px]">
              <span>Tempo (BPM)</span>
              <span class="slider-val">{rh.bpm} BPM</span>
            </div>
            <input type="range" min="85" max="165" step="5" value={rh.bpm} oninput={(e) => driver.updateRhythmOptions({ bpm: parseInt(e.currentTarget.value, 10) })} />
          </div>
        {:else}
          <p class="text-[12px] text-[var(--text-secondary)] mb-3">
            Orta 4x6 bloktaki bir tuşa basınca kendisi ve 4 komşusu tersine döner. Tüm amber ışıkları söndür!
          </p>
        {/if}

        <div class="flex flex-col gap-1">
          <div class="flex items-center justify-between text-[12px]">
            <span>LED Parlaklığı</span>
            <span class="slider-val">{driver.liveParams.brightness}%</span>
          </div>
          <input type="range" min="15" max="100" step="5" value={driver.liveParams.brightness} oninput={(e) => driver.setMiscBrightness(parseInt(e.currentTarget.value, 10))} />
        </div>
      </div>

      <!-- Pomodoro / Odak Sayacı (F1–F12 Geri Sayım Çubuğu) -->
      <div class="card">
        <div class="flex items-center justify-between gap-2 mb-2.5">
          <div class="text-[14px] font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Icon name="timer" size={15} class="text-[var(--accent)]" />
            <span>Pomodoro / Odak Sayacı</span>
          </div>
          <span class="font-mono text-[15px] font-bold" class:text-[var(--emerald)]={pomo.isBreak} class:text-[var(--accent)]={!pomo.isBreak}>
            {fmtTime(pomo.remainingSecs)}
          </span>
        </div>
        <p class="text-[11.5px] text-[var(--text-secondary)] leading-[1.45] mb-3">
          Canlı RGB aktifken <strong>F1–F12</strong> tuşları geri sayım çubuğuna dönüşür; süre bitince klavye nefes alarak uyarır.
        </p>
        <div class="flex items-center gap-1.5 flex-wrap">
          <button type="button" class="btn btn-primary btn-sm" onclick={() => driver.startPomodoro(25, false)}>25 dk Odak</button>
          <button type="button" class="btn btn-secondary btn-sm" onclick={() => driver.startPomodoro(5, true)}>5 dk Mola</button>
          <button type="button" class="btn btn-secondary btn-sm" onclick={() => driver.startPomodoro(50, false)}>50 dk Derin</button>
          {#if pomo.active}
            <button type="button" class="btn btn-danger-outline btn-sm ml-auto" onclick={() => driver.stopPomodoro()}>Durdur</button>
          {/if}
        </div>
      </div>
    </div>
  </div>
</section>
