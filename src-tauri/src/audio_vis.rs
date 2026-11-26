use std::f32::consts::TAU;
use std::sync::{
    atomic::{AtomicBool, Ordering},
    Arc, Mutex,
};
use std::thread;
use std::time::{Duration, Instant};

pub const NUM_BANDS: usize = 16;
const FFT_N: usize = 1024;
const LOW_FLUX_BINS: usize = 10; // ~46 Hz .. ~468 Hz (kick + sub-bass + punch)

#[derive(Clone)]
pub struct AudioFrame {
    pub has_signal: bool,
    pub bands: [f32; NUM_BANDS],
    pub bands_l: [f32; 8],
    pub bands_r: [f32; 8],
    pub bass: f32,
    pub mid: f32,
    pub high: f32,
    pub beat: f32,
    pub beat_seq: u64,
    pub beat_strength: f32,
    pub rms_l: f32,
    pub rms_r: f32,
}

impl Default for AudioFrame {
    fn default() -> Self {
        Self {
            has_signal: false,
            bands: [0.0; NUM_BANDS],
            bands_l: [0.0; 8],
            bands_r: [0.0; 8],
            bass: 0.0,
            mid: 0.0,
            high: 0.0,
            beat: 0.0,
            beat_seq: 0,
            beat_strength: 0.0,
            rms_l: 0.0,
            rms_r: 0.0,
        }
    }
}

pub struct AudioGrabber {
    active: Arc<AtomicBool>,
    stop: Arc<AtomicBool>,
    latest: Arc<Mutex<AudioFrame>>,
}

impl AudioGrabber {
    pub fn spawn() -> Self {
        let active = Arc::new(AtomicBool::new(false));
        let stop = Arc::new(AtomicBool::new(false));
        let latest = Arc::new(Mutex::new(AudioFrame::default()));

        let a_flag = Arc::clone(&active);
        let s_flag = Arc::clone(&stop);
        let out = Arc::clone(&latest);

        let _ = thread::Builder::new()
            .name("kb916l-audio-vis".into())
            .spawn(move || {
                imp::audio_thread_loop(a_flag, s_flag, out);
            });

        Self {
            active,
            stop,
            latest,
        }
    }

    pub fn set_active(&self, on: bool) {
        self.active.store(on, Ordering::Relaxed);
    }

    pub fn snapshot(&self) -> AudioFrame {
        self.latest
            .lock()
            .map(|g| g.clone())
            .unwrap_or_default()
    }
}

impl Drop for AudioGrabber {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
    }
}

// ===========================================================================
// In-Place Radix-2 Cooley-Tukey FFT + Low-Latency Spectral Flux Beat Detector
// ===========================================================================
struct SpectrumAnalyzer {
    ring_l: [f32; FFT_N],
    ring_r: [f32; FFT_N],
    write_pos: usize,
    hann: [f32; FFT_N],
    re: [f32; FFT_N],
    im: [f32; FFT_N],
    re_l: [f32; FFT_N],
    im_l: [f32; FFT_N],
    re_r: [f32; FFT_N],
    im_r: [f32; FFT_N],

    // Envelopes & AGC
    smooth_bands: [f32; NUM_BANDS],
    smooth_l: [f32; 8],
    smooth_r: [f32; 8],
    agc_peak: f32,

    // Zero-lag Spectral Flux Onset Detector (operates on RAW unsmoothed FFT bins)
    prev_low_mags: [f32; LOW_FLUX_BINS],
    low_flux_avg: f32,
    raw_bass_avg: f32,
    beat_env: f32,
    beat_seq: u64,
    beat_strength: f32,
    last_beat_at: Instant,

    smooth_rms_l: f32,
    smooth_rms_r: f32,
    silent_frames: u32,
}

impl SpectrumAnalyzer {
    fn new() -> Self {
        let mut hann = [0.0f32; FFT_N];
        for (i, w) in hann.iter_mut().enumerate() {
            *w = 0.5 * (1.0 - (TAU * i as f32 / (FFT_N - 1) as f32).cos());
        }
        Self {
            ring_l: [0.0; FFT_N],
            ring_r: [0.0; FFT_N],
            write_pos: 0,
            hann,
            re: [0.0; FFT_N],
            im: [0.0; FFT_N],
            re_l: [0.0; FFT_N],
            im_l: [0.0; FFT_N],
            re_r: [0.0; FFT_N],
            im_r: [0.0; FFT_N],
            smooth_bands: [0.0; NUM_BANDS],
            smooth_l: [0.0; 8],
            smooth_r: [0.0; 8],
            agc_peak: 0.25,
            prev_low_mags: [0.0; LOW_FLUX_BINS],
            low_flux_avg: 0.04,
            raw_bass_avg: 0.08,
            beat_env: 0.0,
            beat_seq: 0,
            beat_strength: 0.0,
            last_beat_at: Instant::now() - Duration::from_secs(1),
            smooth_rms_l: 0.0,
            smooth_rms_r: 0.0,
            silent_frames: 999,
        }
    }

    #[inline]
    fn push_stereo(&mut self, l: f32, r: f32) {
        self.ring_l[self.write_pos] = l;
        self.ring_r[self.write_pos] = r;
        self.write_pos = (self.write_pos + 1) & (FFT_N - 1);
    }

    fn push_silence(&mut self, count: usize) {
        for _ in 0..count.min(FFT_N) {
            self.push_stereo(0.0, 0.0);
        }
    }

    fn compute_frame(&mut self, sample_rate: u32) -> AudioFrame {
        let sr = (sample_rate.max(8000)) as f32;
        let mut sum_sq_l = 0.0f32;
        let mut sum_sq_r = 0.0f32;

        for i in 0..FFT_N {
            let idx = (self.write_pos + i) & (FFT_N - 1);
            let sl = self.ring_l[idx];
            let sr_s = self.ring_r[idx];
            sum_sq_l += sl * sl;
            sum_sq_r += sr_s * sr_s;
            let w = self.hann[i];
            self.re[i] = (sl + sr_s) * 0.5 * w;
            self.im[i] = 0.0;
            self.re_l[i] = sl * w;
            self.im_l[i] = 0.0;
            self.re_r[i] = sr_s * w;
            self.im_r[i] = 0.0;
        }

        let rms_l = (sum_sq_l / FFT_N as f32).sqrt();
        let rms_r = (sum_sq_r / FFT_N as f32).sqrt();
        let mono_rms = (rms_l + rms_r) * 0.5;

        if mono_rms < 0.0008 {
            self.silent_frames = self.silent_frames.saturating_add(1);
        } else {
            self.silent_frames = 0;
        }

        let has_signal = self.silent_frames < 55;

        if !has_signal {
            for b in &mut self.smooth_bands {
                *b *= 0.84;
            }
            for b in &mut self.smooth_l {
                *b *= 0.84;
            }
            for b in &mut self.smooth_r {
                *b *= 0.84;
            }
            self.prev_low_mags.fill(0.0);
            self.beat_env *= 0.78;
            self.smooth_rms_l *= 0.84;
            self.smooth_rms_r *= 0.84;
            return AudioFrame {
                has_signal: false,
                bands: self.smooth_bands,
                bands_l: self.smooth_l,
                bands_r: self.smooth_r,
                bass: (self.smooth_bands[0] + self.smooth_bands[1] + self.smooth_bands[2]) / 3.0,
                mid: self.smooth_bands[4..11].iter().sum::<f32>() / 7.0,
                high: self.smooth_bands[11..16].iter().sum::<f32>() / 5.0,
                beat: self.beat_env,
                beat_seq: self.beat_seq,
                beat_strength: self.beat_strength,
                rms_l: self.smooth_rms_l,
                rms_r: self.smooth_rms_r,
            };
        }

        fft_in_place(&mut self.re, &mut self.im);
        fft_in_place(&mut self.re_l, &mut self.im_l);
        fft_in_place(&mut self.re_r, &mut self.im_r);

        let f_min = 38.0f32;
        let f_max = (sr * 0.45).min(14_500.0);
        let ratio = (f_max / f_min).powf(1.0 / NUM_BANDS as f32);
        let bin_hz = sr / FFT_N as f32;
        let max_bin = (FFT_N / 2) - 1;

        let mut raw_bands = [0.0f32; NUM_BANDS];
        let mut frame_max = 0.0f32;

        for b in 0..NUM_BANDS {
            let f0 = f_min * ratio.powi(b as i32);
            let f1 = f_min * ratio.powi((b + 1) as i32);
            let mut k0 = (f0 / bin_hz).floor() as usize;
            let mut k1 = (f1 / bin_hz).ceil() as usize;
            k0 = k0.clamp(1, max_bin);
            k1 = k1.clamp(k0 + 1, max_bin + 1);

            let mut energy = 0.0f32;
            let mut peak = 0.0f32;
            for k in k0..k1 {
                let mag = self.re[k].hypot(self.im[k]) / (FFT_N as f32 * 0.25);
                energy += mag * mag;
                if mag > peak {
                    peak = mag;
                }
            }
            let rms_band = (energy / (k1 - k0) as f32).sqrt();
            let val = rms_band * 0.65 + peak * 0.35;

            // Perceptual pink-noise tilt (+boost for mids/highs so cymbals & vocals pop)
            let tilt = 0.72 + 1.85 * (b as f32 / (NUM_BANDS - 1) as f32).powf(0.80);
            let compressed = (1.0 + val * tilt * 14.0).ln();
            raw_bands[b] = compressed;
            if compressed > frame_max {
                frame_max = compressed;
            }
        }

        // Dynamic Auto-Gain Control (AGC): fast upward tracking, gentle downward release
        let floor = 0.16f32;
        if frame_max > self.agc_peak {
            self.agc_peak += (frame_max - self.agc_peak) * 0.36;
        } else {
            self.agc_peak += (frame_max.max(floor) - self.agc_peak) * 0.012;
        }
        let norm_div = self.agc_peak.max(floor);

        // 1) Zero-Lag Spectral Flux Beat Detector (operates directly on RAW FFT bins 1..=LOW_FLUX_BINS)
        let mut low_flux = 0.0f32;
        for i in 0..LOW_FLUX_BINS {
            let k = i + 1;
            let mag = (1.0 + (self.re[k].hypot(self.im[k]) / (FFT_N as f32 * 0.25)) * 14.0).ln() / norm_div;
            let diff = mag - self.prev_low_mags[i];
            if diff > 0.0 {
                // Sub-bass & kick bins (46..240 Hz) carry higher weight
                let weight = if i < 5 { 1.35 } else { 0.75 };
                low_flux += diff * weight;
            }
            self.prev_low_mags[i] = mag;
        }
        low_flux /= LOW_FLUX_BINS as f32;

        let raw_bass = ((raw_bands[0] * 0.45 + raw_bands[1] * 0.35 + raw_bands[2] * 0.20) / norm_div)
            .clamp(0.0, 1.2);

        let flux_thresh = (self.low_flux_avg * 1.55 + 0.024).max(0.036);
        let now = Instant::now();
        let cooldown_ok = now.duration_since(self.last_beat_at) >= Duration::from_millis(75);

        let is_kick = cooldown_ok
            && raw_bass > 0.16
            && (low_flux > flux_thresh
                || (raw_bass > self.raw_bass_avg * 1.28 + 0.06 && low_flux > flux_thresh * 0.62));

        if is_kick {
            self.beat_seq = self.beat_seq.wrapping_add(1);
            self.last_beat_at = now;
            let flux_ratio = (low_flux / flux_thresh).clamp(0.5, 2.2);
            self.beat_strength = (0.35 + flux_ratio * 0.28 + raw_bass * 0.35).clamp(0.45, 1.0);
            self.beat_env = self.beat_strength;
        } else {
            self.beat_env *= 0.80;
        }

        // Update adaptive baseline averages AFTER decision so current transient doesn't mask itself
        self.low_flux_avg += (low_flux - self.low_flux_avg) * 0.08;
        self.raw_bass_avg += (raw_bass - self.raw_bass_avg) * 0.05;

        // 2) Snappy Band Smoothing (fast attack 0.88 for instant sync, musical release 0.21)
        for b in 0..NUM_BANDS {
            let target = (raw_bands[b] / norm_div).clamp(0.0, 1.0).powf(1.15);
            let cur = self.smooth_bands[b];
            let alpha = if target > cur { 0.88 } else { 0.21 };
            self.smooth_bands[b] = cur + (target - cur) * alpha;
        }

        // 3) Stereo 8-band L/R extraction
        let stereo_ratio = (f_max / f_min).powf(1.0 / 8.0);
        for b in 0..8 {
            let f0 = f_min * stereo_ratio.powi(b as i32);
            let f1 = f_min * stereo_ratio.powi((b + 1) as i32);
            let k0 = ((f0 / bin_hz).floor() as usize).clamp(1, max_bin);
            let k1 = ((f1 / bin_hz).ceil() as usize).clamp(k0 + 1, max_bin + 1);

            let (mut el, mut er) = (0.0f32, 0.0f32);
            for k in k0..k1 {
                let ml = self.re_l[k].hypot(self.im_l[k]) / (FFT_N as f32 * 0.25);
                let mr = self.re_r[k].hypot(self.im_r[k]) / (FFT_N as f32 * 0.25);
                el += ml * ml;
                er += mr * mr;
            }
            let cnt = (k1 - k0) as f32;
            let tilt = 0.75 + 1.65 * (b as f32 / 7.0).powf(0.8);
            let tl = ((1.0 + (el / cnt).sqrt() * tilt * 14.0).ln() / norm_div).clamp(0.0, 1.0);
            let tr = ((1.0 + (er / cnt).sqrt() * tilt * 14.0).ln() / norm_div).clamp(0.0, 1.0);

            let al = if tl > self.smooth_l[b] { 0.86 } else { 0.22 };
            let ar = if tr > self.smooth_r[b] { 0.86 } else { 0.22 };
            self.smooth_l[b] += (tl - self.smooth_l[b]) * al;
            self.smooth_r[b] += (tr - self.smooth_r[b]) * ar;
        }

        let bass = (self.smooth_bands[0] * 0.42
            + self.smooth_bands[1] * 0.36
            + self.smooth_bands[2] * 0.22)
            .clamp(0.0, 1.0);
        let mid = self.smooth_bands[4..11].iter().sum::<f32>() / 7.0;
        let high = self.smooth_bands[11..16].iter().sum::<f32>() / 5.0;

        let rl_n = ((1.0 + rms_l * 18.0).ln() / (norm_div * 1.15)).clamp(0.0, 1.0);
        let rr_n = ((1.0 + rms_r * 18.0).ln() / (norm_div * 1.15)).clamp(0.0, 1.0);
        self.smooth_rms_l += (rl_n - self.smooth_rms_l) * if rl_n > self.smooth_rms_l { 0.80 } else { 0.20 };
        self.smooth_rms_r += (rr_n - self.smooth_rms_r) * if rr_n > self.smooth_rms_r { 0.80 } else { 0.20 };

        AudioFrame {
            has_signal: true,
            bands: self.smooth_bands,
            bands_l: self.smooth_l,
            bands_r: self.smooth_r,
            bass,
            mid,
            high,
            beat: self.beat_env,
            beat_seq: self.beat_seq,
            beat_strength: self.beat_strength,
            rms_l: self.smooth_rms_l,
            rms_r: self.smooth_rms_r,
        }
    }
}

fn fft_in_place(re: &mut [f32; FFT_N], im: &mut [f32; FFT_N]) {
    let mut j = 0usize;
    for i in 1..FFT_N {
        let mut bit = FFT_N >> 1;
        while (j & bit) != 0 {
            j ^= bit;
            bit >>= 1;
        }
        j ^= bit;
        if i < j {
            re.swap(i, j);
            im.swap(i, j);
        }
    }

    let mut len = 2usize;
    while len <= FFT_N {
        let half = len >> 1;
        let ang = -TAU / len as f32;
        let w_re = ang.cos();
        let w_im = ang.sin();
        let mut i = 0usize;
        while i < FFT_N {
            let mut cur_re = 1.0f32;
            let mut cur_im = 0.0f32;
            for k in 0..half {
                let u_re = re[i + k];
                let u_im = im[i + k];
                let v_re = re[i + k + half] * cur_re - im[i + k + half] * cur_im;
                let v_im = re[i + k + half] * cur_im + im[i + k + half] * cur_re;
                re[i + k] = u_re + v_re;
                im[i + k] = u_im + v_im;
                re[i + k + half] = u_re - v_re;
                im[i + k + half] = u_im - v_im;
                let next_re = cur_re * w_re - cur_im * w_im;
                cur_im = cur_re * w_im + cur_im * w_re;
                cur_re = next_re;
            }
            i += len;
        }
        len <<= 1;
    }
}

// ===========================================================================
// Windows WASAPI Loopback Implementation (Zero External Crate Dependencies)
// ===========================================================================
#[cfg(windows)]
mod imp {
    use super::*;
    use std::ffi::c_void;
    use std::ptr;

    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Guid {
        data1: u32,
        data2: u16,
        data3: u16,
        data4: [u8; 8],
    }

    #[repr(C, packed)]
    #[derive(Clone, Copy)]
    struct WaveFormatEx {
        w_format_tag: u16,
        n_channels: u16,
        n_samples_per_sec: u32,
        n_avg_bytes_per_sec: u32,
        n_block_align: u16,
        w_bits_per_sample: u16,
        cb_size: u16,
    }

    #[repr(C, packed)]
    #[derive(Clone, Copy)]
    struct WaveFormatExtensible {
        format: WaveFormatEx,
        samples: u16,
        dw_channel_mask: u32,
        sub_format: Guid,
    }

    const CLSID_MM_DEVICE_ENUMERATOR: Guid = Guid {
        data1: 0xBCDE0395,
        data2: 0xE52F,
        data3: 0x467C,
        data4: [0x8E, 0x3D, 0xC4, 0x57, 0x92, 0x91, 0x69, 0x2E],
    };

    const IID_IMM_DEVICE_ENUMERATOR: Guid = Guid {
        data1: 0xA95664D2,
        data2: 0x9614,
        data3: 0x4F35,
        data4: [0xA7, 0x46, 0xDE, 0x8D, 0xB6, 0x36, 0x17, 0xE6],
    };

    const IID_IAUDIO_CLIENT: Guid = Guid {
        data1: 0x1CB9AD4C,
        data2: 0xDBFA,
        data3: 0x4C32,
        data4: [0xB1, 0x78, 0xC2, 0xF5, 0x68, 0xA7, 0x03, 0xB2],
    };

    const IID_IAUDIO_CAPTURE_CLIENT: Guid = Guid {
        data1: 0xC8ADBD64,
        data2: 0xE71E,
        data3: 0x48A0,
        data4: [0xA4, 0xDE, 0x18, 0x5C, 0x39, 0x5C, 0xD3, 0x17],
    };

    const COINIT_MULTITHREADED: u32 = 0x0;
    const CLSCTX_ALL: u32 = 0x17;
    const E_RENDER: u32 = 0;
    const E_CONSOLE: u32 = 0;
    const AUDCLNT_SHAREMODE_SHARED: u32 = 0;
    const AUDCLNT_STREAMFLAGS_LOOPBACK: u32 = 0x0002_0000;
    const AUDCLNT_BUFFERFLAGS_SILENT: u32 = 0x2;
    const WAVE_FORMAT_IEEE_FLOAT: u16 = 3;
    const WAVE_FORMAT_EXTENSIBLE: u16 = 0xFFFE;

    #[link(name = "ole32")]
    extern "system" {
        fn CoInitializeEx(pvReserved: *mut c_void, dwCoInit: u32) -> i32;
        fn CoUninitialize();
        fn CoCreateInstance(
            rclsid: *const Guid,
            pUnkOuter: *mut c_void,
            dwClsContext: u32,
            riid: *const Guid,
            ppv: *mut *mut c_void,
        ) -> i32;
        fn CoTaskMemFree(pv: *mut c_void);
    }

    #[inline]
    unsafe fn vtbl(obj: *mut c_void) -> *const *const c_void {
        *(obj as *const *const *const c_void)
    }

    unsafe fn com_release(obj: *mut c_void) {
        if !obj.is_null() {
            let f: unsafe extern "system" fn(*mut c_void) -> u32 =
                std::mem::transmute(*vtbl(obj).add(2));
            let _ = f(obj);
        }
    }

    unsafe fn get_default_endpoint(enumerator: *mut c_void) -> Option<(*mut c_void, String)> {
        let f_get: unsafe extern "system" fn(*mut c_void, u32, u32, *mut *mut c_void) -> i32 =
            std::mem::transmute(*vtbl(enumerator).add(4));
        let mut dev: *mut c_void = ptr::null_mut();
        if f_get(enumerator, E_RENDER, E_CONSOLE, &mut dev) < 0 || dev.is_null() {
            return None;
        }
        let f_id: unsafe extern "system" fn(*mut c_void, *mut *mut u16) -> i32 =
            std::mem::transmute(*vtbl(dev).add(5));
        let mut id_ptr: *mut u16 = ptr::null_mut();
        let id = if f_id(dev, &mut id_ptr) >= 0 && !id_ptr.is_null() {
            let mut len = 0usize;
            while *id_ptr.add(len) != 0 && len < 512 {
                len += 1;
            }
            let s = String::from_utf16_lossy(std::slice::from_raw_parts(id_ptr, len));
            CoTaskMemFree(id_ptr as *mut c_void);
            s
        } else {
            String::new()
        };
        Some((dev, id))
    }

    struct CaptureSession {
        client: *mut c_void,
        capture: *mut c_void,
        device_id: String,
        sample_rate: u32,
        channels: usize,
        bits_per_sample: u16,
        is_float: bool,
    }

    impl CaptureSession {
        unsafe fn open(enumerator: *mut c_void) -> Option<Self> {
            let (dev, device_id) = get_default_endpoint(enumerator)?;

            // IMMDevice::Activate (slot 3)
            let f_activate: unsafe extern "system" fn(
                *mut c_void,
                *const Guid,
                u32,
                *mut c_void,
                *mut *mut c_void,
            ) -> i32 = std::mem::transmute(*vtbl(dev).add(3));
            let mut client: *mut c_void = ptr::null_mut();
            let hr = f_activate(dev, &IID_IAUDIO_CLIENT, CLSCTX_ALL, ptr::null_mut(), &mut client);
            com_release(dev);
            if hr < 0 || client.is_null() {
                return None;
            }

            // IAudioClient::GetMixFormat (slot 8)
            let f_mix: unsafe extern "system" fn(*mut c_void, *mut *mut WaveFormatEx) -> i32 =
                std::mem::transmute(*vtbl(client).add(8));
            let mut mix_ptr: *mut WaveFormatEx = ptr::null_mut();
            if f_mix(client, &mut mix_ptr) < 0 || mix_ptr.is_null() {
                com_release(client);
                return None;
            }

            let wf = *mix_ptr;
            let sample_rate = wf.n_samples_per_sec;
            let channels = (wf.n_channels as usize).max(1);
            let bits_per_sample = wf.w_bits_per_sample;
            let fmt_tag = wf.w_format_tag;
            let is_float = if fmt_tag == WAVE_FORMAT_IEEE_FLOAT {
                true
            } else if fmt_tag == WAVE_FORMAT_EXTENSIBLE && wf.cb_size >= 22 {
                let ext = *(mix_ptr as *const WaveFormatExtensible);
                let sub_d1 = ext.sub_format.data1;
                sub_d1 == WAVE_FORMAT_IEEE_FLOAT as u32
            } else {
                false
            };

            // IAudioClient::Initialize (slot 3) — 15 ms düşük gecikmeli shared loopback buffer
            let f_init: unsafe extern "system" fn(
                *mut c_void,
                u32,
                u32,
                i64,
                i64,
                *const c_void,
                *const Guid,
            ) -> i32 = std::mem::transmute(*vtbl(client).add(3));
            let hr_init = f_init(
                client,
                AUDCLNT_SHAREMODE_SHARED,
                AUDCLNT_STREAMFLAGS_LOOPBACK,
                150_000,
                0,
                mix_ptr as *const c_void,
                ptr::null(),
            );
            CoTaskMemFree(mix_ptr as *mut c_void);
            if hr_init < 0 {
                com_release(client);
                return None;
            }

            // IAudioClient::GetService (slot 14) -> IAudioCaptureClient
            let f_svc: unsafe extern "system" fn(
                *mut c_void,
                *const Guid,
                *mut *mut c_void,
            ) -> i32 = std::mem::transmute(*vtbl(client).add(14));
            let mut capture: *mut c_void = ptr::null_mut();
            if f_svc(client, &IID_IAUDIO_CAPTURE_CLIENT, &mut capture) < 0 || capture.is_null() {
                com_release(client);
                return None;
            }

            // IAudioClient::Start (slot 10)
            let f_start: unsafe extern "system" fn(*mut c_void) -> i32 =
                std::mem::transmute(*vtbl(client).add(10));
            if f_start(client) < 0 {
                com_release(capture);
                com_release(client);
                return None;
            }

            Some(Self {
                client,
                capture,
                device_id,
                sample_rate,
                channels,
                bits_per_sample,
                is_float,
            })
        }

        unsafe fn drain_into(&self, analyzer: &mut SpectrumAnalyzer) -> Result<usize, ()> {
            let f_next: unsafe extern "system" fn(*mut c_void, *mut u32) -> i32 =
                std::mem::transmute(*vtbl(self.capture).add(5));
            let f_get: unsafe extern "system" fn(
                *mut c_void,
                *mut *mut u8,
                *mut u32,
                *mut u32,
                *mut u64,
                *mut u64,
            ) -> i32 = std::mem::transmute(*vtbl(self.capture).add(3));
            let f_rel: unsafe extern "system" fn(*mut c_void, u32) -> i32 =
                std::mem::transmute(*vtbl(self.capture).add(4));

            let mut total_frames = 0usize;
            loop {
                let mut pkt_len: u32 = 0;
                if f_next(self.capture, &mut pkt_len) < 0 {
                    return Err(());
                }
                if pkt_len == 0 {
                    break;
                }

                let mut data_ptr: *mut u8 = ptr::null_mut();
                let mut num_frames: u32 = 0;
                let mut flags: u32 = 0;
                if f_get(
                    self.capture,
                    &mut data_ptr,
                    &mut num_frames,
                    &mut flags,
                    ptr::null_mut(),
                    ptr::null_mut(),
                ) < 0
                {
                    return Err(());
                }

                let nf = num_frames as usize;
                if nf > 0 {
                    total_frames += nf;
                    if (flags & AUDCLNT_BUFFERFLAGS_SILENT) != 0 || data_ptr.is_null() {
                        analyzer.push_silence(nf);
                    } else if self.is_float && self.bits_per_sample == 32 {
                        let floats = std::slice::from_raw_parts(
                            data_ptr as *const f32,
                            nf * self.channels,
                        );
                        for f in 0..nf {
                            let base = f * self.channels;
                            let l = floats[base];
                            let r = if self.channels >= 2 { floats[base + 1] } else { l };
                            analyzer.push_stereo(l, r);
                        }
                    } else if !self.is_float && self.bits_per_sample == 16 {
                        let ints = std::slice::from_raw_parts(
                            data_ptr as *const i16,
                            nf * self.channels,
                        );
                        for f in 0..nf {
                            let base = f * self.channels;
                            let l = ints[base] as f32 / 32768.0;
                            let r = if self.channels >= 2 {
                                ints[base + 1] as f32 / 32768.0
                            } else {
                                l
                            };
                            analyzer.push_stereo(l, r);
                        }
                    } else {
                        analyzer.push_silence(nf);
                    }
                }

                let _ = f_rel(self.capture, num_frames);
            }
            Ok(total_frames)
        }
    }

    impl Drop for CaptureSession {
        fn drop(&mut self) {
            unsafe {
                let f_stop: unsafe extern "system" fn(*mut c_void) -> i32 =
                    std::mem::transmute(*vtbl(self.client).add(11));
                let _ = f_stop(self.client);
                com_release(self.capture);
                com_release(self.client);
            }
        }
    }

    pub fn audio_thread_loop(
        active: Arc<AtomicBool>,
        stop: Arc<AtomicBool>,
        latest: Arc<Mutex<AudioFrame>>,
    ) {
        unsafe {
            let hr_com = CoInitializeEx(ptr::null_mut(), COINIT_MULTITHREADED);
            let need_uninit = hr_com >= 0;

            let mut enumerator: *mut c_void = ptr::null_mut();
            let hr_enum = CoCreateInstance(
                &CLSID_MM_DEVICE_ENUMERATOR,
                ptr::null_mut(),
                CLSCTX_ALL,
                &IID_IMM_DEVICE_ENUMERATOR,
                &mut enumerator,
            );

            if hr_enum < 0 || enumerator.is_null() {
                if need_uninit {
                    CoUninitialize();
                }
                return;
            }

            let mut session: Option<CaptureSession> = None;
            let mut analyzer = SpectrumAnalyzer::new();
            let mut last_dev_check = Instant::now();
            let mut last_retry = Instant::now() - Duration::from_secs(5);
            let mut last_audio_pkt = Instant::now();
            let mut last_silence_push = Instant::now();

            while !stop.load(Ordering::Relaxed) {
                if !active.load(Ordering::Relaxed) {
                    if session.is_some() {
                        session = None;
                        if let Ok(mut g) = latest.lock() {
                            *g = AudioFrame::default();
                        }
                    }
                    thread::sleep(Duration::from_millis(50));
                    continue;
                }

                // Varsayılan ses çıkış aygıtı değiştiyse (örn. kulaklık <-> hoparlör) otomatik yeniden bağlan
                if let Some(ref sess) = session {
                    if last_dev_check.elapsed() >= Duration::from_millis(1500) {
                        last_dev_check = Instant::now();
                        if let Some((dev, id)) = get_default_endpoint(enumerator) {
                            com_release(dev);
                            if !id.is_empty() && id != sess.device_id {
                                session = None;
                            }
                        }
                    }
                }

                if session.is_none() {
                    if last_retry.elapsed() >= Duration::from_millis(600) {
                        last_retry = Instant::now();
                        session = CaptureSession::open(enumerator);
                        last_audio_pkt = Instant::now();
                    }
                    if session.is_none() {
                        thread::sleep(Duration::from_millis(30));
                        continue;
                    }
                }

                if let Some(ref sess) = session {
                    match sess.drain_into(&mut analyzer) {
                        Ok(frames) => {
                            if frames > 0 {
                                last_audio_pkt = Instant::now();
                                let frame = analyzer.compute_frame(sess.sample_rate);
                                if let Ok(mut g) = latest.lock() {
                                    *g = frame;
                                }
                            } else if last_audio_pkt.elapsed() >= Duration::from_millis(55)
                                && last_silence_push.elapsed() >= Duration::from_millis(16)
                            {
                                // Yalnızca 55ms+ gerçek sessizlikte nazik sönümleme yap (paket arası boşlukta asla sahte sıfır basma)
                                last_silence_push = Instant::now();
                                analyzer.push_silence(256);
                                let frame = analyzer.compute_frame(sess.sample_rate);
                                if let Ok(mut g) = latest.lock() {
                                    *g = frame;
                                }
                            }
                        }
                        Err(_) => {
                            session = None;
                            last_retry = Instant::now();
                        }
                    }
                }

                // 4 ms ultra-düşük jitter döngüsü (high-res timer aktif)
                thread::sleep(Duration::from_millis(4));
            }

            drop(session);
            com_release(enumerator);
            if need_uninit {
                CoUninitialize();
            }
        }
    }
}

#[cfg(target_os = "linux")]
mod imp {
    use super::*;
    use std::io::Read;
    use std::process::{Child, Command, Stdio};

    const SAMPLE_RATE: u32 = 48_000;
    // 256 stereo f32 frames = 256 * 2 * 4 = 2048 bytes (~5.3 ms @ 48 kHz)
    const CHUNK_FRAMES: usize = 256;
    const CHUNK_BYTES: usize = CHUNK_FRAMES * 2 * 4;

    fn spawn_linux_loopback() -> Option<Child> {
        // 1) PipeWire & PulseAudio ortak aracı: parec (@DEFAULT_MONITOR@ default sink değişimini otomatik takip eder)
        if let Ok(child) = Command::new("parec")
            .args([
                "--raw",
                "--format=float32le",
                "--rate=48000",
                "--channels=2",
                "--latency-msec=15",
                "-d",
                "@DEFAULT_MONITOR@",
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
        {
            return Some(child);
        }

        // 2) Saf PipeWire fallback: pw-record
        if let Ok(child) = Command::new("pw-record")
            .args([
                "--raw",
                "--format=f32",
                "--rate=48000",
                "--channels=2",
                "-P",
                "stream.capture.sink=true",
                "-",
            ])
            .stdin(Stdio::null())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
        {
            return Some(child);
        }

        None
    }

    fn terminate_child(child: &mut Option<Child>) {
        if let Some(mut c) = child.take() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }

    pub fn audio_thread_loop(
        active: Arc<AtomicBool>,
        stop: Arc<AtomicBool>,
        latest: Arc<Mutex<AudioFrame>>,
    ) {
        let mut child: Option<Child> = None;
        let mut analyzer = SpectrumAnalyzer::new();
        let mut last_retry = Instant::now() - Duration::from_secs(5);
        let mut buf = [0u8; CHUNK_BYTES];

        while !stop.load(Ordering::Relaxed) {
            if !active.load(Ordering::Relaxed) {
                if child.is_some() {
                    terminate_child(&mut child);
                    if let Ok(mut g) = latest.lock() {
                        *g = AudioFrame::default();
                    }
                }
                thread::sleep(Duration::from_millis(50));
                continue;
            }

            if child.is_none() {
                if last_retry.elapsed() >= Duration::from_millis(600) {
                    last_retry = Instant::now();
                    child = spawn_linux_loopback();
                }
                if child.is_none() {
                    thread::sleep(Duration::from_millis(40));
                    continue;
                }
            }

            let read_ok = if let Some(ref mut c) = child {
                if let Some(ref mut stdout) = c.stdout {
                    let mut filled = 0usize;
                    let mut ok = true;
                    while filled < CHUNK_BYTES {
                        if stop.load(Ordering::Relaxed) || !active.load(Ordering::Relaxed) {
                            ok = false;
                            break;
                        }
                        match stdout.read(&mut buf[filled..]) {
                            Ok(0) => {
                                ok = false;
                                break;
                            }
                            Ok(n) => filled += n,
                            Err(_) => {
                                ok = false;
                                break;
                            }
                        }
                    }
                    ok && filled == CHUNK_BYTES
                } else {
                    false
                }
            } else {
                false
            };

            if read_ok {
                for f in 0..CHUNK_FRAMES {
                    let off = f * 8;
                    let l = f32::from_le_bytes([buf[off], buf[off + 1], buf[off + 2], buf[off + 3]]);
                    let r = f32::from_le_bytes([buf[off + 4], buf[off + 5], buf[off + 6], buf[off + 7]]);
                    analyzer.push_stereo(l, r);
                }
                let frame = analyzer.compute_frame(SAMPLE_RATE);
                if let Ok(mut g) = latest.lock() {
                    *g = frame;
                }
            } else {
                terminate_child(&mut child);
                last_retry = Instant::now();
            }
        }

        terminate_child(&mut child);
    }
}

#[cfg(not(any(windows, target_os = "linux")))]
mod imp {
    use super::*;
    pub fn audio_thread_loop(
        _active: Arc<AtomicBool>,
        stop: Arc<AtomicBool>,
        _latest: Arc<Mutex<AudioFrame>>,
    ) {
        while !stop.load(Ordering::Relaxed) {
            thread::sleep(Duration::from_millis(100));
        }
    }
}
