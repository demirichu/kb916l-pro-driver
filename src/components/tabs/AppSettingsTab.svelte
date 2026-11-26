<script>
  import { driver } from '../../stores/driver.svelte.js';
  import Icon from '../Icon.svelte';

  const IDLE_OPTIONS = [
    { val: 0,  label: 'Kapalı' },
    { val: 3,  label: '3 dk' },
    { val: 5,  label: '5 dk' },
    { val: 10, label: '10 dk' },
    { val: 15, label: '15 dk' }
  ];
</script>

<section class="tab-fade">
  <div class="grid grid-cols-[1.25fr_1fr] gap-[14px] items-start max-[1060px]:grid-cols-1">
    <!-- Sol Kart: Başlangıç, Sistem Tepsisi & Akıllı HUD -->
    <div class="card">
      <div class="mb-4">
        <div class="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-2">
          <Icon name="sliders" size={16} class="text-[var(--accent)]" />
          <span>Başlangıç, Sistem Tepsisi &amp; Akıllı HUD</span>
        </div>
        <p class="text-[12px] text-[var(--text-secondary)] leading-[1.5] mt-[3px]">
          Bu ayarlar yalnızca masaüstü uygulamasına özeldir ve anında diske kaydedilir. Son seçili profil ve aktif canlı RGB modu açılışta otomatik olarak korunur.
        </p>
      </div>

      <div class="flex flex-col gap-3">
        <div class="flex items-center justify-between gap-4 py-2.5 px-3 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)]">
          <div>
            <div class="text-[13px] font-semibold text-[var(--text-primary)]">Sistem açılışında otomatik başlat</div>
            <div class="text-[12px] text-[var(--text-muted)] mt-[2px]">
              Bilgisayar açıldığında sürücüyü arka planda otomatik olarak başlatır.
            </div>
          </div>
          <label class="switch shrink-0">
            <input type="checkbox" checked={driver.appSettings.autoStart} onchange={(e) => driver.updateAppSettings({ autoStart: e.currentTarget.checked })} />
            <span class="switch-track"></span>
          </label>
        </div>

        <div class="flex items-center justify-between gap-4 py-2.5 px-3 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] transition-opacity" class:opacity-45={!driver.appSettings.autoStart}>
          <div>
            <div class="text-[13px] font-semibold text-[var(--text-primary)]">Sistem tepsisinde gizli başlat</div>
            <div class="text-[12px] text-[var(--text-muted)] mt-[2px]">
              Sistem açılışında pencere hiç oluşturulmaz (sıfır WebView RAM); yalnızca tray ve Rust motoru çalışır.
            </div>
          </div>
          <label class="switch shrink-0">
            <input type="checkbox" checked={driver.appSettings.startMinimized} onchange={(e) => driver.updateAppSettings({ startMinimized: e.currentTarget.checked })} />
            <span class="switch-track"></span>
          </label>
        </div>

        <div class="flex items-center justify-between gap-4 py-2.5 px-3 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)]">
          <div>
            <div class="text-[13px] font-semibold text-[var(--text-primary)]">Kapatınca (X) tray'de çalışmaya devam et</div>
            <div class="text-[12px] text-[var(--text-muted)] mt-[2px]">
              Pencere kapatıldığında WebView belleği tamamen boşaltılır; canlı efektler sistem tepsisinden 7/24 sürer.
            </div>
          </div>
          <label class="switch shrink-0">
            <input type="checkbox" checked={driver.appSettings.minimizeToTray} onchange={(e) => driver.updateAppSettings({ minimizeToTray: e.currentTarget.checked })} />
            <span class="switch-track"></span>
          </label>
        </div>

        <div class="flex items-center justify-between gap-4 py-2.5 px-3 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)]">
          <div>
            <div class="text-[13px] font-semibold text-[var(--text-primary)]">Klavye Üstünde Volume HUD (F1–F12)</div>
            <div class="text-[12px] text-[var(--text-muted)] mt-[2px]">
              Ses seviyesi değiştiğinde 2 saniyeliğine F1–F12 satırı canlı ses çubuğuna dönüşür (Canlı RGB aktifken).
            </div>
          </div>
          <label class="switch shrink-0">
            <input type="checkbox" checked={driver.appSettings.volumeHudEnabled} onchange={(e) => driver.updateAppSettings({ volumeHudEnabled: e.currentTarget.checked })} />
            <span class="switch-track"></span>
          </label>
        </div>

        <div class="flex items-center justify-between gap-4 py-2.5 px-3 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)]">
          <div>
            <div class="text-[13px] font-semibold text-[var(--text-primary)]">Uygulama Bazlı Otomatik Profil (Auto-Profile)</div>
            <div class="text-[12px] text-[var(--text-muted)] mt-[2px]">
              Sol menüde profilin yanındaki süreç adı (.exe / binary) eşleştirmesine göre oyun/uygulama açılınca profili otomatik uygular.
            </div>
          </div>
          <label class="switch shrink-0">
            <input type="checkbox" checked={driver.appSettings.autoProfileEnabled} onchange={(e) => driver.updateAppSettings({ autoProfileEnabled: e.currentTarget.checked })} />
            <span class="switch-track"></span>
          </label>
        </div>
      </div>
    </div>

    <!-- Sağ Kart: Idle Screensaver & Kalıcı Veri Deposu -->
    <div class="flex flex-col gap-[14px]">
      <div class="card">
        <div class="mb-3">
          <div class="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Icon name="fxCircadian" size={16} class="text-[var(--accent)]" />
            <span>Boşta Ekran Koruyucu (Idle Screensaver)</span>
          </div>
          <p class="text-[12px] text-[var(--text-secondary)] leading-[1.5] mt-[3px]">
            Bilgisayara belirtilen süre boyunca dokunulmadığında Canlı RGB otomatik sakin yıldız koruyucusuna geçer; ilk harekette geri döner.
          </p>
        </div>

        <div class="flex flex-wrap gap-1.5">
          {#each IDLE_OPTIONS as opt}
            {@const active = (driver.appSettings.idleScreensaverMins || 0) === opt.val}
            <button
              type="button"
              class="dir-pill"
              class:active
              onclick={() => driver.updateAppSettings({ idleScreensaverMins: opt.val })}
            >
              <span>{opt.label}</span>
            </button>
          {/each}
        </div>
      </div>

      <div class="card">
        <div class="mb-3">
          <div class="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Icon name="layers" size={16} class="text-[var(--accent)]" />
            <span>Kalıcı Veri Deposu</span>
          </div>
          <p class="text-[12px] text-[var(--text-secondary)] leading-[1.5] mt-[3px]">
            KeyMap, DKS/MT kuralları, yerel profiller ve son Canlı RGB konfigürasyonu güncellemelerden etkilenmeyecek şekilde saklanır.
          </p>
        </div>

        {#if driver.configDirPath}
          <div class="font-mono text-[11px] text-[var(--text-muted)] bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)] py-2 px-2.5 mb-3 break-all">
            {driver.configDirPath}{driver.configDirPath.includes('/') ? '/' : '\\'}state.json
          </div>
        {/if}

        <button type="button" class="btn btn-secondary w-full" onclick={() => driver.openConfigDir()}>
          <span>Ayar Klasörünü Aç</span>
        </button>
      </div>

      <div class="card">
        <div class="mb-2.5">
          <div class="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-2">
            <Icon name="info" size={16} class="text-[var(--accent)]" />
            <span>Kapsam &amp; Stok Yazılım Notları</span>
          </div>
          <p class="text-[12px] text-[var(--text-secondary)] leading-[1.5] mt-[3px]">
            KB916L Pro donanım protokolünün tamamı desteklenir; yalnızca stok yazılımda olup bilinçli olarak eklenmeyen 2 modül aşağıdadır:
          </p>
        </div>

        <div class="flex flex-col gap-2 text-[12px] text-[var(--text-secondary)]">
          <div class="py-2 px-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)]">
            <div class="font-semibold text-[var(--text-primary)] mb-0.5">Donanımsal Makro</div>
            <div class="text-[11.5px] leading-[1.45]">Zamanlamalı tuş dizisi kaydedici ve donanım makro oynatıcısı bu sürüme dahil edilmemiştir.</div>
          </div>
          <div class="py-2 px-2.5 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-[var(--radius-sm)]">
            <div class="font-semibold text-[var(--text-primary)] mb-0.5">Masaüstü Uygulama / Metin Tetikleyici</div>
            <div class="text-[11.5px] leading-[1.45]">Tuşa basıldığında harici uygulama başlatma veya metin bloğu yazdırma kısayolları kapsam dışı bırakılmıştır.</div>
          </div>
          <div class="text-[11px] text-[var(--text-muted)] leading-[1.45] px-0.5">
            Not: Tuş bazlı özel RGB boyama firmware Flash belleğinde yer almaz (stok yazılımda da canlı akış kullanır); sürücümüzde <strong>RGB Aydınlatma → Canlı RGB → Tuş Boyama</strong> altında sürükle-boya desteğiyle sunulur.
          </div>
        </div>
      </div>
    </div>
  </div>
</section>
