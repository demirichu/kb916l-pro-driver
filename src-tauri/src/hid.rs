use crate::app_state::AppStateManager;
use crate::live_rgb::{LiveEffectParams, LiveRgbEngine};
use crate::win32_platform;
use crossbeam_channel::{unbounded, Receiver, Sender};
use hidapi::{HidApi, HidDevice};
use serde::Serialize;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::thread;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager};

pub const VID: u16 = 0x2E3C;
pub const PID: u16 = 0xC365;
pub const USAGE_PAGE: u16 = 0xFF1B;

const LIVE_PALETTES: &[&str] = &["CYBERPUNK", "SYNTHWAVE", "LAVA", "OCEAN", "TOXIC"];
const FIRE_VARIANTS: &[&str] = &["classic", "blue", "arcane", "emerald", "solar"];
const AUDIO_VARIANTS: &[&str] = &[
    "spectrum_peak",
    "mirror_wave",
    "bass_shockwave",
    "spectrogram",
    "stereo_horizon",
    "cyber_aurora",
];
const CIRCADIAN_MODES: &[(&str, &str, &str)] = &[
    ("auto", "#00b4ff", "#8ce6ff"),
    ("candle", "#b42d00", "#3c0f00"),
    ("crimson", "#ff1e00", "#550500"),
    ("dawn", "#ff7832", "#ffbe50"),
    ("sky", "#00b4ff", "#8ce6ff"),
    ("twilight", "#aa28dc", "#ff5a14"),
    ("emerald", "#00b894", "#043b2e"),
    ("amethyst", "#a855f7", "#2e0a59"),
];

#[derive(Clone, Serialize)]
pub struct HidReportPayload {
    pub report_id: u8,
    pub data: Vec<u8>,
}

#[derive(Clone, Serialize)]
pub struct HidStatusPayload {
    pub connected: bool,
    pub product_name: String,
}

#[derive(Clone, Serialize)]
pub struct LiveFramePayload {
    pub z0: Vec<u8>,
    pub z1: Vec<u8>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ForegroundAppPayload {
    pub proc_name: String,
    pub title: String,
}

pub enum HidCmd {
    Connect(Sender<Result<String, String>>),
    Disconnect(Sender<()>),
    SendReport {
        report_id: u8,
        data: [u8; 63],
        reply: Sender<Result<(), String>>,
    },
    SetLiveEffect(LiveEffectParams),
    StopLiveEffect,
    SetPomodoro {
        active: bool,
        total_secs: u32,
        remaining_secs: f32,
        is_break: bool,
    },
    UpdateHudSettings {
        volume_hud: bool,
        idle_mins: u32,
    },
    Shutdown(Sender<()>),
}

pub struct HidManager {
    tx: Sender<HidCmd>,
    connected: Arc<AtomicBool>,
    product_name: Arc<Mutex<String>>,
    live_state: Arc<Mutex<Option<LiveEffectParams>>>,
}

impl HidManager {
    pub fn spawn(app: AppHandle, initial_live: Option<LiveEffectParams>) -> Self {
        let (tx, rx) = unbounded::<HidCmd>();
        let connected = Arc::new(AtomicBool::new(false));
        let product_name = Arc::new(Mutex::new("KB916L Pro".to_string()));
        let live_state = Arc::new(Mutex::new(initial_live.clone()));

        let c_flag = Arc::clone(&connected);
        let p_name = Arc::clone(&product_name);
        let l_state = Arc::clone(&live_state);

        thread::Builder::new()
            .name("kb916l-hid-owner".into())
            .spawn(move || {
                run_hid_loop(app, rx, c_flag, p_name, l_state, initial_live);
            })
            .expect("HID thread başlatılamadı");

        Self {
            tx,
            connected,
            product_name,
            live_state,
        }
    }

    pub fn connect(&self) -> Result<String, String> {
        let (reply_tx, reply_rx) = unbounded();
        let _ = self.tx.send(HidCmd::Connect(reply_tx));
        reply_rx
            .recv_timeout(Duration::from_secs(4))
            .map_err(|_| "HID bağlantı zaman aşımı".to_string())?
    }

    pub fn disconnect(&self) {
        let (reply_tx, reply_rx) = unbounded();
        let _ = self.tx.send(HidCmd::Disconnect(reply_tx));
        let _ = reply_rx.recv_timeout(Duration::from_secs(2));
    }

    pub fn send_report(&self, report_id: u8, payload: &[u8]) -> Result<(), String> {
        let mut buf = [0u8; 63];
        let n = payload.len().min(63);
        buf[..n].copy_from_slice(&payload[..n]);
        let (reply_tx, reply_rx) = unbounded();
        let _ = self.tx.send(HidCmd::SendReport {
            report_id,
            data: buf,
            reply: reply_tx,
        });
        reply_rx
            .recv_timeout(Duration::from_secs(2))
            .map_err(|_| "HID yazma zaman aşımı".to_string())?
    }

    pub fn set_live_effect(&self, params: LiveEffectParams) {
        if let Ok(mut guard) = self.live_state.lock() {
            *guard = Some(params.clone());
        }
        let _ = self.tx.send(HidCmd::SetLiveEffect(params));
    }

    pub fn stop_live_effect(&self) {
        if let Ok(mut guard) = self.live_state.lock() {
            *guard = None;
        }
        let _ = self.tx.send(HidCmd::StopLiveEffect);
    }

    pub fn set_pomodoro(&self, active: bool, total_secs: u32, remaining_secs: f32, is_break: bool) {
        let _ = self.tx.send(HidCmd::SetPomodoro {
            active,
            total_secs,
            remaining_secs,
            is_break,
        });
    }

    pub fn update_hud_settings(&self, volume_hud: bool, idle_mins: u32) {
        let _ = self.tx.send(HidCmd::UpdateHudSettings {
            volume_hud,
            idle_mins,
        });
    }

    pub fn get_live_state(&self) -> Option<LiveEffectParams> {
        self.live_state.lock().ok().and_then(|g| g.clone())
    }

    pub fn is_connected(&self) -> bool {
        self.connected.load(Ordering::Relaxed)
    }

    pub fn get_product_name(&self) -> String {
        self.product_name
            .lock()
            .map(|s| s.clone())
            .unwrap_or_else(|_| "KB916L Pro".to_string())
    }

    /// 0x17 0x00 çıkış paketinin USB'ye yazılmasını bekleyerek temiz kapatır.
    pub fn shutdown(&self) {
        let (reply_tx, reply_rx) = unbounded();
        let _ = self.tx.send(HidCmd::Shutdown(reply_tx));
        let _ = reply_rx.recv_timeout(Duration::from_millis(600));
    }
}

fn open_kb916l() -> Result<(HidDevice, String), String> {
    let api = HidApi::new().map_err(|e| format!("HidApi hatası: {e}"))?;
    let info = api
        .device_list()
        .find(|d| d.vendor_id() == VID && d.product_id() == PID && d.usage_page() == USAGE_PAGE)
        .or_else(|| {
            // Linux hidraw altında bazı kernel sürümlerinde usage_page 0 dönebilir; vendor arayüzüne fallback yap
            #[cfg(target_os = "linux")]
            {
                api.device_list()
                    .find(|d| d.vendor_id() == VID && d.product_id() == PID && d.interface_number() == 1)
                    .or_else(|| {
                        api.device_list()
                            .find(|d| d.vendor_id() == VID && d.product_id() == PID && d.usage_page() == 0)
                    })
            }
            #[cfg(not(target_os = "linux"))]
            {
                None
            }
        })
        .ok_or_else(|| "KB916L Pro (0xFF1B) algılanamadı".to_string())?;

    let name = info.product_string().unwrap_or("KB916L Pro").to_string();
    let dev = info
        .open_device(&api)
        .map_err(|e| format!("Cihaz açılamadı: {e}"))?;
    let _ = dev.set_blocking_mode(false);
    Ok((dev, name))
}

fn write_63(dev: &HidDevice, report_id: u8, data: &[u8; 63]) -> Result<(), String> {
    let mut wire = [0u8; 64];
    wire[0] = report_id;
    wire[1..64].copy_from_slice(data);
    dev.write(&wire)
        .map(|_| ())
        .map_err(|e| format!("HID yazma hatası: {e}"))
}

fn zone0_query_packet() -> [u8; 63] {
    let mut p = [0u8; 63];
    p[0] = 0x07;
    p[1] = 0x01;
    p
}

fn is_flash_write_packet(data: &[u8; 63]) -> bool {
    match data[0] {
        0x18 | 0x19 | 0x22 | 0x14 => true,
        0x24 => data[1] == 0x00 || data[1] == 0x03,
        0x07 | 0x08 => data[1] == 0x00,
        0x21 => {
            let sub = data[5];
            !(sub == 0x05 || (sub == 0x09 && data[6] == 0x00))
        }
        _ => false,
    }
}

fn hw_brightness_to_live(level: u8) -> f32 {
    match level.min(4) {
        0 => 0.0,
        1 => 0.25,
        2 => 0.50,
        3 => 0.75,
        _ => 1.0,
    }
}

fn hw_speed_to_live(level: u8) -> f32 {
    match level.min(4) {
        0 => 0.30,
        1 => 0.65,
        2 => 1.00,
        3 => 1.60,
        _ => 2.30,
    }
}

fn cycle_slice(list: &[&str], current: &str) -> String {
    let idx = list.iter().position(|&x| x.eq_ignore_ascii_case(current)).unwrap_or(0);
    list[(idx + 1) % list.len()].to_string()
}

/// Klavyeden FN tuşuyla değiştirilen Zone 0 (parlaklık / hız / yön) değerlerini aktif Canlı RGB efektine yansıtır.
fn apply_fn_zone0_to_live(
    params: &mut LiveEffectParams,
    prev: (u8, u8, u8),
    curr: (u8, u8, u8),
) -> bool {
    let (p_br, p_spd, p_dir) = prev;
    let (c_br, c_spd, c_dir) = curr;
    let mut changed = false;

    if c_br != p_br {
        params.brightness = hw_brightness_to_live(c_br);
        changed = true;
    }

    if c_spd != p_spd {
        params.speed = hw_speed_to_live(c_spd);
        changed = true;
    }

    if c_dir != p_dir {
        params.direction = c_dir;
        match params.effect_id.as_str() {
            "metaballs" | "snake_flow" | "mirror_shimmer" | "heartbeat_pulse" => {
                params.palette = cycle_slice(LIVE_PALETTES, &params.palette);
            }
            "fire" => {
                params.fire_variant = cycle_slice(FIRE_VARIANTS, &params.fire_variant);
            }
            "audio_visualizer" => {
                params.audio_variant = cycle_slice(AUDIO_VARIANTS, &params.audio_variant);
            }
            "circadian" => {
                let idx = CIRCADIAN_MODES
                    .iter()
                    .position(|(id, _, _)| *id == params.circadian_mode)
                    .unwrap_or(0);
                let (next_id, c1, c2) = CIRCADIAN_MODES[(idx + 1) % CIRCADIAN_MODES.len()];
                params.circadian_mode = next_id.to_string();
                if next_id != "auto" {
                    params.circadian_color1 = c1.to_string();
                    params.circadian_color2 = c2.to_string();
                }
            }
            _ => {}
        }
        changed = true;
    }

    changed
}

fn run_hid_loop(
    app: AppHandle,
    rx: Receiver<HidCmd>,
    connected: Arc<AtomicBool>,
    product_name: Arc<Mutex<String>>,
    live_state: Arc<Mutex<Option<LiveEffectParams>>>,
    initial_live: Option<LiveEffectParams>,
) {
    win32_platform::enable_high_res_timer();

    let mut device: Option<HidDevice> = None;
    let mut manual_disconnect = false;
    let mut live_engine = LiveRgbEngine::new();
    let mut desired_live: Option<LiveEffectParams> = initial_live;
    let frame_interval = Duration::from_millis(25); // 40 FPS sabit akış
    let preview_interval = Duration::from_millis(33); // ~30 FPS WebView önizleme
    let fn_watchdog_interval = Duration::from_millis(350); // FN parlaklık/hız/yön izleyici
    let reconnect_interval = Duration::from_millis(1500);
    let mut next_live_tick = Instant::now();
    let mut last_preview_emit = Instant::now();
    let mut next_fn_poll = Instant::now() + fn_watchdog_interval;
    let mut next_reconnect_try = Instant::now();
    let mut pause_live_until = Instant::now();
    let mut last_hw_zone0: Option<(u8, u8, u8)> = None;
    let mut read_buf = [0u8; 65];

    // Volume HUD, Idle Screensaver & Auto-Profile Foreground Watcher
    let (mut vol_hud_enabled, mut idle_mins) = app
        .try_state::<AppStateManager>()
        .map(|s| {
            let snap = s.get_snapshot();
            (snap.app_settings.volume_hud_enabled, snap.app_settings.idle_screensaver_mins)
        })
        .unwrap_or((true, 0));
    let mut last_vol_poll = Instant::now();
    let mut last_vol_state: Option<(u8, bool)> = None;
    let mut last_idle_poll = Instant::now();
    let mut last_fg_poll = Instant::now();
    let mut last_fg_proc = String::new();

    // Başlangıçta klavye bağlıysa hemen aç ve kayıtlı Live RGB varsa başlat
    if let Ok((dev, name)) = open_kb916l() {
        device = Some(dev);
        connected.store(true, Ordering::Relaxed);
        if let Ok(mut g) = product_name.lock() {
            *g = name;
        }
        if let Some(ref params) = desired_live {
            live_engine.configure(params.clone());
            next_live_tick = Instant::now();
        }
    }

    loop {
        // 1) Öncelikli komut kuyruğunu boşalt
        while let Ok(cmd) = rx.try_recv() {
            match cmd {
                HidCmd::Connect(reply) => {
                    manual_disconnect = false;
                    if device.is_some() {
                        let name = product_name
                            .lock()
                            .map(|s| s.clone())
                            .unwrap_or_else(|_| "KB916L Pro".into());
                        let _ = reply.send(Ok(name));
                    } else {
                        match open_kb916l() {
                            Ok((dev, name)) => {
                                device = Some(dev);
                                connected.store(true, Ordering::Relaxed);
                                last_hw_zone0 = None;
                                if let Ok(mut g) = product_name.lock() {
                                    *g = name.clone();
                                }
                                if let Some(ref params) = desired_live {
                                    if !live_engine.is_active() {
                                        live_engine.configure(params.clone());
                                        next_live_tick = Instant::now();
                                    }
                                }
                                let _ = reply.send(Ok(name));
                            }
                            Err(e) => {
                                connected.store(false, Ordering::Relaxed);
                                let _ = reply.send(Err(e));
                            }
                        }
                    }
                }
                HidCmd::Disconnect(reply) => {
                    manual_disconnect = true;
                    if let Some(ref dev) = device {
                        if live_engine.is_active() {
                            let _ = write_63(dev, 0x01, &LiveRgbEngine::exit_packet());
                        }
                    }
                    live_engine.stop();
                    desired_live = None;
                    last_hw_zone0 = None;
                    if let Ok(mut g) = live_state.lock() {
                        *g = None;
                    }
                    device = None;
                    connected.store(false, Ordering::Relaxed);
                    let _ = reply.send(());
                }
                HidCmd::SendReport {
                    report_id,
                    data,
                    reply,
                } => {
                    if is_flash_write_packet(&data) {
                        pause_live_until = Instant::now() + Duration::from_millis(200);
                        if data[0] == 0x07 && data[1] == 0x00 {
                            // Yazılan (brightness, speed, direction) değerini doğrudan önbelleğe al:
                            // 350ms FN watchdog'u kendi yazdığımız onboard senkronunu FN basımı sanıp yankılamasın.
                            last_hw_zone0 = Some((data[6].min(4), data[7].min(4), data[14]));
                        }
                    }
                    if let Some(ref dev) = device {
                        match write_63(dev, report_id, &data) {
                            Ok(()) => {
                                let _ = reply.send(Ok(()));
                            }
                            Err(e) => {
                                device = None;
                                connected.store(false, Ordering::Relaxed);
                                last_hw_zone0 = None;
                                next_reconnect_try = Instant::now() + reconnect_interval;
                                let _ = app.emit("hid-disconnected", "lost");
                                let _ = reply.send(Err(e));
                            }
                        }
                    } else {
                        let _ = reply.send(Err("Cihaz bağlı değil".into()));
                    }
                }
                HidCmd::SetLiveEffect(params) => {
                    desired_live = Some(params.clone());
                    live_engine.configure(params);
                    next_live_tick = Instant::now();
                }
                HidCmd::StopLiveEffect => {
                    desired_live = None;
                    last_hw_zone0 = None;
                    if live_engine.is_active() {
                        live_engine.stop();
                        if let Some(ref dev) = device {
                            let _ = write_63(dev, 0x01, &LiveRgbEngine::exit_packet());
                        }
                    }
                }
                HidCmd::SetPomodoro {
                    active,
                    total_secs,
                    remaining_secs,
                    is_break,
                } => {
                    live_engine.set_pomodoro(active, total_secs, remaining_secs, is_break);
                }
                HidCmd::UpdateHudSettings {
                    volume_hud,
                    idle_mins: im,
                } => {
                    vol_hud_enabled = volume_hud;
                    idle_mins = im;
                    if idle_mins == 0 {
                        live_engine.set_idle_active(false);
                    }
                }
                HidCmd::Shutdown(reply) => {
                    if let Some(ref dev) = device {
                        if live_engine.is_active() {
                            let _ = write_63(dev, 0x01, &LiveRgbEngine::exit_packet());
                        }
                    }
                    live_engine.stop();
                    win32_platform::disable_high_res_timer();
                    let _ = reply.send(());
                    return;
                }
            }
        }

        // 2) Boot gecikmesi, USB sök-tak ve Uyku/Uyanma (Sleep/Wake) otomatik yeniden bağlanma
        let now = Instant::now();
        if device.is_none() && !manual_disconnect && now >= next_reconnect_try {
            next_reconnect_try = now + reconnect_interval;
            if let Ok((dev, name)) = open_kb916l() {
                device = Some(dev);
                connected.store(true, Ordering::Relaxed);
                last_hw_zone0 = None;
                if let Ok(mut g) = product_name.lock() {
                    *g = name.clone();
                }
                if let Some(ref params) = desired_live {
                    live_engine.configure(params.clone());
                    next_live_tick = Instant::now();
                }
                let _ = app.emit(
                    "hid-connected",
                    HidStatusPayload {
                        connected: true,
                        product_name: name,
                    },
                );
            }
        }

        // 3) Donanımdan gelen IN raporlarını non-blocking oku
        if let Some(ref dev) = device {
            loop {
                match dev.read(&mut read_buf) {
                    Ok(n) if n > 0 => {
                        let (report_id, payload) = if n >= 64 && read_buf[0] == 0x01 {
                            (read_buf[0], read_buf[1..64].to_vec())
                        } else {
                            (0x01, read_buf[..n.min(63)].to_vec())
                        };

                        // Rust HID Watchdog: Canlı RGB aktifken klavye FN parlaklık/hız/yön değişimini yakala
                        if live_engine.is_active()
                            && payload.len() >= 16
                            && payload[0] == 0x07
                            && Instant::now() >= pause_live_until
                        {
                            let curr = (payload[6], payload[7], payload[14]);
                            if let Some(prev) = last_hw_zone0 {
                                if curr != prev {
                                    if let Some(ref mut params) = desired_live {
                                        if apply_fn_zone0_to_live(params, prev, curr) {
                                            live_engine.configure(params.clone());
                                            if let Ok(mut g) = live_state.lock() {
                                                *g = Some(params.clone());
                                            }
                                            if let Some(store) = app.try_state::<AppStateManager>() {
                                                store.set_live_lighting(params.clone());
                                            }
                                            let _ = app.emit("live-params-synced", params.clone());
                                        }
                                    }
                                }
                            }
                            last_hw_zone0 = Some(curr);
                        }

                        let _ = app.emit(
                            "hid-report",
                            HidReportPayload {
                                report_id,
                                data: payload,
                            },
                        );
                    }
                    Ok(_) => break,
                    Err(_) => {
                        device = None;
                        connected.store(false, Ordering::Relaxed);
                        last_hw_zone0 = None;
                        next_reconnect_try = Instant::now() + reconnect_interval;
                        let _ = app.emit("hid-disconnected", "unplugged");
                        break;
                    }
                }
            }
        }

        // 3B) Canlı RGB aktifken 350ms'de bir Zone 0 sorgusu gönder (FN tuş değişikliklerini yakalamak için)
        let now = Instant::now();
        if live_engine.is_active() && now >= pause_live_until && now >= next_fn_poll {
            next_fn_poll = now + fn_watchdog_interval;
            if let Some(ref dev) = device {
                if write_63(dev, 0x01, &zone0_query_packet()).is_err() {
                    device = None;
                    connected.store(false, Ordering::Relaxed);
                    last_hw_zone0 = None;
                    next_reconnect_try = Instant::now() + reconnect_interval;
                    let _ = app.emit("hid-disconnected", "lost");
                }
            }
        }

        // 3C) Volume HUD (120ms), Idle Screensaver (1s) ve Auto-Profile Foreground Watcher (1.1s)
        if live_engine.is_active() && vol_hud_enabled && last_vol_poll.elapsed() >= Duration::from_millis(120) {
            last_vol_poll = Instant::now();
            if let Some((vol, muted)) = win32_platform::get_master_volume() {
                let vol_pct = (vol * 100.0).round() as u8;
                let curr = (vol_pct, muted);
                if let Some(prev) = last_vol_state {
                    if curr != prev {
                        live_engine.notify_volume(vol, muted);
                    }
                }
                last_vol_state = Some(curr);
            }
        }

        if live_engine.is_active() && last_idle_poll.elapsed() >= Duration::from_secs(1) {
            last_idle_poll = Instant::now();
            if idle_mins > 0 {
                let idle_s = win32_platform::get_idle_seconds();
                live_engine.set_idle_active(idle_s >= idle_mins * 60);
            } else {
                live_engine.set_idle_active(false);
            }
        }

        if last_fg_poll.elapsed() >= Duration::from_millis(1100) {
            last_fg_poll = Instant::now();
            let (title, proc_name) = win32_platform::get_foreground_window_info();
            if !proc_name.is_empty() && proc_name != last_fg_proc {
                last_fg_proc = proc_name.clone();
                let _ = app.emit("foreground-app-changed", ForegroundAppPayload { proc_name, title });
            }
        }

        // 4) 7/24 Sabit-Adımlı (Fixed-Timestep) 40 FPS Canlı RGB / Ambilight Akışı
        let now = Instant::now();
        if live_engine.is_active() && now >= pause_live_until && now >= next_live_tick {
            if let Some(ref dev) = device {
                let packets = live_engine.render_next_frame_packets();
                let mut write_ok = true;
                for pkt in packets {
                    if write_63(dev, 0x01, &pkt).is_err() {
                        device = None;
                        connected.store(false, Ordering::Relaxed);
                        last_hw_zone0 = None;
                        next_reconnect_try = Instant::now() + reconnect_interval;
                        let _ = app.emit("hid-disconnected", "lost");
                        write_ok = false;
                        break;
                    }
                }

                // Ana pencere açıksa anlık 6x16 + yan bar renk matrisini HTML klavye önizlemesine aktar (~30 FPS)
                if write_ok
                    && last_preview_emit.elapsed() >= preview_interval
                    && app.get_webview_window("main").is_some()
                {
                    last_preview_emit = Instant::now();
                    let (z0, z1) = live_engine.preview_frame_rgb();
                    let _ = app.emit("live-rgb-frame", LiveFramePayload { z0, z1 });
                }
            }
            next_live_tick += frame_interval;
            if next_live_tick + frame_interval * 2 < Instant::now() {
                next_live_tick = Instant::now() + frame_interval;
            }
        }

        thread::sleep(Duration::from_millis(2));
    }
}
