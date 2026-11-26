use crate::live_rgb::LiveEffectParams;
use crate::win32_platform;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

fn default_true() -> bool {
    true
}

fn default_lighting_mode() -> String {
    "onboard".to_string()
}

fn default_keymap() -> Value {
    json!({ "layer0": {}, "layerFn": {} })
}

fn default_senior_rules() -> Value {
    json!([])
}

fn default_profiles() -> Value {
    json!({ "activeProfileId": null, "profiles": [] })
}

fn default_winlock() -> Value {
    json!({ "win": true, "shiftTab": false, "altTab": false, "altF4": false })
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default)]
    pub auto_start: bool,
    #[serde(default = "default_true")]
    pub start_minimized: bool,
    #[serde(default = "default_true")]
    pub minimize_to_tray: bool,
    #[serde(default = "default_true")]
    pub volume_hud_enabled: bool,
    #[serde(default)]
    pub idle_screensaver_mins: u32,
    #[serde(default = "default_true")]
    pub auto_profile_enabled: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            auto_start: false,
            start_minimized: true,
            minimize_to_tray: true,
            volume_hud_enabled: true,
            idle_screensaver_mins: 0,
            auto_profile_enabled: true,
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedState {
    #[serde(default = "default_keymap")]
    pub keymap: Value,
    #[serde(default = "default_senior_rules")]
    pub senior_rules: Value,
    #[serde(default = "default_profiles")]
    pub profiles: Value,
    #[serde(default = "default_winlock")]
    pub winlock: Value,
    #[serde(default = "default_lighting_mode")]
    pub last_lighting_mode: String, // "onboard" | "live_rgb"
    #[serde(default)]
    pub live_rgb_config: Option<LiveEffectParams>,
    #[serde(default)]
    pub app_settings: AppSettings,
}

impl Default for PersistedState {
    fn default() -> Self {
        Self {
            keymap: default_keymap(),
            senior_rules: default_senior_rules(),
            profiles: default_profiles(),
            winlock: default_winlock(),
            last_lighting_mode: default_lighting_mode(),
            live_rgb_config: None,
            app_settings: AppSettings::default(),
        }
    }
}

#[derive(Clone, Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PersistedStatePatch {
    pub keymap: Option<Value>,
    pub senior_rules: Option<Value>,
    pub profiles: Option<Value>,
    pub winlock: Option<Value>,
    pub last_lighting_mode: Option<String>,
    pub live_rgb_config: Option<LiveEffectParams>,
    pub app_settings: Option<AppSettings>,
}

pub struct AppStateManager {
    config_dir: PathBuf,
    state_path: PathBuf,
    state: Arc<Mutex<PersistedState>>,
}

impl AppStateManager {
    pub fn load_or_default(config_dir: PathBuf) -> Self {
        let _ = fs::create_dir_all(&config_dir);
        let state_path = config_dir.join("state.json");

        let mut loaded = fs::read_to_string(&state_path)
            .ok()
            .and_then(|raw| serde_json::from_str::<PersistedState>(&raw).ok())
            .unwrap_or_default();

        // Gerçek Windows Registry autostart durumunu başlangıçta senkronla
        loaded.app_settings.auto_start = win32_platform::is_autostart_enabled();

        let mgr = Self {
            config_dir,
            state_path,
            state: Arc::new(Mutex::new(loaded)),
        };

        // Dosya henüz yoksa varsayılanı hemen oluştur
        if !mgr.state_path.exists() {
            let _ = mgr.flush();
        }

        mgr
    }

    pub fn config_dir(&self) -> &Path {
        &self.config_dir
    }

    pub fn get_snapshot(&self) -> PersistedState {
        self.state
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default()
    }

    pub fn patch(&self, p: PersistedStatePatch) -> Result<PersistedState, String> {
        let snapshot = {
            let mut guard = self
                .state
                .lock()
                .map_err(|_| "State kilidi alınamadı".to_string())?;

            if let Some(km) = p.keymap {
                guard.keymap = km;
            }
            if let Some(sr) = p.senior_rules {
                guard.senior_rules = sr;
            }
            if let Some(prof) = p.profiles {
                guard.profiles = prof;
            }
            if let Some(wl) = p.winlock {
                guard.winlock = wl;
            }
            if let Some(mode) = p.last_lighting_mode {
                if mode == "live_rgb" || mode == "onboard" {
                    guard.last_lighting_mode = mode;
                }
            }
            if let Some(live_cfg) = p.live_rgb_config {
                guard.live_rgb_config = Some(live_cfg);
            }
            if let Some(settings) = p.app_settings {
                guard.app_settings = settings;
            }
            guard.clone()
        };

        self.write_atomic(&snapshot)?;
        Ok(snapshot)
    }

    pub fn set_live_lighting(&self, params: LiveEffectParams) {
        let snapshot = {
            let Ok(mut guard) = self.state.lock() else {
                return;
            };
            guard.last_lighting_mode = "live_rgb".to_string();
            guard.live_rgb_config = Some(params);
            guard.clone()
        };
        let _ = self.write_atomic(&snapshot);
    }

    pub fn set_onboard_lighting(&self) {
        let snapshot = {
            let Ok(mut guard) = self.state.lock() else {
                return;
            };
            // live_rgb_config korunur; kullanıcı tekrar Canlı Efektlere geçerse son seçimi hatırlanır
            guard.last_lighting_mode = "onboard".to_string();
            guard.clone()
        };
        let _ = self.write_atomic(&snapshot);
    }

    pub fn update_app_settings(&self, mut settings: AppSettings) -> Result<AppSettings, String> {
        // Windows Registry Run anahtarını güncelle
        win32_platform::set_autostart(settings.auto_start)?;
        settings.auto_start = win32_platform::is_autostart_enabled();

        let snapshot = {
            let mut guard = self
                .state
                .lock()
                .map_err(|_| "State kilidi alınamadı".to_string())?;
            guard.app_settings = settings.clone();
            guard.clone()
        };

        self.write_atomic(&snapshot)?;
        Ok(settings)
    }

    fn flush(&self) -> Result<(), String> {
        let snap = self.get_snapshot();
        self.write_atomic(&snap)
    }

    fn write_atomic(&self, data: &PersistedState) -> Result<(), String> {
        fs::create_dir_all(&self.config_dir)
            .map_err(|e| format!("Config dizini oluşturulamadı: {e}"))?;

        let serialized = serde_json::to_string_pretty(data)
            .map_err(|e| format!("State serileştirme hatası: {e}"))?;

        let tmp_path = self.config_dir.join("state.json.tmp");
        fs::write(&tmp_path, serialized.as_bytes())
            .map_err(|e| format!("Geçici state dosyası yazılamadı: {e}"))?;

        if let Err(rename_err) = fs::rename(&tmp_path, &self.state_path) {
            // Windows'ta hedef dosya kilitliyse fallback: önce kopyala, sonra tmp'yi sil
            fs::copy(&tmp_path, &self.state_path)
                .map_err(|e| format!("State kaydedilemedi ({rename_err} / {e})"))?;
            let _ = fs::remove_file(&tmp_path);
        }

        Ok(())
    }
}
