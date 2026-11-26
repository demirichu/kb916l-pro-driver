use crate::audio_vis::AudioGrabber;
use crate::win32_platform::{
    self, AmbilightGrabber, ACTIVE_COLS, BAR_LEDS, HW_ROWS,
};
use serde::{Deserialize, Serialize};
use std::collections::VecDeque;
use std::f32::consts::{PI, TAU};
use std::time::Instant;
use sysinfo::{Networks, System};

const HW_COLS: usize = 22;
const ZONE0_LEDS: usize = HW_ROWS * HW_COLS; // 132
const ZONE1_LEDS: usize = 45;

// Windows Virtual Key -> (row, col) haritası (kb_engine.py ile birebir)
const VK_KEY_MAP: &[(i32, usize, usize)] = &[
    (0x41, 3, 2),  (0x42, 4, 6),  (0x43, 4, 4),  (0x44, 3, 4),
    (0x45, 2, 3),  (0x46, 3, 5),  (0x47, 3, 6),  (0x48, 3, 7),
    (0x49, 2, 8),  (0x4A, 3, 8),  (0x4B, 3, 9),  (0x4C, 3, 10),
    (0x4D, 4, 8),  (0x4E, 4, 7),  (0x4F, 2, 9),  (0x50, 2, 10),
    (0x51, 2, 1),  (0x52, 2, 4),  (0x53, 3, 3),  (0x54, 2, 5),
    (0x55, 2, 7),  (0x56, 4, 5),  (0x57, 2, 2),  (0x58, 4, 3),
    (0x59, 2, 6),  (0x5A, 4, 2),
    (0x30, 1, 10), (0x31, 1, 1),  (0x32, 1, 2),  (0x33, 1, 3),
    (0x34, 1, 4),  (0x35, 1, 5),  (0x36, 1, 6),  (0x37, 1, 7),
    (0x38, 1, 8),  (0x39, 1, 9),
    (0x70, 0, 2),  (0x71, 0, 3),  (0x72, 0, 4),  (0x73, 0, 5),
    (0x74, 0, 7),  (0x75, 0, 8),  (0x76, 0, 9),  (0x77, 0, 10),
    (0x78, 0, 11), (0x79, 0, 12), (0x7A, 0, 13), (0x7B, 0, 14),
    (0x1B, 0, 0),  (0x09, 2, 0),  (0x14, 3, 0),  (0xA0, 4, 0),
    (0xA1, 4, 13), (0xA2, 5, 0),  (0xA4, 5, 2),  (0xA5, 5, 10),
    (0x20, 5, 6),  (0x0D, 3, 14), (0x08, 1, 14),
    (0x25, 5, 13), (0x26, 4, 14), (0x27, 5, 15), (0x28, 5, 14),
    (0x2D, 1, 15), (0x2E, 2, 15), (0x21, 3, 15), (0x22, 4, 15),
    (0xDB, 2, 11), (0xDD, 2, 12), (0xBA, 3, 11), (0xDE, 3, 12),
    (0xBF, 4, 9),  (0xDC, 4, 10), (0xBC, 4, 11), (0xBE, 4, 12),
    (0xBD, 1, 11), (0xBB, 1, 12), (0xC0, 1, 0),  (0xE2, 4, 1),
];

fn default_circadian_mode() -> String { "auto".into() }
fn default_circadian_c1() -> String { "#00b4ff".into() }
fn default_circadian_c2() -> String { "#8ce6ff".into() }
fn default_fire_variant() -> String { "classic".into() }
fn default_audio_variant() -> String { "spectrum_peak".into() }

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveEffectParams {
    pub effect_id: String,
    pub brightness: f32,
    pub speed: f32,
    pub palette: String,
    #[serde(default = "default_fire_variant")]
    pub fire_variant: String,
    #[serde(default = "default_audio_variant")]
    pub audio_variant: String,
    #[serde(default)]
    pub direction: u8,
    pub text: String,
    pub text_color: String,
    pub text_rainbow: bool,
    #[serde(default = "default_circadian_mode")]
    pub circadian_mode: String,
    #[serde(default = "default_circadian_c1")]
    pub circadian_color1: String,
    #[serde(default = "default_circadian_c2")]
    pub circadian_color2: String,
    #[serde(default)]
    pub custom_colors: Option<Vec<u8>>,
}

// Fast deterministic PRNG (xorshift64)
struct Rng(u64);
impl Rng {
    fn new(seed: u64) -> Self {
        Self(seed.max(1))
    }
    fn next_u64(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x
    }
    fn f32(&mut self) -> f32 {
        (self.next_u64() >> 40) as f32 / (1u64 << 24) as f32
    }
    fn range(&mut self, lo: f32, hi: f32) -> f32 {
        lo + self.f32() * (hi - lo)
    }
    fn usize_range(&mut self, lo: usize, hi_excl: usize) -> usize {
        if hi_excl <= lo {
            return lo;
        }
        lo + (self.next_u64() as usize) % (hi_excl - lo)
    }
}

// ---------------------------------------------------------------------------
// KBCanvas — 6x22 Zone 0 + 45-slot Zone 1 Framebuffer (kb_engine.py ile birebir)
// ---------------------------------------------------------------------------
struct KBCanvas {
    buf: [u8; ZONE0_LEDS * 3],
    side_buf: [u8; ZONE1_LEDS * 3],
}

impl KBCanvas {
    fn new() -> Self {
        Self {
            buf: [0; ZONE0_LEDS * 3],
            side_buf: [0; ZONE1_LEDS * 3],
        }
    }

    fn clear(&mut self) {
        self.buf.fill(0);
        self.side_buf.fill(0);
    }

    fn fill(&mut self, rgb: [u8; 3]) {
        for chunk in self.buf.chunks_exact_mut(3) {
            chunk.copy_from_slice(&rgb);
        }
    }

    fn fill_side(&mut self, rgb: [u8; 3]) {
        for i in 0..BAR_LEDS {
            let off = i * 3;
            self.side_buf[off..off + 3].copy_from_slice(&rgb);
        }
    }

    #[inline]
    fn set_side_pixel(&mut self, idx: usize, rgb: [u8; 3]) {
        if idx < ZONE1_LEDS {
            let off = idx * 3;
            self.side_buf[off..off + 3].copy_from_slice(&rgb);
        }
    }

    fn set_bar_gradient(&mut self, top: [u8; 3], bot: [u8; 3]) {
        for i in 0..BAR_LEDS {
            let rgb = lerp_color(top, bot, i as f32 / (BAR_LEDS - 1) as f32);
            self.set_side_pixel(i, rgb);
        }
    }

    fn set_bar_meter(&mut self, level: f32, color: [u8; 3], bg: [u8; 3]) {
        let lvl = level.clamp(0.0, 1.0) * BAR_LEDS as f32;
        for i in 0..BAR_LEDS {
            let idx = BAR_LEDS - 1 - i;
            let fi = i as f32;
            if lvl >= fi + 1.0 {
                self.set_side_pixel(idx, color);
            } else if lvl > fi {
                self.set_side_pixel(idx, lerp_color(bg, color, lvl - fi));
            } else {
                self.set_side_pixel(idx, bg);
            }
        }
    }

    #[inline]
    fn set_pixel(&mut self, r: usize, c: usize, rgb: [u8; 3]) {
        if r < HW_ROWS && c < HW_COLS {
            let i = (r * HW_COLS + c) * 3;
            self.buf[i..i + 3].copy_from_slice(&rgb);
        }
    }

    #[inline]
    fn get_pixel(&self, r: usize, c: usize) -> [u8; 3] {
        if r < HW_ROWS && c < HW_COLS {
            let i = (r * HW_COLS + c) * 3;
            [self.buf[i], self.buf[i + 1], self.buf[i + 2]]
        } else {
            [0, 0, 0]
        }
    }

    #[inline]
    fn add_pixel(&mut self, r: i32, c: i32, dr: f32, dg: f32, db: f32) {
        if r >= 0 && (r as usize) < HW_ROWS && c >= 0 && (c as usize) < HW_COLS {
            let i = (r as usize * HW_COLS + c as usize) * 3;
            self.buf[i] = (self.buf[i] as f32 + dr).clamp(0.0, 255.0) as u8;
            self.buf[i + 1] = (self.buf[i + 1] as f32 + dg).clamp(0.0, 255.0) as u8;
            self.buf[i + 2] = (self.buf[i + 2] as f32 + db).clamp(0.0, 255.0) as u8;
        }
    }

    fn set_pixel_sub(&mut self, row_f: f32, col_f: f32, rgb: [u8; 3]) {
        let r0 = row_f.floor() as i32;
        let c0 = col_f.floor() as i32;
        let dr = row_f - r0 as f32;
        let dc = col_f - c0 as f32;
        let (r, g, b) = (rgb[0] as f32, rgb[1] as f32, rgb[2] as f32);

        let w00 = (1.0 - dr) * (1.0 - dc);
        let w01 = (1.0 - dr) * dc;
        let w10 = dr * (1.0 - dc);
        let w11 = dr * dc;

        if w00 > 0.01 { self.add_pixel(r0, c0, r * w00, g * w00, b * w00); }
        if w01 > 0.01 { self.add_pixel(r0, c0 + 1, r * w01, g * w01, b * w01); }
        if w10 > 0.01 { self.add_pixel(r0 + 1, c0, r * w10, g * w10, b * w10); }
        if w11 > 0.01 { self.add_pixel(r0 + 1, c0 + 1, r * w11, g * w11, b * w11); }
    }

    fn fade(&mut self, factor: f32) {
        let f = factor.clamp(0.0, 1.0);
        for v in &mut self.buf {
            *v = (*v as f32 * f) as u8;
        }
        for v in &mut self.side_buf[..BAR_LEDS * 3] {
            *v = (*v as f32 * f) as u8;
        }
    }

    fn splash_boundary(&mut self, col: f32, energy: f32, rgb: [u8; 3]) {
        let e = energy.clamp(0.0, 1.0);
        if col <= 1.5 {
            let w = (1.0 - col / 1.5).clamp(0.0, 1.0) * e;
            for i in 0..BAR_LEDS {
                let off = i * 3;
                self.side_buf[off] = (self.side_buf[off] as f32 + rgb[0] as f32 * w).min(255.0) as u8;
                self.side_buf[off + 1] = (self.side_buf[off + 1] as f32 + rgb[1] as f32 * w).min(255.0) as u8;
                self.side_buf[off + 2] = (self.side_buf[off + 2] as f32 + rgb[2] as f32 * w).min(255.0) as u8;
            }
        }
    }

    fn sync_side_from_matrix(&mut self) {
        const MAP: [(usize, usize); BAR_LEDS] = [(0, 0), (1, 1), (2, 2), (4, 3), (5, 4)];
        for (row, bar_idx) in MAP {
            let p = self.get_pixel(row, 0);
            self.set_side_pixel(bar_idx, p);
        }
    }

    fn draw_circle(&mut self, cr: f32, cc: f32, radius: f32, rgb: [u8; 3], thickness: f32) {
        if thickness <= 0.0 {
            return;
        }
        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let dist = (r as f32 - cr).hypot(c as f32 - cc);
                let diff = (dist - radius).abs();
                if diff < thickness {
                    let a = 1.0 - diff / thickness;
                    self.add_pixel(r as i32, c as i32, rgb[0] as f32 * a, rgb[1] as f32 * a, rgb[2] as f32 * a);
                }
            }
        }
    }


}

// ---------------------------------------------------------------------------
// Per-Effect Stateful Data Structs
// ---------------------------------------------------------------------------
struct BhParticle { r: f32, c: f32, vr: f32, vc: f32 }
struct Star3D { x: f32, y: f32, z: f32 }
struct Boid { r: f32, c: f32, vr: f32, vc: f32, phase: f32, rate: f32 }
struct RainDrop { row: f32, speed: f32, length: i32 }
struct RainBurst { r: f32, col: usize, vel: f32, life: f32 }
struct Comet { col: usize, r_pos: f32, vel: f32, color: [u8; 3] }
struct Ripple { cr: f32, cc: f32, rad: f32, max_rad: f32, color: [u8; 3] }

#[derive(Clone, Copy, PartialEq, Eq)]
enum OrchMode { Ambilight, Fluid, Atmosphere }

// ---------------------------------------------------------------------------
// SharedBehaviorState — Ortak Dijital Yaşam Hafızası (Chronos + Markov + Ritim)
// ---------------------------------------------------------------------------
struct SharedBehaviorState {
    prev_down: [bool; 80],
    heatmap: [[f32; ACTIVE_COLS]; HW_ROWS], // Kalıcı fosil / kütle hafızası
    temp_mass: [[f32; ACTIVE_COLS]; HW_ROWS],
    markov: Box<[[u16; 80]; 80]>,
    last_key_idx: Option<usize>,
    predicted_key_idx: Option<usize>,
    prediction_confidence: f32,
    rhythm_coherence: f32, // 0.0 (kaos) .. 1.0 (kusursuz ritim)
    wpm_energy: f32,       // 0.0 .. 1.0
    intervals: VecDeque<f32>,
    strokes: VecDeque<Instant>,
    last_stroke_at: Instant,
}

impl SharedBehaviorState {
    fn new() -> Self {
        Self {
            prev_down: [false; 80],
            heatmap: [[0.0; ACTIVE_COLS]; HW_ROWS],
            temp_mass: [[0.0; ACTIVE_COLS]; HW_ROWS],
            markov: Box::new([[0u16; 80]; 80]),
            last_key_idx: None,
            predicted_key_idx: None,
            prediction_confidence: 0.0,
            rhythm_coherence: 0.75,
            wpm_energy: 0.0,
            intervals: VecDeque::with_capacity(16),
            strokes: VecDeque::with_capacity(64),
            last_stroke_at: Instant::now(),
        }
    }

    /// Her karede sessizce tuş koordinatlarını ve zamanlarını günceller (metin kaydetmez).
    /// Dönen liste: (vk, vk_idx, row, col, was_predicted_hit, surprise_strength)
    fn poll_keystrokes(&mut self, dt: f32) -> Vec<(i32, usize, usize, usize, bool, f32)> {
        let now = Instant::now();
        let mut events = Vec::new();

        // Geçici kütle ve fosil aşınması
        let temp_decay = (1.0 - dt * 0.65).max(0.0);
        let heat_decay = (1.0 - dt * 0.004).max(0.99);
        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                self.temp_mass[r][c] *= temp_decay;
                self.heatmap[r][c] *= heat_decay;
            }
        }

        for (idx, &(vk, kr, kc)) in VK_KEY_MAP.iter().enumerate() {
            let down = win32_platform::is_vk_down(vk);
            if down && !self.prev_down[idx] {
                // Fosil + geçici kütle artışı
                self.heatmap[kr][kc] = (self.heatmap[kr][kc] + 0.14).min(1.0);
                self.temp_mass[kr][kc] = (self.temp_mass[kr][kc] + 1.0).min(2.5);

                // Ritim tutarlılığı (son aralıkların standart sapması)
                let gap = now.duration_since(self.last_stroke_at).as_secs_f32();
                self.last_stroke_at = now;
                if gap > 0.03 && gap < 1.8 {
                    self.intervals.push_back(gap);
                    if self.intervals.len() > 12 {
                        self.intervals.pop_front();
                    }
                    if self.intervals.len() >= 4 {
                        let mean = self.intervals.iter().sum::<f32>() / self.intervals.len() as f32;
                        let var = self.intervals.iter().map(|x| (x - mean).powi(2)).sum::<f32>() / self.intervals.len() as f32;
                        let cv = (var.sqrt() / mean.max(0.05)).clamp(0.0, 1.5);
                        let target_coh = (1.0 - cv * 0.85).clamp(0.0, 1.0);
                        self.rhythm_coherence += 0.18 * (target_coh - self.rhythm_coherence);
                    }
                }

                // WPM enerjisi
                self.strokes.push_back(now);

                // Markov tahmini kontrolü + online öğrenme
                let mut hit = false;
                let mut surprise = 0.0f32;
                if let Some(prev_idx) = self.last_key_idx {
                    if let Some(pred_idx) = self.predicted_key_idx {
                        if pred_idx == idx {
                            hit = true;
                            self.prediction_confidence = (self.prediction_confidence + 0.14).min(1.0);
                        } else {
                            surprise = (0.45 + self.prediction_confidence * 0.55).clamp(0.4, 1.0);
                            self.prediction_confidence = (self.prediction_confidence * 0.72).max(0.05);
                        }
                    }
                    let cell = &mut self.markov[prev_idx][idx];
                    *cell = cell.saturating_add(1);
                    if *cell > 120 {
                        for v in &mut self.markov[prev_idx] {
                            *v /= 2;
                        }
                    }
                }

                // Bir sonraki en olası tuşu tahmin et
                let mut best_next = None;
                let mut best_cnt = 0u16;
                let mut total_cnt = 0u32;
                for (j, &cnt) in self.markov[idx].iter().enumerate() {
                    total_cnt += cnt as u32;
                    if cnt > best_cnt {
                        best_cnt = cnt;
                        best_next = Some(j);
                    }
                }
                self.predicted_key_idx = if best_cnt >= 2 { best_next } else { None };
                if total_cnt > 0 && best_cnt >= 2 {
                    let ratio = best_cnt as f32 / total_cnt as f32;
                    self.prediction_confidence = 0.7 * self.prediction_confidence + 0.3 * ratio;
                }
                self.last_key_idx = Some(idx);

                events.push((vk, idx, kr, kc, hit, surprise));
            }
            self.prev_down[idx] = down;
        }

        while let Some(&front) = self.strokes.front() {
            if now.duration_since(front).as_secs_f32() > 5.0 {
                self.strokes.pop_front();
            } else {
                break;
            }
        }
        let target_wpm_e = (self.strokes.len() as f32 * 2.4 / 75.0).min(1.0);
        self.wpm_energy += 0.08 * (target_wpm_e - self.wpm_energy);

        events
    }
}

struct ObserverLink { r0: f32, c0: f32, r1: f32, c1: f32, life: f32 }
struct GravityParticle { r: f32, c: f32, vr: f32, vc: f32, hue: f32 }
struct AudioShockwave { cr: f32, cc: f32, rad: f32, max_rad: f32, intensity: f32, hue_t: f32 }
struct SnakeHead { row: usize, col: f32, right: bool, down: bool, hue_off: f32 }
struct LakeDrop { r: f32, c: f32, rad: f32, max_rad: f32, hue: f32 }
struct StormDrop { r: f32, col: usize, spd: f32 }
#[derive(Clone, Debug)]
pub struct PomodoroState {
    pub active: bool,
    pub total_secs: u32,
    pub remaining_secs: f32,
    pub is_break: bool,
    pub finished_at: Option<Instant>,
}

// ---------------------------------------------------------------------------
// LiveRgbEngine — Tüm 22 Efekt + Gamma 2.2 + Anti-Watchdog
// ---------------------------------------------------------------------------
pub struct LiveRgbEngine {
    active: bool,
    params: LiveEffectParams,
    canvas: KBCanvas,
    lut: [u8; 256],
    frame_counter: u32,
    rng: Rng,
    last_step_at: Instant,
    sim_time: f32,

    // Ambilight grabber + asymmetric smoothing buffers
    grabber: Option<AmbilightGrabber>,
    ambi_z0: [[[f32; 3]; ACTIVE_COLS]; HW_ROWS],
    ambi_z1: [[f32; 3]; BAR_LEDS],

    // Wave Tank PDE
    wt_u: [[f32; ACTIVE_COLS]; HW_ROWS],
    wt_prev: [[f32; ACTIVE_COLS]; HW_ROWS],
    wt_next_drop: f32,

    // Black Hole, Warp Drive, Boids
    bh_particles: Vec<BhParticle>,
    stars: Vec<Star3D>,
    boids: Vec<Boid>,

    // Reaction Diffusion (12x32)
    rd_u: [[f32; 32]; 12],
    rd_v: [[f32; 32]; 12],

    // Fire
    heat: [[f32; ACTIVE_COLS]; HW_ROWS],

    // Game of Life
    gol_grid: [[u8; ACTIVE_COLS]; HW_ROWS],
    gol_age: [[u8; ACTIVE_COLS]; HW_ROWS],
    gol_history: VecDeque<[u16; HW_ROWS]>,
    gol_accum: f32,

    // Matrix Rain + Keystroke Echo
    drops: Vec<RainDrop>,
    bursts: Vec<RainBurst>,
    prev_vk_down: [bool; 80],

    // Fluid Typing PDE + WPM Thermodynamics
    ft_u: [[f32; ACTIVE_COLS]; HW_ROWS],
    ft_v: [[f32; ACTIVE_COLS]; HW_ROWS],
    ft_flash: [[f32; ACTIVE_COLS]; HW_ROWS],
    ft_strokes: VecDeque<Instant>,
    ft_temp: f32,

    // Cursor Kinetics
    cur_last_pos: (i32, i32),
    cur_prev_l: bool,
    cur_prev_r: bool,
    cur_comets: Vec<Comet>,
    cur_ripples: Vec<Ripple>,

    // System Pulse & Orchestrator Telemetry
    sys: System,
    networks: Option<Networks>,
    last_sys_refresh: Instant,
    smooth_cpu: f32,
    down_speed: f32,
    up_speed: f32,
    orch_mode: OrchMode,
    orch_last_check: Instant,
    orch_last_title: String,
    orch_celebrate_until: Option<Instant>,

    // Shared Digital Life State + 4 New Effects
    behavior: SharedBehaviorState,
    obs_links: Vec<ObserverLink>,
    obs_prev_coord: Option<(usize, usize)>,
    obs_surprise_wave: Option<(f32, f32, f32)>, // (r, c, radius)
    grav_particles: Vec<GravityParticle>,
    grav_anomaly: f32,
    entropy_level: f32,
    bloom_energy: [[f32; ACTIVE_COLS]; HW_ROWS],
    bloom_age: [[f32; ACTIVE_COLS]; HW_ROWS],

    // Audio Visualizer (WASAPI Loopback + 6 Variants)
    audio_grabber: Option<AudioGrabber>,
    vis_peaks: [f32; ACTIVE_COLS],
    vis_peak_vel: [f32; ACTIVE_COLS],
    vis_peak_hold: [f32; ACTIVE_COLS],
    vis_spectro: [[f32; ACTIVE_COLS]; HW_ROWS],
    vis_spectro_accum: f32,
    vis_shockwaves: Vec<AudioShockwave>,
    vis_last_beat_seq: u64,
    vis_aurora_phase: f32,

    // Aula F75 Inspired Effects (Snake Flow & Lake Ripple)
    snakes: [SnakeHead; 2],
    lake_drops: Vec<LakeDrop>,
    lake_last_drop_at: f32,

    // Thunderstorm & DVD Bounce
    storm_drops: Vec<StormDrop>,
    storm_flash: f32,
    storm_bolt_col: usize,
    storm_next_bolt: f32,
    dvd_r: f32,
    dvd_c: f32,
    dvd_vr: f32,
    dvd_vc: f32,
    dvd_hue: f32,
    dvd_corner_flash: f32,

    // HUD Overlays: Volume HUD, Idle Screensaver, Pomodoro
    vol_level: f32,
    vol_muted: bool,
    vol_hud_until: Option<Instant>,
    idle_active: bool,
    pomodoro: PomodoroState,
}

impl LiveRgbEngine {
    pub fn new() -> Self {
        let mut eng = Self {
            active: false,
            params: LiveEffectParams {
                effect_id: "aurora_warp".into(),
                brightness: 0.60,
                speed: 1.0,
                palette: "CYBERPUNK".into(),
                fire_variant: "classic".into(),
                audio_variant: "spectrum_peak".into(),
                direction: 0,
                text: "KB916L PRO".into(),
                text_color: "#00f5ff".into(),
                text_rainbow: false,
                circadian_mode: "auto".into(),
                circadian_color1: "#00b4ff".into(),
                circadian_color2: "#8ce6ff".into(),
                custom_colors: None,
            },
            canvas: KBCanvas::new(),
            lut: [0u8; 256],
            frame_counter: 0,
            rng: Rng::new(0x9E37_79B9_7F4A_7C15),
            last_step_at: Instant::now(),
            sim_time: 0.0,

            grabber: None,
            ambi_z0: [[[4.0, 7.0, 16.0]; ACTIVE_COLS]; HW_ROWS],
            ambi_z1: [[4.0, 7.0, 16.0]; BAR_LEDS],

            wt_u: [[0.0; ACTIVE_COLS]; HW_ROWS],
            wt_prev: [[0.0; ACTIVE_COLS]; HW_ROWS],
            wt_next_drop: 0.0,

            bh_particles: Vec::new(),
            stars: Vec::new(),
            boids: Vec::new(),

            rd_u: [[1.0; 32]; 12],
            rd_v: [[0.0; 32]; 12],

            heat: [[0.0; ACTIVE_COLS]; HW_ROWS],

            gol_grid: [[0; ACTIVE_COLS]; HW_ROWS],
            gol_age: [[0; ACTIVE_COLS]; HW_ROWS],
            gol_history: VecDeque::new(),
            gol_accum: 0.0,

            drops: Vec::new(),
            bursts: Vec::new(),
            prev_vk_down: [false; 80],

            ft_u: [[0.0; ACTIVE_COLS]; HW_ROWS],
            ft_v: [[0.0; ACTIVE_COLS]; HW_ROWS],
            ft_flash: [[0.0; ACTIVE_COLS]; HW_ROWS],
            ft_strokes: VecDeque::new(),
            ft_temp: 0.0,

            cur_last_pos: win32_platform::get_cursor_pos(),
            cur_prev_l: false,
            cur_prev_r: false,
            cur_comets: Vec::new(),
            cur_ripples: Vec::new(),

            sys: System::new(),
            networks: None,
            last_sys_refresh: Instant::now(),
            smooth_cpu: 12.0,
            down_speed: 0.0,
            up_speed: 0.0,
            orch_mode: OrchMode::Fluid,
            orch_last_check: Instant::now(),
            orch_last_title: String::new(),
            orch_celebrate_until: None,

            behavior: SharedBehaviorState::new(),
            obs_links: Vec::new(),
            obs_prev_coord: None,
            obs_surprise_wave: None,
            grav_particles: Vec::new(),
            grav_anomaly: 0.0,
            entropy_level: 0.12,
            bloom_energy: [[0.0; ACTIVE_COLS]; HW_ROWS],
            bloom_age: [[0.0; ACTIVE_COLS]; HW_ROWS],

            audio_grabber: None,
            vis_peaks: [0.0; ACTIVE_COLS],
            vis_peak_vel: [0.0; ACTIVE_COLS],
            vis_peak_hold: [0.0; ACTIVE_COLS],
            vis_spectro: [[0.0; ACTIVE_COLS]; HW_ROWS],
            vis_spectro_accum: 0.0,
            vis_shockwaves: Vec::new(),
            vis_last_beat_seq: 0,
            vis_aurora_phase: 0.0,

            snakes: [
                SnakeHead { row: 0, col: 0.0, right: true, down: true, hue_off: 0.0 },
                SnakeHead { row: HW_ROWS - 1, col: (ACTIVE_COLS - 1) as f32, right: false, down: false, hue_off: 0.5 },
            ],
            lake_drops: Vec::new(),
            lake_last_drop_at: -10.0,

            storm_drops: Vec::new(),
            storm_flash: 0.0,
            storm_bolt_col: 7,
            storm_next_bolt: 1.5,
            dvd_r: 2.0,
            dvd_c: 5.0,
            dvd_vr: 3.1,
            dvd_vc: 6.2,
            dvd_hue: 0.0,
            dvd_corner_flash: 0.0,

            vol_level: 0.5,
            vol_muted: false,
            vol_hud_until: None,
            idle_active: false,
            pomodoro: PomodoroState {
                active: false,
                total_secs: 1500,
                remaining_secs: 1500.0,
                is_break: false,
                finished_at: None,
            },
        };
        eng.rebuild_lut();
        eng.reset_all_states();
        eng
    }

    pub fn is_active(&self) -> bool {
        self.active
    }

    pub fn configure(&mut self, params: LiveEffectParams) {
        let changed = self.params.effect_id != params.effect_id || !self.active;
        self.params = params;
        self.rebuild_lut();
        self.active = true;
        self.last_step_at = Instant::now();

        let need_grabber = matches!(
            self.params.effect_id.as_str(),
            "ambilight" | "context_orchestrator"
        );
        if need_grabber {
            self.grabber
                .get_or_insert_with(AmbilightGrabber::spawn)
                .set_active(true);
        } else if let Some(ref g) = self.grabber {
            g.set_active(false);
        }

        let need_audio = self.params.effect_id == "audio_visualizer";
        if need_audio {
            self.audio_grabber
                .get_or_insert_with(AudioGrabber::spawn)
                .set_active(true);
        } else if let Some(ref a) = self.audio_grabber {
            a.set_active(false);
        }

        if changed {
            self.sim_time = 0.0;
            self.canvas.clear();
            self.reset_effect_state(&self.params.effect_id.clone());
        }
    }

    pub fn stop(&mut self) {
        self.active = false;
        if let Some(ref g) = self.grabber {
            g.set_active(false);
        }
        if let Some(ref a) = self.audio_grabber {
            a.set_active(false);
        }
    }

    pub fn notify_volume(&mut self, level: f32, muted: bool) {
        self.vol_level = level.clamp(0.0, 1.0);
        self.vol_muted = muted;
        self.vol_hud_until = Some(Instant::now() + std::time::Duration::from_millis(2100));
    }

    pub fn set_idle_active(&mut self, idle: bool) {
        self.idle_active = idle;
    }

    pub fn set_pomodoro(&mut self, active: bool, total_secs: u32, remaining_secs: f32, is_break: bool) {
        self.pomodoro.active = active;
        self.pomodoro.total_secs = total_secs.max(1);
        self.pomodoro.remaining_secs = remaining_secs.max(0.0);
        self.pomodoro.is_break = is_break;
        if active && remaining_secs > 0.0 {
            self.pomodoro.finished_at = None;
        }
    }

    pub fn enter_packet() -> [u8; 63] {
        let mut p = [0u8; 63];
        p[0] = 0x17;
        p[4] = 0x01;
        p[5] = 0x01;
        p
    }

    pub fn exit_packet() -> [u8; 63] {
        let mut p = [0u8; 63];
        p[0] = 0x17;
        p[4] = 0x01;
        p[5] = 0x00;
        p
    }

    fn rebuild_lut(&mut self) {
        let br = self.params.brightness.clamp(0.0, 1.0);
        let scale = 255.0 * br;
        for i in 0..256 {
            let v = ((i as f32 / 255.0).powf(2.2) * scale + 0.5).floor();
            self.lut[i] = v.clamp(0.0, 255.0) as u8;
        }
    }

    fn reset_all_states(&mut self) {
        for id in [
            "wave_tank", "black_hole", "warp_drive", "boids",
            "reaction_diffusion", "fire", "game_of_life", "matrix_rain",
            "fluid_typing", "cursor_kinetics",
            "the_observer", "gravity_well", "entropy_field", "neural_bloom",
            "snake_flow", "lake_ripple",
        ] {
            self.reset_effect_state(id);
        }
    }

    fn reset_effect_state(&mut self, id: &str) {
        match id {
            "wave_tank" => {
                self.wt_u = [[0.0; ACTIVE_COLS]; HW_ROWS];
                self.wt_prev = [[0.0; ACTIVE_COLS]; HW_ROWS];
                self.wt_next_drop = 0.0;
            }
            "black_hole" => {
                self.bh_particles.clear();
                for i in 0..10 {
                    let ang = i as f32 * (TAU / 10.0);
                    let dist = self.rng.range(2.5, 6.0);
                    let spd = (16.0 / dist).sqrt() * self.rng.range(0.9, 1.1);
                    self.bh_particles.push(BhParticle {
                        r: 2.5 + ang.sin() * dist,
                        c: 7.5 + ang.cos() * dist,
                        vr: -ang.cos() * spd,
                        vc: ang.sin() * spd,
                    });
                }
            }
            "warp_drive" => {
                self.stars.clear();
                for _ in 0..26 {
                    self.stars.push(Star3D {
                        x: self.rng.range(-4.0, 4.0),
                        y: self.rng.range(-2.5, 2.5),
                        z: self.rng.range(0.5, 7.0),
                    });
                }
            }
            "boids" => {
                self.boids.clear();
                for _ in 0..14 {
                    self.boids.push(Boid {
                        r: self.rng.range(0.5, HW_ROWS as f32 - 1.5),
                        c: self.rng.range(1.0, ACTIVE_COLS as f32 - 2.0),
                        vr: self.rng.range(-0.8, 0.8),
                        vc: self.rng.range(-1.2, 1.2),
                        phase: self.rng.range(0.0, TAU),
                        rate: self.rng.range(2.5, 4.5),
                    });
                }
            }
            "reaction_diffusion" => {
                self.rd_u = [[1.0; 32]; 12];
                self.rd_v = [[0.0; 32]; 12];
                for _ in 0..4 {
                    let cr = self.rng.usize_range(3, 8);
                    let cc = self.rng.usize_range(6, 25);
                    for dr in 0..5 {
                        for dc in 0..5 {
                            self.rd_u[cr + dr - 2][cc + dc - 2] = 0.5;
                            self.rd_v[cr + dr - 2][cc + dc - 2] = 0.25;
                        }
                    }
                }
            }
            "fire" => {
                self.heat = [[0.0; ACTIVE_COLS]; HW_ROWS];
            }
            "game_of_life" => {
                for r in 0..HW_ROWS {
                    for c in 0..ACTIVE_COLS {
                        let alive = if self.rng.f32() < 0.35 { 1 } else { 0 };
                        self.gol_grid[r][c] = alive;
                        self.gol_age[r][c] = alive;
                    }
                }
                self.gol_history.clear();
                self.gol_accum = 0.0;
            }
            "matrix_rain" => {
                self.drops.clear();
                for _ in 0..ACTIVE_COLS {
                    self.drops.push(RainDrop {
                        row: self.rng.range(-6.0, 0.0),
                        speed: self.rng.range(2.8, 6.2),
                        length: self.rng.usize_range(3, 6) as i32,
                    });
                }
                self.bursts.clear();
                self.prev_vk_down = [false; 80];
            }
            "fluid_typing" | "context_orchestrator" => {
                self.ft_u = [[0.0; ACTIVE_COLS]; HW_ROWS];
                self.ft_v = [[0.0; ACTIVE_COLS]; HW_ROWS];
                self.ft_flash = [[0.0; ACTIVE_COLS]; HW_ROWS];
                self.ft_strokes.clear();
                self.ft_temp = 0.0;
                self.prev_vk_down = [false; 80];
            }
            "cursor_kinetics" => {
                self.cur_last_pos = win32_platform::get_cursor_pos();
                self.cur_prev_l = false;
                self.cur_prev_r = false;
                self.cur_comets.clear();
                self.cur_ripples.clear();
            }
            "the_observer" => {
                self.obs_links.clear();
                self.obs_surprise_wave = None;
            }
            "gravity_well" => {
                self.grav_particles.clear();
                for i in 0..16 {
                    let ang = i as f32 * (TAU / 16.0);
                    self.grav_particles.push(GravityParticle {
                        r: 2.5 + ang.sin() * 2.0,
                        c: 7.5 + ang.cos() * 5.0,
                        vr: -ang.cos() * 1.4,
                        vc: ang.sin() * 2.2,
                        hue: i as f32 / 16.0,
                    });
                }
                self.grav_anomaly = 0.0;
            }
            "entropy_field" => {
                self.entropy_level = 0.08;
            }
            "neural_bloom" => {
                self.bloom_energy = [[0.0; ACTIVE_COLS]; HW_ROWS];
                self.bloom_age = [[0.0; ACTIVE_COLS]; HW_ROWS];
                self.bloom_energy[2][7] = 1.0;
                self.bloom_energy[3][8] = 0.9;
            }
            "audio_visualizer" => {
                self.vis_peaks = [0.0; ACTIVE_COLS];
                self.vis_peak_vel = [0.0; ACTIVE_COLS];
                self.vis_peak_hold = [0.0; ACTIVE_COLS];
                self.vis_spectro = [[0.0; ACTIVE_COLS]; HW_ROWS];
                self.vis_spectro_accum = 0.0;
                self.vis_shockwaves.clear();
                self.vis_last_beat_seq = self
                    .audio_grabber
                    .as_ref()
                    .map(|a| a.snapshot().beat_seq)
                    .unwrap_or(0);
                self.vis_aurora_phase = 0.0;
            }
            "snake_flow" => {
                self.snakes = [
                    SnakeHead { row: 0, col: 0.0, right: true, down: true, hue_off: 0.0 },
                    SnakeHead { row: HW_ROWS - 1, col: (ACTIVE_COLS - 1) as f32, right: false, down: false, hue_off: 0.5 },
                ];
            }
            "lake_ripple" => {
                self.lake_drops.clear();
                self.lake_last_drop_at = -10.0;
            }
            "thunderstorm" => {
                self.storm_drops.clear();
                for col in 0..ACTIVE_COLS {
                    if col % 2 == 0 {
                        self.storm_drops.push(StormDrop {
                            r: self.rng.range(-4.0, 5.0),
                            col,
                            spd: self.rng.range(4.5, 8.5),
                        });
                    }
                }
                self.storm_flash = 0.0;
                self.storm_next_bolt = 1.2;
            }
            "dvd_bounce" => {
                self.dvd_r = 1.5;
                self.dvd_c = 4.0;
                self.dvd_vr = 3.2;
                self.dvd_vc = 6.4;
                self.dvd_hue = 0.05;
                self.dvd_corner_flash = 0.0;
            }
            _ => {}
        }
    }

    fn step_effect(&mut self) {
        let now = Instant::now();
        let raw_dt = now.duration_since(self.last_step_at).as_secs_f32().clamp(0.001, 0.08);
        self.last_step_at = now;
        let speed = self.params.speed.clamp(0.1, 3.0);
        let dt = raw_dt * speed;
        self.sim_time += dt;
        let t = self.sim_time;
        let key_events = self.behavior.poll_keystrokes(raw_dt);

        match self.params.effect_id.as_str() {
            "aurora_warp" => self.step_aurora_warp(t),
            "plasma" => self.step_plasma(t),
            "metaballs" => self.step_metaballs(t),
            "wave_tank" => self.step_wave_tank(t),
            "pendulum_wave" => self.step_pendulum_wave(t),
            "soap_bubble" => self.step_soap_bubble(t),
            "caustics" => self.step_caustics(t),
            "black_hole" => self.step_black_hole(t),
            "cymatics" => self.step_cymatics(t),
            "warp_drive" => self.step_warp_drive(),
            "boids" => self.step_boids(t),
            "reaction_diffusion" => self.step_reaction_diffusion(),
            "fire" => self.step_fire(t),
            "game_of_life" => self.step_game_of_life(dt),
            "matrix_rain" => self.step_matrix_rain(dt),
            "circadian" => self.step_circadian(t),
            "scroll_text" => self.step_scroll_text(t),
            "ambilight" => self.step_ambilight(),
            "system_pulse" => self.step_system_pulse(t),
            "context_orchestrator" => self.step_context_orchestrator(t),
            "fluid_typing" => self.step_fluid_typing(t),
            "cursor_kinetics" => self.step_cursor_kinetics(raw_dt, t),
            "the_observer" => self.step_the_observer(dt, t, &key_events),
            "gravity_well" => self.step_gravity_well(dt, t, &key_events),
            "entropy_field" => self.step_entropy_field(dt, t, &key_events),
            "neural_bloom" => self.step_neural_bloom(dt, t, &key_events),
            "audio_visualizer" => self.step_audio_visualizer(raw_dt, t),
            "snake_flow" => self.step_snake_flow(dt, t),
            "lake_ripple" => self.step_lake_ripple(dt, t, &key_events),
            "mirror_shimmer" => self.step_mirror_shimmer(t),
            "heartbeat_pulse" => self.step_heartbeat_pulse(t),
            "thunderstorm" => self.step_thunderstorm(dt, t),
            "dvd_bounce" => self.step_dvd_bounce(dt, t),
            "keypress_heatmap" => self.step_keypress_heatmap(t),
            "custom_painter" => self.step_custom_painter(),
            _ => self.step_aurora_warp(t),
        }
    }

    // -----------------------------------------------------------------------
    // 1..17: Demoscene & Generative Shader Efektleri
    // -----------------------------------------------------------------------
    fn step_aurora_warp(&mut self, elapsed: f32) {
        let t = elapsed * 0.8;
        for r in 0..HW_ROWS {
            let v = r as f32 / (HW_ROWS - 1) as f32;
            for c in 0..ACTIVE_COLS {
                let u = c as f32 / (ACTIVE_COLS - 1) as f32;
                let qx = (u * 3.2 + t * 0.7).sin() + (v * 2.8 + t * 0.5).cos();
                let qy = (u * 2.9 - t * 0.6).cos() + (v * 3.1 + t * 0.8).sin();
                let rx = (u * 4.0 + 3.5 * qx + t * 0.9).sin();
                let ry = (v * 3.5 + 3.5 * qy - t * 0.7).cos();
                let f = ((u * 2.5 + 2.5 * rx).sin() * (v * 2.2 + 2.5 * ry).cos() + 1.0) * 0.5;
                self.canvas.set_pixel(r, c, sample_iq("AURORA", f));
            }
        }
        self.canvas.sync_side_from_matrix();
    }

    fn step_plasma(&mut self, elapsed: f32) {
        let ts = elapsed * 1.4;
        for r in 0..HW_ROWS {
            let v = r as f32 / (HW_ROWS - 1) as f32;
            for c in 0..ACTIVE_COLS {
                let u = c as f32 / (ACTIVE_COLS - 1) as f32;
                let val = (u * 5.0 + ts).sin()
                    + (v * 3.5 + ts * 0.7).sin()
                    + (u * 4.0 + v * 3.0 + ts * 1.1).sin()
                    + ((u - 0.5).hypot(v - 0.5) * 8.0 - ts * 1.5).sin();
                let hue = val * 0.125 + 0.5 + elapsed * 0.08;
                self.canvas.set_pixel(r, c, hsv_to_rgb(hue, 0.95, 1.0));
            }
        }
        self.canvas.set_bar_gradient(
            hsv_to_rgb(elapsed * 0.15, 1.0, 1.0),
            hsv_to_rgb(elapsed * 0.15 + 0.35, 1.0, 1.0),
        );
    }

    fn step_metaballs(&mut self, elapsed: f32) {
        let blobs = [
            ((elapsed * 1.3 + 1.1).sin() * 0.5 + 0.5) * 5.0,
            ((elapsed * 0.9).cos() * 0.5 + 0.5) * 15.0,
            5.76f32,
        ];
        let blobs1 = [
            ((elapsed * 0.8 + 0.4).sin() * 0.5 + 0.5) * 5.0,
            ((elapsed * 1.4 + 2.2).cos() * 0.5 + 0.5) * 15.0,
            4.41f32,
        ];
        let blobs2 = [
            ((elapsed * 1.7 + 3.0).sin() * 0.5 + 0.5) * 5.0,
            ((elapsed * 0.7 + 4.1).cos() * 0.5 + 0.5) * 15.0,
            6.76f32,
        ];
        let coords = [blobs, blobs1, blobs2];
        let pal = self.params.palette.clone();
        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let mut e = 0.0f32;
                for b in &coords {
                    let dr = r as f32 - b[0];
                    let dc = (c as f32 - b[1]) * 0.65;
                    e += b[2] / (dr * dr + dc * dc + 0.35);
                }
                let tv = ((e - 0.55) * 0.65).clamp(0.0, 1.0);
                self.canvas.set_pixel(r, c, sample_palette(&pal, tv));
            }
        }
        self.canvas.set_bar_gradient(sample_palette(&pal, 0.35), sample_palette(&pal, 0.70));
    }

    fn step_wave_tank(&mut self, elapsed: f32) {
        if elapsed >= self.wt_next_drop {
            let dr = self.rng.usize_range(1, HW_ROWS - 1);
            let dc = self.rng.usize_range(2, ACTIVE_COLS - 2);
            self.wt_u[dr][dc] += self.rng.range(2.5, 4.5);
            self.wt_next_drop = elapsed + self.rng.range(0.35, 0.75);
        }
        let mut nxt = [[0.0f32; ACTIVE_COLS]; HW_ROWS];
        self.canvas.fade(0.2);
        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let up = if r > 0 { self.wt_u[r - 1][c] } else { self.wt_u[r][c] };
                let dn = if r + 1 < HW_ROWS { self.wt_u[r + 1][c] } else { self.wt_u[r][c] };
                let lt = if c > 0 { self.wt_u[r][c - 1] } else { self.wt_u[r][c] };
                let rt = if c + 1 < ACTIVE_COLS { self.wt_u[r][c + 1] } else { self.wt_u[r][c] };
                let lap = up + dn + lt + rt - 4.0 * self.wt_u[r][c];
                let val = (2.0 * self.wt_u[r][c] - self.wt_prev[r][c] + 0.35 * lap) * 0.982;
                nxt[r][c] = val;

                let norm = (val * 0.4).clamp(-1.0, 1.0);
                let rgb = if norm >= 0.0 {
                    lerp_color([0, 60, 180], [220, 255, 255], norm)
                } else {
                    lerp_color([0, 60, 180], [0, 5, 40], -norm)
                };
                self.canvas.set_pixel(r, c, rgb);
                if c == 0 && val.abs() > 0.4 {
                    self.canvas.splash_boundary(0.0, val.abs() * 0.35, rgb);
                }
            }
        }
        self.wt_prev = self.wt_u;
        self.wt_u = nxt;
    }

    fn step_pendulum_wave(&mut self, elapsed: f32) {
        self.canvas.fade(0.82);
        for c in 0..ACTIVE_COLS {
            let freq = 0.35 + c as f32 * 0.024;
            let phase = elapsed * freq * TAU;
            let r1 = 2.5 + 2.2 * phase.sin();
            let r2 = 2.5 - 2.2 * phase.sin();
            let col1 = sample_iq("ELECTRIC_PURPLE", (c as f32 / 15.0 + elapsed * 0.1).rem_euclid(1.0));
            let col2 = sample_iq("NEON_CYBER", (c as f32 / 15.0 - elapsed * 0.1).rem_euclid(1.0));
            self.canvas.set_pixel_sub(r1, c as f32, col1);
            self.canvas.set_pixel_sub(r2, c as f32, col2);
        }
        self.canvas.set_bar_gradient(
            sample_iq("ELECTRIC_PURPLE", elapsed * 0.2),
            sample_iq("NEON_CYBER", elapsed * 0.2),
        );
    }

    fn step_soap_bubble(&mut self, elapsed: f32) {
        let t = elapsed * 0.6;
        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let d = (c as f32 * 0.38 + t * 0.7).sin() * (r as f32 * 0.65 - t * 0.5).cos()
                    + ((r + c) as f32 * 0.26 + t * 0.9).sin()
                    + 1.6;
                let ir = ((0.5 + 0.5 * (4.0 * PI * d / 0.65).cos()) * 255.0) as u8;
                let ig = ((0.5 + 0.5 * (4.0 * PI * d / 0.53).cos()) * 255.0) as u8;
                let ib = ((0.5 + 0.5 * (4.0 * PI * d / 0.44).cos()) * 255.0) as u8;
                self.canvas.set_pixel(r, c, [ir, ig, ib]);
            }
        }
        self.canvas.sync_side_from_matrix();
    }

    fn step_caustics(&mut self, elapsed: f32) {
        const PTS: [(f32, f32, f32, f32); 6] = [
            (0.8, 1.1, 0.5, 1.2), (1.3, 0.7, 2.1, 0.8), (0.9, 1.4, 4.0, 2.5),
            (1.1, 1.0, 1.7, 3.4), (0.6, 1.2, 3.3, 0.4), (1.4, 0.9, 5.2, 1.9),
        ];
        let mut active = [(0.0f32, 0.0f32); 6];
        for (i, &(ax, ay, px, py)) in PTS.iter().enumerate() {
            active[i] = (
                ((elapsed * ay + py).sin() * 0.5 + 0.5) * 5.0,
                ((elapsed * ax + px).cos() * 0.5 + 0.5) * 15.0,
            );
        }
        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let (mut d1, mut d2) = (999.0f32, 999.0f32);
                for &(pr, pc) in &active {
                    let d = (r as f32 - pr).hypot(c as f32 - pc);
                    if d < d1 { d2 = d1; d1 = d; } else if d < d2 { d2 = d; }
                }
                let caustic = ((0.22 / ((d2 - d1) + 0.09)) * 0.65).clamp(0.0, 1.0);
                self.canvas.set_pixel(r, c, [
                    (caustic * 180.0) as u8,
                    (30.0 + caustic * 220.0) as u8,
                    (70.0 + caustic * 185.0) as u8,
                ]);
            }
        }
        self.canvas.sync_side_from_matrix();
    }

    fn step_black_hole(&mut self, elapsed: f32) {
        self.canvas.fade(0.85);
        let (cr, cc) = (2.5f32, 7.5f32);
        let pulse = (elapsed * 4.0).sin() * 0.3 + 0.7;
        self.canvas.draw_circle(cr, cc, 0.8, [(180.0 * pulse) as u8, 0, (255.0 * pulse) as u8], 0.8);

        let dt = 0.05f32;
        for p in &mut self.bh_particles {
            let dr = cr - p.r;
            let dc = cc - p.c;
            let dist_sq = dr * dr + dc * dc + 0.4;
            let dist = dist_sq.sqrt();
            let acc = 16.0 / dist_sq;
            p.vr += (dr / dist) * acc * dt;
            p.vc += (dc / dist) * acc * dt;
            p.r += p.vr * dt;
            p.c += p.vc * dt;

            if dist < 0.7 || dist > 11.0 {
                let ang = self.rng.range(0.0, TAU);
                let nd = self.rng.range(4.5, 6.5);
                let sp = (16.0 / nd).sqrt();
                p.r = cr + ang.sin() * nd;
                p.c = cc + ang.cos() * nd;
                p.vr = -ang.cos() * sp;
                p.vc = ang.sin() * sp;
            }
            let spd_mag = p.vr.hypot(p.vc);
            let t_spd = ((spd_mag - 1.5) / 5.5).clamp(0.0, 1.0);
            let rgb = lerp_color([255, 30, 20], [220, 255, 255], t_spd);
            self.canvas.set_pixel_sub(p.r, p.c, rgb);
        }
        self.canvas.fill_side([(110.0 * pulse) as u8, 0, (200.0 * pulse) as u8]);
    }

    fn step_cymatics(&mut self, elapsed: f32) {
        const MODES: [(f32, f32); 5] = [(2.0, 3.0), (3.0, 4.0), (5.0, 2.0), (4.0, 5.0), (2.0, 5.0)];
        let idx = ((elapsed * 0.25) as usize) % MODES.len();
        let next = (idx + 1) % MODES.len();
        let blend = (elapsed * 0.25).fract();
        let n = MODES[idx].0 * (1.0 - blend) + MODES[next].0 * blend;
        let m = MODES[idx].1 * (1.0 - blend) + MODES[next].1 * blend;

        for r in 0..HW_ROWS {
            let v = r as f32 / (HW_ROWS - 1) as f32;
            for c in 0..ACTIVE_COLS {
                let u = c as f32 / (ACTIVE_COLS - 1) as f32;
                let w = (n * PI * u).cos() * (m * PI * v).cos() - (m * PI * u).cos() * (n * PI * v).cos();
                let intensity = (-(w * w) / 0.07).exp();
                let col = sample_iq("ELECTRIC_PURPLE", intensity);
                self.canvas.set_pixel(r, c, lerp_color([5, 0, 20], col, intensity));
            }
        }
        self.canvas.sync_side_from_matrix();
    }

    fn step_warp_drive(&mut self) {
        self.canvas.fade(0.80);
        let (cr, cc) = (2.5f32, 7.5f32);
        for s in &mut self.stars {
            s.z -= 0.06 * 2.2;
            if s.z <= 0.25 {
                s.x = self.rng.range(-4.0, 4.0);
                s.y = self.rng.range(-2.5, 2.5);
                s.z = self.rng.range(5.5, 7.0);
            }
            let inv_z = 1.0 / s.z;
            let col_f = cc + s.x * inv_z * 3.8;
            let row_f = cr + s.y * inv_z * 2.6;
            if row_f >= 0.0 && row_f < HW_ROWS as f32 && col_f >= 0.0 && col_f < ACTIVE_COLS as f32 {
                let br = (inv_z * 0.45).clamp(0.1, 1.0);
                self.canvas.set_pixel_sub(row_f, col_f, sample_iq("SUNSET", br));
            } else if s.z < 1.0 {
                self.canvas.splash_boundary(col_f, 0.6, [255, 220, 180]);
            }
        }
    }

    fn step_boids(&mut self, elapsed: f32) {
        self.canvas.fade(0.84);
        let dt = 0.08f32;
        let len = self.boids.len();
        let snapshot: Vec<(f32, f32)> = self.boids.iter().map(|b| (b.r, b.c)).collect();
        for i in 0..len {
            let (mut sep_r, mut sep_c, mut coh_r, mut coh_c, mut cnt) = (0.0f32, 0.0f32, 0.0f32, 0.0f32, 0u32);
            let (br, bc) = snapshot[i];
            for (j, &(or, oc)) in snapshot.iter().enumerate() {
                if i == j { continue; }
                let dr = br - or;
                let dc = bc - oc;
                let d = dr.hypot(dc);
                if d < 1.8 {
                    sep_r += dr / (d + 0.1);
                    sep_c += dc / (d + 0.1);
                }
                if d < 4.5 {
                    coh_r += or;
                    coh_c += oc;
                    cnt += 1;
                }
            }
            if cnt > 0 {
                coh_r = (coh_r / cnt as f32 - br) * 0.1;
                coh_c = (coh_c / cnt as f32 - bc) * 0.1;
            }
            let b = &mut self.boids[i];
            b.vr += (sep_r * 0.4 + coh_r) * dt;
            b.vc += (sep_c * 0.4 + coh_c) * dt;
            let spd = b.vr.hypot(b.vc);
            if spd > 2.2 {
                b.vr = (b.vr / spd) * 2.2;
                b.vc = (b.vc / spd) * 2.2;
            }
            b.r += b.vr * dt;
            b.c += b.vc * dt;
            if b.r < 0.2 { b.vr = b.vr.abs() * 0.9; b.r = 0.2; }
            if b.r > HW_ROWS as f32 - 1.2 { b.vr = -b.vr.abs() * 0.9; b.r = HW_ROWS as f32 - 1.2; }
            if b.c < 0.2 {
                b.vc = b.vc.abs() * 0.9;
                b.c = 0.2;
                self.canvas.splash_boundary(0.0, 0.45, [0, 255, 120]);
            }
            if b.c > ACTIVE_COLS as f32 - 1.2 { b.vc = -b.vc.abs() * 0.9; b.c = ACTIVE_COLS as f32 - 1.2; }

            let glow = (elapsed * b.rate + b.phase).sin() * 0.5 + 0.5;
            self.canvas.set_pixel_sub(b.r, b.c, [
                (20.0 + glow * 80.0) as u8,
                (120.0 + glow * 135.0) as u8,
                (40.0 + glow * 180.0) as u8,
            ]);
        }
    }

    fn step_reaction_diffusion(&mut self) {
        const SH: usize = 12;
        const SW: usize = 32;
        const DU: f32 = 0.16;
        const DV: f32 = 0.08;
        const F: f32 = 0.035;
        const K: f32 = 0.062;

        for _ in 0..2 {
            let mut nu = [[0.0f32; SW]; SH];
            let mut nv = [[0.0f32; SW]; SH];
            for r in 0..SH {
                let up = (r + SH - 1) % SH;
                let dn = (r + 1) % SH;
                for c in 0..SW {
                    let lt = (c + SW - 1) % SW;
                    let rt = (c + 1) % SW;
                    let u = self.rd_u[r][c];
                    let v = self.rd_v[r][c];
                    let lap_u = self.rd_u[up][c] + self.rd_u[dn][c] + self.rd_u[r][lt] + self.rd_u[r][rt] - 4.0 * u;
                    let lap_v = self.rd_v[up][c] + self.rd_v[dn][c] + self.rd_v[r][lt] + self.rd_v[r][rt] - 4.0 * v;
                    let uvv = u * v * v;
                    nu[r][c] = u + (DU * lap_u - uvv + F * (1.0 - u));
                    nv[r][c] = v + (DV * lap_v + uvv - (F + K) * v);
                }
            }
            self.rd_u = nu;
            self.rd_v = nv;
        }

        let mut total_v = 0.0f32;
        for r in 0..HW_ROWS {
            let sr = r * 2;
            for c in 0..ACTIVE_COLS {
                let sc = c * 2;
                let avg_v = (self.rd_v[sr][sc] + self.rd_v[sr + 1][sc] + self.rd_v[sr][sc + 1] + self.rd_v[sr + 1][sc + 1]) * 0.25;
                total_v += avg_v;
                self.canvas.set_pixel(r, c, sample_iq("NEON_CYBER", (avg_v * 2.8).clamp(0.0, 1.0)));
            }
        }
        if total_v < 0.05 {
            self.reset_effect_state("reaction_diffusion");
        }
        self.canvas.sync_side_from_matrix();
    }

    fn step_fire(&mut self, elapsed: f32) {
        for x in 0..ACTIVE_COLS {
            self.heat[HW_ROWS - 1][x] = if self.rng.f32() > 0.12 { self.rng.range(0.65, 1.0) } else { 0.1 };
        }
        for y in 0..HW_ROWS - 1 {
            for x in 0..ACTIVE_COLS {
                let lt = self.heat[y + 1][(x + ACTIVE_COLS - 1) % ACTIVE_COLS];
                let mid = self.heat[y + 1][x];
                let rt = self.heat[y + 1][(x + 1) % ACTIVE_COLS];
                self.heat[y][x] = ((lt + mid * 1.4 + rt) / 3.45 - self.rng.range(0.04, 0.10)).max(0.0);
            }
        }
        let variant = self.params.fire_variant.clone();
        for y in 0..HW_ROWS {
            for x in 0..ACTIVE_COLS {
                self.canvas.set_pixel(y, x, sample_fire_palette(&variant, self.heat[y][x]));
            }
        }
        let fl = (160.0 + (elapsed * 14.0).sin() * 50.0).clamp(0.0, 255.0);
        let side_rgb = match variant.as_str() {
            "blue"    => [(fl * 0.10) as u8, (fl * 0.58) as u8, fl as u8],
            "arcane"  => [(fl * 0.72) as u8, (fl * 0.14) as u8, fl as u8],
            "emerald" => [(fl * 0.12) as u8, fl as u8, (fl * 0.36) as u8],
            "solar"   => [fl as u8, (fl * 0.42) as u8, (fl * 0.10) as u8],
            _         => [fl as u8, (fl * 0.20) as u8, 0],
        };
        self.canvas.fill_side(side_rgb);
    }

    fn step_game_of_life(&mut self, dt: f32) {
        self.gol_accum += dt;
        if self.gol_accum < 0.125 {
            return;
        }
        self.gol_accum = 0.0;

        self.canvas.fade(0.45);
        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                if self.gol_grid[r][c] != 0 {
                    let hue = 0.52 - self.gol_age[r][c].min(12) as f32 * 0.04;
                    self.canvas.set_pixel(r, c, hsv_to_rgb(hue, 0.9, 1.0));
                }
            }
        }

        let mut nxt = [[0u8; ACTIVE_COLS]; HW_ROWS];
        let mut sig = [0u16; HW_ROWS];
        let mut alive = 0usize;
        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let mut n = 0u8;
                for dr in [HW_ROWS - 1, 0, 1] {
                    for dc in [ACTIVE_COLS - 1, 0, 1] {
                        if dr == 0 && dc == 0 { continue; }
                        n += self.gol_grid[(r + dr) % HW_ROWS][(c + dc) % ACTIVE_COLS];
                    }
                }
                if self.gol_grid[r][c] != 0 {
                    if n == 2 || n == 3 {
                        nxt[r][c] = 1;
                        self.gol_age[r][c] = self.gol_age[r][c].saturating_add(1);
                        sig[r] |= 1 << c;
                        alive += 1;
                    } else {
                        self.gol_age[r][c] = 0;
                    }
                } else if n == 3 {
                    nxt[r][c] = 1;
                    self.gol_age[r][c] = 1;
                    sig[r] |= 1 << c;
                    alive += 1;
                }
            }
        }

        if alive < 4 || self.gol_history.contains(&sig) {
            self.reset_effect_state("game_of_life");
        } else {
            self.gol_history.push_back(sig);
            if self.gol_history.len() > 6 {
                self.gol_history.pop_front();
            }
            self.gol_grid = nxt;
        }
        let side = hsv_to_rgb(0.55 - (alive as f32 / (HW_ROWS * ACTIVE_COLS) as f32) * 0.4, 0.8, 0.5);
        self.canvas.fill_side(side);
    }

    fn step_matrix_rain(&mut self, dt: f32) {
        // Real-time Windows keystroke echo bursts (kb_engine.py matrix_rain_keystroke_effect!)
        for (idx, &(vk, kr, kc)) in VK_KEY_MAP.iter().enumerate() {
            let down = win32_platform::is_vk_down(vk);
            if down && !self.prev_vk_down[idx] {
                self.bursts.push(RainBurst {
                    r: kr as f32,
                    col: kc,
                    vel: self.rng.range(8.0, 14.0),
                    life: 1.0,
                });
            }
            self.prev_vk_down[idx] = down;
        }

        self.canvas.fade(0.72);
        for col in 0..ACTIVE_COLS {
            let d = &mut self.drops[col];
            d.row += d.speed * dt;
            let head_r = d.row.floor() as i32;
            if head_r - d.length >= HW_ROWS as i32 {
                d.row = self.rng.range(-4.0, -1.0);
                d.speed = self.rng.range(2.5, 6.0);
            } else {
                for i in 0..d.length {
                    let r = head_r - i;
                    if r >= 0 && (r as usize) < HW_ROWS {
                        if i == 0 {
                            self.canvas.set_pixel(r as usize, col, [180, 255, 180]);
                        } else {
                            let fv = (d.length - i) as f32 / d.length as f32;
                            self.canvas.set_pixel(r as usize, col, [0, (220.0 * fv) as u8, (60.0 * fv) as u8]);
                        }
                    }
                }
            }
        }

        let mut alive = Vec::with_capacity(self.bursts.len());
        for mut b in self.bursts.drain(..) {
            b.r += b.vel * dt;
            b.life *= 0.90;
            let ri = b.r as i32;
            if ri >= 0 && (ri as usize) < HW_ROWS && b.col < ACTIVE_COLS {
                let v = 255.0 * b.life;
                self.canvas.add_pixel(ri, b.col as i32, v, v, v);
            }
            if b.r < (HW_ROWS + 1) as f32 && b.life > 0.05 {
                alive.push(b);
            } else {
                self.canvas.splash_boundary(b.col as f32, 0.9, [0, 255, 70]);
            }
        }
        self.bursts = alive;
        self.canvas.sync_side_from_matrix();
    }

    fn step_circadian(&mut self, elapsed: f32) {
        let (c1, c2) = if !self.params.circadian_mode.is_empty() && self.params.circadian_mode != "auto" {
            (
                parse_hex_rgb(&self.params.circadian_color1),
                parse_hex_rgb(&self.params.circadian_color2),
            )
        } else {
            let hour = win32_platform::get_local_hour_f32();
            if (6.0..11.0).contains(&hour) {
                ([255, 120, 50], [255, 190, 80])
            } else if (11.0..17.0).contains(&hour) {
                ([0, 180, 255], [140, 230, 255])
            } else if (17.0..21.0).contains(&hour) {
                ([170, 40, 220], [255, 90, 20])
            } else {
                // kb_engine.py birebir gece kırmızısı: Gamma 2.2 altında G=0 saf kızıl kor + tam sönüş
                ([180, 45, 0], [60, 15, 0])
            }
        };

        // kb_engine.py biophilic_circadian_effect birebir matematik (0.0 tam karanlık -> 1.0 nefes zirvesi)
        let breath = (elapsed * (TAU / 8.0) - PI * 0.5).sin() * 0.5 + 0.5;
        for r in 0..HW_ROWS {
            let wr = 1.0 - (r as f32 / 5.0) * 0.3;
            for c in 0..ACTIVE_COLS {
                let wc = ((c as f32 / 15.0) * PI).sin();
                let intensity = breath * (0.35 + 0.65 * wc * wr);
                let rgb = lerp_color(c1, c2, wc);
                self.canvas.set_pixel(r, c, [
                    (rgb[0] as f32 * intensity) as u8,
                    (rgb[1] as f32 * intensity) as u8,
                    (rgb[2] as f32 * intensity) as u8,
                ]);
            }
        }
        self.canvas.sync_side_from_matrix();
    }

    fn step_scroll_text(&mut self, elapsed: f32) {
        let msg = if self.params.text.trim().is_empty() {
            "KB916L PRO"
        } else {
            self.params.text.trim()
        };
        let fg = parse_hex_rgb(&self.params.text_color);
        let rainbow = self.params.text_rainbow;

        // Yüksek kontrast: Satır 0..4 tamamen temiz siyah zemin, Satır 5 çok hafif vurgu
        self.canvas.clear();

        // 5-satır yüksekliğinde değişken genişlikli bitmap şeridi oluştur (sütun başına 5-bit maske + karakter indeksi)
        let upper = tr_upper(msg);
        let mut cols: Vec<(u8, u16)> = Vec::with_capacity(upper.chars().count() * 6 + 4);
        for (ch_idx, ch) in upper.chars().enumerate() {
            let (width, rows) = glyph_5h(ch);
            for cx in 0..width {
                let mut col_mask = 0u8;
                let bit_shift = width - 1 - cx;
                for r in 0..5 {
                    if ((rows[r] >> bit_shift) & 1) != 0 {
                        col_mask |= 1 << r;
                    }
                }
                cols.push((col_mask, ch_idx as u16));
            }
            // Harfler arası 1 sütun temiz boşluk
            cols.push((0, ch_idx as u16));
        }

        let text_w = cols.len().max(1) as f32;
        let view_w = 16.0f32;
        let total_span = view_w + text_w + 3.0;
        let scroll = (elapsed * 5.2).rem_euclid(total_span);
        // Metin sağdan (x=16) girer, sola doğru akıcı sub-pixel kayar
        let text_origin_x = view_w - scroll;

        for r in 0..5 {
            let row_bit = 1u8 << r;
            for c in 0..ACTIVE_COLS {
                let phys_x = KEY_PHYS_X[r][c];
                if phys_x < 0.0 {
                    continue;
                }
                let sample_x = phys_x - text_origin_x;
                if sample_x < -1.0 || sample_x >= text_w + 1.0 {
                    continue;
                }

                let x0 = sample_x.floor() as i32;
                let frac = sample_x - x0 as f32;

                let (v0, idx0) = if x0 >= 0 && (x0 as usize) < cols.len() {
                    let (m, ci) = cols[x0 as usize];
                    (if (m & row_bit) != 0 { 1.0f32 } else { 0.0 }, ci)
                } else {
                    (0.0, 0)
                };
                let x1 = x0 + 1;
                let (v1, idx1) = if x1 >= 0 && (x1 as usize) < cols.len() {
                    let (m, ci) = cols[x1 as usize];
                    (if (m & row_bit) != 0 { 1.0f32 } else { 0.0 }, ci)
                } else {
                    (0.0, idx0)
                };

                let raw_a = v0 * (1.0 - frac) + v1 * frac;
                if raw_a > 0.06 {
                    // Gamma 2.2 altında kayarken sabit parlaklık hissi veren keskinleştirilmiş anti-aliasing
                    let a = raw_a.powf(0.78).clamp(0.0, 1.0);
                    let ch_i = if v1 > v0 { idx1 } else { idx0 };
                    let base = if rainbow {
                        hsv_to_rgb(elapsed * 0.18 + ch_i as f32 * 0.13, 0.95, 1.0)
                    } else {
                        fg
                    };
                    self.canvas.set_pixel(r, c, [
                        (base[0] as f32 * a) as u8,
                        (base[1] as f32 * a) as u8,
                        (base[2] as f32 * a) as u8,
                    ]);
                }
            }
        }

        // Satır 5 (alt modifier/space sırası) & Sol Işık Barı: yazıyı boğmayan %12 yumuşak vurgu
        let accent = if rainbow {
            hsv_to_rgb(elapsed * 0.18, 0.95, 1.0)
        } else {
            fg
        };
        let pulse = 0.10 + 0.05 * (elapsed * 2.0).sin();
        let dim = [
            (accent[0] as f32 * pulse) as u8,
            (accent[1] as f32 * pulse) as u8,
            (accent[2] as f32 * pulse) as u8,
        ];
        for c in 0..ACTIVE_COLS {
            self.canvas.set_pixel(5, c, dim);
        }
        self.canvas.fill_side([
            (accent[0] as f32 * 0.25) as u8,
            (accent[1] as f32 * 0.25) as u8,
            (accent[2] as f32 * 0.25) as u8,
        ]);
    }

    // -----------------------------------------------------------------------
    // 18..22: Masaüstü Özel Efektleri (Ambilight, Sistem Nabzı, Orkestratör, Akışkan Yazı, İmleç Kinetiği)
    // -----------------------------------------------------------------------
    fn step_ambilight(&mut self) {
        let Some(ref grabber) = self.grabber else {
            return;
        };
        let snap = grabber.snapshot();
        if !snap.valid {
            return;
        }
        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let raw = snap.bottom[r][c];
                let (tr, tg, tb) = process_anti_mud(raw[0] as f32, raw[1] as f32, raw[2] as f32, 1.35);
                let cur = &mut self.ambi_z0[r][c];
                cur[0] = smooth_asymmetric(tr, cur[0], 0.65, 0.14, 3.0);
                cur[1] = smooth_asymmetric(tg, cur[1], 0.65, 0.14, 3.0);
                cur[2] = smooth_asymmetric(tb, cur[2], 0.65, 0.14, 3.0);
                self.canvas.set_pixel(r, c, [cur[0] as u8, cur[1] as u8, cur[2] as u8]);
            }
        }
        for i in 0..BAR_LEDS {
            let raw = snap.left_bar[i];
            let (tr, tg, tb) = process_anti_mud(raw[0] as f32, raw[1] as f32, raw[2] as f32, 1.35);
            let cur = &mut self.ambi_z1[i];
            cur[0] = smooth_asymmetric(tr, cur[0], 0.65, 0.14, 3.0);
            cur[1] = smooth_asymmetric(tg, cur[1], 0.65, 0.14, 3.0);
            cur[2] = smooth_asymmetric(tb, cur[2], 0.65, 0.14, 3.0);
            self.canvas.set_side_pixel(i, [cur[0] as u8, cur[1] as u8, cur[2] as u8]);
        }
    }

    fn refresh_telemetry_if_due(&mut self) {
        let elapsed_ms = self.last_sys_refresh.elapsed().as_secs_f32();
        if elapsed_ms < 0.45 {
            return;
        }
        self.last_sys_refresh = Instant::now();
        self.sys.refresh_cpu_usage();
        let networks = self
            .networks
            .get_or_insert_with(Networks::new_with_refreshed_list);
        networks.refresh(false);
        let cpu_raw = self.sys.global_cpu_usage().clamp(0.0, 100.0);
        self.smooth_cpu += 0.25 * (cpu_raw - self.smooth_cpu);

        let mut rx_total = 0u64;
        let mut tx_total = 0u64;
        for (_name, data) in &*networks {
            rx_total += data.received();
            tx_total += data.transmitted();
        }
        self.down_speed = rx_total as f32 / elapsed_ms.max(0.1);
        self.up_speed = tx_total as f32 / elapsed_ms.max(0.1);
    }

    fn step_system_pulse(&mut self, elapsed: f32) {
        self.refresh_telemetry_if_due();

        let breath = (elapsed * 1.5).sin() * 0.5 + 0.5;
        let ocean_base = [(4.0 + 8.0 * breath) as u8, (8.0 + 14.0 * breath) as u8, (20.0 + 25.0 * breath) as u8];
        let magma_h = (self.smooth_cpu / 100.0) * 5.8;

        for r in 0..HW_ROWS {
            let y_inv = (5 - r) as f32;
            for c in 0..ACTIVE_COLS {
                if y_inv < magma_h {
                    let turb = (c as f32 * 0.7 + elapsed * 3.5).sin() * 0.15 + (r as f32 * 1.1 + elapsed * 2.8).cos() * 0.15;
                    let tv = (y_inv / 6.0 + turb + 0.2).clamp(0.0, 1.0);
                    self.canvas.set_pixel(r, c, sample_iq("HEAT", tv));
                } else if y_inv < magma_h + 0.9 {
                    let edge = (magma_h + 0.9 - y_inv) / 0.9;
                    self.canvas.set_pixel(r, c, lerp_color(ocean_base, [255, 180, 50], edge));
                } else {
                    self.canvas.set_pixel(r, c, ocean_base);
                }
            }
        }

        // Row 0 (F-tuşları) ağ indirme / yükleme veri paketleri
        if self.down_speed > 30_000.0 {
            let pos = (elapsed * (8.0 + (self.down_speed / 200_000.0).min(20.0))) % ACTIVE_COLS as f32;
            let ic = pos as i32;
            let frac = pos.fract();
            self.canvas.add_pixel(0, ic, 0.0, 220.0 * (1.0 - frac), 255.0 * (1.0 - frac));
            self.canvas.add_pixel(0, ic + 1, 0.0, 220.0 * frac, 255.0 * frac);
        }
        if self.up_speed > 30_000.0 {
            let pos = (ACTIVE_COLS - 1) as f32 - ((elapsed * (8.0 + (self.up_speed / 200_000.0).min(20.0))) % ACTIVE_COLS as f32);
            let ic = pos as i32;
            let frac = pos.fract();
            self.canvas.add_pixel(0, ic, 0.0, 255.0 * (1.0 - frac), 130.0 * (1.0 - frac));
            self.canvas.add_pixel(0, ic + 1, 0.0, 255.0 * frac, 130.0 * frac);
        }

        let cpu_ratio = (self.smooth_cpu / 100.0).clamp(0.0, 1.0);
        self.canvas.set_bar_meter(cpu_ratio, sample_iq("HEAT", cpu_ratio), [2, 6, 14]);
    }

    fn step_fluid_typing(&mut self, elapsed: f32) {
        let now = Instant::now();
        for (idx, &(vk, kr, kc)) in VK_KEY_MAP.iter().enumerate() {
            let down = win32_platform::is_vk_down(vk);
            if down && !self.prev_vk_down[idx] {
                self.ft_u[kr][kc] += 3.2;
                self.ft_flash[kr][kc] = 1.0;
                self.ft_strokes.push_back(now);
            }
            self.prev_vk_down[idx] = down;
        }

        while let Some(&front) = self.ft_strokes.front() {
            if now.duration_since(front).as_secs_f32() > 5.0 {
                self.ft_strokes.pop_front();
            } else {
                break;
            }
        }
        let wpm = self.ft_strokes.len() as f32 * 2.4;
        let target_temp = (wpm / 70.0).min(1.0);
        self.ft_temp += 0.08 * (target_temp - self.ft_temp);

        let mut nxt_u = [[0.0f32; ACTIVE_COLS]; HW_ROWS];
        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let u_up = if r > 0 { self.ft_u[r - 1][c] } else { self.ft_u[r][c] * 0.75 };
                let u_dn = if r + 1 < HW_ROWS { self.ft_u[r + 1][c] } else { self.ft_u[r][c] * 0.75 };
                let u_lf = if c > 0 { self.ft_u[r][c - 1] } else { self.ft_u[r][c] * 0.75 };
                let u_rt = if c + 1 < ACTIVE_COLS { self.ft_u[r][c + 1] } else { self.ft_u[r][c] * 0.75 };
                let lap = u_up + u_dn + u_lf + u_rt - 4.0 * self.ft_u[r][c];
                self.ft_v[r][c] = (self.ft_v[r][c] + lap * 0.22) * 0.945;
                nxt_u[r][c] = self.ft_u[r][c] + self.ft_v[r][c];
            }
        }
        self.ft_u = nxt_u;

        let mut left_splash = 0.0f32;
        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let val = ((self.ft_u[r][c] + 1.2) / 2.4).clamp(0.0, 1.0);
                let cool = sample_iq("DEEP_OCEAN", val * 0.8 + elapsed * 0.1);
                let hot = sample_iq("HEAT", val * 0.8 + elapsed * 0.2);
                let mut rgb = lerp_color(cool, hot, self.ft_temp);
                let f = self.ft_flash[r][c];
                if f > 0.02 {
                    let fcol = lerp_color([255, 255, 255], [255, 210, 100], self.ft_temp);
                    rgb = lerp_color(rgb, fcol, f);
                    self.ft_flash[r][c] *= 0.82;
                } else {
                    self.ft_flash[r][c] = 0.0;
                }
                self.canvas.set_pixel(r, c, rgb);
            }
            left_splash += self.ft_u[r][0].abs();
        }

        let bar_col = lerp_color([0, 200, 255], [255, 60, 20], self.ft_temp);
        self.canvas.set_bar_meter(self.ft_temp, bar_col, [2, 8, 16]);
        if left_splash > 0.05 {
            self.canvas.splash_boundary(0.0, (left_splash * 0.4).min(1.0), bar_col);
        }
    }

    fn step_cursor_kinetics(&mut self, raw_dt: f32, elapsed: f32) {
        let (sw, sh) = win32_platform::get_screen_size();
        let (px, py) = win32_platform::get_cursor_pos();
        let norm_x = (px as f32 / sw.max(1) as f32).clamp(0.0, 1.0);
        let norm_y = (py as f32 / sh.max(1) as f32).clamp(0.0, 1.0);
        let cursor_col = norm_x * (ACTIVE_COLS - 1) as f32;

        let vx = (px - self.cur_last_pos.0) as f32 / raw_dt.max(0.001);
        let vy = (py - self.cur_last_pos.1) as f32 / raw_dt.max(0.001);
        let speed = vx.hypot(vy);
        self.cur_last_pos = (px, py);

        if speed > 1800.0 && self.cur_comets.len() < 6 {
            let col = (cursor_col.round() as usize).min(ACTIVE_COLS - 1);
            let color = sample_iq("ELECTRIC_PURPLE", (speed / 5000.0).min(1.0));
            let vel = (speed / 180.0).max(12.0);
            self.cur_comets.push(Comet { col, r_pos: 0.0, vel, color });
        }

        let cur_l = win32_platform::is_vk_down(0x01);
        let cur_r = win32_platform::is_vk_down(0x02);
        let l_click = cur_l && !self.cur_prev_l;
        let r_click = cur_r && !self.cur_prev_r;
        self.cur_prev_l = cur_l;
        self.cur_prev_r = cur_r;
        if (l_click || r_click) && self.cur_ripples.len() < 5 {
            self.cur_ripples.push(Ripple {
                cr: norm_y * (HW_ROWS - 1) as f32,
                cc: cursor_col,
                rad: 0.0,
                max_rad: 10.0,
                color: if l_click { [0, 245, 255] } else { [255, 60, 160] },
            });
        }

        self.canvas.fade(0.80);

        let base_c = cursor_col as i32;
        let frac = cursor_col.fract();
        let pulse = (elapsed * 3.0).sin() * 0.15 + 0.35;
        let beacon = sample_iq("NEON_CYBER", elapsed * 0.2);
        for r in 0..HW_ROWS {
            let wy = ((r as f32 / 5.0) * PI).sin();
            let bv = pulse * wy;
            self.canvas.add_pixel(r as i32, base_c, beacon[0] as f32 * bv * (1.0 - frac), beacon[1] as f32 * bv * (1.0 - frac), beacon[2] as f32 * bv * (1.0 - frac));
            self.canvas.add_pixel(r as i32, base_c + 1, beacon[0] as f32 * bv * frac, beacon[1] as f32 * bv * frac, beacon[2] as f32 * bv * frac);
        }

        let mut alive_c = Vec::new();
        for mut cm in self.cur_comets.drain(..) {
            cm.r_pos += cm.vel * raw_dt;
            if cm.r_pos < (HW_ROWS + 1) as f32 {
                let ri = cm.r_pos as usize;
                if ri < HW_ROWS {
                    self.canvas.set_pixel(ri, cm.col, cm.color);
                    self.canvas.add_pixel(ri as i32, cm.col as i32, 200.0, 200.0, 200.0);
                }
                alive_c.push(cm);
            } else {
                self.canvas.splash_boundary(cm.col as f32, 1.0, cm.color);
            }
        }
        self.cur_comets = alive_c;

        let mut alive_r = Vec::new();
        for mut rp in self.cur_ripples.drain(..) {
            rp.rad += 14.0 * raw_dt;
            if rp.rad < rp.max_rad {
                let alpha = 1.0 - rp.rad / rp.max_rad;
                for r in 0..HW_ROWS {
                    for c in 0..ACTIVE_COLS {
                        let d = (r as f32 - rp.cr).hypot(c as f32 - rp.cc);
                        let rd = (d - rp.rad).abs();
                        if rd < 0.9 {
                            let inten = alpha * (1.0 - rd / 0.9);
                            self.canvas.add_pixel(r as i32, c as i32, rp.color[0] as f32 * inten, rp.color[1] as f32 * inten, rp.color[2] as f32 * inten);
                        }
                    }
                }
                alive_r.push(rp);
            }
        }
        self.cur_ripples = alive_r;
        self.canvas.sync_side_from_matrix();
    }

    fn step_context_orchestrator(&mut self, elapsed: f32) {
        const MEDIA_KW: &[&str] = &["vlc", "mpv", "youtube", "netflix", "spotify", "twitch", "steam", "cyberpunk", "valorant", "game", "cinema", "media player"];
        const CODE_KW: &[&str] = &["code", "cursor", "visual studio", "rider", "pycharm", "idea", "zed", "sublime", "notepad", "terminal", "powershell", "cmd", "word"];
        const OK_KW: &[&str] = &["succeeded", "build finished", "build successful", "completed", "done", "test pass"];

        let now = Instant::now();
        if now.duration_since(self.orch_last_check).as_secs_f32() >= 0.5 {
            self.orch_last_check = now;
            let (title, proc_name) = win32_platform::get_foreground_window_info();
            let hit_ok = OK_KW.iter().any(|k| title.contains(k));
            let prev_ok = OK_KW.iter().any(|k| self.orch_last_title.contains(k));
            if hit_ok && !prev_ok {
                self.orch_celebrate_until = Some(now + std::time::Duration::from_millis(1400));
            }
            self.orch_last_title = title.clone();
            let combined = format!("{title} {proc_name}");
            self.orch_mode = if MEDIA_KW.iter().any(|k| combined.contains(k)) {
                OrchMode::Ambilight
            } else if CODE_KW.iter().any(|k| combined.contains(k)) {
                OrchMode::Fluid
            } else {
                OrchMode::Atmosphere
            };
        }

        if let Some(until) = self.orch_celebrate_until {
            if now < until {
                let rem = until.duration_since(now).as_secs_f32();
                let prog = (1.0 - rem / 1.4).clamp(0.0, 1.0);
                let wf = prog * (ACTIVE_COLS + 4) as f32;
                for r in 0..HW_ROWS {
                    for c in 0..ACTIVE_COLS {
                        let dist = (c as f32 - wf).abs();
                        if dist < 2.0 {
                            let w = 1.0 - dist / 2.0;
                            self.canvas.set_pixel(r, c, [(20.0 * w) as u8, (255.0 * w) as u8, (100.0 * w) as u8]);
                        } else {
                            self.canvas.set_pixel(r, c, [2, 20, 10]);
                        }
                    }
                }
                self.canvas.fill_side([10, (255.0 * (1.0 - prog)) as u8, (120.0 * (1.0 - prog)) as u8]);
                return;
            } else {
                self.orch_celebrate_until = None;
            }
        }

        match self.orch_mode {
            OrchMode::Ambilight => self.step_ambilight(),
            OrchMode::Fluid => self.step_fluid_typing(elapsed),
            OrchMode::Atmosphere => self.step_system_pulse(elapsed),
        }
    }

    // -----------------------------------------------------------------------
    // 23..26: Digital Life Engine (Gözlemci, Kütleçekimi, Entropi, Dijital Organizma)
    // -----------------------------------------------------------------------
    fn step_the_observer(&mut self, dt: f32, elapsed: f32, events: &[(i32, usize, usize, usize, bool, f32)]) {
        let idle_secs = self.behavior.last_stroke_at.elapsed().as_secs_f32();
        let crystal = ((idle_secs - 4.0) / 8.0).clamp(0.0, 1.0);

        for &(vk, _idx, kr, kc, hit, surprise) in events {
            if vk == 0x08 {
                // Backspace: son bağlantıyı geriye doğru çöz
                self.obs_links.pop();
            } else {
                if let Some((pr, pc)) = self.obs_prev_coord {
                    if hit || self.obs_links.len() < 12 {
                        self.obs_links.push(ObserverLink {
                            r0: pr as f32,
                            c0: pc as f32,
                            r1: kr as f32,
                            c1: kc as f32,
                            life: if hit { 1.0 } else { 0.55 },
                        });
                        if self.obs_links.len() > 14 {
                            self.obs_links.remove(0);
                        }
                    }
                }
                if surprise > 0.35 {
                    self.obs_surprise_wave = Some((kr as f32, kc as f32, 0.2));
                }
                self.obs_prev_coord = Some((kr, kc));
            }
        }

        // Arka plan: sakin gözlemci dokusu (boşta kristalleşip donar)
        let fade_k = if crystal > 0.2 { 0.94 } else { 0.84 };
        self.canvas.fade(fade_k);

        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let h = self.behavior.heatmap[r][c];
                if h > 0.04 {
                    let base = lerp_color([4, 12, 26], [35, 110, 170], (h * (0.4 + 0.6 * crystal)).min(1.0));
                    self.canvas.add_pixel(r as i32, c as i32, base[0] as f32 * 0.28, base[1] as f32 * 0.28, base[2] as f32 * 0.28);
                }
            }
        }

        // 1) Beklenti: Tahmin edilen tuşta silik nefes alan ön-ışık
        if let Some(pred_idx) = self.behavior.predicted_key_idx {
            if let Some(&(_, pr, pc)) = VK_KEY_MAP.get(pred_idx) {
                let pulse = (elapsed * 4.5).sin() * 0.35 + 0.65;
                let conf = (0.35 + self.behavior.prediction_confidence * 0.65) * pulse;
                self.canvas.add_pixel(pr as i32, pc as i32, 40.0 * conf, 220.0 * conf, 255.0 * conf);
            }
        }

        // 2) Doğrulanan geometrik ışık bağlantıları (bresenham-benzeri sub-pixel çizgi)
        let mut alive_links = Vec::with_capacity(self.obs_links.len());
        let decay = if crystal > 0.3 { 0.06 } else { 0.38 };
        for mut lk in self.obs_links.drain(..) {
            lk.life -= dt * decay;
            if lk.life > 0.04 {
                let steps = 8;
                for s in 0..=steps {
                    let k = s as f32 / steps as f32;
                    let rf = lk.r0 + (lk.r1 - lk.r0) * k;
                    let cf = lk.c0 + (lk.c1 - lk.c0) * k;
                    let col = lerp_color([0, 220, 255], [170, 240, 255], crystal);
                    self.canvas.set_pixel_sub(rf, cf, [
                        (col[0] as f32 * lk.life) as u8,
                        (col[1] as f32 * lk.life) as u8,
                        (col[2] as f32 * lk.life) as u8,
                    ]);
                }
                alive_links.push(lk);
            }
        }
        self.obs_links = alive_links;

        // 3) Şaşırma: Mor uzay-zaman kırılması
        if let Some((sr, sc, mut rad)) = self.obs_surprise_wave {
            rad += dt * 16.0;
            if rad < 11.0 {
                let a = 1.0 - rad / 11.0;
                self.canvas.draw_circle(sr, sc, rad, [(190.0 * a) as u8, (30.0 * a) as u8, (255.0 * a) as u8], 1.15);
                self.obs_surprise_wave = Some((sr, sc, rad));
            } else {
                self.obs_surprise_wave = None;
            }
        }

        // Yan 5 LED bar: Tahmin güven ölçeri (yukarıdan aşağıya enerji dolar)
        let conf = self.behavior.prediction_confidence.clamp(0.0, 1.0);
        let bar_col = lerp_color([160, 50, 255], [0, 235, 255], conf);
        let lvl = conf * BAR_LEDS as f32;
        for i in 0..BAR_LEDS {
            let fi = i as f32;
            let rgb = if lvl >= fi + 1.0 {
                bar_col
            } else if lvl > fi {
                lerp_color([8, 8, 22], bar_col, lvl - fi)
            } else {
                [8, 8, 22]
            };
            self.canvas.set_side_pixel(i, rgb);
        }
    }

    fn step_gravity_well(&mut self, dt: f32, elapsed: f32, events: &[(i32, usize, usize, usize, bool, f32)]) {
        for &(vk, _idx, _kr, _kc, _hit, _s) in events {
            if vk == 0x20 {
                // Space: Tüm sistemde ters yerçekimi anomalisi patlat!
                self.grav_anomaly = 1.0;
                for p in &mut self.grav_particles {
                    let dr = p.r - 2.5;
                    let dc = p.c - 7.5;
                    let d = dr.hypot(dc).max(0.4);
                    p.vr += (dr / d) * 6.5;
                    p.vc += (dc / d) * 8.5;
                }
            }
        }
        self.grav_anomaly = (self.grav_anomaly - dt * 1.4).max(0.0);

        self.canvas.fade(0.82);

        // En ağır 6 çekim merkezini topla (kalıcı heatmap + geçici tuş kütlesi)
        let mut wells: Vec<(f32, f32, f32)> = Vec::new();
        let mut total_mass = 0.0f32;
        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let m = self.behavior.heatmap[r][c] * 1.6 + self.behavior.temp_mass[r][c] * 2.4;
                if m > 0.12 {
                    total_mass += m;
                    wells.push((r as f32, c as f32, m));
                    let glow = (m * 0.35).min(1.0);
                    let rgb = lerp_color([40, 15, 95], [255, 165, 35], glow);
                    self.canvas.add_pixel(r as i32, c as i32, rgb[0] as f32 * 0.5, rgb[1] as f32 * 0.5, rgb[2] as f32 * 0.5);
                }
            }
        }
        if wells.is_empty() {
            wells.push((2.5, 7.5, 1.2));
        }

        // 2D Newtonian parçacık simülasyonu
        let sim_dt = dt.min(0.05);
        for p in &mut self.grav_particles {
            let mut ar = 0.0f32;
            let mut ac = 0.0f32;
            for &(wr, wc, wm) in &wells {
                let dr = wr - p.r;
                let dc = wc - p.c;
                let d2 = dr * dr + dc * dc + 0.65;
                let d = d2.sqrt();
                let f = (wm * 5.5) / d2;
                ar += (dr / d) * f;
                ac += (dc / d) * f;
            }
            p.vr = (p.vr + ar * sim_dt) * 0.985;
            p.vc = (p.vc + ac * sim_dt) * 0.985;
            let spd = p.vr.hypot(p.vc);
            if spd > 8.5 {
                p.vr = (p.vr / spd) * 8.5;
                p.vc = (p.vc / spd) * 8.5;
            }
            p.r += p.vr * sim_dt;
            p.c += p.vc * sim_dt;

            if p.r < 0.0 { p.r = 0.0; p.vr = p.vr.abs() * 0.7; }
            if p.r > 5.0 { p.r = 5.0; p.vr = -p.vr.abs() * 0.7; }
            if p.c < 0.0 { p.c = 0.0; p.vc = p.vc.abs() * 0.7; }
            if p.c > 15.0 { p.c = 15.0; p.vc = -p.vc.abs() * 0.7; }

            let rgb = hsv_to_rgb((p.hue + elapsed * 0.04 + spd * 0.03).rem_euclid(1.0), 0.92, 1.0);
            self.canvas.set_pixel_sub(p.r, p.c, rgb);
        }

        if self.grav_anomaly > 0.05 {
            let r_wave = (1.0 - self.grav_anomaly) * 10.0;
            self.canvas.draw_circle(2.5, 7.5, r_wave, [255, 220, 120], 1.2);
        }

        let bar_lvl = (total_mass / 10.0).clamp(0.08, 1.0);
        let bar_col = lerp_color([90, 50, 220], [255, 165, 35], bar_lvl);
        self.canvas.set_bar_meter(bar_lvl, bar_col, [6, 4, 16]);
    }

    fn step_entropy_field(&mut self, dt: f32, elapsed: f32, events: &[(i32, usize, usize, usize, bool, f32)]) {
        // Zamanla entropi doğal olarak artar (Termodinamiğin 2. Yasası)
        self.entropy_level = (self.entropy_level + dt * 0.035).min(1.0);

        if !events.is_empty() {
            // Ritmik yazma düzeni geri kurar, düzensiz basışlar entropiyi artırır
            let delta = (0.55 - self.behavior.rhythm_coherence) * 0.22;
            self.entropy_level = (self.entropy_level + delta).clamp(0.0, 1.0);
        }

        let ent = self.entropy_level;
        self.canvas.fade(0.75);

        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                // Kusursuz geometrik düzen: sakin cyan-amber grid dalgası
                let order_wave = ((c as f32 * 0.45 - elapsed * 2.0).sin() * 0.5 + 0.5)
                    * ((r as f32 * 0.75 + elapsed * 1.2).cos() * 0.5 + 0.5);
                let order_rgb = lerp_color([0, 180, 255], [245, 166, 35], order_wave);

                // Entropi arttıkça koordinat sapması ve parçalanma
                let jitter_r = ((r as f32 * 13.7 + c as f32 * 7.3 + elapsed * 6.0).sin()) * ent * 1.4;
                let jitter_c = ((c as f32 * 11.3 - r as f32 * 5.9 + elapsed * 5.2).cos()) * ent * 2.2;
                let chaos_hue = ((r as f32 * 0.17 + c as f32 * 0.11 + elapsed * 0.6).sin() * 0.5 + 0.5).rem_euclid(1.0);
                let chaos_rgb = hsv_to_rgb(chaos_hue, 0.95, 0.85);
                let final_rgb = lerp_color(order_rgb, chaos_rgb, ent * ent);

                if ent < 0.15 {
                    self.canvas.set_pixel(r, c, final_rgb);
                } else {
                    let tr = (r as f32 + jitter_r).clamp(0.0, 5.0);
                    let tc = (c as f32 + jitter_c).clamp(0.0, 15.0);
                    self.canvas.set_pixel_sub(tr, tc, final_rgb);
                }
            }
        }

        // Yan bar: Düzen (1 - entropi) göstergesi
        let order = 1.0 - ent;
        let bar_col = lerp_color([239, 68, 68], [0, 225, 255], order);
        self.canvas.set_bar_meter(order, bar_col, [14, 4, 8]);
    }

    fn step_neural_bloom(&mut self, dt: f32, elapsed: f32, events: &[(i32, usize, usize, usize, bool, f32)]) {
        // Tuş vuruşları organizmaya besin/enerji enjekte eder
        for &(_vk, _idx, kr, kc, _hit, _s) in events {
            self.bloom_energy[kr][kc] = (self.bloom_energy[kr][kc] + 1.0).min(1.5);
            self.bloom_age[kr][kc] = 0.0;
        }

        // Organik difüzyon, dallanma ve metabolizma
        let mut next_e = self.bloom_energy;
        let mut total_e = 0.0f32;
        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let e = self.bloom_energy[r][c];
                if e > 0.28 {
                    let share = e * dt * 1.45;
                    let mut neighbors = 0;
                    for (dr, dc) in [(-1i32, 0i32), (1, 0), (0, -1), (0, 1)] {
                        let nr = r as i32 + dr;
                        let nc = c as i32 + dc;
                        if nr >= 0 && (nr as usize) < HW_ROWS && nc >= 0 && (nc as usize) < ACTIVE_COLS {
                            if self.bloom_energy[nr as usize][nc as usize] < e * 0.85 {
                                next_e[nr as usize][nc as usize] += share * 0.34;
                                neighbors += 1;
                            }
                        }
                    }
                    if neighbors > 0 {
                        next_e[r][c] -= share * 0.55;
                    }
                }
                next_e[r][c] = (next_e[r][c] * (1.0 - dt * 0.32)).clamp(0.0, 1.5);
                if next_e[r][c] > 0.05 {
                    self.bloom_age[r][c] = (self.bloom_age[r][c] + dt).min(10.0);
                } else {
                    self.bloom_age[r][c] = 0.0;
                }
                total_e += next_e[r][c];
            }
        }
        self.bloom_energy = next_e;

        // Organizma çok zayıflarsa kendiliğinden spor üretip canlanır
        if total_e < 1.2 {
            let sr = self.rng.usize_range(1, HW_ROWS - 1);
            let sc = self.rng.usize_range(2, ACTIVE_COLS - 2);
            self.bloom_energy[sr][sc] = 1.2;
        }

        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let e = self.bloom_energy[r][c].min(1.0);
                let age = (self.bloom_age[r][c] / 5.0).clamp(0.0, 1.0);
                let pulse = (elapsed * 2.2 + r as f32 * 0.5 + c as f32 * 0.3).sin() * 0.12 + 0.88;
                let fresh = lerp_color([4, 18, 22], [16, 255, 165], e);
                let mature = lerp_color([12, 10, 32], [140, 80, 255], e);
                let rgb = lerp_color(fresh, mature, age * 0.65);
                self.canvas.set_pixel(r, c, [
                    (rgb[0] as f32 * pulse) as u8,
                    (rgb[1] as f32 * pulse) as u8,
                    (rgb[2] as f32 * pulse) as u8,
                ]);
            }
        }

        // Yan 5 LED bar: Metabolik durum göstergesi
        let meta = (total_e / 22.0).clamp(0.05, 1.0);
        let bar_col = lerp_color([16, 230, 160], [168, 85, 247], meta);
        self.canvas.set_bar_meter(meta, bar_col, [4, 12, 14]);
    }

    // -----------------------------------------------------------------------
    // 27: Studio-Grade WASAPI Audio Visualizer (6 Variants x 5 Color Palettes)
    // -----------------------------------------------------------------------
    fn step_audio_visualizer(&mut self, raw_dt: f32, elapsed: f32) {
        let af = self
            .audio_grabber
            .as_ref()
            .map(|a| a.snapshot())
            .unwrap_or_default();
        let sens = self.params.speed.clamp(0.25, 2.5);
        let pal = self.params.palette.clone();
        let variant = self.params.audio_variant.clone();

        // Hassasiyet ölçekli 16 bant
        let mut bands = [0.0f32; ACTIVE_COLS];
        for i in 0..ACTIVE_COLS {
            bands[i] = (af.bands[i] * (0.55 + sens * 0.55)).clamp(0.0, 1.0);
        }
        let bass = (af.bass * (0.6 + sens * 0.5)).clamp(0.0, 1.0);
        let mid = (af.mid * (0.6 + sens * 0.5)).clamp(0.0, 1.0);
        let high = (af.high * (0.6 + sens * 0.5)).clamp(0.0, 1.0);
        let beat = (af.beat * (0.7 + sens * 0.4)).clamp(0.0, 1.0);

        // Gravity Peak-Hold güncellemesi (tüm sütunlar için)
        for c in 0..ACTIVE_COLS {
            let h = bands[c] * HW_ROWS as f32;
            if h >= self.vis_peaks[c] {
                self.vis_peaks[c] = h;
                self.vis_peak_vel[c] = 0.0;
                self.vis_peak_hold[c] = 0.16; // 160 ms tepe bekleme
            } else if self.vis_peak_hold[c] > 0.0 {
                self.vis_peak_hold[c] -= raw_dt;
            } else {
                self.vis_peak_vel[c] += 11.5 * raw_dt;
                self.vis_peaks[c] = (self.vis_peaks[c] - self.vis_peak_vel[c] * raw_dt).max(0.0);
            }
        }

        // Sessiz ortamda ölü siyah yerine çok zarif nefes alan ambient taban
        let idle_glow = if !af.has_signal {
            0.09 + 0.05 * (elapsed * 1.6).sin()
        } else {
            0.04
        };

        match variant.as_str() {
            "mirror_wave" => {
                // 2) Ayna Spektrum (Center-Out): Bas merkezde (7-8), tiz kenarlarda, ortadan yukarı & aşağı açılır
                let bg_c = sample_palette(&pal, 0.08);
                for r in 0..HW_ROWS {
                    for c in 0..ACTIVE_COLS {
                        self.canvas.set_pixel(r, c, [
                            (bg_c[0] as f32 * idle_glow) as u8,
                            (bg_c[1] as f32 * idle_glow) as u8,
                            (bg_c[2] as f32 * idle_glow) as u8,
                        ]);
                    }
                }

                for half in 0..8 {
                    let energy = (bands[half * 2] * 0.6 + bands[half * 2 + 1] * 0.4).clamp(0.0, 1.0);
                    let reach = energy * 3.0; // merkezden 0..3 satır yukarı ve aşağı
                    let col_l = 7 - half;
                    let col_r = 8 + half;
                    let freq_t = half as f32 / 7.0;

                    for dy in 0..3 {
                        let fill = (reach - dy as f32).clamp(0.0, 1.0);
                        if fill > 0.01 {
                            let color_t = (0.18 + freq_t * 0.52 + (dy as f32 / 2.5) * 0.30).clamp(0.0, 1.0);
                            let base_rgb = sample_palette(&pal, color_t);
                            let boost = if dy == 0 { 1.0 + beat * 0.45 } else { 1.0 };
                            let rgb = [
                                (base_rgb[0] as f32 * fill * boost).min(255.0) as u8,
                                (base_rgb[1] as f32 * fill * boost).min(255.0) as u8,
                                (base_rgb[2] as f32 * fill * boost).min(255.0) as u8,
                            ];
                            let r_up = 2 - dy;
                            let r_dn = 3 + dy;
                            self.canvas.set_pixel(r_up, col_l, rgb);
                            self.canvas.set_pixel(r_dn, col_l, rgb);
                            self.canvas.set_pixel(r_up, col_r, rgb);
                            self.canvas.set_pixel(r_dn, col_r, rgb);
                        }
                    }
                }

                // Beat vuruşunda orta eksende parlak ışık parlaması
                if beat > 0.25 {
                    let b_rgb = lerp_color(sample_palette(&pal, 0.85), [255, 255, 255], beat * 0.65);
                    for c in 0..ACTIVE_COLS {
                        let w = (1.0 - ((c as f32 - 7.5).abs() / 8.5)).max(0.15) * beat * 0.55;
                        self.canvas.add_pixel(2, c as i32, b_rgb[0] as f32 * w, b_rgb[1] as f32 * w, b_rgb[2] as f32 * w);
                        self.canvas.add_pixel(3, c as i32, b_rgb[0] as f32 * w, b_rgb[1] as f32 * w, b_rgb[2] as f32 * w);
                    }
                }

                // Sol bar: ortadan (LED 2) dışa doğru simetrik bas nabzı
                let bar_c = sample_palette(&pal, 0.25 + bass * 0.70);
                let reach_b = bass * 2.5;
                for i in 0..BAR_LEDS {
                    let dist = (i as f32 - 2.0).abs();
                    let k = (reach_b - dist + 0.6).clamp(0.06, 1.0);
                    self.canvas.set_side_pixel(i, [
                        (bar_c[0] as f32 * k) as u8,
                        (bar_c[1] as f32 * k) as u8,
                        (bar_c[2] as f32 * k) as u8,
                    ]);
                }
            }

            "bass_shockwave" => {
                // 3) Bas Şok Dalgası: Sıfır-atlama monotonic beat_seq ile her ardışık kick'te ayrı enerji halkası
                self.canvas.fade(0.70);

                if af.beat_seq != self.vis_last_beat_seq {
                    self.vis_last_beat_seq = af.beat_seq;
                    if self.vis_shockwaves.len() >= 10 {
                        self.vis_shockwaves.remove(0);
                    }
                    let cc = match af.beat_seq % 3 {
                        0 => 7.5,
                        1 => self.rng.range(4.2, 6.6),
                        _ => self.rng.range(8.4, 10.8),
                    };
                    let strength = (af.beat_strength * (0.75 + sens * 0.35)).clamp(0.45, 1.0);
                    let hue_t = (0.18 + bass * 0.65 + (af.beat_seq as f32 * 0.17).fract() * 0.25).clamp(0.0, 1.0);
                    self.vis_shockwaves.push(AudioShockwave {
                        cr: 2.5,
                        cc,
                        rad: 0.25,
                        max_rad: 11.5,
                        intensity: strength,
                        hue_t,
                    });
                    // Anlık vuruş parlaklığı (0 frame gecikme hissi için merkez çekirdek parlaması)
                    let flash = lerp_color(sample_palette(&pal, hue_t), [255, 255, 255], 0.65);
                    self.canvas.draw_circle(2.5, cc, 0.75, flash, 1.1);
                }

                // Hafif ortam zemini
                let amb = sample_palette(&pal, (elapsed * 0.08 + mid * 0.4).fract());
                for r in 0..HW_ROWS {
                    for c in 0..ACTIVE_COLS {
                        let k = idle_glow * 0.70 + bands[c] * 0.13;
                        self.canvas.add_pixel(
                            r as i32,
                            c as i32,
                            amb[0] as f32 * k,
                            amb[1] as f32 * k,
                            amb[2] as f32 * k,
                        );
                    }
                }

                // Genişleyen bas halkaları
                let mut alive = Vec::with_capacity(self.vis_shockwaves.len());
                for mut sw in self.vis_shockwaves.drain(..) {
                    sw.rad += raw_dt * (15.0 + sens * 7.5);
                    if sw.rad < sw.max_rad {
                        let fade = (1.0 - sw.rad / sw.max_rad).powf(1.1) * sw.intensity;
                        let col = lerp_color(sample_palette(&pal, sw.hue_t), [255, 255, 255], fade * 0.40);
                        self.canvas.draw_circle(
                            sw.cr,
                            sw.cc,
                            sw.rad,
                            [
                                (col[0] as f32 * fade) as u8,
                                (col[1] as f32 * fade) as u8,
                                (col[2] as f32 * fade) as u8,
                            ],
                            1.25,
                        );
                        alive.push(sw);
                    }
                }
                self.vis_shockwaves = alive;

                // Tiz & Vokal parıltıları (üst satırlarda ışıltı)
                if high > 0.22 {
                    let spark_c = lerp_color(sample_palette(&pal, 0.90), [255, 255, 255], 0.55);
                    for c in 0..ACTIVE_COLS {
                        let e = bands[c];
                        if e > 0.42 {
                            let r = (c * 3 + (elapsed * 12.0) as usize) % 3;
                            let w = (e - 0.35) * 1.1;
                            self.canvas.add_pixel(
                                r as i32,
                                c as i32,
                                spark_c[0] as f32 * w,
                                spark_c[1] as f32 * w,
                                spark_c[2] as f32 * w,
                            );
                        }
                    }
                }

                let bar_lvl = (bass * 0.65 + beat * 0.55).clamp(0.05, 1.0);
                let bar_col = lerp_color(sample_palette(&pal, 0.35), [255, 255, 255], beat * 0.45);
                self.canvas.set_bar_meter(bar_lvl, bar_col, [4, 4, 12]);
            }

            "spectrogram" => {
                // 4) Mel Şelale (Spectrogram): Alt satırda anlık spektrum, zamanla yukarı akar
                self.vis_spectro_accum += raw_dt * (9.0 + sens * 7.0);
                if self.vis_spectro_accum >= 1.0 {
                    self.vis_spectro_accum = self.vis_spectro_accum.fract();
                    for r in 0..HW_ROWS - 1 {
                        self.vis_spectro[r] = self.vis_spectro[r + 1];
                    }
                    self.vis_spectro[HW_ROWS - 1] = bands;
                } else {
                    // En alt satırı her karede canlı tut
                    for c in 0..ACTIVE_COLS {
                        self.vis_spectro[HW_ROWS - 1][c] =
                            self.vis_spectro[HW_ROWS - 1][c].max(bands[c]);
                    }
                }

                for r in 0..HW_ROWS {
                    let age_dim = 0.45 + 0.55 * (r as f32 / (HW_ROWS - 1) as f32);
                    for c in 0..ACTIVE_COLS {
                        let v = self.vis_spectro[r][c];
                        let rgb = sample_palette(&pal, v.clamp(0.0, 1.0));
                        let k = (idle_glow + v * age_dim * 1.15).clamp(0.0, 1.0);
                        self.canvas.set_pixel(r, c, [
                            (rgb[0] as f32 * k) as u8,
                            (rgb[1] as f32 * k) as u8,
                            (rgb[2] as f32 * k) as u8,
                        ]);
                    }
                }

                let bar_col = sample_palette(&pal, (0.2 + mid * 0.75).clamp(0.0, 1.0));
                self.canvas.set_bar_meter((mid * 0.7 + bass * 0.4).clamp(0.05, 1.0), bar_col, [4, 6, 14]);
            }

            "stereo_horizon" => {
                // 5) Stereo Ufuk: Sol yarı (0..7) = Sol Kanal, Sağ yarı (8..15) = Sağ Kanal
                self.canvas.fade(0.35);
                for b in 0..8 {
                    let vl = (af.bands_l[b] * (0.6 + sens * 0.55)).clamp(0.0, 1.0);
                    let vr = (af.bands_r[b] * (0.6 + sens * 0.55)).clamp(0.0, 1.0);
                    // Sol kanal: 0=tiz -> 7=bas (merkeze doğru bas birleşir)
                    let col_l = 7 - b;
                    let col_r = 8 + b;
                    let hl = vl * HW_ROWS as f32;
                    let hr = vr * HW_ROWS as f32;

                    for r in 0..HW_ROWS {
                        let y_from_bot = (HW_ROWS - 1 - r) as f32;
                        let fl = (hl - y_from_bot).clamp(0.0, 1.0);
                        let fr = (hr - y_from_bot).clamp(0.0, 1.0);
                        let t_l = (0.15 + (y_from_bot / 5.0) * 0.55 + (b as f32 / 14.0)).clamp(0.0, 1.0);
                        let t_r = (0.85 - (y_from_bot / 5.0) * 0.45 - (b as f32 / 14.0)).clamp(0.0, 1.0);
                        let cl = sample_palette(&pal, t_l);
                        let cr = sample_palette(&pal, t_r);
                        let kl = (idle_glow + fl * 0.96).min(1.0);
                        let kr = (idle_glow + fr * 0.96).min(1.0);
                        self.canvas.set_pixel(r, col_l, [
                            (cl[0] as f32 * kl) as u8,
                            (cl[1] as f32 * kl) as u8,
                            (cl[2] as f32 * kl) as u8,
                        ]);
                        self.canvas.set_pixel(r, col_r, [
                            (cr[0] as f32 * kr) as u8,
                            (cr[1] as f32 * kr) as u8,
                            (cr[2] as f32 * kr) as u8,
                        ]);
                    }
                }

                // Sol bar: L/R stereo RMS seviyesi
                let rms = ((af.rms_l + af.rms_r) * 0.5 * (0.7 + sens * 0.5)).clamp(0.05, 1.0);
                let bar_col = lerp_color(sample_palette(&pal, 0.25), sample_palette(&pal, 0.85), rms);
                self.canvas.set_bar_meter(rms, bar_col, [4, 6, 14]);
            }

            "cyber_aurora" => {
                // 6) Sesli Kutup Işığı: Müzikle hızlanan, basla parlayan akışkan shader
                self.vis_aurora_phase += raw_dt * (0.45 + bass * 2.4 + beat * 1.8) * (0.6 + sens * 0.5);
                let ph = self.vis_aurora_phase;
                for r in 0..HW_ROWS {
                    let v = r as f32 / (HW_ROWS - 1) as f32;
                    for c in 0..ACTIVE_COLS {
                        let u = c as f32 / (ACTIVE_COLS - 1) as f32;
                        let band_e = bands[c];
                        let q = (u * 3.4 + ph * 0.7).sin() + (v * 2.9 - ph * 0.55).cos();
                        let w = ((u * 4.2 + 2.2 * q + ph * 0.85).sin() * (v * 2.6 - ph * 0.6).cos() + 1.0) * 0.5;
                        let pal_t = (w * 0.62 + band_e * 0.38).clamp(0.0, 1.0);
                        let rgb = sample_palette(&pal, pal_t);
                        let lum = (0.16 + idle_glow + band_e * 0.68 + beat * 0.28).clamp(0.0, 1.0);
                        self.canvas.set_pixel(r, c, [
                            (rgb[0] as f32 * lum) as u8,
                            (rgb[1] as f32 * lum) as u8,
                            (rgb[2] as f32 * lum) as u8,
                        ]);
                    }
                }
                self.canvas.sync_side_from_matrix();
            }

            _ => {
                // 1) Stüdyo Spektrum (spectrum_peak — Default): Sub-pixel 16-band EQ + Gravity Peak-Hold Caps
                let bg = sample_palette(&pal, 0.06);
                for c in 0..ACTIVE_COLS {
                    let h = bands[c] * HW_ROWS as f32;
                    let peak_y = self.vis_peaks[c];

                    for r in 0..HW_ROWS {
                        let y_from_bot = (HW_ROWS - 1 - r) as f32;
                        let fill = (h - y_from_bot).clamp(0.0, 1.0);

                        let mut rgb = [
                            (bg[0] as f32 * idle_glow) as u8,
                            (bg[1] as f32 * idle_glow) as u8,
                            (bg[2] as f32 * idle_glow) as u8,
                        ];

                        if fill > 0.01 {
                            // Renk geçişi: alt = bas/derin ton, üst = parlak enerji + sütun akışı
                            let color_t = (0.12 + (y_from_bot / 5.0) * 0.66 + (c as f32 / 15.0) * 0.22).clamp(0.0, 1.0);
                            let bar_rgb = sample_palette(&pal, color_t);
                            rgb = lerp_color(rgb, bar_rgb, fill);
                        }

                        // Floating Peak-Hold Cap (beyaz + palet parlak vurgusu)
                        if peak_y > 0.35 {
                            let dist_peak = ((peak_y - 0.5) - y_from_bot).abs();
                            if dist_peak < 0.65 {
                                let cap_a = (1.0 - dist_peak / 0.65).clamp(0.0, 1.0);
                                let cap_col = lerp_color(sample_palette(&pal, 0.92), [255, 255, 255], 0.72);
                                rgb = lerp_color(rgb, cap_col, cap_a * 0.95);
                            }
                        }

                        self.canvas.set_pixel(r, c, rgb);
                    }
                }

                // Sol 5 LED Bar: Gerçek zamanlı Bass + Kick VU metre
                let vu = (bass * 0.75 + beat * 0.45).clamp(0.04, 1.0);
                let vu_col = lerp_color(sample_palette(&pal, 0.35), sample_palette(&pal, 0.95), vu);
                self.canvas.set_bar_meter(vu, vu_col, [4, 6, 14]);
            }
        }
    }

    // -----------------------------------------------------------------------
    // 28..31: Aula F75 Inspired Effects (Snake Flow, Lake Ripple, Mirror Shimmer, Heartbeat)
    // -----------------------------------------------------------------------
    fn step_snake_flow(&mut self, dt: f32, elapsed: f32) {
        self.canvas.fade(0.84);
        let pal = self.params.palette.clone();
        let step_cols = dt * 13.5;

        for i in 0..2 {
            let s = &mut self.snakes[i];
            if s.right {
                s.col += step_cols;
                if s.col >= (ACTIVE_COLS - 1) as f32 {
                    s.col = (ACTIVE_COLS - 1) as f32;
                    s.right = false;
                    if s.down {
                        if s.row + 1 < HW_ROWS { s.row += 1; } else { s.down = false; s.row = HW_ROWS - 2; }
                    } else if s.row > 0 {
                        s.row -= 1;
                    } else {
                        s.down = true;
                        s.row = 1;
                    }
                }
            } else {
                s.col -= step_cols;
                if s.col <= 0.0 {
                    s.col = 0.0;
                    s.right = true;
                    if s.down {
                        if s.row + 1 < HW_ROWS { s.row += 1; } else { s.down = false; s.row = HW_ROWS - 2; }
                    } else if s.row > 0 {
                        s.row -= 1;
                    } else {
                        s.down = true;
                        s.row = 1;
                    }
                }
            }

            let t_pal = (elapsed * 0.22 + s.hue_off).rem_euclid(1.0);
            let body_rgb = sample_palette(&pal, t_pal);
            let head_rgb = lerp_color(body_rgb, [255, 255, 255], 0.45);
            let row_f = s.row as f32;
            let col_f = s.col;
            self.canvas.set_pixel_sub(row_f, col_f, head_rgb);
            // Kısa sıcak kuyruk desteği
            let tail_c = if s.right { (col_f - 0.85).max(0.0) } else { (col_f + 0.85).min((ACTIVE_COLS - 1) as f32) };
            self.canvas.set_pixel_sub(row_f, tail_c, body_rgb);

            if col_f <= 1.2 {
                self.canvas.splash_boundary(col_f, 0.75, body_rgb);
            }
        }
    }

    fn step_lake_ripple(&mut self, dt: f32, elapsed: f32, events: &[(i32, usize, usize, usize, bool, f32)]) {
        // Keskin ince halka izi (standart reactive'den 3x hızlı sönüm)
        self.canvas.fade(0.74);

        for &(_vk, _idx, kr, kc, _hit, _s) in events {
            if self.lake_drops.len() >= 6 {
                self.lake_drops.remove(0);
            }
            let hue = (elapsed * 0.28 + (kc as f32 / 16.0) * 0.25).rem_euclid(1.0);
            self.lake_drops.push(LakeDrop {
                r: kr as f32,
                c: kc as f32,
                rad: 0.0,
                max_rad: 18.0,
                hue,
            });
            self.lake_last_drop_at = elapsed;
            let impact_rgb = hsv_to_rgb(hue, 0.75, 1.0);
            self.canvas.set_pixel(kr, kc, impact_rgb);
        }

        // Boşta / önizlemede 2.8 sn tuşa basılmazsa nazik bir göl damlası düşür
        if elapsed - self.lake_last_drop_at > 2.8 {
            self.lake_last_drop_at = elapsed;
            if self.lake_drops.len() >= 6 {
                self.lake_drops.remove(0);
            }
            let rr = self.rng.usize_range(1, HW_ROWS - 1) as f32;
            let rc = self.rng.usize_range(2, ACTIVE_COLS - 2) as f32;
            let hue = (elapsed * 0.22 + self.rng.f32() * 0.3).rem_euclid(1.0);
            self.lake_drops.push(LakeDrop {
                r: rr,
                c: rc,
                rad: 0.0,
                max_rad: 16.5,
                hue,
            });
        }

        let mut alive = Vec::with_capacity(self.lake_drops.len());
        for mut d in self.lake_drops.drain(..) {
            d.rad += dt * 11.5;
            if d.rad < d.max_rad {
                let fade = (1.0 - d.rad / d.max_rad).powf(0.85);
                let ring_hue = (d.hue + d.rad * 0.032).rem_euclid(1.0);
                let col = hsv_to_rgb(ring_hue, 0.95, 1.0);
                for r in 0..HW_ROWS {
                    for c in 0..ACTIVE_COLS {
                        // Satır mesafesi 1.85x ağırlıklı -> basık elmas yerine yuvarlak göl halkası
                        let dist = ((c as f32 - d.c)).hypot((r as f32 - d.r) * 1.85);
                        let diff = (dist - d.rad).abs();
                        if diff < 1.15 {
                            let a = (1.0 - diff / 1.15) * fade;
                            self.canvas.add_pixel(
                                r as i32,
                                c as i32,
                                col[0] as f32 * a,
                                col[1] as f32 * a,
                                col[2] as f32 * a,
                            );
                            if c == 0 && a > 0.25 {
                                self.canvas.splash_boundary(0.0, a * 0.65, col);
                            }
                        }
                    }
                }
                alive.push(d);
            }
        }
        self.lake_drops = alive;
    }

    fn step_mirror_shimmer(&mut self, elapsed: f32) {
        let pal = self.params.palette.clone();
        for r in 0..HW_ROWS {
            let is_bottom = r >= 3;
            for c in 0..ACTIVE_COLS {
                let u = c as f32 / (ACTIVE_COLS - 1) as f32;
                // Üst 3 satır sağa, alt 3 satır tam ters ayna rampasında akar
                let mirror_u = if is_bottom { 1.0 - u } else { u };
                let color_t = (mirror_u * 0.55 + elapsed * 0.26).rem_euclid(1.0);
                // Sıfıra hiç sönmeyen algısal nefes eğrisi (0.14 .. 1.0)
                let breath_phase = (mirror_u * 1.15 + elapsed * 0.55) * TAU;
                let breath = 0.14 + 0.86 * (breath_phase.sin() * 0.5 + 0.5).powf(1.35);
                let base = sample_palette(&pal, color_t);
                self.canvas.set_pixel(r, c, [
                    (base[0] as f32 * breath) as u8,
                    (base[1] as f32 * breath) as u8,
                    (base[2] as f32 * breath) as u8,
                ]);
            }
        }
        self.canvas.sync_side_from_matrix();
    }

    fn step_heartbeat_pulse(&mut self, elapsed: f32) {
        // 24 adımlık gerçekçi 66 BPM "lub-dub" (sistol + diyastol + uzun dinlenme) kalp eğrisi
        const HEART_CURVE: [f32; 24] = [
            1.00, 0.82, 0.56, 0.35, 0.21, 0.14, // Sistol (güçlü ilk vuruş)
            0.72, 0.54, 0.36, 0.23, 0.15, 0.11, // Diyastol (yumuşak ikinci vuruş)
            0.08, 0.07, 0.07, 0.07, 0.07, 0.07, // Dinlenme
            0.07, 0.07, 0.07, 0.07, 0.07, 0.07,
        ];

        let sample_heart = |phase01: f32| -> f32 {
            let p = phase01.rem_euclid(1.0) * HEART_CURVE.len() as f32;
            let i0 = (p.floor() as usize) % HEART_CURVE.len();
            let i1 = (i0 + 1) % HEART_CURVE.len();
            let f = p.fract();
            HEART_CURVE[i0] * (1.0 - f) + HEART_CURVE[i1] * f
        };

        let pal = self.params.palette.clone();
        // 66 BPM -> 1.10 Hz temel nabız
        let base_phase = elapsed * 1.10;
        let center_r = 2.5f32;
        let center_c = 7.5f32;

        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let dist = (c as f32 - center_c).hypot((r as f32 - center_r) * 1.5) / 9.0;
                // Merkezden kenara çok hafif dalga gecikmesiyle vuruş hissi
                let beat_val = sample_heart(base_phase - dist * 0.12);
                let col_t = (0.20 + beat_val * 0.68).clamp(0.0, 1.0);
                let rgb = if pal == "LAVA" {
                    lerp_color([160, 5, 18], [255, 65, 95], beat_val)
                } else {
                    sample_palette(&pal, col_t)
                };
                self.canvas.set_pixel(r, c, [
                    (rgb[0] as f32 * beat_val) as u8,
                    (rgb[1] as f32 * beat_val) as u8,
                    (rgb[2] as f32 * beat_val) as u8,
                ]);
            }
        }

        let bar_val = sample_heart(base_phase);
        let bar_rgb = if pal == "LAVA" {
            lerp_color([160, 5, 18], [255, 65, 95], bar_val)
        } else {
            sample_palette(&pal, (0.25 + bar_val * 0.65).clamp(0.0, 1.0))
        };
        self.canvas.set_bar_meter(bar_val.clamp(0.08, 1.0), bar_rgb, [10, 2, 6]);
    }

    // -----------------------------------------------------------------------
    // 32..35: Thunderstorm, DVD Bounce, Keypress Heatmap, Custom Painter + HUD Overlays
    // -----------------------------------------------------------------------
    fn step_thunderstorm(&mut self, dt: f32, elapsed: f32) {
        // Koyu fırtına laciverti zemin + yağmur damlaları
        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let wave = ((c as f32 * 0.4 + elapsed * 0.8).sin() * 0.5 + 0.5) * 14.0;
                self.canvas.set_pixel(r, c, [3, (8.0 + wave * 0.6) as u8, (24.0 + wave) as u8]);
            }
        }

        if self.storm_drops.is_empty() {
            for col in (0..ACTIVE_COLS).step_by(2) {
                self.storm_drops.push(StormDrop { r: self.rng.range(-3.0, 5.0), col, spd: self.rng.range(4.5, 8.5) });
            }
        }
        for d in &mut self.storm_drops {
            d.r += d.spd * dt;
            if d.r >= HW_ROWS as f32 + 1.0 {
                d.r = self.rng.range(-3.5, -0.5);
                d.col = self.rng.usize_range(0, ACTIVE_COLS);
                d.spd = self.rng.range(4.5, 8.5);
            }
            let ri = d.r as i32;
            if ri >= 0 && (ri as usize) < HW_ROWS {
                self.canvas.add_pixel(ri, d.col as i32, 24.0, 85.0, 160.0);
                if ri > 0 {
                    self.canvas.add_pixel(ri - 1, d.col as i32, 8.0, 35.0, 80.0);
                }
            }
        }

        // Rastgele şimşek çakması
        if elapsed >= self.storm_next_bolt {
            self.storm_flash = 1.0;
            self.storm_bolt_col = self.rng.usize_range(1, ACTIVE_COLS - 1);
            self.storm_next_bolt = elapsed + self.rng.range(1.6, 4.4);
        }

        if self.storm_flash > 0.02 {
            let f = self.storm_flash;
            let bc = self.storm_bolt_col as i32;
            // Çatallanan yıldırım sütunu
            for r in 0..HW_ROWS {
                let zig = if r % 2 == 0 { 0 } else { if bc % 2 == 0 { 1 } else { -1 } };
                let c_main = (bc + zig).clamp(0, ACTIVE_COLS as i32 - 1);
                self.canvas.add_pixel(r as i32, c_main, 245.0 * f, 250.0 * f, 255.0 * f);
                // Etrafta mavi-beyaz gök parlaması
                for dc in [-2i32, -1, 1, 2] {
                    let falloff = if dc.abs() == 1 { 0.45 } else { 0.18 };
                    self.canvas.add_pixel(r as i32, c_main + dc, 140.0 * f * falloff, 195.0 * f * falloff, 255.0 * f * falloff);
                }
            }
            self.canvas.fill_side([(180.0 * f) as u8, (215.0 * f) as u8, (255.0 * f) as u8]);
            self.storm_flash *= (1.0 - dt * 6.5).max(0.0);
        } else {
            self.canvas.fill_side([6, 16, 42]);
        }
    }

    fn step_dvd_bounce(&mut self, dt: f32, elapsed: f32) {
        self.canvas.fade(0.76);
        self.dvd_r += self.dvd_vr * dt;
        self.dvd_c += self.dvd_vc * dt;

        let mut hit_r = false;
        let mut hit_c = false;
        let max_r = (HW_ROWS - 2) as f32;
        let max_c = (ACTIVE_COLS - 3) as f32;

        if self.dvd_r <= 0.0 { self.dvd_r = 0.0; self.dvd_vr = self.dvd_vr.abs(); hit_r = true; }
        else if self.dvd_r >= max_r { self.dvd_r = max_r; self.dvd_vr = -self.dvd_vr.abs(); hit_r = true; }

        if self.dvd_c <= 0.0 { self.dvd_c = 0.0; self.dvd_vc = self.dvd_vc.abs(); hit_c = true; }
        else if self.dvd_c >= max_c { self.dvd_c = max_c; self.dvd_vc = -self.dvd_vc.abs(); hit_c = true; }

        if hit_r || hit_c {
            self.dvd_hue = (self.dvd_hue + 0.19).rem_euclid(1.0);
            if hit_r && hit_c {
                // TAM KÖŞE VURUŞU! Kutlama patlaması
                self.dvd_corner_flash = 1.0;
            }
        }

        if self.dvd_corner_flash > 0.02 {
            let f = self.dvd_corner_flash;
            let party = hsv_to_rgb((elapsed * 2.5).rem_euclid(1.0), 0.9, 1.0);
            for r in 0..HW_ROWS {
                for c in 0..ACTIVE_COLS {
                    self.canvas.add_pixel(r as i32, c as i32, party[0] as f32 * f * 0.75, party[1] as f32 * f * 0.75, party[2] as f32 * f * 0.75);
                }
            }
            self.dvd_corner_flash = (self.dvd_corner_flash - dt * 1.4).max(0.0);
        }

        // 2x3 parlak DVD bloğu (sub-pixel)
        let rgb = hsv_to_rgb(self.dvd_hue, 0.95, 1.0);
        for dr in 0..2 {
            for dc in 0..3 {
                self.canvas.set_pixel_sub(self.dvd_r + dr as f32, self.dvd_c + dc as f32, rgb);
            }
        }
        self.canvas.fill_side([rgb[0] / 2, rgb[1] / 2, rgb[2] / 2]);
    }

    fn step_keypress_heatmap(&mut self, elapsed: f32) {
        let mut max_h = 0.05f32;
        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let v = self.behavior.heatmap[r][c] + self.behavior.temp_mass[r][c] * 0.35;
                if v > max_h { max_h = v; }
            }
        }
        for r in 0..HW_ROWS {
            for c in 0..ACTIVE_COLS {
                let raw = self.behavior.heatmap[r][c] + self.behavior.temp_mass[r][c] * 0.35;
                let norm = (raw / max_h).clamp(0.0, 1.0);
                // Soğuk (derin mavi) -> Orta (cyan/sarı) -> Sıcak (parlak kızıl)
                let rgb = if norm < 0.04 {
                    [4, 10, 26]
                } else if norm < 0.45 {
                    lerp_color([0, 75, 210], [0, 235, 180], norm / 0.45)
                } else if norm < 0.78 {
                    lerp_color([0, 235, 180], [255, 200, 15], (norm - 0.45) / 0.33)
                } else {
                    lerp_color([255, 200, 15], [255, 20, 35], (norm - 0.78) / 0.22)
                };
                self.canvas.set_pixel(r, c, rgb);
            }
        }
        let pulse = (0.5 + 0.5 * (elapsed * 2.0).sin()) * 0.2 + 0.8;
        let wpm = self.behavior.wpm_energy.clamp(0.08, 1.0);
        let bar_c = lerp_color([0, 180, 255], [255, 40, 40], wpm);
        self.canvas.set_bar_meter(wpm, [(bar_c[0] as f32 * pulse) as u8, (bar_c[1] as f32 * pulse) as u8, (bar_c[2] as f32 * pulse) as u8], [4, 8, 20]);
    }

    fn step_custom_painter(&mut self) {
        self.canvas.clear();
        if let Some(ref data) = self.params.custom_colors {
            if data.len() >= HW_ROWS * ACTIVE_COLS * 3 {
                for r in 0..HW_ROWS {
                    for c in 0..ACTIVE_COLS {
                        let i = (r * ACTIVE_COLS + c) * 3;
                        self.canvas.set_pixel(r, c, [data[i], data[i + 1], data[i + 2]]);
                    }
                }
            }
        }
        self.canvas.sync_side_from_matrix();
    }

    /// Idle Screensaver + Pomodoro + Volume HUD (F1-F12) katmanlarını uygular
    fn apply_hud_overlays(&mut self, dt: f32) {
        let now = Instant::now();

        // 1) Idle Screensaver: bilgisayar boşta kaldığında sakin düşük parlaklıklı yıldız moduna geç
        if self.idle_active {
            self.canvas.clear();
            let t = self.sim_time * 0.45;
            for r in 0..HW_ROWS {
                for c in 0..ACTIVE_COLS {
                    let seed = (r as f32 * 12.9898 + c as f32 * 78.233).sin() * 43758.5453;
                    let ph = seed.fract().abs() * TAU;
                    let star = (t * 1.4 + ph).sin() * 0.5 + 0.5;
                    if star > 0.86 {
                        let k = ((star - 0.86) / 0.14).powf(2.0);
                        self.canvas.set_pixel(r, c, [(35.0 * k) as u8, (65.0 * k) as u8, (115.0 * k) as u8]);
                    }
                }
            }
            self.canvas.fill_side([6, 12, 24]);
        }

        // 2) Pomodoro Geri Sayım Katmanı (F1..F12 üst satır + bitiş uyarısı)
        if self.pomodoro.active {
            if self.pomodoro.remaining_secs > 0.0 {
                self.pomodoro.remaining_secs = (self.pomodoro.remaining_secs - dt).max(0.0);
                if self.pomodoro.remaining_secs <= 0.0 {
                    self.pomodoro.finished_at = Some(now);
                }
            }
            const F_COLS: [usize; 12] = [2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14];
            if let Some(fin_at) = self.pomodoro.finished_at {
                let age = now.duration_since(fin_at).as_secs_f32();
                if age < 8.0 {
                    let pulse = (age * 6.0).sin() * 0.5 + 0.5;
                    let col = if self.pomodoro.is_break { [0, 235, 140] } else { [245, 166, 35] };
                    for &fc in &F_COLS {
                        self.canvas.set_pixel(0, fc, [(col[0] as f32 * pulse) as u8, (col[1] as f32 * pulse) as u8, (col[2] as f32 * pulse) as u8]);
                    }
                    self.canvas.fill_side([(col[0] as f32 * pulse) as u8, (col[1] as f32 * pulse) as u8, (col[2] as f32 * pulse) as u8]);
                } else {
                    self.pomodoro.active = false;
                    self.pomodoro.finished_at = None;
                }
            } else {
                let ratio = (self.pomodoro.remaining_secs / self.pomodoro.total_secs as f32).clamp(0.0, 1.0);
                let lit = ratio * 12.0;
                let col = if self.pomodoro.is_break { [16, 230, 145] } else { [245, 166, 35] };
                for (i, &fc) in F_COLS.iter().enumerate() {
                    let fi = i as f32;
                    if lit >= fi + 1.0 {
                        self.canvas.set_pixel(0, fc, col);
                    } else if lit > fi {
                        let f = lit - fi;
                        self.canvas.set_pixel(0, fc, [(col[0] as f32 * f) as u8, (col[1] as f32 * f) as u8, (col[2] as f32 * f) as u8]);
                    } else {
                        self.canvas.set_pixel(0, fc, [8, 8, 12]);
                    }
                }
            }
        }

        // 3) Volume HUD (F1..F12 anlık ses seviyesi çubuğu — en üst öncelik)
        if let Some(until) = self.vol_hud_until {
            if now < until {
                const F_COLS: [usize; 12] = [2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 14];
                let rem = until.duration_since(now).as_secs_f32();
                let fade = (rem / 0.35).clamp(0.0, 1.0);
                if self.vol_muted {
                    let blink = (self.sim_time * 10.0).sin() * 0.35 + 0.65;
                    let r_val = (255.0 * blink * fade) as u8;
                    for &fc in &F_COLS {
                        self.canvas.set_pixel(0, fc, [r_val, 14, 18]);
                    }
                } else {
                    let lit = self.vol_level * 12.0;
                    for (i, &fc) in F_COLS.iter().enumerate() {
                        let fi = i as f32;
                        let seg_col = if i < 6 {
                            [20u8, 240, 110] // Yeşil
                        } else if i < 10 {
                            [255, 195, 20]   // Sarı/Amber
                        } else {
                            [255, 35, 45]    // Kırmızı
                        };
                        if lit >= fi + 1.0 {
                            self.canvas.set_pixel(0, fc, [
                                (seg_col[0] as f32 * fade) as u8,
                                (seg_col[1] as f32 * fade) as u8,
                                (seg_col[2] as f32 * fade) as u8,
                            ]);
                        } else if lit > fi {
                            let f = (lit - fi) * fade;
                            self.canvas.set_pixel(0, fc, [
                                (seg_col[0] as f32 * f) as u8,
                                (seg_col[1] as f32 * f) as u8,
                                (seg_col[2] as f32 * f) as u8,
                            ]);
                        } else {
                            self.canvas.set_pixel(0, fc, [10, 10, 14]);
                        }
                    }
                }
            } else {
                self.vol_hud_until = None;
            }
        }
    }

    // -----------------------------------------------------------------------
    // Final HID Frame Output (Gamma 2.2 LUT + Anti-Watchdog + 12 Chunks)
    // -----------------------------------------------------------------------
    pub fn render_next_frame_packets(&mut self) -> Vec<[u8; 63]> {
        let prev_t = self.last_step_at;
        self.step_effect();
        let hud_dt = prev_t.elapsed().as_secs_f32().clamp(0.005, 0.08);
        self.apply_hud_overlays(hud_dt);

        let mut z0_out = [0u8; ZONE0_LEDS * 3];
        let mut z1_out = [0u8; ZONE1_LEDS * 3];
        for i in 0..z0_out.len() {
            z0_out[i] = self.lut[self.canvas.buf[i] as usize];
        }
        for i in 0..z1_out.len() {
            z1_out[i] = self.lut[self.canvas.side_buf[i] as usize];
        }

        // Anti-Watchdog (kb_engine.py ile birebir)
        self.frame_counter = self.frame_counter.wrapping_add(1);
        let fc = self.frame_counter;
        let dummy_offset = 16 * 3;
        z0_out[dummy_offset] = (fc & 0xFF) as u8;
        z0_out[dummy_offset + 1] = ((fc >> 8) & 0xFF) as u8;
        z0_out[0] ^= (fc & 1) as u8;
        z1_out[0] ^= (fc & 1) as u8;

        let mut pkts = Vec::with_capacity(1 + 8 + 3);
        pkts.push(Self::enter_packet());
        append_zone_chunks(&mut pkts, 0, ZONE0_LEDS, &z0_out);
        append_zone_chunks(&mut pkts, 1, ZONE1_LEDS, &z1_out);
        pkts
    }

    /// WebView HTML klavye önizlemesi için 6x16 aktif matris (288 byte) + 5 LED sol bar (15 byte) döner.
    pub fn preview_frame_rgb(&self) -> (Vec<u8>, Vec<u8>) {
        let mut z0 = Vec::with_capacity(HW_ROWS * ACTIVE_COLS * 3);
        for r in 0..HW_ROWS {
            let row_start = r * HW_COLS * 3;
            z0.extend_from_slice(&self.canvas.buf[row_start..row_start + ACTIVE_COLS * 3]);
        }
        let z1 = self.canvas.side_buf[..BAR_LEDS * 3].to_vec();
        (z0, z1)
    }
}

fn append_zone_chunks(out: &mut Vec<[u8; 63]>, zone: u8, total_leds: usize, rgb: &[u8]) {
    let mut chunk_idx: u8 = 0;
    let mut offset_led: usize = 0;
    while offset_led < total_leds {
        let chunk_leds = (total_leds - offset_led).min(18);
        let byte_len = chunk_leds * 3;
        let mut pkt = [0u8; 63];
        pkt[0] = 0x0F;
        pkt[1] = zone;
        pkt[2] = 0x00;
        pkt[3] = chunk_idx;
        pkt[4] = byte_len as u8;
        let src_start = offset_led * 3;
        pkt[5..5 + byte_len].copy_from_slice(&rgb[src_start..src_start + byte_len]);
        out.push(pkt);
        offset_led += chunk_leds;
        chunk_idx += 1;
    }
}

// ---------------------------------------------------------------------------
// Renk, Anti-Mud, Smoothing & Türkçe 6x3 Font Yardımcıları
// ---------------------------------------------------------------------------
fn process_anti_mud(r: f32, g: f32, b: f32, sat_boost: f32) -> (f32, f32, f32) {
    let luma = 0.299 * r + 0.587 * g + 0.114 * b;
    let mut nr = (luma + (r - luma) * sat_boost).clamp(0.0, 255.0);
    let mut ng = (luma + (g - luma) * sat_boost).clamp(0.0, 255.0);
    let mut nb = (luma + (b - luma) * sat_boost).clamp(0.0, 255.0);

    let chroma = nr.max(ng).max(nb) - nr.min(ng).min(nb);
    if luma > 210.0 && chroma < 40.0 {
        nr *= 0.60;
        ng *= 0.60;
        nb *= 0.60;
    }
    (nr.max(4.0), ng.max(7.0), nb.max(16.0))
}

fn smooth_asymmetric(target: f32, current: f32, alpha_attack: f32, alpha_release: f32, deadband: f32) -> f32 {
    let delta = target - current;
    if delta.abs() < deadband {
        return current;
    }
    if delta > 0.0 {
        current + delta * alpha_attack
    } else {
        current + delta * alpha_release
    }
}

fn lerp_color(a: [u8; 3], b: [u8; 3], t: f32) -> [u8; 3] {
    let k = t.clamp(0.0, 1.0);
    [
        (a[0] as f32 + (b[0] as f32 - a[0] as f32) * k) as u8,
        (a[1] as f32 + (b[1] as f32 - a[1] as f32) * k) as u8,
        (a[2] as f32 + (b[2] as f32 - a[2] as f32) * k) as u8,
    ]
}

fn sample_fire_palette(variant: &str, t: f32) -> [u8; 3] {
    let stops: &[[u8; 3]] = match variant {
        "blue" => &[[0, 0, 0], [0, 12, 90], [0, 115, 255], [90, 235, 255], [238, 252, 255]],
        "arcane" => &[[0, 0, 0], [32, 0, 82], [150, 18, 255], [255, 75, 225], [255, 232, 255]],
        "emerald" => &[[0, 0, 0], [0, 48, 16], [0, 210, 75], [140, 255, 65], [238, 255, 218]],
        "solar" => &[[0, 0, 0], [95, 0, 22], [235, 18, 45], [255, 198, 25], [255, 255, 240]],
        _ => &[[0, 0, 0], [180, 10, 0], [255, 110, 0], [255, 230, 80], [255, 255, 255]],
    };
    let k = t.clamp(0.0, 1.0);
    let n = stops.len() - 1;
    let scaled = k * n as f32;
    let idx = (scaled.floor() as usize).min(n - 1);
    lerp_color(stops[idx], stops[idx + 1], scaled - idx as f32)
}

fn sample_palette(name: &str, t: f32) -> [u8; 3] {
    let stops: &[[u8; 3]] = match name {
        "SYNTHWAVE" => &[[20, 0, 60], [140, 0, 255], [255, 40, 140], [255, 200, 50]],
        "LAVA" => &[[0, 0, 0], [180, 10, 0], [255, 110, 0], [255, 230, 80], [255, 255, 255]],
        "OCEAN" => &[[0, 5, 30], [0, 60, 180], [0, 200, 220], [180, 255, 255]],
        "TOXIC" => &[[0, 10, 0], [0, 140, 20], [120, 255, 0], [230, 255, 180]],
        _ => &[[10, 0, 40], [255, 0, 128], [0, 240, 255], [255, 255, 255]],
    };
    let k = t.clamp(0.0, 1.0);
    let n = stops.len() - 1;
    let scaled = k * n as f32;
    let idx = (scaled.floor() as usize).min(n - 1);
    lerp_color(stops[idx], stops[idx + 1], scaled - idx as f32)
}

fn sample_iq(name: &str, t: f32) -> [u8; 3] {
    let (a, b, c, d): ([f32; 3], [f32; 3], [f32; 3], [f32; 3]) = match name {
        "SUNSET" => ([0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [1.0, 1.0, 1.0], [0.0, 0.33, 0.67]),
        "ELECTRIC_PURPLE" => ([0.5, 0.2, 0.5], [0.5, 0.4, 0.5], [1.0, 1.0, 1.0], [0.0, 0.1, 0.2]),
        "HEAT" => ([0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [2.0, 1.0, 0.0], [0.5, 0.20, 0.25]),
        "DEEP_OCEAN" => ([0.0, 0.3, 0.5], [0.2, 0.4, 0.5], [1.0, 1.0, 1.0], [0.0, 0.1, 0.3]),
        "NEON_CYBER" => ([0.8, 0.5, 0.4], [0.2, 0.4, 0.2], [2.0, 1.0, 1.0], [0.0, 0.25, 0.25]),
        _ => ([0.2, 0.5, 0.4], [0.3, 0.5, 0.4], [0.8, 0.8, 0.5], [0.1, 0.2, 0.3]), // AURORA
    };
    [
        ((a[0] + b[0] * (TAU * (c[0] * t + d[0])).cos()).clamp(0.0, 1.0) * 255.0) as u8,
        ((a[1] + b[1] * (TAU * (c[1] * t + d[1])).cos()).clamp(0.0, 1.0) * 255.0) as u8,
        ((a[2] + b[2] * (TAU * (c[2] * t + d[2])).cos()).clamp(0.0, 1.0) * 255.0) as u8,
    ]
}

fn hsv_to_rgb(h: f32, s: f32, v: f32) -> [u8; 3] {
    let h = h.rem_euclid(1.0);
    let i = (h * 6.0).floor() as i32;
    let f = h * 6.0 - i as f32;
    let p = (v * (1.0 - s) * 255.0) as u8;
    let q = (v * (1.0 - s * f) * 255.0) as u8;
    let t = (v * (1.0 - s * (1.0 - f)) * 255.0) as u8;
    let vi = (v * 255.0) as u8;
    match i.rem_euclid(6) {
        0 => [vi, t, p],
        1 => [q, vi, p],
        2 => [p, vi, t],
        3 => [p, q, vi],
        4 => [t, p, vi],
        _ => [vi, p, q],
    }
}

fn parse_hex_rgb(hex: &str) -> [u8; 3] {
    let clean = hex.trim_start_matches('#');
    if clean.len() >= 6 {
        let r = u8::from_str_radix(&clean[0..2], 16).unwrap_or(0);
        let g = u8::from_str_radix(&clean[2..4], 16).unwrap_or(245);
        let b = u8::from_str_radix(&clean[4..6], 16).unwrap_or(255);
        return [r, g, b];
    }
    [0, 245, 255]
}

fn tr_upper(s: &str) -> String {
    s.chars()
        .map(|c| match c {
            'i' => 'İ',
            'ı' => 'I',
            'ç' => 'Ç',
            'ğ' => 'Ğ',
            'ö' => 'Ö',
            'ş' => 'Ş',
            'ü' => 'Ü',
            other => other.to_ascii_uppercase(),
        })
        .collect()
}

// KB916L Pro Satır 0..4 fiziksel tuş merkez X koordinatları (-1.0 = LED yok)
const KEY_PHYS_X: [[f32; ACTIVE_COLS]; 5] = [
    [0.5, -1.0, 2.5, 3.5, 4.5, 5.5, -1.0, 6.85, 7.85, 8.85, 9.85, 11.2, 12.2, 13.2, 14.2, -1.0],
    [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5, 9.5, 10.5, 11.5, 12.5, -1.0, 14.0, 15.5],
    [0.75, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0, 10.0, 11.0, 12.0, 13.0, -1.0, -1.0, 15.5],
    [0.875, -1.0, 2.25, 3.25, 4.25, 5.25, 6.25, 7.25, 8.25, 9.25, 10.25, 11.25, 12.25, 13.25, 14.25, 15.5],
    [0.625, 1.75, 2.75, 3.75, 4.75, 5.75, 6.75, 7.75, 8.75, 9.75, 10.75, 11.75, -1.0, 13.125, 14.5, 15.5],
];

// 5-satır yüksekliğinde değişken genişlikli (1..5 px) okunaklı Türkçe bitmap font (Rows 0..4)
fn glyph_5h(c: char) -> (usize, [u8; 5]) {
    match c {
        'A' => (4, [0b0110, 0b1001, 0b1111, 0b1001, 0b1001]),
        'B' => (4, [0b1110, 0b1001, 0b1110, 0b1001, 0b1110]),
        'C' => (4, [0b0111, 0b1000, 0b1000, 0b1000, 0b0111]),
        'Ç' => (4, [0b0111, 0b1000, 0b1000, 0b0111, 0b0010]),
        'D' => (4, [0b1110, 0b1001, 0b1001, 0b1001, 0b1110]),
        'E' => (4, [0b1111, 0b1000, 0b1110, 0b1000, 0b1111]),
        'F' => (4, [0b1111, 0b1000, 0b1110, 0b1000, 0b1000]),
        'G' => (4, [0b0111, 0b1000, 0b1011, 0b1001, 0b0111]),
        'Ğ' => (4, [0b0110, 0b0000, 0b1111, 0b1011, 0b0111]),
        'H' => (4, [0b1001, 0b1001, 0b1111, 0b1001, 0b1001]),
        'I' => (3, [0b111,  0b010,  0b010,  0b010,  0b111]),
        'İ' => (3, [0b010,  0b000,  0b010,  0b010,  0b010]),
        'J' => (4, [0b0011, 0b0001, 0b0001, 0b1001, 0b0110]),
        'K' => (4, [0b1001, 0b1010, 0b1100, 0b1010, 0b1001]),
        'L' => (4, [0b1000, 0b1000, 0b1000, 0b1000, 0b1111]),
        'M' => (5, [0b10001, 0b11011, 0b10101, 0b10001, 0b10001]),
        'N' => (5, [0b10001, 0b11001, 0b10101, 0b10011, 0b10001]),
        'O' => (4, [0b0110, 0b1001, 0b1001, 0b1001, 0b0110]),
        'Ö' => (4, [0b1001, 0b0000, 0b0110, 0b1001, 0b0110]),
        'P' => (4, [0b1110, 0b1001, 0b1110, 0b1000, 0b1000]),
        'Q' => (4, [0b0110, 0b1001, 0b1001, 0b1011, 0b0111]),
        'R' => (4, [0b1110, 0b1001, 0b1110, 0b1010, 0b1001]),
        'S' => (4, [0b0111, 0b1000, 0b0110, 0b0001, 0b1110]),
        'Ş' => (4, [0b0111, 0b1000, 0b0110, 0b1110, 0b0010]),
        'T' => (5, [0b11111, 0b00100, 0b00100, 0b00100, 0b00100]),
        'U' => (4, [0b1001, 0b1001, 0b1001, 0b1001, 0b0110]),
        'Ü' => (4, [0b1001, 0b0000, 0b1001, 0b1001, 0b0110]),
        'V' => (5, [0b10001, 0b10001, 0b10001, 0b01010, 0b00100]),
        'W' => (5, [0b10001, 0b10001, 0b10101, 0b11011, 0b10001]),
        'X' => (5, [0b10001, 0b01010, 0b00100, 0b01010, 0b10001]),
        'Y' => (5, [0b10001, 0b01010, 0b00100, 0b00100, 0b00100]),
        'Z' => (4, [0b1111, 0b0010, 0b0100, 0b1000, 0b1111]),
        '0' => (4, [0b0110, 0b1011, 0b1101, 0b1001, 0b0110]),
        '1' => (3, [0b010,  0b110,  0b010,  0b010,  0b111]),
        '2' => (4, [0b1110, 0b0001, 0b0110, 0b1000, 0b1111]),
        '3' => (4, [0b1110, 0b0001, 0b0110, 0b0001, 0b1110]),
        '4' => (4, [0b1001, 0b1001, 0b1111, 0b0001, 0b0001]),
        '5' => (4, [0b1111, 0b1000, 0b1110, 0b0001, 0b1110]),
        '6' => (4, [0b0111, 0b1000, 0b1110, 0b1001, 0b0110]),
        '7' => (4, [0b1111, 0b0001, 0b0010, 0b0100, 0b0100]),
        '8' => (4, [0b0110, 0b1001, 0b0110, 0b1001, 0b0110]),
        '9' => (4, [0b0110, 0b1001, 0b0111, 0b0001, 0b1110]),
        '!' => (1, [0b1, 0b1, 0b1, 0b0, 0b1]),
        '?' => (4, [0b1110, 0b0001, 0b0110, 0b0000, 0b0100]),
        '<' => (3, [0b001, 0b010, 0b100, 0b010, 0b001]),
        '>' => (3, [0b100, 0b010, 0b001, 0b010, 0b100]),
        '-' => (3, [0b000, 0b000, 0b111, 0b000, 0b000]),
        '+' => (3, [0b000, 0b010, 0b111, 0b010, 0b000]),
        '=' => (3, [0b000, 0b111, 0b000, 0b111, 0b000]),
        '/' => (4, [0b0001, 0b0010, 0b0100, 0b1000, 0b0000]),
        '♥' => (5, [0b01010, 0b11111, 0b11111, 0b01110, 0b00100]),
        '.' => (1, [0b0, 0b0, 0b0, 0b0, 0b1]),
        ':' => (1, [0b0, 0b1, 0b0, 0b1, 0b0]),
        ' ' => (2, [0, 0, 0, 0, 0]),
        _   => (2, [0, 0, 0, 0, 0]),
    }
}
