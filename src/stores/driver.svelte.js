import { kb } from '../lib/api/kb916l-api.js';
import { isTauri, tauriInvoke, tauriListen } from '../lib/hid/hid-transport.js';
import { ZONE0_CONFIG, ZONE1_CONFIG, LIVE_EFFECTS_CONFIG, brightnessPctToLevel, levelToBrightnessPct, speedToLevel, levelToSpeed } from '../lib/config/lighting-modes.js';
import { KB916L_KEYS } from '../lib/config/keyboard-layout.js';
import { CODE_TO_HID, FN_LOCKED_KEY_IDS, getKeyName, PRCS_MODELS, KEYMAP_CATEGORIES } from '../lib/config/key-definitions.js';
import { KEYMAP_LAYER_DEFAULT, KEYMAP_LAYER_FN } from '../lib/hid/protocol.js';
import { LightingEngine } from '../lib/ui/lighting-engine.js';
import { LiveShaderEngine } from '../lib/ui/live-shader-engine.js';
import { SnakeGame } from '../lib/games/snake-game.js';
import { ReflexGame } from '../lib/games/reflex-game.js';
import { SimonGame } from '../lib/games/simon-game.js';
import { PongGame } from '../lib/games/pong-game.js';
import { RhythmGame } from '../lib/games/rhythm-game.js';
import { LightsOutGame } from '../lib/games/lightsout-game.js';
import { registerToastHandler, showToast, log } from '../lib/ui/terminal-logger.js';

export const TAB_TITLES = {
  performance: 'Performans — Rapid Trigger, Polling Rate & Kalibrasyon',
  prcs: 'PRCS / Snap Tap',
  advanced: 'Gelişmiş Tuşlar — DKS, Mod-Tap & TGL',
  keymap: 'Tuş Atama (Key Map)',
  lighting: 'RGB Aydınlatma',
  winlock: 'WinLock Ayarları',
  misc: 'Klavye Arcade',
  settings: 'Uygulama Ayarları'
};

export const STAGE_HINTS = {
  performance: 'Tuşlara tıklayıp basılı tutarak (veya boş alandan kutu çizerek) birden fazla tuş seçebilir, ya da Tüm Klavye ile global ayar yazabilirsiniz.',
  prcs: 'Aktif PRCS çiftleri klavyede vurgulanır. Yapılan her ekleme, silme veya mod değişimi anında klavyeye yazılır.',
  advanced: 'Yukarıdaki klavyeden hedef tuşu seçin; DKS (mor), MT (mavi) veya TGL (yeşil) kuralını doğrudan donanıma yazın.',
  keymap: 'Düzenlemek istediğiniz tuşa tıklayın. Atanan her işlev klavye belleğine anında yazılır.',
  lighting: 'Tüm efekt, yön ve renk değişiklikleri anında klavyeye yansıtılır. Sol ışık barına tıklayarak geçiş yapabilirsiniz.',
  winlock: 'FN + Win kilidi etkinken devre dışı bırakılacak sistem kısayolları klavyede işaretlenir.',
  misc: 'WASD veya Ok tuşlarıyla oyna — oyun hem fiziksel klavyenin LED matrisinde hem yukarıdaki önizlemede canlı akar.',
  settings: 'Masaüstü uygulaması, sistem tepsisi (tray) ve kalıcı profil depolama tercihleri.'
};

class DriverStore {
  isTauri = isTauri;

  // Connection Gate & Shell
  gateVisible = $state(true);
  gateMode = $state('disconnected');
  gateStatusText = $state('Klavye bağlantısı bekleniyor');
  gateSubtitle = $state('Sürücü arayüzüne erişmek için Havit Gamenote KB916L Pro klavyenizi USB üzerinden bağlayın ve cihaz izni verin.');
  gateBtnLabel = $state('Klavyeyi Bağla');
  gateBtnDisabled = $state(false);
  deviceName = $state('KB916L Pro');
  activeTab = $state('performance');

  // Device Telemetry & Watchdog
  hardwarePollingRate = $state(1000);
  selectedPollingRate = $state(1000);
  fwVersion = $state('Okunuyor...');
  fwVersionTitle = $state('');
  fwBuildDate = $state('');
  deviceUuid = $state('');
  watchdogLabel = $state('Donanım okunuyor...');
  watchdogPulse = $state(''); // '' | 'tick' | 'changed'

  // Busy Overlay, Toasts, Cursor Tooltip
  busyLocked = $state(false);
  busyText = $state('Klavye belleğine yazılıyor...');
  factoryResetModalOpen = $state(false);
  liveZone1ModalOpen = $state(false);
  toasts = $state([]);
  tooltip = $state({ visible: false, text: '', icon: null, x: 0, y: 0 });

  // Performance (Actuation + RT + Calibration)
  perfSelectedKeyIds = $state(new Set());
  perKeyActuation = $state({});
  globalActuation = $state({
    travelMm: 1.70, rapidTrigger: false, separateSens: false,
    pressSensitivityMm: 0.05, releaseSensitivityMm: 0.05
  });
  actForm = $state({
    travelMm: 1.70, rapidTrigger: true, separateSens: false,
    pressSensitivityMm: 0.05, releaseSensitivityMm: 0.05
  });
  isCalibrating = $state(false);
  calibratedKeyIds = $state(new Set());

  // PRCS / Snap Tap
  prcsEnabled = $state(true);
  prcsPairs = $state([]);
  prcsKey1 = $state(0x04);
  prcsKey2 = $state(0x07);
  selectedBuilderModel = $state(0);
  listeningTarget = $state(null); // 'prcs1' | 'prcs2' | 'mtHold' | 'mtTap' | null

  // Advanced Key (DKS / MT)
  seniorRules = $state(kb.loadSeniorRulesLocal());
  advMode = $state('dks');
  advSelectedKeyId = $state(null);
  listeningDksRowIdx = $state(null);
  dksDraft = $state({
    topMm: 1.5,
    bottomMm: 3.0,
    rows: [
      { scancode: 0x1A, stages: [true, true, true, false] },
      { scancode: 0xE1, stages: [false, true, false, false] },
      { scancode: null, stages: [false, false, false, false] },
      { scancode: null, stages: [false, false, false, false] }
    ]
  });
  mtHold = $state(0xE0);
  mtTap = $state(0x29);
  mtDurationMs = $state(200);
  tglKey = $state(0x04);

  // KeyMap (Layer 0 & Layer 2 FN)
  keyMapLayers = $state({ 0: {}, 2: {} });
  activeKeyMapLayer = $state(KEYMAP_LAYER_DEFAULT);
  selectedKeyMapId = $state(null);
  activeKeyMapCat = $state(KEYMAP_CATEGORIES[0].id);
  listeningKeyMapBind = $state(false);
  listeningComboKey = $state(false);
  comboMods = $state(new Set([0xE0]));
  comboKeyScancode = $state(0x07);
  keymapSyncState = $state('ready'); // 'ready' | 'writing' | 'saved' | 'error'

  // Lighting & Live Shaders
  activeLightZone = $state(0); // 0 | 1 | 'live'
  lightingEngine = new LightingEngine();
  liveShader = new LiveShaderEngine();
  lightingState = $state({ 0: null, 1: null });
  lightingSyncState = $state('synced'); // 'synced' | 'writing' | 'error' | 'live'
  liveParams = $state({
    effectId: 'aurora_warp',
    brightness: 75,
    speed: 1.0,
    palette: 'CYBERPUNK',
    fireVariant: 'classic',
    audioVariant: 'spectrum_peak',
    direction: 0,
    text: 'KB916L PRO',
    textColor: '#00f5ff',
    textRainbow: false,
    circadianMode: 'auto',
    circadianColor1: '#00b4ff',
    circadianColor2: '#8ce6ff',
    customColors: null
  });
  painterColor = $state('#00f0ff');
  painterEraser = $state(false);
  liveRunning = $state(false);

  // WinLock
  winLock = $state({ win: true, shiftTab: false, altTab: false, altF4: false });

  // Misc / Keyboard Arcade (Snake, Reflex/Aim, Simon Says)
  activeMiscGame = $state('snake'); // 'snake' | 'reflex' | 'simon'
  miscGameActive = $state(false);
  snakeState = $state({
    status: 'idle', score: 0, highScore: 0, length: 3,
    applesEaten: 0, wallMode: 'wrap', difficulty: 'classic', hasBonus: false
  });
  reflexState = $state({
    status: 'idle', mode: 'sprint30', area: 'alpha', hits: 0, misses: 0,
    targetGoal: 30, streak: 0, maxStreak: 0, score: 0, lastMs: 0, avgMs: 0,
    bestMs: 0, accuracy: 100, remainingSec: 30, bestAvgSprint: 0, bestRushScore: 0, targetLabel: '-'
  });
  simonState = $state({
    status: 'idle', padMode: 'classic4', soundEnabled: true,
    level: 0, highLevel: 0, progress: 0, totalSteps: 0, pads: []
  });
  pongState = $state({ status: 'idle', mode: 'ai', scoreL: 0, scoreR: 0, winner: null, winScore: 7 });
  rhythmState = $state({ status: 'idle', bpm: 115, score: 0, highScore: 0, combo: 0, maxCombo: 0, hp: 5, lastJudge: '' });
  lightsOutState = $state({ status: 'idle', level: 1, moves: 0, litCount: 0, bestLevel: 1 });
  pomodoro = $state({ active: false, totalSecs: 1500, remainingSecs: 1500, isBreak: false });

  // Multi-Profile Quick-Swap
  profileStore = $state(kb.loadProfilesStore());

  // Desktop App Settings (Tauri-only)
  appSettings = $state({
    autoStart: false,
    startMinimized: true,
    minimizeToTray: true,
    volumeHudEnabled: true,
    idleScreensaverMins: 0,
    autoProfileEnabled: true
  });
  configDirPath = $state('');

  // Internal non-reactive refs
  keyboard = null;
  _incomingPairs = [];
  _hasInitialSync = false;
  _pendingZone1Change = null;
  _zone1KeepLiveSession = false;
  _snakeGame = null;
  _reflexGame = null;
  _simonGame = null;
  _pongGame = null;
  _rhythmGame = null;
  _lightsOutGame = null;
  _pomoTimer = null;
  _miscStreamTimer = null;
  _preMiscWasLive = false;
  _preMiscEffectId = null;
  _preCalibWasLive = false;
  _preCalibEffectId = null;
  _liveStreamTimer = null;
  _lightWriteTimer = null;
  _lastLightWriteAt = 0;
  _watchdogResetTimer = null;
  _persistTimer = null;
  _pendingPersistPatch = {};
  _toastSeq = 0;
  _initialized = false;

  constructor() {
    const loadedKm = kb.loadKeyMapLocal();
    this.keyMapLayers = { 0: loadedKm.layer0 || {}, 2: loadedKm.layerFn || {} };
    this.lightingState = {
      0: this.lightingEngine.getZoneConfig(0),
      1: this.lightingEngine.getZoneConfig(1)
    };
    this._loadLocalWinLock();
    this._snakeGame = new SnakeGame((snap) => { this.snakeState = snap; });
    this.snakeState = this._snakeGame.getSnapshot();
    this._reflexGame = new ReflexGame((snap) => { this.reflexState = snap; });
    this.reflexState = this._reflexGame.getSnapshot();
    this._simonGame = new SimonGame((snap) => { this.simonState = snap; });
    this.simonState = this._simonGame.getSnapshot();
    this._pongGame = new PongGame((snap) => { this.pongState = snap; });
    this.pongState = this._pongGame.getSnapshot();
    this._rhythmGame = new RhythmGame((snap) => { this.rhythmState = snap; });
    this.rhythmState = this._rhythmGame.getSnapshot();
    this._lightsOutGame = new LightsOutGame((snap) => { this.lightsOutState = snap; });
    this.lightsOutState = this._lightsOutGame.getSnapshot();
    registerToastHandler((msg, type, ms) => this.addToast(msg, type, ms));
  }

  // Derived Stage Badges & Counts
  get totalKeyMapCount() {
    return Object.keys(this.keyMapLayers[0]).length + Object.keys(this.keyMapLayers[2]).length;
  }

  get stageHint() {
    if (this.isCalibrating) {
      return 'Kalibrasyon Modu Aktif: Kalibre etmek istediğiniz her tuşa dibe kadar basıp bırakın, ardından Kaydet ve Bitir butonuna tıklayın.';
    }
    if (this.isCustomPainterActive()) {
      return 'Tuşlara tıklayarak, basılı tutup sürükleyerek veya boş alandan kutu çizerek birden fazla tuşu hızla boyayabilirsiniz.';
    }
    return STAGE_HINTS[this.activeTab] || '';
  }

  get stageBadges() {
    if (this.isCalibrating) {
      return ['Kalibrasyon Aktif', `${this.calibratedKeyIds.size} / ${KB916L_KEYS.length} Tuş`];
    }
    if (this.activeTab === 'performance') {
      const scope = this.perfSelectedKeyIds.size > 0 ? `${this.perfSelectedKeyIds.size} Tuş` : 'Global';
      const p1 = `${scope} • ${Number(this.actForm.travelMm).toFixed(2)} mm`;
      let p2 = 'Rapid Trigger: Kapalı';
      if (this.actForm.rapidTrigger) {
        p2 = this.actForm.separateSens
          ? `RT: ${Number(this.actForm.pressSensitivityMm).toFixed(2)} / ${Number(this.actForm.releaseSensitivityMm).toFixed(2)} mm`
          : `RT: ${Number(this.actForm.pressSensitivityMm).toFixed(2)} mm`;
      }
      return [p1, p2];
    }
    if (this.activeTab === 'prcs') {
      return [this.prcsEnabled ? 'PRCS: Etkin' : 'PRCS: Kapalı', `${this.prcsPairs.length} / 20 Çift`];
    }
    if (this.activeTab === 'advanced') {
      const sel = this.advSelectedKeyId ? KB916L_KEYS.find(k => k.id === this.advSelectedKeyId) : null;
      return [sel ? `Hedef: ${sel.label || 'Space'}` : 'Tuş Seçilmedi', `${this.seniorRules.length} / 40 Kural`];
    }
    if (this.activeTab === 'keymap') {
      const sel = this.selectedKeyMapId ? KB916L_KEYS.find(k => k.id === this.selectedKeyMapId) : null;
      const tag = this.activeKeyMapLayer === KEYMAP_LAYER_FN ? 'FN' : 'L0';
      return [sel ? `${tag} • ${sel.label || 'Space'}` : `${tag} • Tuş Seçin`, `${this.totalKeyMapCount} Özel Atama`];
    }
    if (this.activeTab === 'lighting') {
      if (this.activeLightZone === 'live' || this.liveRunning) {
        const fx = LIVE_EFFECTS_CONFIG.find(e => e.id === this.liveParams.effectId);
        return [isTauri ? 'Canlı Rust Akışı' : 'Canlı WebHID Akışı', fx ? fx.name : 'Canlı Efekt'];
      }
      const z = this.activeLightZone;
      const st = this.lightingState[z];
      const cfg = (z === 0 ? ZONE0_CONFIG : ZONE1_CONFIG)[st.mode];
      return [z === 0 ? 'Tuş Aydınlatması' : 'Sol Işık Barı', cfg ? cfg.name : 'Efekt'];
    }
    if (this.activeTab === 'winlock') {
      const cnt = [this.winLock.win, this.winLock.shiftTab, this.winLock.altTab, this.winLock.altF4].filter(Boolean).length;
      return ['Kısayol: FN + Win', `${cnt} Filtre Aktif`];
    }
    if (this.activeTab === 'misc') {
      if (this.activeMiscGame === 'reflex') {
        return [
          this.reflexState.avgMs ? `Ort: ${this.reflexState.avgMs} ms` : 'Refleks / Aim',
          this.reflexState.bestMs ? `En Hızlı: ${this.reflexState.bestMs} ms` : 'Hazır'
        ];
      }
      if (this.activeMiscGame === 'simon') {
        return [`Seviye: ${this.simonState.level}`, `Rekor: ${this.simonState.highLevel}`];
      }
      if (this.activeMiscGame === 'pong') {
        return [
          `Sol: ${this.pongState.scoreL}`,
          `${this.pongState.mode === 'ai' ? 'AI' : 'Sağ'}: ${this.pongState.scoreR}`
        ];
      }
      if (this.activeMiscGame === 'rhythm') {
        return [`Skor: ${this.rhythmState.score}`, `Kombo: ${this.rhythmState.combo}x`];
      }
      if (this.activeMiscGame === 'lightsout') {
        return [`Seviye: ${this.lightsOutState.level}`, `Kalan: ${this.lightsOutState.litCount}`];
      }
      return [`Skor: ${this.snakeState.score}`, `Rekor: ${this.snakeState.highScore}`];
    }
    if (this.activeTab === 'settings') {
      return ['Desktop Driver', this.appSettings.minimizeToTray ? 'Tray Modu Aktif' : 'Standart Kapanış'];
    }
    return ['', ''];
  }

  getActiveKeyMapBindings() {
    return this.keyMapLayers[this.activeKeyMapLayer] || this.keyMapLayers[0];
  }

  getRulesByKeyId() {
    const map = {};
    for (const r of this.seniorRules) if (r.keyId) map[r.keyId] = r;
    return map;
  }

  // Rust %APPDATA% Kalıcı State Yardımcıları (Tauri-only)
  async _hydrateFromRustState() {
    if (!isTauri) return;
    try {
      const [persisted, dirPath] = await Promise.all([
        tauriInvoke('load_persisted_state'),
        tauriInvoke('get_config_dir_path').catch(() => '')
      ]);
      if (dirPath) this.configDirPath = dirPath;
      if (!persisted || typeof persisted !== 'object') return;

      if (persisted.keymap && typeof persisted.keymap === 'object') {
        this.keyMapLayers = {
          0: persisted.keymap.layer0 || {},
          2: persisted.keymap.layerFn || {}
        };
      }
      if (Array.isArray(persisted.seniorRules)) {
        this.seniorRules = persisted.seniorRules;
      }
      if (persisted.profiles && Array.isArray(persisted.profiles.profiles)) {
        this.profileStore = {
          activeProfileId: persisted.profiles.activeProfileId || null,
          profiles: persisted.profiles.profiles
        };
      }
      if (persisted.winlock && typeof persisted.winlock === 'object') {
        this.winLock = {
          win: !!persisted.winlock.win,
          shiftTab: !!persisted.winlock.shiftTab,
          altTab: !!persisted.winlock.altTab,
          altF4: !!persisted.winlock.altF4
        };
      }
      if (persisted.appSettings && typeof persisted.appSettings === 'object') {
        this.appSettings = { ...this.appSettings, ...persisted.appSettings };
      }
      if (persisted.liveRgbConfig && persisted.liveRgbConfig.effectId) {
        const cfg = persisted.liveRgbConfig;
        this.liveParams = {
          effectId: cfg.effectId,
          brightness: levelToBrightnessPct(brightnessPctToLevel(Math.round((cfg.brightness ?? 0.75) * 100))),
          speed: levelToSpeed(speedToLevel(cfg.speed ?? 1.0)),
          palette: cfg.palette || 'CYBERPUNK',
          fireVariant: cfg.fireVariant || 'classic',
          audioVariant: cfg.audioVariant || 'spectrum_peak',
          direction: cfg.direction ?? 0,
          text: cfg.text || 'KB916L PRO',
          textColor: cfg.textColor || '#00f5ff',
          textRainbow: !!cfg.textRainbow,
          circadianMode: cfg.circadianMode || 'auto',
          circadianColor1: cfg.circadianColor1 || '#00b4ff',
          circadianColor2: cfg.circadianColor2 || '#8ce6ff',
          customColors: Array.isArray(cfg.customColors) ? cfg.customColors : null
        };
      }

      // Eski WebView localStorage'da veri kalmışsa ve Rust state boşsa tek seferlik taşı
      const rustHasNoProfiles = !this.profileStore.profiles.length;
      const rustHasNoKm = !Object.keys(this.keyMapLayers[0]).length && !Object.keys(this.keyMapLayers[2]).length;
      const rustHasNoSr = !this.seniorRules.length;
      if (rustHasNoProfiles && rustHasNoKm && rustHasNoSr) {
        const localProf = kb.loadProfilesStore();
        const localKm = kb.loadKeyMapLocal();
        const localSr = kb.loadSeniorRulesLocal();
        const hasAnyLocal = localProf.profiles.length > 0 ||
          Object.keys(localKm.layer0).length > 0 ||
          Object.keys(localKm.layerFn).length > 0 ||
          localSr.length > 0;
        if (hasAnyLocal) {
          this.profileStore = localProf;
          this.keyMapLayers = { 0: localKm.layer0 || {}, 2: localKm.layerFn || {} };
          this.seniorRules = localSr;
          this._schedulePersistPatch({
            profiles: this.profileStore,
            keymap: { layer0: this.keyMapLayers[0], layerFn: this.keyMapLayers[2] },
            seniorRules: this.seniorRules,
            winlock: this.winLock
          }, 50);
        }
      }

      this._syncAllKeyboardOverlays();
    } catch (e) {
      log(`Kalıcı state okuma uyarısı: ${e}`, 'warn');
    }
  }

  _schedulePersistPatch(patch, debounceMs = 120) {
    if (!isTauri) return;
    Object.assign(this._pendingPersistPatch, patch);
    clearTimeout(this._persistTimer);
    this._persistTimer = setTimeout(async () => {
      const payload = { ...this._pendingPersistPatch };
      this._pendingPersistPatch = {};
      try {
        await tauriInvoke('patch_persisted_state', { patch: payload });
      } catch (e) {
        log(`Kalıcı state yazma uyarısı: ${e}`, 'warn');
      }
    }, debounceMs);
  }

  async updateAppSettings(patch) {
    if (!isTauri) return;
    const prev = { ...this.appSettings };
    const next = { ...this.appSettings, ...patch };
    this.appSettings = next;
    try {
      const saved = await tauriInvoke('update_app_settings', { settings: next });
      if (saved) this.appSettings = { ...this.appSettings, ...saved };
      showToast('Uygulama ayarları kaydedildi.', 'success', 1800);
    } catch (e) {
      this.appSettings = prev;
      showToast(`Ayar kaydedilemedi: ${e}`, 'error');
    }
  }

  async openConfigDir() {
    if (!isTauri) return;
    try {
      await tauriInvoke('open_config_dir');
    } catch (e) {
      showToast(`Klasör açılamadı: ${e}`, 'error');
    }
  }

  // Lifecycle & Global Listeners
  async init() {
    if (this._initialized) return;
    this._initialized = true;
    this._bindApiEvents();
    this._bindWindowEvents();

    if (isTauri) {
      await this._hydrateFromRustState();
      this._bindTauriLiveEvents();
    }

    if (!isTauri && !navigator.hid) {
      this.gateSubtitle = 'Bu tarayıcı WebHID API desteklemiyor. Sürücüyü kullanmak için Google Chrome veya Microsoft Edge kullanın.';
      this.showGate('unsupported', 'WebHID Desteklenmiyor', 'Desteklenmeyen Tarayıcı', true);
      return;
    }

    try {
      const target = await kb.transport.getGrantedDevice();
      if (target) {
        this.showGate('reconnecting', isTauri ? 'KB916L Pro algılandı, bağlanılıyor...' : 'İzinli cihaz algılandı, bağlanılıyor...', 'Bağlanılıyor...', true);
        const ok = await kb.transport.openDevice(target);
        if (!ok) this.showGate('disconnected', 'Klavyeyi bağlamak için aşağıdaki butona tıklayın.', 'Klavyeyi Bağla', false);
      } else {
        this.showGate('disconnected', 'Klavye bağlantısı bekleniyor.', 'Klavyeyi Bağla', false);
      }
    } catch (e) {
      log(`Başlangıç cihaz taraması: ${e.message}`, 'warn');
      this.showGate('disconnected', 'Klavye bağlantısı bekleniyor.', 'Klavyeyi Bağla', false);
    }
  }

  attachKeyboard(renderer) {
    this.keyboard = renderer;
    this._syncAllKeyboardOverlays();
  }

  _syncAllKeyboardOverlays() {
    if (!this.keyboard) return;
    this.keyboard.setActiveTab(this.activeTab);
    this.keyboard.setPerfSelection(this.perfSelectedKeyIds, this.perKeyActuation, this.globalActuation, false);
    this.keyboard.setActuationState(this.actForm, false);
    this.keyboard.setCalibrationState(this.isCalibrating, this.calibratedKeyIds);
    this.keyboard.setPrcsState({ enabled: this.prcsEnabled, pairs: this.prcsPairs, hoverIndex: -1 });
    this.keyboard.setAdvancedState({ selectedKeyId: this.advSelectedKeyId, rulesByKeyId: this.getRulesByKeyId() });
    this.keyboard.setKeyMapState({
      layer: this.activeKeyMapLayer,
      bindings: this.getActiveKeyMapBindings(),
      selectedKeyId: this.selectedKeyMapId
    });
    this.keyboard.setWinLockState(this.winLock);
    this.keyboard.setActiveLightZone(this.activeLightZone === 1 ? 1 : 0);
  }

  // Toast, Busy, Tooltip, Watchdog
  addToast(msg, type = 'info', durationMs = 3000) {
    const id = ++this._toastSeq;
    this.toasts = [...this.toasts.slice(-2), { id, msg, type }];
    setTimeout(() => {
      this.toasts = this.toasts.filter(t => t.id !== id);
    }, durationMs);
  }

  setHardwareBusy(busy, message = 'Klavye belleğine yazılıyor...') {
    this.busyLocked = !!busy;
    this.busyText = message;
    this.keyboard?.setBusyDimmed(this.busyLocked);
  }

  showCursorTooltip(text, clientX, clientY, icon = null) {
    if (!text) return this.hideCursorTooltip();
    this.tooltip = { visible: true, text, icon, x: clientX, y: clientY };
  }

  hideCursorTooltip() {
    if (this.tooltip.visible) this.tooltip = { ...this.tooltip, visible: false };
  }

  pulseWatchdog(detectedChange = false, customMsg = null) {
    this.watchdogPulse = '';
    requestAnimationFrame(() => {
      this.watchdogPulse = detectedChange ? 'changed' : 'tick';
    });
    if (detectedChange && customMsg) {
      this.watchdogLabel = customMsg;
      clearTimeout(this._watchdogResetTimer);
      this._watchdogResetTimer = setTimeout(() => {
        this.watchdogLabel = this.liveRunning ? (isTauri ? 'Rust canlı RGB aktif' : 'Canlı RGB akışı aktif') : 'Canlı izleme aktif';
      }, 3200);
    }
    setTimeout(() => { this.watchdogPulse = ''; }, detectedChange ? 900 : 320);
  }

  // Gate & Connection
  showGate(mode = 'disconnected', statusMsg = 'Klavye algılanmadı', btnLabel = 'Klavyeyi Bağla', btnDisabled = false) {
    if (this.miscGameActive) {
      if (this._miscStreamTimer) { clearInterval(this._miscStreamTimer); this._miscStreamTimer = null; }
      this.miscGameActive = false;
      this._stopAllMiscEngines();
      this.liveShader.setCustomRenderer(null);
      this.liveShader.setEnabled(false);
    }
    if (!isTauri) this.stopLiveShaderLoop(false);
    this.isCalibrating = false;
    this._preCalibWasLive = false;
    this._preCalibEffectId = null;
    this.calibratedKeyIds = new Set();
    this.hideCursorTooltip();
    this.setHardwareBusy(false);
    this.cancelAllKeyListening();
    clearTimeout(this._lightWriteTimer);
    if (mode !== 'reconnecting') this._hasInitialSync = false;
    if (mode === 'disconnected') {
      this.fwVersion = 'Okunuyor...';
      this.fwBuildDate = '';
      this.deviceUuid = '';
    }
    this.gateVisible = true;
    this.gateMode = mode;
    this.gateStatusText = statusMsg;
    this.gateBtnLabel = btnLabel;
    this.gateBtnDisabled = !!btnDisabled;
  }

  showWorkspace() {
    this.gateVisible = false;
    this.deviceName = kb.getDeviceName();
  }

  async connectDevice() {
    try {
      this.showGate('reconnecting', 'Cihaz seçiliyor...', 'Bağlanılıyor...', true);
      const ok = await kb.connect();
      if (!ok && !kb.isConnected()) {
        this.showGate('disconnected', 'Bağlantı kurulamadı. Tekrar deneyin.', 'Klavyeyi Bağla', false);
      }
    } catch (err) {
      log(`Bağlantı iptal/hata: ${err.message}`, 'warn');
      this.showGate('disconnected', 'Klavye bağlantısı bekleniyor', 'Klavyeyi Bağla', false);
    }
  }

  async disconnectDevice() {
    if (isTauri && this.liveRunning) {
      try { await tauriInvoke('stop_live_effect'); } catch {}
      this.liveRunning = false;
      this.liveShader.setEnabled(false);
    }
    await kb.disconnect();
  }

  copyUuid() {
    if (!this.deviceUuid || !navigator.clipboard) return;
    navigator.clipboard.writeText(this.deviceUuid)
      .then(() => showToast('Cihaz UUID panoya kopyalandı.', 'info'))
      .catch(() => {});
  }

  switchTab(tab) {
    if (this.busyLocked || !tab || tab === this.activeTab) return;
    if (tab === 'settings' && !isTauri) return;
    if (this.isCalibrating) {
      showToast('Kalibrasyon aktifken sekme değiştirilemez. Önce kalibrasyonu bitirin.', 'info', 2500);
      return;
    }
    if (this.activeTab === 'misc' && tab !== 'misc' && this.miscGameActive) {
      this.stopMiscGame();
    }
    this.hideCursorTooltip();
    this.cancelAllKeyListening();
    this.activeTab = tab;
    this.keyboard?.setActiveTab(tab);
  }

  // Key Listening Cancellation
  cancelAllKeyListening() {
    this.listeningTarget = null;
    this.listeningKeyMapBind = false;
    this.listeningComboKey = false;
    this.listeningDksRowIdx = null;
    this.keyboard?.setPickMode(false);
  }

  togglePickerTarget(target) {
    if (this.listeningTarget === target) {
      this.cancelAllKeyListening();
    } else {
      this.cancelAllKeyListening();
      this.listeningTarget = target;
      this.keyboard?.setPickMode(true);
    }
  }

  assignPickedKey(scancode) {
    if (this.listeningTarget === 'prcs1') this.prcsKey1 = scancode;
    else if (this.listeningTarget === 'prcs2') this.prcsKey2 = scancode;
    else if (this.listeningTarget === 'mtHold') this.mtHold = scancode;
    else if (this.listeningTarget === 'mtTap') this.mtTap = scancode;
    else if (this.listeningTarget === 'tglKey') this.tglKey = scancode;
    this.cancelAllKeyListening();
  }

  // Virtual Keyboard Interactions
  handlePerfDragSelection(nextSet, isFinal) {
    if (this.busyLocked || this.isCalibrating) return;
    this.perfSelectedKeyIds = new Set(nextSet);
    if (isFinal) this._loadSelectionToSliders();
    this._syncPerfToKeyboard(false);
  }

  handleVirtualKeyClick(key) {
    if (this.busyLocked || this.isCalibrating) return;

    if (this.listeningTarget && key.scancode !== null) {
      this.assignPickedKey(key.scancode);
      return;
    }
    if (this.listeningDksRowIdx !== null && key.scancode !== null) {
      this.dksDraft.rows[this.listeningDksRowIdx].scancode = key.scancode;
      this.cancelAllKeyListening();
      return;
    }

    if (this.activeTab === 'performance') {
      const next = new Set(this.perfSelectedKeyIds);
      if (next.has(key.id)) next.delete(key.id);
      else next.add(key.id);
      this.perfSelectedKeyIds = next;
      this._loadSelectionToSliders();
      this._syncPerfToKeyboard(false);
      return;
    }

    if (this.activeTab === 'advanced') {
      if (key.id === 'fn') {
        showToast('FN tuşuna DKS / MT atanamaz.', 'info', 2000);
        return;
      }
      this.advSelectedKeyId = this.advSelectedKeyId === key.id ? null : key.id;
      const existing = this.advSelectedKeyId ? this.getRulesByKeyId()[this.advSelectedKeyId] : null;
      if (existing) this.loadRuleIntoAdvEditor(existing);
      this.keyboard?.setAdvancedState({ selectedKeyId: this.advSelectedKeyId, rulesByKeyId: this.getRulesByKeyId() });
      return;
    }

    if (this.activeTab === 'keymap') {
      if (this.activeKeyMapLayer === KEYMAP_LAYER_FN && FN_LOCKED_KEY_IDS.has(key.id)) {
        showToast(`${key.label || key.id} tuşu FN katmanında donanımsal olarak kilitlidir.`, 'info', 2200);
        return;
      }
      this.selectedKeyMapId = this.selectedKeyMapId === key.id ? null : key.id;
      this.cancelAllKeyListening();
      this.keyboard?.setKeyMapState({
        layer: this.activeKeyMapLayer,
        bindings: this.getActiveKeyMapBindings(),
        selectedKeyId: this.selectedKeyMapId
      });
      return;
    }

    if (this.activeTab === 'lighting' && this.activeLightZone === 'live' && this.liveParams.effectId === 'custom_painter') {
      this.paintKeyOnCustom(key);
      return;
    }

    if (this.activeTab === 'lighting' && this.activeLightZone === 1 && !this.liveRunning) {
      this.switchLightZone(0);
    }

    if (this.activeTab === 'misc' && this.miscGameActive && key.scancode !== null) {
      if (this.activeMiscGame === 'reflex') {
        this._reflexGame.handleKeyPress(key.scancode, performance.now());
      } else if (this.activeMiscGame === 'simon') {
        this._simonGame.handleKeyPress(key.scancode, performance.now());
      } else if (this.activeMiscGame === 'lightsout') {
        this._lightsOutGame.handleKeyPress(key.scancode, performance.now());
      }
    }
  }

  handleZone1Click() {
    if (this.busyLocked || this.isCalibrating) return;
    if (this.activeTab !== 'lighting') this.switchTab('lighting');
    this.switchLightZone(1);
  }

  // Performance: Actuation, RT, Calibration, Polling
  _loadSelectionToSliders() {
    if (this.perfSelectedKeyIds.size === 0) {
      this.actForm = { ...this.globalActuation };
    } else if (this.perfSelectedKeyIds.size === 1) {
      const id = [...this.perfSelectedKeyIds][0];
      this.actForm = { ...(this.perKeyActuation[id] || this.globalActuation) };
    } else {
      for (const id of this.perfSelectedKeyIds) {
        if (this.perKeyActuation[id]) {
          this.actForm = { ...this.perKeyActuation[id] };
          return;
        }
      }
      this.actForm = { ...this.globalActuation };
    }
  }

  _syncPerfToKeyboard(previewGlobal = false) {
    this.keyboard?.setPerfSelection(this.perfSelectedKeyIds, this.perKeyActuation, this.globalActuation, previewGlobal);
    this.keyboard?.setActuationState(this.actForm, previewGlobal);
  }

  onActuationInput() {
    if (!this.actForm.separateSens) {
      this.actForm.releaseSensitivityMm = this.actForm.pressSensitivityMm;
    }
    this._syncPerfToKeyboard(this.perfSelectedKeyIds.size === 0);
  }

  applyActuationPreset(cfg) {
    this.actForm = { ...cfg };
    this._syncPerfToKeyboard(this.perfSelectedKeyIds.size === 0);
  }

  selectPerfGroup(ids) {
    this.perfSelectedKeyIds = new Set(ids);
    this._loadSelectionToSliders();
    this._syncPerfToKeyboard(false);
  }

  async refreshAllActuationFromHardware() {
    if (this.busyLocked || this.isCalibrating || !kb.isConnected()) return;
    this.setHardwareBusy(true, '81 tuş manyetik ayarları donanımdan okunuyor...');
    try {
      const res = await kb.readAllPerKeyActuation();
      const count = res ? Object.keys(res).length : 0;
      showToast(count > 0 ? `${count} tuşun gerçek manyetik ayarları donanımdan okundu.` : 'Donanımdan manyetik ayarlar okunamadı.', count > 0 ? 'success' : 'error');
    } finally {
      this.setHardwareBusy(false);
    }
  }

  async resetSelectedPerfToGlobal() {
    if (this.busyLocked || this.perfSelectedKeyIds.size === 0) return;
    const selectedKeys = KB916L_KEYS.filter(k => this.perfSelectedKeyIds.has(k.id));
    const ok = await kb.setActuation({ ...this.globalActuation, selectedKeys, silent: true });
    if (ok) {
      const nextMap = { ...this.perKeyActuation };
      for (const k of selectedKeys) delete nextMap[k.id];
      this.perKeyActuation = nextMap;
      this.actForm = { ...this.globalActuation };
      this._syncPerfToKeyboard(false);
      showToast(`${selectedKeys.length} tuş global tetikleme ayarına (${this.globalActuation.travelMm.toFixed(2)} mm) döndürüldü.`, 'success');
    }
  }

  async saveActuation() {
    if (this.busyLocked || this.isCalibrating) return;
    const sepOn = !!this.actForm.separateSens;
    const press = Number(this.actForm.pressSensitivityMm);
    const cfg = {
      travelMm: Number(this.actForm.travelMm),
      rapidTrigger: !!this.actForm.rapidTrigger,
      separateSens: sepOn,
      pressSensitivityMm: press,
      releaseSensitivityMm: sepOn ? Number(this.actForm.releaseSensitivityMm) : press
    };
    const isSameCfg = (a, b) =>
      Number(a.travelMm) === Number(b.travelMm)
      && !!a.rapidTrigger === !!b.rapidTrigger
      && !!a.separateSens === !!b.separateSens
      && Number(a.pressSensitivityMm) === Number(b.pressSensitivityMm)
      && Number(a.releaseSensitivityMm) === Number(b.releaseSensitivityMm);

    if (this.perfSelectedKeyIds.size > 0) {
      const selectedKeys = KB916L_KEYS.filter(k => this.perfSelectedKeyIds.has(k.id));
      const ok = await kb.setActuation({ ...cfg, selectedKeys });
      if (ok) {
        const same = isSameCfg(cfg, this.globalActuation);
        const nextMap = { ...this.perKeyActuation };
        for (const k of selectedKeys) {
          if (same) delete nextMap[k.id];
          else nextMap[k.id] = { ...cfg };
        }
        this.perKeyActuation = nextMap;
        this._syncPerfToKeyboard(false);
      }
      return;
    }

    // "Tüm Klavye" modu: yalnızca özel ayarı olmayan (global) tuşları hedef al, özel tuşları koru
    const customIds = new Set(Object.keys(this.perKeyActuation));
    if (customIds.size > 0) {
      const targetKeys = KB916L_KEYS.filter(k => !customIds.has(k.id));
      if (targetKeys.length === 0) {
        showToast('Tüm tuşlarda özel ayar mevcut; değiştirmek istediğiniz tuşları seçin veya önce sıfırlayın.', 'info');
        return;
      }
      const ok = await kb.setActuation({ ...cfg, selectedKeys: targetKeys, silent: true });
      if (ok) {
        this.globalActuation = { ...cfg };
        const nextMap = {};
        for (const [id, kCfg] of Object.entries(this.perKeyActuation)) {
          if (!isSameCfg(kCfg, cfg)) nextMap[id] = kCfg;
        }
        this.perKeyActuation = nextMap;
        const keptCount = Object.keys(nextMap).length;
        this._syncPerfToKeyboard(false);
        showToast(
          keptCount > 0
            ? `Tetikleme (${cfg.travelMm.toFixed(2)} mm) ${targetKeys.length} global tuşa uygulandı (${keptCount} özel tuş korundu).`
            : `Tetikleme (${cfg.travelMm.toFixed(2)} mm) tüm klavyeye uygulandı.`,
          'success'
        );
      }
    } else {
      const ok = await kb.setActuation({ ...cfg, selectedKeys: [] });
      if (ok) {
        this.globalActuation = { ...cfg };
        this._syncPerfToKeyboard(false);
      }
    }
  }

  async _restoreLiveAfterCalibration() {
    const restoreLive = this._preCalibWasLive;
    const restoreId = this._preCalibEffectId;
    this._preCalibWasLive = false;
    this._preCalibEffectId = null;
    if (restoreLive && restoreId && kb.isConnected() && !this.miscGameActive) {
      await this.startLiveShaderLoop(restoreId);
    }
  }

  async toggleCalibration() {
    if (this.busyLocked) return;
    if (!this.isCalibrating) {
      this._preCalibWasLive = this.liveRunning;
      this._preCalibEffectId = this.liveParams.effectId;
      if (this.liveRunning) await this.stopLiveShaderLoop(true);
      this.calibratedKeyIds = new Set();
      this.isCalibrating = true;
      const ok = await kb.startCalibration();
      if (!ok) {
        this.isCalibrating = false;
        showToast('Kalibrasyon başlatılamadı.', 'error');
        await this._restoreLiveAfterCalibration();
      } else {
        showToast('Kalibrasyon başladı — tuşlara sırayla dibe kadar basın.', 'info', 3500);
      }
      this.keyboard?.setCalibrationState(this.isCalibrating, this.calibratedKeyIds);
    } else {
      const count = this.calibratedKeyIds.size;
      this.isCalibrating = false;
      await kb.stopCalibration();
      this.keyboard?.setCalibrationState(false, this.calibratedKeyIds);
      showToast(`Kalibrasyon tamamlandı (${count} tuş doğrulandı) ve belleğe kaydedildi.`, 'success');
      await this._restoreLiveAfterCalibration();
    }
  }

  applyPollingRate() {
    if (this.selectedPollingRate !== this.hardwarePollingRate) {
      kb.setPollingRate(this.selectedPollingRate);
    }
  }

  // PRCS / Snap Tap
  setPrcsHover(idx) {
    this.keyboard?.setPrcsState({ enabled: this.prcsEnabled, pairs: this.prcsPairs, hoverIndex: idx });
  }

  async togglePrcsGlobal(nextEnabled) {
    if (this.busyLocked) return;
    const prev = this.prcsEnabled;
    this.prcsEnabled = !!nextEnabled;
    this.setHardwareBusy(true, nextEnabled ? 'PRCS etkinleştiriliyor...' : 'PRCS kapatılıyor...');
    try {
      const ok = await kb.setSnapTapGlobalSwitchAndWaitAck(nextEnabled);
      if (ok) {
        this.setPrcsHover(-1);
        showToast(`PRCS ${nextEnabled ? 'etkinleştirildi' : 'kapatıldı'}.`, 'success');
      } else {
        this.prcsEnabled = prev;
        showToast('PRCS anahtarı donanıma yazılamadı.', 'error');
      }
    } finally {
      this.hideCursorTooltip();
      this.setHardwareBusy(false);
    }
  }

  async _commitPrcsPairs(nextPairs, busyMsg, successMsg) {
    if (this.busyLocked) return false;
    const prev = this.prcsPairs.map(p => ({ ...p }));
    this.setHardwareBusy(true, busyMsg);
    try {
      const ok = await kb.setSnapTapPairsAndWaitAck(nextPairs);
      if (ok) {
        this.prcsPairs = nextPairs;
        this.setPrcsHover(-1);
        if (successMsg) showToast(successMsg, 'success');
        return true;
      }
      this.prcsPairs = prev;
      this.setPrcsHover(-1);
      showToast('PRCS kuralları klavyeye yazılamadı.', 'error');
      return false;
    } finally {
      this.hideCursorTooltip();
      this.setHardwareBusy(false);
    }
  }

  async addPairDirect(k1, k2, model = 0) {
    if (k1 === k2) return showToast('Bir çiftte aynı tuş iki kez seçilemez.', 'error');
    if (this.prcsPairs.length >= 20) return showToast('En fazla 20 adet PRCS kuralı tanımlanabilir.', 'error');
    if (this.prcsPairs.some(p => (p.key1 === k1 && p.key2 === k2) || (p.key1 === k2 && p.key2 === k1))) {
      return showToast(`${getKeyName(k1)} + ${getKeyName(k2)} kombinasyonu zaten kayıtlı.`, 'error');
    }
    await this._commitPrcsPairs(
      [...this.prcsPairs, { key1: k1, key2: k2, model }],
      `${getKeyName(k1)} + ${getKeyName(k2)} klavye belleğine yazılıyor...`,
      `${getKeyName(k1)} + ${getKeyName(k2)} klavyeye kaydedildi.`
    );
  }

  async updatePairModel(idx, newModel) {
    if (idx < 0 || idx >= this.prcsPairs.length || this.prcsPairs[idx].model === newModel) return;
    const next = this.prcsPairs.map((p, i) => i === idx ? { ...p, model: newModel } : { ...p });
    const m = PRCS_MODELS.find(x => x.id === newModel);
    await this._commitPrcsPairs(next, 'Öncelik kuralı klavyeye yazılıyor...', `${getKeyName(next[idx].key1)} + ${getKeyName(next[idx].key2)} → ${m?.title || ''}`);
  }

  async removePair(idx) {
    if (idx < 0 || idx >= this.prcsPairs.length) return;
    const t = this.prcsPairs[idx];
    await this._commitPrcsPairs(
      this.prcsPairs.filter((_, i) => i !== idx),
      `${getKeyName(t.key1)} + ${getKeyName(t.key2)} kaldırılıyor...`,
      `${getKeyName(t.key1)} + ${getKeyName(t.key2)} klavyeden silindi.`
    );
  }

  // Advanced Key (DKS / MT)
  selectAdvRule(rule) {
    this.advSelectedKeyId = rule.keyId;
    this.loadRuleIntoAdvEditor(rule);
    this.keyboard?.setAdvancedState({ selectedKeyId: this.advSelectedKeyId, rulesByKeyId: this.getRulesByKeyId() });
  }

  clearAdvTarget() {
    this.advSelectedKeyId = null;
    this.keyboard?.setAdvancedState({ selectedKeyId: null, rulesByKeyId: this.getRulesByKeyId() });
  }

  loadRuleIntoAdvEditor(rule) {
    if (!rule) return;
    if (rule.type === 'dks') {
      this.advMode = 'dks';
      const rows = Array.from({ length: 4 }, (_, i) => {
        const r = rule.rows?.[i];
        return r && r.scancode != null
          ? { scancode: r.scancode, stages: [...(r.stages || [false, false, false, false])] }
          : { scancode: null, stages: [false, false, false, false] };
      });
      this.dksDraft = { topMm: Number(rule.topMm ?? 1.5), bottomMm: Number(rule.bottomMm ?? 3.0), rows };
    } else if (rule.type === 'mt') {
      this.advMode = 'mt';
      if (rule.holdScancode != null) this.mtHold = rule.holdScancode;
      if (rule.tapScancode != null) this.mtTap = rule.tapScancode;
      this.mtDurationMs = Number(rule.holdDurationMs ?? 200);
    } else if (rule.type === 'tgl') {
      this.advMode = 'tgl';
      if (rule.keyScancode != null) this.tglKey = rule.keyScancode;
    }
  }

  setDksPreset(kind) {
    if (kind === 'walkRun') {
      this.dksDraft = {
        topMm: 1.5, bottomMm: 3.0,
        rows: [
          { scancode: 0x1A, stages: [true, true, true, false] },
          { scancode: 0xE1, stages: [false, true, false, false] },
          { scancode: null, stages: [false, false, false, false] },
          { scancode: null, stages: [false, false, false, false] }
        ]
      };
    } else if (kind === 'tapRelease') {
      this.dksDraft = {
        topMm: 1.5, bottomMm: 3.0,
        rows: [
          { scancode: 0x14, stages: [true, false, false, false] },
          { scancode: 0x08, stages: [false, false, true, false] },
          { scancode: null, stages: [false, false, false, false] },
          { scancode: null, stages: [false, false, false, false] }
        ]
      };
    } else {
      this.dksDraft = {
        ...this.dksDraft,
        rows: this.dksDraft.rows.map(() => ({ scancode: null, stages: [false, false, false, false] }))
      };
    }
  }

  toggleDksKeyCapture(rIdx) {
    if (this.listeningDksRowIdx === rIdx) {
      this.cancelAllKeyListening();
    } else {
      this.cancelAllKeyListening();
      this.listeningDksRowIdx = rIdx;
      this.keyboard?.setPickMode(true);
    }
  }

  toggleDksStage(rIdx, sIdx) {
    const row = this.dksDraft.rows[rIdx];
    if (row.scancode === null) {
      showToast(`Önce ${rIdx + 1}. satır için çıktı tuşu seçin.`, 'info', 2000);
      return;
    }
    row.stages[sIdx] = !row.stages[sIdx];
  }

  _reassignSeniorSlots() {
    this.seniorRules.forEach((r, i) => { r.slot = i; });
  }

  async _commitSeniorRules(busyMsg, successMsg) {
    if (this.busyLocked) return false;
    this._reassignSeniorSlots();
    kb.saveSeniorRulesLocal(this.seniorRules);
    this._schedulePersistPatch({ seniorRules: this.seniorRules });
    this.keyboard?.setAdvancedState({ selectedKeyId: this.advSelectedKeyId, rulesByKeyId: this.getRulesByKeyId() });
    if (!kb.isConnected()) return false;
    this.setHardwareBusy(true, busyMsg);
    try {
      const ok = await kb.writeKeyMapAndSeniorKeysAndWaitAck({
        layer0Bindings: this.keyMapLayers[0],
        layerFnBindings: this.keyMapLayers[2],
        seniorRules: this.seniorRules,
        syncSeniorSlots: true
      });
      if (ok && successMsg) showToast(successMsg, 'success');
      else if (!ok) showToast('Gelişmiş tuş kuralı klavyeye yazılamadı.', 'error');
      return ok;
    } finally {
      this.hideCursorTooltip();
      this.setHardwareBusy(false);
    }
  }

  async saveCurrentDksRule() {
    if (!this.advSelectedKeyId) return showToast('Önce yukarıdaki klavyeden hedef tuşu seçin.', 'info');
    const activeRows = this.dksDraft.rows
      .filter(r => r.scancode !== null && r.stages.some(Boolean))
      .map(r => ({ scancode: r.scancode, bytes: [0x00, r.scancode & 0xFF, 0x00, 0x00], stages: [...r.stages] }));
    if (!activeRows.length) return showToast('En az bir satırda tuş ve aktif aşama (●) seçmelisiniz.', 'error');

    const keyObj = KB916L_KEYS.find(k => k.id === this.advSelectedKeyId);
    const idx = this.seniorRules.findIndex(r => r.keyId === this.advSelectedKeyId);
    if (idx === -1 && this.seniorRules.length >= 40) return showToast('En fazla 40 adet DKS / MT kuralı tanımlanabilir.', 'error');

    const rule = {
      type: 'dks', keyId: this.advSelectedKeyId,
      topMm: Number(this.dksDraft.topMm), bottomMm: Number(this.dksDraft.bottomMm),
      rows: activeRows, summary: activeRows.map(r => getKeyName(r.scancode)).join(' + ')
    };
    const next = [...this.seniorRules];
    if (idx >= 0) next[idx] = rule; else next.push(rule);
    this.seniorRules = next;
    await this._commitSeniorRules(`${keyObj?.label || 'Tuş'} için DKS kuralı yazılıyor...`, `${keyObj?.label || 'Tuş'} → DKS (${rule.summary}) klavyeye kaydedildi.`);
  }

  async saveCurrentMtRule() {
    if (!this.advSelectedKeyId) return showToast('Önce yukarıdaki klavyeden hedef tuşu seçin.', 'info');
    const keyObj = KB916L_KEYS.find(k => k.id === this.advSelectedKeyId);
    const idx = this.seniorRules.findIndex(r => r.keyId === this.advSelectedKeyId);
    if (idx === -1 && this.seniorRules.length >= 40) return showToast('En fazla 40 adet DKS / MT kuralı tanımlanabilir.', 'error');

    const rule = {
      type: 'mt', keyId: this.advSelectedKeyId,
      holdScancode: this.mtHold, tapScancode: this.mtTap,
      holdBytes: [0x00, this.mtHold & 0xFF, 0x00, 0x00],
      tapBytes: [0x00, this.mtTap & 0xFF, 0x00, 0x00],
      holdDurationMs: Number(this.mtDurationMs),
      summary: `Hold ${getKeyName(this.mtHold)} / Tap ${getKeyName(this.mtTap)} (${this.mtDurationMs}ms)`
    };
    const next = [...this.seniorRules];
    if (idx >= 0) next[idx] = rule; else next.push(rule);
    this.seniorRules = next;
    await this._commitSeniorRules(`${keyObj?.label || 'Tuş'} için Mod-Tap kuralı yazılıyor...`, `${keyObj?.label || 'Tuş'} → MT (${rule.summary}) klavyeye kaydedildi.`);
  }

  async saveCurrentTglRule() {
    if (!this.advSelectedKeyId) return showToast('Önce yukarıdaki klavyeden hedef tuşu seçin.', 'info');
    const keyObj = KB916L_KEYS.find(k => k.id === this.advSelectedKeyId);
    const idx = this.seniorRules.findIndex(r => r.keyId === this.advSelectedKeyId);
    if (idx === -1 && this.seniorRules.length >= 40) return showToast('En fazla 40 adet DKS / MT / TGL kuralı tanımlanabilir.', 'error');

    const rule = {
      type: 'tgl', keyId: this.advSelectedKeyId,
      keyScancode: this.tglKey,
      keyBytes: [0x00, this.tglKey & 0xFF, 0x00, 0x00],
      summary: `Toggle ${getKeyName(this.tglKey)}`
    };
    const next = [...this.seniorRules];
    if (idx >= 0) next[idx] = rule; else next.push(rule);
    this.seniorRules = next;
    await this._commitSeniorRules(`${keyObj?.label || 'Tuş'} için TGL kuralı yazılıyor...`, `${keyObj?.label || 'Tuş'} → TGL (${getKeyName(this.tglKey)}) klavyeye kaydedildi.`);
  }

  async removeSeniorRule(idx) {
    if (idx < 0 || idx >= this.seniorRules.length) return;
    const keyObj = KB916L_KEYS.find(k => k.id === this.seniorRules[idx].keyId);
    this.seniorRules = this.seniorRules.filter((_, i) => i !== idx);
    await this._commitSeniorRules(`${keyObj?.label || 'Tuş'} kuralı siliniyor...`, `${keyObj?.label || 'Tuş'} varsayılan işlevine döndürüldü.`);
  }

  // KeyMap
  switchKeyMapLayer(layerId) {
    this.activeKeyMapLayer = layerId === KEYMAP_LAYER_FN ? KEYMAP_LAYER_FN : KEYMAP_LAYER_DEFAULT;
    this.cancelAllKeyListening();
    if (this.activeKeyMapLayer === KEYMAP_LAYER_FN && this.selectedKeyMapId && FN_LOCKED_KEY_IDS.has(this.selectedKeyMapId)) {
      this.selectedKeyMapId = null;
    }
    this.keyboard?.setKeyMapState({
      layer: this.activeKeyMapLayer,
      bindings: this.getActiveKeyMapBindings(),
      selectedKeyId: this.selectedKeyMapId
    });
  }

  toggleComboMod(modCode) {
    const next = new Set(this.comboMods);
    if (next.has(modCode)) next.delete(modCode);
    else {
      if (next.size >= 2) return showToast('Bir kombinasyonda en fazla 2 değiştirici + 1 tuş seçilebilir.', 'info', 2200);
      next.add(modCode);
    }
    this.comboMods = next;
  }

  applyCurrentComboBinding() {
    if (!this.selectedKeyMapId) return showToast('Önce yukarıdaki klavyeden bir tuş seçin.', 'info', 2000);
    const codes = [...this.comboMods].slice(0, 2);
    codes.push(this.comboKeyScancode);
    const bytes = [0x13, codes[0] || 0, codes[1] || 0, codes[2] || 0];
    const label = codes.map(c => getKeyName(c).replace('L_', '')).join('+');
    this.applyKeyMapBinding({ id: `combo_${bytes.join('_')}`, label, badge: 'CMB', bytes });
  }

  async _commitKeyMap(busyMsg, successMsg, opts = {}) {
    if (this.busyLocked) return false;
    const kmPayload = { layer0: this.keyMapLayers[0], layerFn: this.keyMapLayers[2] };
    kb.saveKeyMapLocal(kmPayload);
    kb.saveSeniorRulesLocal(this.seniorRules);
    this._schedulePersistPatch({ keymap: kmPayload, seniorRules: this.seniorRules });
    this.keyboard?.setKeyMapState({
      layer: this.activeKeyMapLayer,
      bindings: this.getActiveKeyMapBindings(),
      selectedKeyId: this.selectedKeyMapId
    });
    this.keyboard?.setAdvancedState({ selectedKeyId: this.advSelectedKeyId, rulesByKeyId: this.getRulesByKeyId() });
    if (!kb.isConnected()) return false;

    this.keymapSyncState = 'writing';
    this.setHardwareBusy(true, busyMsg);
    try {
      const ok = await kb.writeKeyMapAndSeniorKeysAndWaitAck({
        layer0Bindings: this.keyMapLayers[0],
        layerFnBindings: this.keyMapLayers[2],
        seniorRules: this.seniorRules,
        syncSeniorSlots: !!opts.syncSeniorSlots,
        clearAllSeniorSlots: !!opts.clearAllSeniorSlots
      });
      this.keymapSyncState = ok ? 'saved' : 'error';
      if (ok && successMsg) showToast(successMsg, 'success', 2400);
      else if (!ok) showToast('Tuş haritası klavyeye yazılamadı.', 'error');
      return ok;
    } finally {
      this.hideCursorTooltip();
      this.setHardwareBusy(false);
    }
  }

  async applyKeyMapBinding(item) {
    if (!this.selectedKeyMapId) return showToast('Önce yukarıdaki klavyeden düzenlemek istediğiniz tuşa tıklayın.', 'info', 2200);
    if (this.activeKeyMapLayer === KEYMAP_LAYER_FN && FN_LOCKED_KEY_IDS.has(this.selectedKeyMapId)) {
      return showToast('Bu tuş FN katmanında kilitlidir.', 'error');
    }
    if (!item || !Array.isArray(item.bytes) || item.bytes.length !== 4) return showToast('Geçersiz tuş atama kodu.', 'error');

    let removedSenior = false;
    if (this.activeKeyMapLayer === KEYMAP_LAYER_DEFAULT) {
      const prevLen = this.seniorRules.length;
      this.seniorRules = this.seniorRules.filter(r => r.keyId !== this.selectedKeyMapId);
      removedSenior = this.seniorRules.length !== prevLen;
      this._reassignSeniorSlots();
    }

    const layer = this.activeKeyMapLayer;
    this.keyMapLayers = {
      ...this.keyMapLayers,
      [layer]: {
        ...this.keyMapLayers[layer],
        [this.selectedKeyMapId]: {
          id: item.id, label: item.label,
          badge: item.badge || item.label.slice(0, 4).toUpperCase(),
          bytes: [...item.bytes]
        }
      }
    };
    const keyObj = KB916L_KEYS.find(k => k.id === this.selectedKeyMapId);
    const prefix = layer === KEYMAP_LAYER_FN ? 'FN + ' : '';
    await this._commitKeyMap(`${prefix}${keyObj?.label || 'Tuş'} → ${item.label} klavyeye yazılıyor...`, `${prefix}${keyObj?.label || 'Tuş'} → ${item.label} klavyeye kaydedildi.`, { syncSeniorSlots: removedSenior });
  }

  async resetSelectedKeyMap() {
    if (!this.selectedKeyMapId) return;
    const layer = this.activeKeyMapLayer;
    const hadBind = !!this.keyMapLayers[layer][this.selectedKeyMapId];
    let hadSenior = false;
    if (layer === KEYMAP_LAYER_DEFAULT) {
      const prevLen = this.seniorRules.length;
      this.seniorRules = this.seniorRules.filter(r => r.keyId !== this.selectedKeyMapId);
      hadSenior = this.seniorRules.length !== prevLen;
      this._reassignSeniorSlots();
    }
    if (!hadBind && !hadSenior) return;
    const nextLayer = { ...this.keyMapLayers[layer] };
    delete nextLayer[this.selectedKeyMapId];
    this.keyMapLayers = { ...this.keyMapLayers, [layer]: nextLayer };
    await this._commitKeyMap('Tuş varsayılan işlevine döndürülüyor...', 'Seçili tuş fabrika varsayılanına sıfırlandı.', { syncSeniorSlots: hadSenior });
  }

  async resetAllKeyMaps() {
    this.keyMapLayers = { 0: {}, 2: {} };
    this.seniorRules = [];
    await this._commitKeyMap('Fabrika tuş tablosu (81 tuş) ve 40 DKS/MT slotu sıfırlanıyor...', 'Tüm tuş atamaları ve DKS/MT kuralları fabrika varsayılanına sıfırlandı.', { syncSeniorSlots: true, clearAllSeniorSlots: true });
  }

  _bindTauriLiveEvents() {
    // Rust motorundan gelen gerçek 6x16 + 5 LED sol bar matrisini HTML klavye önizlemesine aktar (~30 FPS)
    tauriListen('live-rgb-frame', ({ payload }) => {
      if (!this.liveRunning || this.miscGameActive || !payload?.z0) return;
      this.liveShader.setExternalFrame(payload.z0, payload.z1);
    });

    // Klavye FN tuşlarıyla değişen parlaklık / hız / yön(palet) değerlerini UI ile anında senkronla
    tauriListen('live-params-synced', ({ payload }) => {
      if (!payload || !payload.effectId) return;
      const syncedBri = levelToBrightnessPct(brightnessPctToLevel(Math.round((payload.brightness ?? 0.75) * 100)));
      const syncedSpd = levelToSpeed(speedToLevel(payload.speed ?? 1.0));
      this.liveParams = {
        ...this.liveParams,
        effectId: payload.effectId,
        brightness: syncedBri,
        speed: syncedSpd,
        palette: payload.palette || this.liveParams.palette,
        fireVariant: payload.fireVariant || this.liveParams.fireVariant,
        audioVariant: payload.audioVariant || this.liveParams.audioVariant,
        direction: payload.direction ?? this.liveParams.direction,
        circadianMode: payload.circadianMode || this.liveParams.circadianMode,
        circadianColor1: payload.circadianColor1 || this.liveParams.circadianColor1,
        circadianColor2: payload.circadianColor2 || this.liveParams.circadianColor2
      };
      this.liveShader.setParams({
        brightness: this.liveParams.brightness / 100.0,
        speed: Number(this.liveParams.speed),
        palette: this.liveParams.palette,
        fireVariant: this.liveParams.fireVariant,
        audioVariant: this.liveParams.audioVariant,
        direction: this.liveParams.direction,
        circadianMode: this.liveParams.circadianMode,
        circadianColor1: this.liveParams.circadianColor1,
        circadianColor2: this.liveParams.circadianColor2
      });
      if (this.lightingState[0]) {
        const hwBri = brightnessPctToLevel(syncedBri);
        const hwSpd = speedToLevel(syncedSpd);
        const nextZ0 = { ...this.lightingState[0], brightness: hwBri, speed: hwSpd };
        this.lightingState = { ...this.lightingState, 0: nextZ0 };
        this.lightingEngine.setZoneConfig(0, nextZ0);
      }
      this.pulseWatchdog(true, 'FN ile Canlı RGB güncellendi');
    });

    // Uygulama Bazlı Otomatik Profil (Auto-Profile Switcher)
    tauriListen('foreground-app-changed', async ({ payload }) => {
      if (!this.appSettings.autoProfileEnabled || !kb.isConnected() || this.busyLocked || this.isCalibrating || this.miscGameActive) return;
      const proc = (payload?.procName || '').toLowerCase();
      if (!proc) return;
      const matched = this.profileStore.profiles.find(p => {
        if (!p.autoApps) return false;
        return p.autoApps.split(',').map(s => s.trim().toLowerCase()).filter(Boolean).some(exe => proc === exe || proc.includes(exe));
      });
      if (matched && matched.id !== this.profileStore.activeProfileId) {
        await this.quickSwapProfile(matched.id);
        showToast(`Otomatik Profil: "${matched.name}" (${proc})`, 'info', 2200);
      }
    });
  }

  // Lighting & Live Shaders (WebHID 35ms loop OR Rust 7/24 background thread)
  async switchLightZone(zone) {
    this.hideCursorTooltip();
    const target = zone === 'live' ? 'live' : (zone === 1 ? 1 : 0);
    this.activeLightZone = target;
    if (target !== 1) this._zone1KeepLiveSession = false;

    if (target === 'live') {
      if (!this.liveRunning) {
        await this.startLiveShaderLoop(this.liveParams.effectId);
      }
      this.keyboard?.setActiveLightZone(0);
    } else {
      // Sekme geçişinde canlı efekt KESİNLİKLE durdurulmaz; yalnızca onboard efekt/ayar uygulandığında durur.
      this.keyboard?.setActiveLightZone(target);
    }
  }

  async startLiveShaderLoop(effectId) {
    this._zone1KeepLiveSession = false;
    this.liveParams.effectId = effectId;
    this.liveShader.setEffect(effectId);
    this.liveShader.setParams({
      brightness: this.liveParams.brightness / 100.0,
      speed: Number(this.liveParams.speed),
      palette: this.liveParams.palette,
      fireVariant: this.liveParams.fireVariant || 'classic',
      audioVariant: this.liveParams.audioVariant || 'spectrum_peak',
      direction: this.liveParams.direction ?? 0,
      text: this.liveParams.text || 'KB916L PRO',
      textColor: this.liveParams.textColor,
      textRainbow: !!this.liveParams.textRainbow,
      circadianMode: this.liveParams.circadianMode || 'auto',
      circadianColor1: this.liveParams.circadianColor1 || '#00b4ff',
      circadianColor2: this.liveParams.circadianColor2 || '#8ce6ff',
      customColors: this.liveParams.customColors || null
    });
    this.liveShader.setEnabled(true);
    this.liveRunning = true;
    this.lightingSyncState = 'live';
    this.watchdogLabel = isTauri ? 'Rust canlı RGB aktif' : 'Canlı RGB akışı aktif';

    kb.enterLiveStreamMode();
    if (isTauri) {
      await this._pushLiveParamsToRust();
    } else {
      kb.setLiveStreamBrightness(this.liveParams.brightness / 100.0);
      if (!this._liveStreamTimer) {
        this._liveStreamTimer = setInterval(() => {
          if (!this.liveShader.enabled || !kb.isConnected() || this.busyLocked || this.isCalibrating) return;
          kb.pushLiveFrame(this.liveShader.canvas.buf, this.liveShader.canvas.sideBuf);
        }, 35);
      }
    }
  }

  async _pushLiveParamsToRust() {
    if (!isTauri) return;
    try {
      await tauriInvoke('set_live_effect', {
        params: {
          effectId: this.liveParams.effectId,
          brightness: this.liveParams.brightness / 100.0,
          speed: Number(this.liveParams.speed),
          palette: this.liveParams.palette,
          fireVariant: this.liveParams.fireVariant || 'classic',
          audioVariant: this.liveParams.audioVariant || 'spectrum_peak',
          direction: this.liveParams.direction ?? 0,
          text: this.liveParams.text || 'KB916L PRO',
          textColor: this.liveParams.textColor,
          textRainbow: !!this.liveParams.textRainbow,
          circadianMode: this.liveParams.circadianMode || 'auto',
          circadianColor1: this.liveParams.circadianColor1 || '#00b4ff',
          circadianColor2: this.liveParams.circadianColor2 || '#8ce6ff',
          customColors: Array.isArray(this.liveParams.customColors) ? this.liveParams.customColors : null
        }
      });
    } catch (e) {
      log(`Rust canlı efekt komutu hatası: ${e}`, 'warn');
    }
  }

  async updateLiveParam(patch) {
    const normalizedPatch = { ...patch };
    if (normalizedPatch.brightness !== undefined) {
      normalizedPatch.brightness = levelToBrightnessPct(brightnessPctToLevel(normalizedPatch.brightness));
    }
    if (normalizedPatch.speed !== undefined) {
      normalizedPatch.speed = levelToSpeed(speedToLevel(normalizedPatch.speed));
    }
    this.liveParams = { ...this.liveParams, ...normalizedPatch };
    this.liveShader.setParams({
      brightness: this.liveParams.brightness / 100.0,
      speed: Number(this.liveParams.speed),
      palette: this.liveParams.palette,
      fireVariant: this.liveParams.fireVariant || 'classic',
      audioVariant: this.liveParams.audioVariant || 'spectrum_peak',
      direction: this.liveParams.direction ?? 0,
      text: this.liveParams.text || 'KB916L PRO',
      textColor: this.liveParams.textColor,
      textRainbow: !!this.liveParams.textRainbow,
      circadianMode: this.liveParams.circadianMode || 'auto',
      circadianColor1: this.liveParams.circadianColor1 || '#00b4ff',
      circadianColor2: this.liveParams.circadianColor2 || '#8ce6ff',
      customColors: this.liveParams.customColors || null
    });
    if (isTauri) {
      if (this.liveRunning) await this._pushLiveParamsToRust();
    } else if (normalizedPatch.brightness !== undefined) {
      kb.setLiveStreamBrightness(this.liveParams.brightness / 100.0);
    }
    // Parlaklık veya hız değiştiğinde klavyenin onboard Zone 0 profilini de eşzamanlı güncelle
    if (normalizedPatch.brightness !== undefined || normalizedPatch.speed !== undefined) {
      this._scheduleLiveOnboardSync(normalizedPatch);
    }
  }

  _scheduleLiveOnboardSync(patch) {
    if (!kb.isConnected() || !this.lightingState[0]) return;
    const z0Patch = {};
    if (patch.brightness !== undefined) {
      z0Patch.brightness = brightnessPctToLevel(patch.brightness);
    }
    if (patch.speed !== undefined) {
      z0Patch.speed = speedToLevel(patch.speed);
    }
    const cur = this.lightingState[0];
    if (
      (z0Patch.brightness === undefined || z0Patch.brightness === cur.brightness) &&
      (z0Patch.speed === undefined || z0Patch.speed === cur.speed)
    ) {
      return;
    }
    const nextZ0 = { ...cur, ...z0Patch };
    this.lightingState = { ...this.lightingState, 0: nextZ0 };
    this.lightingEngine.setZoneConfig(0, nextZ0);
    this._lastLightWriteAt = Date.now();
    kb.markUserWrite();
    clearTimeout(this._liveOnboardSyncTimer);
    this._liveOnboardSyncTimer = setTimeout(async () => {
      if (!kb.isConnected() || !this.lightingState[0]) return;
      this._lastLightWriteAt = Date.now();
      await kb.setLighting(0, this.lightingState[0], { silent: true });
    }, 160);
  }

  async stopLiveShaderLoop(sendExitToHardware = true) {
    if (this._liveStreamTimer) {
      clearInterval(this._liveStreamTimer);
      this._liveStreamTimer = null;
    }
    this._zone1KeepLiveSession = false;
    const wasRunning = this.liveRunning || this.liveShader.enabled;
    this.liveRunning = false;
    this.liveShader.setEnabled(false);

    if (wasRunning && sendExitToHardware) {
      if (isTauri) {
        kb._liveStreaming = false;
        kb.markUserWrite();
        try { await tauriInvoke('stop_live_effect'); } catch {}
      } else {
        await kb.exitLiveStreamMode();
      }
    } else if (isTauri) {
      kb._liveStreaming = false;
    }
    if (wasRunning) {
      this.lightingSyncState = 'synced';
      if (kb.isConnected()) {
        this.watchdogLabel = 'Canlı izleme aktif';
      }
    }
  }

  async updateLightingField(patch, debounceMs = 120) {
    if (this.activeLightZone === 'live') return;
    const zone = this.activeLightZone;

    if (this.liveRunning) {
      if (zone === 1 && !this._zone1KeepLiveSession) {
        if (this.liveZone1ModalOpen) return;
        this._pendingZone1Change = { patch, debounceMs };
        this.liveZone1ModalOpen = true;
        return;
      }
      if (zone === 0) {
        // Tuş Aydınlatması'nda onboard bir efekt/ayar seçildi -> canlı efekti kapat ve uygula
        await this.stopLiveShaderLoop(true);
      }
    }

    this._applyLightingFieldDirect(zone, patch, debounceMs);
  }

  _applyLightingFieldDirect(zone, patch, debounceMs = 120) {
    const next = { ...this.lightingState[zone], ...patch };
    const cfgMap = zone === 0 ? ZONE0_CONFIG : ZONE1_CONFIG;
    const modeCfg = cfgMap[next.mode];
    if (modeCfg?.dirs?.length && !modeCfg.dirs.some(d => d.val === next.direction)) {
      next.direction = modeCfg.dirs[0].val;
    }
    this.lightingState = { ...this.lightingState, [zone]: next };
    this.lightingEngine.setZoneConfig(zone, next);
    this._scheduleLightingAutoFlash(zone, debounceMs);
  }

  async confirmZone1StopLive() {
    const pending = this._pendingZone1Change;
    this._pendingZone1Change = null;
    this.liveZone1ModalOpen = false;
    await this.stopLiveShaderLoop(true);
    if (pending) {
      this._applyLightingFieldDirect(1, pending.patch, pending.debounceMs);
    }
  }

  confirmZone1KeepLive() {
    const pending = this._pendingZone1Change;
    this._pendingZone1Change = null;
    this.liveZone1ModalOpen = false;
    this._zone1KeepLiveSession = true;
    if (pending) {
      this._applyLightingFieldDirect(1, pending.patch, pending.debounceMs);
      showToast('Sol ışık barı onboard belleğe kaydedildi (Canlı efekt devam ediyor).', 'info', 2600);
    }
  }

  cancelZone1Modal() {
    this._pendingZone1Change = null;
    this.liveZone1ModalOpen = false;
  }

  _scheduleLightingAutoFlash(zone, debounceMs = 140) {
    if (!kb.isConnected()) return;
    this._lastLightWriteAt = Date.now();
    kb.markUserWrite();
    if (!this.liveRunning) this.lightingSyncState = 'writing';
    clearTimeout(this._lightWriteTimer);
    this._lightWriteTimer = setTimeout(async () => {
      this._lastLightWriteAt = Date.now();
      const ok = await kb.setLighting(zone, this.lightingState[zone], { silent: true });
      if (!this.liveRunning) {
        this.lightingSyncState = ok ? 'synced' : 'error';
      }
    }, debounceMs);
  }

  // Misc / Keyboard Arcade (Nokia Snake, Reflex/Aim, Simon Says)
  // Per-Key Custom LED Painter
  _ensureCustomColors() {
    if (!Array.isArray(this.liveParams.customColors) || this.liveParams.customColors.length < 6 * 16 * 3) {
      return new Array(6 * 16 * 3).fill(0);
    }
    return [...this.liveParams.customColors];
  }

  _hexToRgbTuple(hex) {
    const c = (hex || '#00f0ff').replace('#', '');
    return [parseInt(c.slice(0, 2), 16) || 0, parseInt(c.slice(2, 4), 16) || 0, parseInt(c.slice(4, 6), 16) || 0];
  }

  isCustomPainterActive() {
    return this.activeTab === 'lighting'
      && this.activeLightZone === 'live'
      && this.liveParams.effectId === 'custom_painter';
  }

  async paintKeyOnCustom(key) {
    if (!key) return;
    await this.paintKeysOnCustom([key.id], true);
  }

  async paintKeysOnCustom(keyIds, isFinal = true) {
    let changed = false;
    const buf = this._ensureCustomColors();
    if (Array.isArray(keyIds) && keyIds.length > 0) {
      const [r, g, b] = this.painterEraser ? [0, 0, 0] : this._hexToRgbTuple(this.painterColor);
      for (const kid of keyIds) {
        const key = KB916L_KEYS.find(k => k.id === kid);
        if (!key || key.ledRow == null || key.ledCol == null || key.ledRow >= 6 || key.ledCol >= 16) continue;
        const idx = (key.ledRow * 16 + key.ledCol) * 3;
        if (buf[idx] !== r || buf[idx + 1] !== g || buf[idx + 2] !== b) {
          buf[idx] = r; buf[idx + 1] = g; buf[idx + 2] = b;
          changed = true;
        }
      }
    }

    if (changed) {
      this.liveParams = { ...this.liveParams, customColors: buf };
      this.liveShader.setParams({ customColors: buf });
    }

    if (isTauri && this.liveRunning) {
      const now = performance.now();
      if (isFinal || (changed && now - (this._lastCustomPaintPushAt || 0) >= 35)) {
        this._lastCustomPaintPushAt = now;
        await this._pushLiveParamsToRust();
      }
    }
  }

  async fillCustomPainter(hex) {
    const [r, g, b] = this._hexToRgbTuple(hex);
    const buf = new Array(6 * 16 * 3).fill(0);
    for (const k of KB916L_KEYS) {
      if (k.ledRow != null && k.ledCol != null && k.ledRow < 6 && k.ledCol < 16) {
        const idx = (k.ledRow * 16 + k.ledCol) * 3;
        buf[idx] = r; buf[idx + 1] = g; buf[idx + 2] = b;
      }
    }
    await this.updateLiveParam({ customColors: buf });
  }

  async applyPainterPreset(name) {
    const buf = new Array(6 * 16 * 3).fill(0);
    const setIds = (ids, rgb) => {
      for (const id of ids) {
        const k = KB916L_KEYS.find(x => x.id === id);
        if (k && k.ledRow < 6 && k.ledCol < 16) {
          const i = (k.ledRow * 16 + k.ledCol) * 3;
          buf[i] = rgb[0]; buf[i + 1] = rgb[1]; buf[i + 2] = rgb[2];
        }
      }
    };
    if (name === 'fps') {
      setIds(['w', 'a', 's', 'd'], [255, 24, 56]);
      setIds(['up', 'dwn', 'lft', 'rgt'], [0, 225, 255]);
      setIds(['lsh', 'lct', 'spc', 'r', 'q', 'e', '1', '2', '3', '4'], [245, 166, 35]);
    } else if (name === 'moba') {
      setIds(['q', 'w', 'e', 'r'], [0, 240, 255]);
      setIds(['d', 'f'], [255, 190, 20]);
      setIds(['1', '2', '3', '4', '5', '6', 'b'], [168, 85, 247]);
    } else if (name === 'coding') {
      for (const k of KB916L_KEYS) {
        if (k.ledRow < 6 && k.ledCol < 16) {
          const i = (k.ledRow * 16 + k.ledCol) * 3;
          buf[i] = 16; buf[i + 1] = 48; buf[i + 2] = 95;
        }
      }
      setIds(['esc', 'ent', 'bsp', 'tab', 'lct', 'lsh', 'rsh'], [245, 166, 35]);
      setIds(['up', 'dwn', 'lft', 'rgt'], [0, 235, 160]);
    }
    await this.updateLiveParam({ customColors: buf });
  }

  // Pomodoro / Odak Sayacı
  async startPomodoro(mins = 25, isBreak = false) {
    clearInterval(this._pomoTimer);
    const total = Math.max(60, Math.round(mins * 60));
    this.pomodoro = { active: true, totalSecs: total, remainingSecs: total, isBreak: !!isBreak };
    if (isTauri) {
      try { await tauriInvoke('set_pomodoro', { active: true, totalSecs: total, remainingSecs: total, isBreak: !!isBreak }); } catch {}
    }
    this._pomoTimer = setInterval(() => {
      if (!this.pomodoro.active) return;
      const next = Math.max(0, this.pomodoro.remainingSecs - 1);
      this.pomodoro = { ...this.pomodoro, remainingSecs: next };
      if (next <= 0) {
        clearInterval(this._pomoTimer);
        this.pomodoro = { ...this.pomodoro, active: false };
        showToast(this.pomodoro.isBreak ? 'Mola bitti — odak zamanı!' : 'Pomodoro tamamlandı — kısa bir mola ver!', 'success', 4500);
      }
    }, 1000);
    showToast(`${mins} dk ${isBreak ? 'Mola' : 'Odak'} sayacı başlatıldı (F1–F12).`, 'info', 2200);
  }

  async stopPomodoro() {
    clearInterval(this._pomoTimer);
    this.pomodoro = { ...this.pomodoro, active: false };
    if (isTauri) {
      try { await tauriInvoke('set_pomodoro', { active: false, totalSecs: 1500, remainingSecs: 0, isBreak: false }); } catch {}
    }
  }

  // Auto-Profile .exe eşleştirme kaydı
  setProfileAutoApps(id, rawApps) {
    const clean = (rawApps || '').trim();
    this.profileStore = {
      ...this.profileStore,
      profiles: this.profileStore.profiles.map(p => p.id === id ? { ...p, autoApps: clean || null } : p)
    };
    kb.saveProfilesStore(this.profileStore);
    this._schedulePersistPatch({ profiles: this.profileStore });
    showToast(clean ? `Otomatik profil tetikleyici kaydedildi: ${clean}` : 'Otomatik profil tetikleyici kaldırıldı.', 'success', 2000);
  }

  _stopAllMiscEngines() {
    this._snakeGame?.stop();
    this._reflexGame?.stop();
    this._simonGame?.stop();
    this._pongGame?.stop();
    this._rhythmGame.stop();
    this._lightsOutGame.stop();
  }

  _getActiveGameEngine() {
    if (this.activeMiscGame === 'reflex') return this._reflexGame;
    if (this.activeMiscGame === 'simon') return this._simonGame;
    if (this.activeMiscGame === 'pong') return this._pongGame;
    if (this.activeMiscGame === 'rhythm') return this._rhythmGame;
    if (this.activeMiscGame === 'lightsout') return this._lightsOutGame;
    return this._snakeGame;
  }

  async selectMiscGame(gameId) {
    if (!['snake', 'reflex', 'simon', 'pong', 'rhythm', 'lightsout'].includes(gameId) || this.activeMiscGame === gameId) return;
    const wasPlaying = this.miscGameActive;
    this._stopAllMiscEngines();
    this.activeMiscGame = gameId;
    if (wasPlaying) {
      await this.startCurrentMiscGame();
    }
  }

  async startCurrentMiscGame() {
    if (this.busyLocked || this.isCalibrating) return;

    if (!this.miscGameActive) {
      this._preMiscWasLive = this.liveRunning;
      this._preMiscEffectId = this.liveParams.effectId;
      if (this.liveRunning) {
        if (this._liveStreamTimer) {
          clearInterval(this._liveStreamTimer);
          this._liveStreamTimer = null;
        }
        if (isTauri) {
          try { await tauriInvoke('stop_live_effect'); } catch {}
        }
        this.liveRunning = false;
      }
    }

    this._stopAllMiscEngines();

    this.miscGameActive = true;
    const eng = this._getActiveGameEngine();
    eng.start();

    this.liveShader.setCustomRenderer((canvas, nowMs) => {
      const cur = this._getActiveGameEngine();
      cur.tick(nowMs);
      cur.renderToCanvas(canvas, nowMs);
    });
    this.liveShader.setEnabled(true);
    const labelMap = { snake: 'Snake', reflex: 'Refleks / Aim', simon: 'Simon Says', pong: 'Pong', rhythm: 'Ritim 4-Şerit', lightsout: 'Lights Out' };
    this.watchdogLabel = `Klavye Arcade (${labelMap[this.activeMiscGame] || 'Oyun'})`;

    kb.enterLiveStreamMode();
    kb.setLiveStreamBrightness(Math.max(0.15, this.liveParams.brightness / 100.0));

    if (!this._miscStreamTimer) {
      this._miscStreamTimer = setInterval(() => {
        if (!this.miscGameActive || !kb.isConnected() || this.busyLocked || this.isCalibrating) return;
        const now = performance.now();
        const cur = this._getActiveGameEngine();
        cur.tick(now);
        cur.renderToCanvas(this.liveShader.canvas, now);
        kb.pushLiveFrame(this.liveShader.canvas.buf, this.liveShader.canvas.sideBuf);
      }, 32);
    }
  }

  async startSnakeGame() {
    this.activeMiscGame = 'snake';
    await this.startCurrentMiscGame();
  }

  toggleSnakePause() {
    if (!this.miscGameActive) {
      this.startSnakeGame();
      return;
    }
    this._snakeGame.togglePause();
  }

  updateSnakeOptions(opts) {
    this._snakeGame.setOptions(opts);
  }

  updateReflexOptions(opts) {
    this._reflexGame.setOptions(opts);
  }

  updateSimonOptions(opts) {
    this._simonGame.setOptions(opts);
  }

  updatePongOptions(opts) {
    this._pongGame.setOptions(opts);
  }

  updateRhythmOptions(opts) {
    this._rhythmGame.setOptions(opts);
  }

  setMiscBrightness(pct) {
    this.liveParams = { ...this.liveParams, brightness: pct };
    this.liveShader.setParams({ brightness: pct / 100.0 });
    kb.setLiveStreamBrightness(pct / 100.0);
  }

  async stopMiscGame() {
    if (this._miscStreamTimer) {
      clearInterval(this._miscStreamTimer);
      this._miscStreamTimer = null;
    }
    const wasActive = this.miscGameActive;
    this.miscGameActive = false;
    this._stopAllMiscEngines();
    this.liveShader.setCustomRenderer(null);
    this.liveShader.setEnabled(false);

    if (!wasActive) return;

    const restoreLive = this._preMiscWasLive;
    const restoreId = this._preMiscEffectId;
    this._preMiscWasLive = false;
    this._preMiscEffectId = null;

    if (restoreLive && restoreId) {
      await this.startLiveShaderLoop(restoreId);
    } else {
      await kb.exitLiveStreamMode();
      if (kb.isConnected()) this.watchdogLabel = 'Canlı izleme aktif';
    }
  }

  // WinLock
  updateWinLock(patch) {
    this.winLock = { ...this.winLock, ...patch };
    this.keyboard?.setWinLockState(this.winLock);
  }

  async saveWinLock() {
    this._schedulePersistPatch({ winlock: this.winLock });
    await kb.setWinLock({ ...this.winLock });
  }

  openFactoryResetModal() {
    if (this.busyLocked || this.isCalibrating) return;
    this.factoryResetModalOpen = true;
  }

  closeFactoryResetModal() {
    this.factoryResetModalOpen = false;
  }

  async confirmFactoryReset() {
    if (this.busyLocked || this.isCalibrating) return;
    this.factoryResetModalOpen = false;
    this.cancelAllKeyListening();
    if (this.liveRunning) await this.stopLiveShaderLoop(true);

    this.setHardwareBusy(true, 'Fabrika ayarlarına sıfırlanıyor...');
    try {
      const ok = await kb.factoryResetAndWaitAck();
      if (!ok) {
        showToast('Fabrika sıfırlama komutu klavyeye gönderilemedi.', 'error');
        return;
      }

      // Yerel arayüz durumunu fabrika başlangıcına temizle
      this.keyMapLayers = { 0: {}, 2: {} };
      this.seniorRules = [];
      this.prcsPairs = [];
      this.prcsEnabled = false;
      this.perfSelectedKeyIds = new Set();
      this.perKeyActuation = {};
      this.selectedKeyMapId = null;
      this.advSelectedKeyId = null;
      this.activeLightZone = 0;
      this.winLock = { win: true, shiftTab: false, altTab: false, altF4: false };
      this.profileStore = { ...this.profileStore, activeProfileId: null };
      kb.saveProfilesStore(this.profileStore);
      this._schedulePersistPatch({
        keymap: { layer0: {}, layerFn: {} },
        seniorRules: [],
        winlock: this.winLock,
        profiles: this.profileStore,
        lastLightingMode: 'onboard'
      }, 50);
      this._syncAllKeyboardOverlays();

      this.busyText = 'Fabrika değerleri donanımdan senkronize ediliyor...';
      await kb.syncAllFromHardware();
      this._syncAllKeyboardOverlays();
      showToast('Klavye fabrika ayarlarına sıfırlandı.', 'success', 3500);
    } finally {
      this.setHardwareBusy(false);
    }
  }

  _loadLocalWinLock() {
    try {
      const saved = JSON.parse(localStorage.getItem('kb916_winlock'));
      if (saved) {
        this.winLock = {
          win: !!saved.win, shiftTab: !!saved.shiftTab,
          altTab: !!saved.altTab, altF4: !!saved.altF4
        };
      }
    } catch {}
  }

  // Profiles & JSON Export/Import
  captureCurrentProfileData() {
    return {
      version: 'kb916l-v7',
      exportedAt: new Date().toISOString(),
      actuation: {
        global: { ...this.globalActuation },
        perKey: JSON.parse(JSON.stringify(this.perKeyActuation || {}))
      },
      keymap: {
        layer0: JSON.parse(JSON.stringify(this.keyMapLayers[0] || {})),
        layerFn: JSON.parse(JSON.stringify(this.keyMapLayers[2] || {}))
      },
      seniorRules: JSON.parse(JSON.stringify(this.seniorRules || [])),
      prcs: { enabled: !!this.prcsEnabled, pairs: JSON.parse(JSON.stringify(this.prcsPairs || [])) },
      lighting: {
        zone0: { ...this.lightingState[0] },
        zone1: { ...this.lightingState[1] },
        live: this.liveRunning ? { ...this.liveParams } : null
      },
      winlock: { ...this.winLock }
    };
  }

  createProfile(rawName) {
    const name = (rawName || '').trim() || `Profil ${this.profileStore.profiles.length + 1}`;
    const id = `prof_${Date.now()}`;
    this.profileStore = {
      activeProfileId: id,
      profiles: [...this.profileStore.profiles, { id, name, updatedAt: new Date().toISOString(), data: this.captureCurrentProfileData() }]
    };
    kb.saveProfilesStore(this.profileStore);
    this._schedulePersistPatch({ profiles: this.profileStore });
    showToast(`"${name}" profili kaydedildi.`, 'success');
  }

  overwriteProfile(id) {
    const target = this.profileStore.profiles.find(p => p.id === id);
    if (!target) return;
    this.profileStore = {
      activeProfileId: id,
      profiles: this.profileStore.profiles.map(p => p.id === id ? { ...p, updatedAt: new Date().toISOString(), data: this.captureCurrentProfileData() } : p)
    };
    kb.saveProfilesStore(this.profileStore);
    this._schedulePersistPatch({ profiles: this.profileStore });
    showToast(`"${target.name}" güncel ayarlarla güncellendi.`, 'success');
  }

  deleteProfile(id) {
    const target = this.profileStore.profiles.find(p => p.id === id);
    if (!target) return;
    this.profileStore = {
      activeProfileId: this.profileStore.activeProfileId === id ? null : this.profileStore.activeProfileId,
      profiles: this.profileStore.profiles.filter(p => p.id !== id)
    };
    kb.saveProfilesStore(this.profileStore);
    this._schedulePersistPatch({ profiles: this.profileStore });
    showToast(`"${target.name}" profili silindi.`, 'info');
  }

  async quickSwapProfile(id) {
    if (this.busyLocked || this.isCalibrating) return;
    const target = this.profileStore.profiles.find(p => p.id === id);
    if (!target?.data) return;
    if (await this.applyProfileDataToHardware(target.data, target.name)) {
      this.profileStore = { ...this.profileStore, activeProfileId: id };
      kb.saveProfilesStore(this.profileStore);
      this._schedulePersistPatch({ profiles: this.profileStore });
    }
  }

  async applyProfileDataToHardware(data, label = 'Profil') {
    if (!data || typeof data !== 'object') return false;
    const profileHasLive = !!(data.lighting?.live?.effectId);
    if (this.liveRunning && !profileHasLive) await this.stopLiveShaderLoop(true);

    this.setHardwareBusy(true, `"${label}" klavyeye yazılıyor...`);
    try {
      if (data.keymap) {
        this.keyMapLayers = {
          0: JSON.parse(JSON.stringify(data.keymap.layer0 || {})),
          2: JSON.parse(JSON.stringify(data.keymap.layerFn || {}))
        };
      }
      if (Array.isArray(data.seniorRules)) {
        this.seniorRules = JSON.parse(JSON.stringify(data.seniorRules));
        this._reassignSeniorSlots();
      }
      const kmPayload = { layer0: this.keyMapLayers[0], layerFn: this.keyMapLayers[2] };
      kb.saveKeyMapLocal(kmPayload);
      kb.saveSeniorRulesLocal(this.seniorRules);
      if (kb.isConnected()) {
        await kb.writeKeyMapAndSeniorKeysAndWaitAck({
          layer0Bindings: this.keyMapLayers[0],
          layerFnBindings: this.keyMapLayers[2],
          seniorRules: this.seniorRules,
          syncSeniorSlots: true,
          clearAllSeniorSlots: true
        });
      }

      if (data.actuation?.global) {
        this.globalActuation = { ...this.globalActuation, ...data.actuation.global };
        this.perKeyActuation = JSON.parse(JSON.stringify(data.actuation.perKey || {}));
        this.perfSelectedKeyIds = new Set();
        if (kb.isConnected()) {
          await kb.setActuation({ ...this.globalActuation, silent: true });
          const groups = new Map();
          for (const [keyId, cfg] of Object.entries(this.perKeyActuation)) {
            const sig = `${cfg.travelMm}|${cfg.rapidTrigger ? 1 : 0}|${cfg.separateSens ? 1 : 0}|${cfg.pressSensitivityMm}|${cfg.releaseSensitivityMm}`;
            if (!groups.has(sig)) groups.set(sig, { cfg, keys: [] });
            const keyObj = KB916L_KEYS.find(k => k.id === keyId);
            if (keyObj) groups.get(sig).keys.push(keyObj);
          }
          for (const { cfg, keys } of groups.values()) {
            if (keys.length) await kb.setActuation({ ...cfg, selectedKeys: keys, silent: true });
          }
        }
        this.actForm = { ...this.globalActuation };
      }

      if (data.prcs) {
        this.prcsEnabled = !!data.prcs.enabled;
        this.prcsPairs = Array.isArray(data.prcs.pairs) ? data.prcs.pairs.slice(0, 20) : [];
        if (kb.isConnected()) {
          await kb.setSnapTapGlobalSwitchAndWaitAck(this.prcsEnabled);
          await kb.setSnapTapPairsAndWaitAck(this.prcsPairs);
        }
      }

      if (data.winlock) {
        this.winLock = {
          win: !!data.winlock.win, shiftTab: !!data.winlock.shiftTab,
          altTab: !!data.winlock.altTab, altF4: !!data.winlock.altF4
        };
        if (kb.isConnected()) await kb.setWinLock(this.winLock, { silent: true });
      }

      if (data.lighting?.zone0) {
        const z0 = { ...this.lightingState[0], ...data.lighting.zone0 };
        this.lightingState = { ...this.lightingState, 0: z0 };
        this.lightingEngine.setZoneConfig(0, z0);
        if (kb.isConnected()) await kb.setLighting(0, z0, { silent: true });
      }
      if (data.lighting?.zone1) {
        const z1 = { ...this.lightingState[1], ...data.lighting.zone1 };
        this.lightingState = { ...this.lightingState, 1: z1 };
        this.lightingEngine.setZoneConfig(1, z1);
        if (kb.isConnected()) await kb.setLighting(1, z1, { silent: true });
      }
      if (profileHasLive) {
        const merged = { ...this.liveParams, ...data.lighting.live };
        merged.brightness = levelToBrightnessPct(brightnessPctToLevel(merged.brightness));
        merged.speed = levelToSpeed(speedToLevel(merged.speed));
        this.liveParams = merged;
        this.activeLightZone = 'live';
        await this.startLiveShaderLoop(this.liveParams.effectId);
      }

      this._schedulePersistPatch({
        keymap: kmPayload,
        seniorRules: this.seniorRules,
        winlock: this.winLock
      });
      this._syncAllKeyboardOverlays();
      showToast(`"${label}" klavyeye başarıyla uygulandı.`, 'success');
      return true;
    } finally {
      this.setHardwareBusy(false);
    }
  }

  exportProfileJson() {
    const blob = new Blob([JSON.stringify(this.captureCurrentProfileData(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kb916l-pro-profil-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Profil yedeği JSON olarak indirildi.', 'success');
  }

  async importProfileJson(file) {
    try {
      const data = JSON.parse(await file.text());
      if (!data || typeof data !== 'object') throw new Error('Geçersiz profil dosyası.');
      const name = file.name.replace(/\.json$/i, '').slice(0, 24) || 'İçe Aktarılan';
      if (await this.applyProfileDataToHardware(data, name)) {
        const id = `prof_${Date.now()}`;
        this.profileStore = {
          activeProfileId: id,
          profiles: [...this.profileStore.profiles, { id, name, updatedAt: new Date().toISOString(), data }]
        };
        kb.saveProfilesStore(this.profileStore);
        this._schedulePersistPatch({ profiles: this.profileStore });
      }
    } catch (err) {
      showToast(`Profil yükleme hatası: ${err.message}`, 'error');
    }
  }

  // API & Window Event Bindings
  _bindApiEvents() {
    kb.on('connected', () => {
      this._hasInitialSync = false;
      this.perfSelectedKeyIds = new Set();
      this.perKeyActuation = {};
      this.showGate('reconnecting', 'Bağlandı — Donanım ayarları senkronize ediliyor...', 'Senkronize Ediliyor...', true);
      kb.syncAllFromHardware();
    });

    kb.on('disconnected', (reason) => {
      this._hasInitialSync = false;
      if (reason === 'reset') this.showGate('reconnecting', 'Klavye yeniden başlatılıyor (USB Reset)...', 'Yeniden Bağlanılıyor...', true);
      else this.showGate('disconnected', 'Klavye bağlantısı kesildi. Devam etmek için cihazı bağlayın.', 'Klavyeyi Bağla', false);
    });

    kb.on('status', ({ state, text, btnText }) => {
      if (state === 'connected') {
        if (this._hasInitialSync) this.showWorkspace();
        else this.showGate('reconnecting', 'Bağlandı — Donanım ayarları okunuyor...', 'Senkronize Ediliyor...', true);
      } else if (state === 'reconnecting') this.showGate('reconnecting', text, btnText || 'Yeniden Bağlanılıyor...', true);
      else if (state === 'ready_reconnect') this.showGate('reconnecting', text, btnText || 'Tek Tıkla Bağlan', false);
      else if (state === 'disconnected') this.showGate('disconnected', text, btnText || 'Klavyeyi Bağla', false);
    });

    kb.on('sync_start', () => { this.watchdogLabel = 'Donanım okunuyor...'; });
    kb.on('sync_progress', (msg) => {
      if (!this._hasInitialSync) this.gateStatusText = msg;
      this.watchdogLabel = msg;
    });

    kb.on('sync_done', async () => {
      this._hasInitialSync = true;
      this.watchdogLabel = 'Canlı izleme aktif';
      if (kb.isConnected()) this.showWorkspace();

      // Tauri açılışında / Tray'den yeniden açıldığında Rust'ta aktif canlı efekt varsa UI'ı senkronla
      if (isTauri) {
        try {
          const st = await tauriInvoke('get_live_state');
          if (st?.effectId) {
            this.liveParams = {
              effectId: st.effectId,
              brightness: levelToBrightnessPct(brightnessPctToLevel(Math.round((st.brightness ?? 0.75) * 100))),
              speed: levelToSpeed(speedToLevel(st.speed ?? 1.0)),
              palette: st.palette || 'CYBERPUNK',
              fireVariant: st.fireVariant || 'classic',
              audioVariant: st.audioVariant || 'spectrum_peak',
              direction: st.direction ?? 0,
              text: st.text || 'KB916L PRO',
              textColor: st.textColor || '#00f5ff',
              textRainbow: !!st.textRainbow,
              circadianMode: st.circadianMode || 'auto',
              circadianColor1: st.circadianColor1 || '#00b4ff',
              circadianColor2: st.circadianColor2 || '#8ce6ff',
              customColors: Array.isArray(st.customColors) ? st.customColors : null
            };
            this.liveShader.setEffect(st.effectId);
            this.liveShader.setParams({ ...this.liveParams, brightness: this.liveParams.brightness / 100 });
            this.liveShader.setEnabled(true);
            this.liveRunning = true;
            this.activeLightZone = 'live';
            this.lightingSyncState = 'live';
            this.watchdogLabel = 'Rust canlı RGB aktif';
            kb.enterLiveStreamMode();
          }
        } catch {}
      }
    });

    kb.on('watchdog_tick', () => this.pulseWatchdog(false));

    kb.on('fw_info', ({ chunk, text }) => {
      if (chunk === 0 && text) {
        const m = text.match(/V\d+\.\d+\.\d+/i);
        this.fwVersion = m ? m[0] : text.slice(-10);
        this.fwVersionTitle = text;
      } else if (chunk === 1 && text) {
        this.fwBuildDate = text.trim();
      }
    });

    kb.on('device_uuid', (uuid) => { if (uuid) this.deviceUuid = uuid; });

    const applyHardwareActuationMap = (allMap, isWatchdog = false) => {
      const entries = Object.entries(allMap || {});
      if (!entries.length) return;
      const sigOf = (c) => `${Number(c.travelMm).toFixed(2)}|${c.rapidTrigger ? 1 : 0}|${c.separateSens ? 1 : 0}|${Number(c.pressSensitivityMm).toFixed(2)}|${Number(c.releaseSensitivityMm).toFixed(2)}`;
      const freq = new Map(), sampleBySig = new Map();
      for (const [, cfg] of entries) {
        const sig = sigOf(cfg);
        freq.set(sig, (freq.get(sig) || 0) + 1);
        sampleBySig.set(sig, cfg);
      }
      let bestSig = null, bestCnt = -1;
      for (const [sig, cnt] of freq.entries()) if (cnt > bestCnt) { bestCnt = cnt; bestSig = sig; }

      const majority = sampleBySig.get(bestSig) || this.globalActuation;
      const custom = {};
      for (const [keyId, cfg] of entries) {
        if (sigOf(cfg) !== bestSig) custom[keyId] = { ...cfg };
      }

      if (isWatchdog) {
        const canonical = (g, p) => sigOf(g) + '::' + Object.keys(p).sort().map(k => `${k}=${sigOf(p[k])}`).join(',');
        if (canonical(this.globalActuation, this.perKeyActuation) === canonical(majority, custom)) {
          return;
        }
      }

      this.globalActuation = { ...majority };
      this.perKeyActuation = custom;
      this._loadSelectionToSliders();
      this._syncPerfToKeyboard(false);

      if (isWatchdog) {
        this.pulseWatchdog(true, 'Tetikleme ayarı değişti');
        showToast('Klavyeden değişiklik algılandı: Manyetik tetikleme ayarları senkronize edildi.', 'info');
      }
    };

    kb.on('per_key_actuation_loaded', (allMap) => applyHardwareActuationMap(allMap, false));
    kb.on('per_key_actuation_watchdog', (allMap) => applyHardwareActuationMap(allMap, true));

    kb.on('calibration_state', ({ active, mask }) => {
      if (!active) {
        if (this.isCalibrating) {
          this.isCalibrating = false;
          this.keyboard?.setCalibrationState(false, this.calibratedKeyIds);
          this._restoreLiveAfterCalibration();
        }
        return;
      }
      if (!this.isCalibrating) return;
      const next = new Set(this.calibratedKeyIds);
      for (const k of KB916L_KEYS) {
        if (k.ledRow == null || k.ledCol == null) continue;
        if (((mask[k.ledCol] || 0) & (1 << k.ledRow)) !== 0) next.add(k.id);
      }
      this.calibratedKeyIds = next;
      this.keyboard?.setCalibrationState(true, next);
    });

    kb.on('polling_rate', (rateHz) => {
      const changed = this._hasInitialSync && rateHz !== this.hardwarePollingRate;
      this.hardwarePollingRate = rateHz;
      if (!this._hasInitialSync || changed) this.selectedPollingRate = rateHz;
      if (changed) {
        this.pulseWatchdog(true, 'Değişiklik algılandı');
        showToast(`Donanım değişikliği algılandı: Polling Rate ${rateHz} Hz`, 'info');
      }
    });

    kb.on('lighting', (data) => {
      if ((Date.now() - this._lastLightWriteAt) < 1200 && this._hasInitialSync) return;
      const zone = data.zone === 1 ? 1 : 0;
      const cfgMap = zone === 0 ? ZONE0_CONFIG : ZONE1_CONFIG;
      const validMode = cfgMap[data.mode] !== undefined ? data.mode : Number(Object.keys(cfgMap)[0]);
      const next = {
        mode: validMode,
        brightness: Math.max(0, Math.min(4, data.brightness)),
        speed: Math.max(0, Math.min(4, data.speed)),
        primaryColor: (data.hexColor || '#00f0ff').toLowerCase(),
        secondaryColor: (data.hexBgColor || '#ff0055').toLowerCase(),
        direction: data.direction || 0,
        fullColor: !!data.fullColor
      };
      const modeCfg = cfgMap[validMode] || {};
      if (modeCfg.dirs?.length && !modeCfg.dirs.some(d => d.val === next.direction)) {
        next.direction = modeCfg.dirs[0].val;
      }
      const prev = this.lightingState[zone];
      const isDiff = this._hasInitialSync && !!prev && (
        prev.mode !== next.mode || prev.brightness !== next.brightness || prev.speed !== next.speed ||
        (prev.primaryColor || '').toLowerCase() !== next.primaryColor || (prev.secondaryColor || '').toLowerCase() !== next.secondaryColor ||
        (!!modeCfg.dirs?.length && prev.direction !== next.direction) || prev.fullColor !== next.fullColor
      );
      this.lightingState = { ...this.lightingState, [zone]: next };
      this.lightingEngine.setZoneConfig(zone, next);
      // Rust Live RGB aktifken onboard okuma yanıtları UI'ı onboard sekmeye çekmez!
      if (isDiff && !this.liveRunning) {
        const area = zone === 0 ? 'Tuş Aydınlatması' : 'Sol Işık Barı';
        this.pulseWatchdog(true, `${area} değişti`);
        showToast(`Klavyeden değişiklik algılandı: ${area} — ${cfgMap[validMode]?.name || 'Güncellendi'}`, 'info');
      }
    });

    kb.on('snaptap_read_switch', (enabled) => {
      if (this.busyLocked) return;
      const val = !!enabled;
      const isDiff = this._hasInitialSync && val !== this.prcsEnabled;
      this.prcsEnabled = val;
      this.setPrcsHover(-1);
      if (isDiff) {
        this.pulseWatchdog(true, 'PRCS durumu değişti');
        showToast(`Klavyeden değişiklik algılandı: PRCS ${val ? 'etkinleştirildi' : 'kapatıldı'}`, 'info');
      }
    });

    kb.on('snaptap_read_pairs', ({ chunk, pairs }) => {
      if (this.busyLocked) return;
      if (chunk === 0) { this._incomingPairs = pairs || []; return; }
      if (chunk !== 1) return;
      const combined = (this._incomingPairs || []).concat(pairs || []).map(p => ({ key1: p.key1, key2: p.key2, model: p.model }));
      const nextStr = JSON.stringify(combined);
      const isDiff = this._hasInitialSync && JSON.stringify(this.prcsPairs) !== nextStr;
      if (!this._hasInitialSync || isDiff) {
        this.prcsPairs = combined;
        try { localStorage.setItem('kb916_prcs_pairs', nextStr); } catch {}
        this.setPrcsHover(-1);
      }
      if (isDiff) {
        this.pulseWatchdog(true, 'PRCS kuralları değişti');
        showToast(`Klavyeden değişiklik algılandı: ${combined.length} PRCS kuralı senkronize edildi`, 'info');
      }
    });
  }

  _bindWindowEvents() {
    const syncCaps = (e) => {
      if (typeof e.getModifierState === 'function') this.keyboard?.setCapsLockState(e.getModifierState('CapsLock'));
    };
    window.addEventListener('keyup', syncCaps);
    window.addEventListener('mousedown', syncCaps);

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && kb.isConnected() && this._hasInitialSync) kb.pollHardwareSnapshot({ isWatchdog: true });
    });

    window.addEventListener('pagehide', () => {
      if (this.isCalibrating) kb.stopCalibration();
      // Tauri modunda pencere Tray'e destroy edildiğinde Rust 7/24 canlı akışı kesmez!
      if (!isTauri && kb.isLiveStreaming()) kb.exitLiveStreamMode();
    });

    window.addEventListener('keydown', (e) => {
      syncCaps(e);
      if (!kb.isConnected() || this.busyLocked || !this._hasInitialSync) return;
      if (this.isCalibrating) { e.preventDefault(); return; }
      const sc = CODE_TO_HID[e.code];

      if (this.listeningTarget) {
        e.preventDefault(); e.stopPropagation();
        if (e.code === 'Escape') return this.cancelAllKeyListening();
        if (sc !== undefined) this.assignPickedKey(sc);
        else showToast(`Desteklenmeyen tuş kodu: ${e.code}`, 'error');
        return;
      }

      if (this.listeningDksRowIdx !== null) {
        e.preventDefault(); e.stopPropagation();
        if (e.code === 'Escape') return this.cancelAllKeyListening();
        if (e.code === 'Backspace' || e.code === 'Delete') {
          this.dksDraft.rows[this.listeningDksRowIdx].scancode = null;
          this.dksDraft.rows[this.listeningDksRowIdx].stages = [false, false, false, false];
          return this.cancelAllKeyListening();
        }
        if (sc !== undefined) {
          this.dksDraft.rows[this.listeningDksRowIdx].scancode = sc;
          return this.cancelAllKeyListening();
        }
        return;
      }

      if (this.listeningKeyMapBind) {
        e.preventDefault(); e.stopPropagation();
        if (e.code === 'Escape') return this.cancelAllKeyListening();
        if (sc !== undefined) {
          const name = getKeyName(sc);
          this.cancelAllKeyListening();
          this.applyKeyMapBinding({ id: `hid_${sc}`, label: name, badge: name.slice(0, 4).toUpperCase(), bytes: [0x00, sc & 0xFF, 0x00, 0x00] });
        }
        return;
      }

      if (this.listeningComboKey) {
        e.preventDefault(); e.stopPropagation();
        if (e.code === 'Escape') return this.cancelAllKeyListening();
        if (sc !== undefined) {
          this.comboKeyScancode = sc;
          this.cancelAllKeyListening();
        }
        return;
      }

      const tag = document.activeElement?.tagName;
      if (this.activeTab === 'misc' && this.miscGameActive && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        if (e.code === 'Escape') {
          e.preventDefault(); this.stopMiscGame(); return;
        }
        if (this.activeMiscGame === 'snake') {
          if (e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); this._snakeGame.queueDirection(-1, 0); return; }
          if (e.code === 'ArrowDown' || e.code === 'KeyS') { e.preventDefault(); this._snakeGame.queueDirection(1, 0); return; }
          if (e.code === 'ArrowLeft' || e.code === 'KeyA') { e.preventDefault(); this._snakeGame.queueDirection(0, -1); return; }
          if (e.code === 'ArrowRight' || e.code === 'KeyD') { e.preventDefault(); this._snakeGame.queueDirection(0, 1); return; }
          if (e.code === 'Space') { e.preventDefault(); this.toggleSnakePause(); return; }
          if (e.code === 'KeyR') { e.preventDefault(); this.startCurrentMiscGame(); return; }
        } else if (this.activeMiscGame === 'reflex') {
          if (!e.repeat && sc !== undefined) {
            e.preventDefault();
            this._reflexGame.handleKeyPress(sc, performance.now());
            return;
          }
        } else if (this.activeMiscGame === 'simon') {
          if (!e.repeat && sc !== undefined) {
            e.preventDefault();
            this._simonGame.handleKeyPress(sc, performance.now());
            return;
          }
        } else if (this.activeMiscGame === 'pong') {
          if (e.code === 'KeyW' || e.code === 'KeyQ') { e.preventDefault(); this._pongGame.moveLeft(-1); return; }
          if (e.code === 'KeyS' || e.code === 'KeyA') { e.preventDefault(); this._pongGame.moveLeft(1); return; }
          if (e.code === 'ArrowUp' || e.code === 'KeyP') { e.preventDefault(); this._pongGame.moveRight(-1); return; }
          if (e.code === 'ArrowDown' || e.code === 'Quote') { e.preventDefault(); this._pongGame.moveRight(1); return; }
        } else if (this.activeMiscGame === 'rhythm') {
          if (!e.repeat && sc !== undefined) {
            e.preventDefault();
            this._rhythmGame.handleKeyPress(sc);
            return;
          }
        } else if (this.activeMiscGame === 'lightsout') {
          if (!e.repeat && sc !== undefined) {
            e.preventDefault();
            this._lightsOutGame.handleKeyPress(sc, performance.now());
            return;
          }
        }
      }
      if (sc !== undefined && tag !== 'INPUT' && tag !== 'TEXTAREA') this.keyboard?.flashKeyPress(sc);
    });

    window.addEventListener('click', (e) => {
      if (this.listeningTarget && !e.target.closest('.key-picker') && !e.target.closest('.kb-key')) this.cancelAllKeyListening();
      if (this.listeningDksRowIdx !== null && !e.target.closest('.dks-key-btn') && !e.target.closest('.kb-key')) this.cancelAllKeyListening();
    });

    // Global canlı imleç tooltip delegasyonu (tüm [data-tip] öğeleri)
    window.addEventListener('pointermove', (e) => {
      if (this.busyLocked) {
        this.hideCursorTooltip();
        return;
      }
      const el = e.target?.closest?.('[data-tip]');
      const tip = el?.getAttribute('data-tip');
      if (tip) {
        this.showCursorTooltip(tip, e.clientX, e.clientY, el.getAttribute('data-tip-icon') || null);
      } else {
        this.hideCursorTooltip();
      }
    }, { passive: true });

    document.documentElement.addEventListener('pointerleave', () => this.hideCursorTooltip());
    window.addEventListener('blur', () => this.hideCursorTooltip());
    window.addEventListener('scroll', () => this.hideCursorTooltip(), { capture: true, passive: true });
    window.addEventListener('pointerdown', (e) => {
      const el = e.target?.closest?.('[data-tip]');
      if (!el || el.getAttribute('data-tip-icon') !== 'lock') {
        this.hideCursorTooltip();
      }
    }, { passive: true });
  }
  
  openExternal(url) {
    if (this.isTauri) {
      tauriInvoke('open_external_url', { url }).catch(() => window.open(url, '_blank', 'noopener'));
    } else {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }
}

export const driver = new DriverStore();
