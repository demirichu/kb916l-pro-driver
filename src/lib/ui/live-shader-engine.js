// js/ui/live-shader-engine.js
// KB916L Pro — Demoscene & Fragment Shader Motoru (kb_engine.py WebHID + SVG Portu)

export const HW_ROWS = 6;
export const HW_COLS = 22;
export const ACTIVE_COLS = 16;
export const ZONE0_LEDS = HW_ROWS * HW_COLS; // 132
export const ZONE1_LEDS = 45;
export const BAR_LEDS = 5;

function clampByte(v) {
    return v > 255 ? 255 : (v < 0 ? 0 : (v | 0));
}

function hsvToRgb(h, s = 1.0, v = 1.0) {
    h = ((h % 1.0) + 1.0) % 1.0;
    if (s <= 0.0) {
        const c = (v * 255) | 0;
        return [c, c, c];
    }
    const i = Math.floor(h * 6.0);
    const f = (h * 6.0) - i;
    const p = (v * (1.0 - s) * 255) | 0;
    const q = (v * (1.0 - s * f) * 255) | 0;
    const t = (v * (1.0 - s * (1.0 - f)) * 255) | 0;
    const vi = (v * 255) | 0;
    switch (i % 6) {
        case 0: return [vi, t, p];
        case 1: return [q, vi, p];
        case 2: return [p, vi, t];
        case 3: return [p, q, vi];
        case 4: return [t, p, vi];
        default: return [vi, p, q];
    }
}

function lerpColor(c1, c2, t) {
    const k = t < 0 ? 0 : (t > 1 ? 1 : t);
    return [
        (c1[0] + (c2[0] - c1[0]) * k) | 0,
        (c1[1] + (c2[1] - c1[1]) * k) | 0,
        (c1[2] + (c2[2] - c1[2]) * k) | 0
    ];
}

function hexToRgbArr(hex) {
    if (!hex || typeof hex !== 'string') return [0, 245, 255];
    const clean = hex.replace('#', '');
    return [
        parseInt(clean.substring(0, 2), 16) || 0,
        parseInt(clean.substring(2, 4), 16) || 0,
        parseInt(clean.substring(4, 6), 16) || 0
    ];
}

const PALETTES = {
    CYBERPUNK: [[10, 0, 40], [255, 0, 128], [0, 240, 255], [255, 255, 255]],
    SYNTHWAVE: [[20, 0, 60], [140, 0, 255], [255, 40, 140], [255, 200, 50]],
    LAVA:      [[0, 0, 0], [180, 10, 0], [255, 110, 0], [255, 230, 80], [255, 255, 255]],
    OCEAN:     [[0, 5, 30], [0, 60, 180], [0, 200, 220], [180, 255, 255]],
    TOXIC:     [[0, 10, 0], [0, 140, 20], [120, 255, 0], [230, 255, 180]]
};

const FIRE_PALETTES = {
    classic: [[0, 0, 0], [180, 10, 0], [255, 110, 0], [255, 230, 80], [255, 255, 255]],
    blue:    [[0, 0, 0], [0, 12, 90], [0, 115, 255], [90, 235, 255], [238, 252, 255]],
    arcane:  [[0, 0, 0], [32, 0, 82], [150, 18, 255], [255, 75, 225], [255, 232, 255]],
    emerald: [[0, 0, 0], [0, 48, 16], [0, 210, 75], [140, 255, 65], [238, 255, 218]],
    solar:   [[0, 0, 0], [95, 0, 22], [235, 18, 45], [255, 198, 25], [255, 255, 240]]
};

function samplePalette(palette, t) {
    const k = t < 0 ? 0 : (t > 1 ? 1 : t);
    const n = palette.length - 1;
    const scaled = k * n;
    const idx = Math.floor(scaled);
    if (idx >= n) return palette[n];
    return lerpColor(palette[idx], palette[idx + 1], scaled - idx);
}

const IQ_PALETTES = {
    AURORA:          [[0.2, 0.5, 0.4], [0.3, 0.5, 0.4], [0.8, 0.8, 0.5], [0.1, 0.2, 0.3]],
    SUNSET:          [[0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [1.0, 1.0, 1.0], [0.0, 0.33, 0.67]],
    ELECTRIC_PURPLE: [[0.5, 0.2, 0.5], [0.5, 0.4, 0.5], [1.0, 1.0, 1.0], [0.0, 0.1, 0.2]],
    HEAT:            [[0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [2.0, 1.0, 0.0], [0.5, 0.20, 0.25]],
    DEEP_OCEAN:      [[0.0, 0.3, 0.5], [0.2, 0.4, 0.5], [1.0, 1.0, 1.0], [0.0, 0.1, 0.3]],
    NEON_CYBER:      [[0.8, 0.5, 0.4], [0.2, 0.4, 0.2], [2.0, 1.0, 1.0], [0.0, 0.25, 0.25]]
};

function sampleIqPalette(name, t) {
    const [a, b, c, d] = IQ_PALETTES[name] || IQ_PALETTES.AURORA;
    const tp = Math.PI * 2.0;
    return [
        clampByte((a[0] + b[0] * Math.cos(tp * (c[0] * t + d[0]))) * 255.0),
        clampByte((a[1] + b[1] * Math.cos(tp * (c[1] * t + d[1]))) * 255.0),
        clampByte((a[2] + b[2] * Math.cos(tp * (c[2] * t + d[2]))) * 255.0)
    ];
}

// KB916L Pro Satır 0..4 fiziksel tuş merkez X koordinatları (-1 = LED yok)
const KEY_PHYS_X = [
    [0.5, -1, 2.5, 3.5, 4.5, 5.5, -1, 6.85, 7.85, 8.85, 9.85, 11.2, 12.2, 13.2, 14.2, -1],
    [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5, 9.5, 10.5, 11.5, 12.5, -1, 14.0, 15.5],
    [0.75, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0, 10.0, 11.0, 12.0, 13.0, -1, -1, 15.5],
    [0.875, -1, 2.25, 3.25, 4.25, 5.25, 6.25, 7.25, 8.25, 9.25, 10.25, 11.25, 12.25, 13.25, 14.25, 15.5],
    [0.625, 1.75, 2.75, 3.75, 4.75, 5.75, 6.75, 7.75, 8.75, 9.75, 10.75, 11.75, -1, 13.125, 14.5, 15.5]
];

// 5-satır yüksekliğinde değişken genişlikli (1..5 px) okunaklı Türkçe bitmap font (Rows 0..4)
const FONT_5H = {
    'A': ['0110', '1001', '1111', '1001', '1001'],
    'B': ['1110', '1001', '1110', '1001', '1110'],
    'C': ['0111', '1000', '1000', '1000', '0111'],
    'Ç': ['0111', '1000', '1000', '0111', '0010'],
    'D': ['1110', '1001', '1001', '1001', '1110'],
    'E': ['1111', '1000', '1110', '1000', '1111'],
    'F': ['1111', '1000', '1110', '1000', '1000'],
    'G': ['0111', '1000', '1011', '1001', '0111'],
    'Ğ': ['0110', '0000', '1111', '1011', '0111'],
    'H': ['1001', '1001', '1111', '1001', '1001'],
    'I': ['111',  '010',  '010',  '010',  '111'],
    'İ': ['010',  '000',  '010',  '010',  '010'],
    'J': ['0011', '0001', '0001', '1001', '0110'],
    'K': ['1001', '1010', '1100', '1010', '1001'],
    'L': ['1000', '1000', '1000', '1000', '1111'],
    'M': ['10001', '11011', '10101', '10001', '10001'],
    'N': ['10001', '11001', '10101', '10011', '10001'],
    'O': ['0110', '1001', '1001', '1001', '0110'],
    'Ö': ['1001', '0000', '0110', '1001', '0110'],
    'P': ['1110', '1001', '1110', '1000', '1000'],
    'Q': ['0110', '1001', '1001', '1011', '0111'],
    'R': ['1110', '1001', '1110', '1010', '1001'],
    'S': ['0111', '1000', '0110', '0001', '1110'],
    'Ş': ['0111', '1000', '0110', '1110', '0010'],
    'T': ['11111', '00100', '00100', '00100', '00100'],
    'U': ['1001', '1001', '1001', '1001', '0110'],
    'Ü': ['1001', '0000', '1001', '1001', '0110'],
    'V': ['10001', '10001', '10001', '01010', '00100'],
    'W': ['10001', '10001', '10101', '11011', '10001'],
    'X': ['10001', '01010', '00100', '01010', '10001'],
    'Y': ['10001', '01010', '00100', '00100', '00100'],
    'Z': ['1111', '0010', '0100', '1000', '1111'],
    '0': ['0110', '1011', '1101', '1001', '0110'],
    '1': ['010',  '110',  '010',  '010',  '111'],
    '2': ['1110', '0001', '0110', '1000', '1111'],
    '3': ['1110', '0001', '0110', '0001', '1110'],
    '4': ['1001', '1001', '1111', '0001', '0001'],
    '5': ['1111', '1000', '1110', '0001', '1110'],
    '6': ['0111', '1000', '1110', '1001', '0110'],
    '7': ['1111', '0001', '0010', '0100', '0100'],
    '8': ['0110', '1001', '0110', '1001', '0110'],
    '9': ['0110', '1001', '0111', '0001', '1110'],
    '!': ['1', '1', '1', '0', '1'],
    '?': ['1110', '0001', '0110', '0000', '0100'],
    '<': ['001', '010', '100', '010', '001'],
    '>': ['100', '010', '001', '010', '100'],
    '-': ['000', '000', '111', '000', '000'],
    '+': ['000', '010', '111', '010', '000'],
    '=': ['000', '111', '000', '111', '000'],
    '/': ['0001', '0010', '0100', '1000', '0000'],
    '♥': ['01010', '11111', '11111', '01110', '00100'],
    '.': ['0', '0', '0', '0', '1'],
    ':': ['0', '1', '0', '1', '0'],
    ' ': ['00', '00', '00', '00', '00']
};

function trUpper(str) {
    return (str || '').replace(/[iıçğöşü]/g, (ch) => ({
        'i': 'İ', 'ı': 'I', 'ç': 'Ç', 'ğ': 'Ğ', 'ö': 'Ö', 'ş': 'Ş', 'ü': 'Ü'
    }[ch] || ch)).toUpperCase();
}

function randRange(a, b) {
    return a + Math.random() * (b - a);
}

// ---------------------------------------------------------------------------
// KBCanvas (6x22 Zone 0 + 45-slot Zone 1 Framebuffer)
// ---------------------------------------------------------------------------
class KBCanvas {
    constructor() {
        this.buf = new Uint8Array(ZONE0_LEDS * 3);
        this.sideBuf = new Uint8Array(ZONE1_LEDS * 3);
    }

    clear() {
        this.buf.fill(0);
        this.sideBuf.fill(0);
    }

    fill(r, g, b) {
        const cr = clampByte(r), cg = clampByte(g), cb = clampByte(b);
        for (let i = 0; i < this.buf.length; i += 3) {
            this.buf[i] = cr;
            this.buf[i + 1] = cg;
            this.buf[i + 2] = cb;
        }
    }

    fillSide(r, g, b) {
        const cr = clampByte(r), cg = clampByte(g), cb = clampByte(b);
        for (let i = 0; i < BAR_LEDS * 3; i += 3) {
            this.sideBuf[i] = cr;
            this.sideBuf[i + 1] = cg;
            this.sideBuf[i + 2] = cb;
        }
    }

    setSidePixel(idx, r, g, b) {
        if (idx >= 0 && idx < ZONE1_LEDS) {
            const i = idx * 3;
            this.sideBuf[i] = clampByte(r);
            this.sideBuf[i + 1] = clampByte(g);
            this.sideBuf[i + 2] = clampByte(b);
        }
    }

    setBarGradient(cTop, cBot) {
        for (let i = 0; i < BAR_LEDS; i++) {
            const [r, g, b] = lerpColor(cTop, cBot, i / (BAR_LEDS - 1));
            this.setSidePixel(i, r, g, b);
        }
    }

    setPixel(row, col, r, g, b) {
        if (row >= 0 && row < HW_ROWS && col >= 0 && col < HW_COLS) {
            const i = (row * HW_COLS + col) * 3;
            this.buf[i] = clampByte(r);
            this.buf[i + 1] = clampByte(g);
            this.buf[i + 2] = clampByte(b);
        }
    }

    getPixel(row, col) {
        if (row >= 0 && row < HW_ROWS && col >= 0 && col < HW_COLS) {
            const i = (row * HW_COLS + col) * 3;
            return [this.buf[i], this.buf[i + 1], this.buf[i + 2]];
        }
        return [0, 0, 0];
    }

    addPixel(row, col, r, g, b) {
        if (row >= 0 && row < HW_ROWS && col >= 0 && col < HW_COLS) {
            const i = (row * HW_COLS + col) * 3;
            this.buf[i] = clampByte(this.buf[i] + r);
            this.buf[i + 1] = clampByte(this.buf[i + 1] + g);
            this.buf[i + 2] = clampByte(this.buf[i + 2] + b);
        }
    }

    setPixelSub(rowF, colF, r, g, b) {
        const r0 = Math.floor(rowF);
        const c0 = Math.floor(colF);
        const dr = rowF - r0;
        const dc = colF - c0;

        const w00 = (1.0 - dr) * (1.0 - dc);
        const w01 = (1.0 - dr) * dc;
        const w10 = dr * (1.0 - dc);
        const w11 = dr * dc;

        if (w00 > 0.01) this.addPixel(r0, c0, r * w00, g * w00, b * w00);
        if (w01 > 0.01) this.addPixel(r0, c0 + 1, r * w01, g * w01, b * w01);
        if (w10 > 0.01) this.addPixel(r0 + 1, c0, r * w10, g * w10, b * w10);
        if (w11 > 0.01) this.addPixel(r0 + 1, c0 + 1, r * w11, g * w11, b * w11);
    }

    fade(factor) {
        for (let i = 0; i < this.buf.length; i++) {
            this.buf[i] = (this.buf[i] * factor) | 0;
        }
        for (let i = 0; i < BAR_LEDS * 3; i++) {
            this.sideBuf[i] = (this.sideBuf[i] * factor) | 0;
        }
    }

    splashBoundary(col, energy, color) {
        const e = Math.max(0.0, Math.min(1.0, energy));
        if (col <= 1.5) {
            const w = Math.max(0.0, 1.0 - col / 1.5) * e;
            for (let i = 0; i < BAR_LEDS; i++) {
                const off = i * 3;
                this.sideBuf[off] = clampByte(this.sideBuf[off] + color[0] * w);
                this.sideBuf[off + 1] = clampByte(this.sideBuf[off + 1] + color[1] * w);
                this.sideBuf[off + 2] = clampByte(this.sideBuf[off + 2] + color[2] * w);
            }
        }
    }

    syncSideFromMatrix() {
        const mapping = [[0, 0], [1, 1], [2, 2], [4, 3], [5, 4]];
        for (const [row, barIdx] of mapping) {
            const [r, g, b] = this.getPixel(row, 0);
            this.setSidePixel(barIdx, r, g, b);
        }
    }

    drawCircle(centerRow, centerCol, radius, color, thickness = 1.2) {
        if (thickness <= 0) return;
        for (let r = 0; r < HW_ROWS; r++) {
            for (let c = 0; c < ACTIVE_COLS; c++) {
                const dist = Math.hypot(r - centerRow, c - centerCol);
                const diff = Math.abs(dist - radius);
                if (diff < thickness) {
                    const a = 1.0 - (diff / thickness);
                    this.addPixel(r, c, color[0] * a, color[1] * a, color[2] * a);
                }
            }
        }
    }


}

// ---------------------------------------------------------------------------
// LiveShaderEngine: 17 Demoscene / Fizik / Shader Efekti
// ---------------------------------------------------------------------------
export class LiveShaderEngine {
    constructor() {
        this.canvas = new KBCanvas();
        this.activeEffectId = 'aurora_warp';
        this.enabled = false;

        this.params = {
            brightness: 0.60, // 0.0 .. 1.0
            speed: 1.0,       // 0.25 .. 2.5
            palette: 'CYBERPUNK',
            fireVariant: 'classic',
            audioVariant: 'spectrum_peak',
            direction: 0,
            text: 'KB916L PRO',
            textColor: '#00f5ff',
            textBgColor: '#080e20',
            textRainbow: false,
            circadianMode: 'auto',
            circadianColor1: '#00b4ff',
            circadianColor2: '#8ce6ff',
            customColors: null
        };

        this._lastTickMs = performance.now();
        this._simTime = 0;
        this._state = {};
        this._externalFrameAt = 0;
        this._customRenderer = null;
        this._initEffectState(this.activeEffectId);
    }

    setEnabled(enabled) {
        this.enabled = !!enabled;
        if (this.enabled) {
            this._lastTickMs = performance.now();
        } else {
            this._externalFrameAt = 0;
        }
    }

    /** Rust motorundan gelen 6x16 matris (288 byte) + 5 LED sol bar (15 byte) karesini doğrudan önizlemeye basar */
    setExternalFrame(z0, z1) {
        if (!Array.isArray(z0) || z0.length < HW_ROWS * ACTIVE_COLS * 3) return;
        const buf = this.canvas.buf;
        for (let r = 0; r < HW_ROWS; r++) {
            const srcRow = r * ACTIVE_COLS * 3;
            const dstRow = r * HW_COLS * 3;
            for (let i = 0; i < ACTIVE_COLS * 3; i++) {
                buf[dstRow + i] = z0[srcRow + i];
            }
        }
        if (Array.isArray(z1)) {
            const len = Math.min(BAR_LEDS * 3, z1.length);
            for (let i = 0; i < len; i++) {
                this.canvas.sideBuf[i] = z1[i];
            }
        }
        this._externalFrameAt = performance.now();
    }

    setCustomRenderer(fn) {
        this._customRenderer = typeof fn === 'function' ? fn : null;
        if (this._customRenderer) this._externalFrameAt = 0;
    }

    setEffect(effectId) {
        if (this.activeEffectId !== effectId) {
            this.activeEffectId = effectId;
            this._simTime = 0;
            this.canvas.clear();
            this._initEffectState(effectId);
        }
    }

    setParams(patch) {
        this.params = { ...this.params, ...patch };
    }

    triggerKey(key) {
        if (!this.enabled || !key) return;
        const r = key.ledRow !== undefined ? key.ledRow : key.row;
        const c = key.ledCol !== undefined ? key.ledCol : Math.min(15, Math.floor(key.x));

        if (this.activeEffectId === 'wave_tank' && this._state.u) {
            if (r >= 0 && r < HW_ROWS && c >= 0 && c < ACTIVE_COLS) {
                this._state.u[r][c] += 4.0;
            }
        } else if (this.activeEffectId === 'matrix_rain' && this._state.bursts) {
            this._state.bursts.push({ r, col: c, vel: randRange(8.0, 14.0), life: 1.0 });
        } else if (this.activeEffectId === 'lake_ripple' && this._state.drops) {
            if (r >= 0 && r < HW_ROWS && c >= 0 && c < ACTIVE_COLS) {
                if (this._state.drops.length >= 6) this._state.drops.shift();
                const hue = (this._simTime * 0.28 + (c / 16.0) * 0.25) % 1.0;
                this._state.drops.push({ r, c, rad: 0.0, maxRad: 18.0, hue });
                this._state.lastDropAt = this._simTime;
                const [ir, ig, ib] = hsvToRgb(hue, 0.75, 1.0);
                this.canvas.setPixel(r, c, ir, ig, ib);
            }
        } else if (this.activeEffectId === 'game_of_life' && this._state.grid) {
            if (r >= 0 && r < HW_ROWS && c >= 0 && c < ACTIVE_COLS) {
                this._state.grid[r][c] = 1;
                this._state.age[r][c] = 1;
            }
        }
    }

    _initEffectState(id) {
        this._state = {};
        if (id === 'wave_tank') {
            this._state = {
                u: Array.from({ length: HW_ROWS }, () => new Float32Array(ACTIVE_COLS)),
                prev: Array.from({ length: HW_ROWS }, () => new Float32Array(ACTIVE_COLS)),
                nextDropAt: 0,
                accum: 0
            };
        } else if (id === 'black_hole') {
            const particles = [];
            for (let i = 0; i < 10; i++) {
                const angle = i * ((Math.PI * 2) / 10);
                const dist = randRange(2.5, 6.0);
                const spd = Math.sqrt(16.0 / dist) * randRange(0.9, 1.1);
                particles.push({
                    r: 2.5 + Math.sin(angle) * dist,
                    c: 7.5 + Math.cos(angle) * dist,
                    vr: -Math.cos(angle) * spd,
                    vc: Math.sin(angle) * spd
                });
            }
            this._state = { particles, accum: 0 };
        } else if (id === 'warp_drive') {
            this._state = {
                stars: Array.from({ length: 26 }, () => ({
                    x: randRange(-4.0, 4.0),
                    y: randRange(-2.5, 2.5),
                    z: randRange(0.5, 7.0)
                })),
                accum: 0
            };
        } else if (id === 'boids') {
            this._state = {
                boids: Array.from({ length: 14 }, () => ({
                    r: randRange(0.5, HW_ROWS - 1.5),
                    c: randRange(1.0, ACTIVE_COLS - 2.0),
                    vr: randRange(-0.8, 0.8),
                    vc: randRange(-1.2, 1.2),
                    phase: randRange(0, Math.PI * 2),
                    rate: randRange(2.5, 4.5)
                })),
                accum: 0
            };
        } else if (id === 'reaction_diffusion') {
            const sh = 12, sw = 32;
            const u = Array.from({ length: sh }, () => new Float32Array(sw).fill(1.0));
            const v = Array.from({ length: sh }, () => new Float32Array(sw));
            for (let s = 0; s < 4; s++) {
                const cr = 3 + Math.floor(Math.random() * (sh - 6));
                const cc = 6 + Math.floor(Math.random() * (sw - 12));
                for (let dr = -2; dr <= 2; dr++) {
                    for (let dc = -2; dc <= 2; dc++) {
                        u[cr + dr][cc + dc] = 0.5;
                        v[cr + dr][cc + dc] = 0.25;
                    }
                }
            }
            this._state = { sh, sw, u, v, accum: 0 };
        } else if (id === 'fire') {
            this._state = {
                heat: Array.from({ length: HW_ROWS }, () => new Float32Array(ACTIVE_COLS)),
                accum: 0
            };
        } else if (id === 'game_of_life') {
            const grid = Array.from({ length: HW_ROWS }, () =>
                Uint8Array.from({ length: ACTIVE_COLS }, () => (Math.random() < 0.35 ? 1 : 0))
            );
            const age = Array.from({ length: HW_ROWS }, (_, r) =>
                Uint8Array.from({ length: ACTIVE_COLS }, (__, c) => grid[r][c])
            );
            this._state = { grid, age, history: [], accum: 0 };
        } else if (id === 'matrix_rain') {
            this._state = {
                drops: Array.from({ length: ACTIVE_COLS }, (_, col) => ({
                    col,
                    row: randRange(-6.0, 0.0),
                    speed: randRange(3.0, 7.0),
                    length: 3 + Math.floor(Math.random() * 3)
                })),
                bursts: [],
                accum: 0
            };
        } else if (id === 'snake_flow') {
            this._state = {
                snakes: [
                    { row: 0, col: 0.0, right: true, down: true, hueOff: 0.0 },
                    { row: HW_ROWS - 1, col: ACTIVE_COLS - 1, right: false, down: false, hueOff: 0.5 }
                ]
            };
        } else if (id === 'lake_ripple') {
            this._state = {
                drops: [],
                lastDropAt: -10.0
            };
        } else if (id === 'thunderstorm') {
            this._state = {
                drops: Array.from({ length: 8 }, (_, i) => ({ r: randRange(-3, 5), col: i * 2, spd: randRange(4.5, 8.5) })),
                flash: 0, boltCol: 7, nextBolt: 1.2
            };
        } else if (id === 'dvd_bounce') {
            this._state = { r: 1.5, c: 4.0, vr: 3.2, vc: 6.4, hue: 0.05, cornerFlash: 0 };
        }
    }

    step(nowMs) {
        if (this._customRenderer) {
            this._lastTickMs = nowMs;
            this._customRenderer(this.canvas, nowMs);
            return;
        }
        // Masaüstü (Rust) canlı frame akışı geliyorsa JS simülasyonunu atla (gerçek matrisi birebir göster)
        if (this._externalFrameAt > 0 && (nowMs - this._externalFrameAt) < 1000) {
            this._lastTickMs = nowMs;
            return;
        }
        const rawDt = Math.min(0.08, Math.max(0.001, (nowMs - this._lastTickMs) * 0.001));
        this._lastTickMs = nowMs;
        const speed = this.params.speed;
        const dt = rawDt * speed;
        this._simTime += dt;
        const elapsed = this._simTime;
        const c = this.canvas;

        switch (this.activeEffectId) {
            case 'aurora_warp':        this._stepAuroraWarp(c, elapsed); break;
            case 'plasma':             this._stepPlasma(c, elapsed); break;
            case 'metaballs':          this._stepMetaballs(c, elapsed); break;
            case 'wave_tank':          this._stepWaveTank(c, dt, elapsed); break;
            case 'pendulum_wave':      this._stepPendulumWave(c, dt, elapsed); break;
            case 'soap_bubble':        this._stepSoapBubble(c, elapsed); break;
            case 'caustics':           this._stepCaustics(c, elapsed); break;
            case 'black_hole':         this._stepBlackHole(c, dt, elapsed); break;
            case 'cymatics':           this._stepCymatics(c, elapsed); break;
            case 'warp_drive':         this._stepWarpDrive(c, dt); break;
            case 'boids':              this._stepBoids(c, dt, elapsed); break;
            case 'reaction_diffusion': this._stepReactionDiffusion(c, dt); break;
            case 'fire':               this._stepFire(c, dt, elapsed); break;
            case 'game_of_life':       this._stepGameOfLife(c, dt); break;
            case 'matrix_rain':        this._stepMatrixRain(c, dt); break;
            case 'circadian':          this._stepCircadian(c, elapsed); break;
            case 'scroll_text':        this._stepScrollText(c, elapsed); break;
            case 'snake_flow':         this._stepSnakeFlow(c, dt, elapsed); break;
            case 'lake_ripple':        this._stepLakeRipple(c, dt, elapsed); break;
            case 'mirror_shimmer':     this._stepMirrorShimmer(c, elapsed); break;
            case 'heartbeat_pulse':    this._stepHeartbeatPulse(c, elapsed); break;
            case 'thunderstorm':       this._stepThunderstorm(c, dt, elapsed); break;
            case 'dvd_bounce':         this._stepDvdBounce(c, dt, elapsed); break;
            case 'custom_painter':     this._stepCustomPainter(c); break;
            default:                   this._stepAuroraWarp(c, elapsed); break;
        }
    }

    getKeyColor(key) {
        const r = key.ledRow !== undefined ? key.ledRow : key.row;
        const col = key.ledCol !== undefined ? key.ledCol : Math.min(15, Math.floor(key.x));
        const [cr, cg, cb] = this.canvas.getPixel(r, col);
        const br = this.params.brightness;
        const scale = 0.25 + br * 0.75; // Önizlemede düşük parlaklıkta bile okunaklı kalır
        return {
            r: clampByte(cr * scale),
            g: clampByte(cg * scale),
            b: clampByte(cb * scale),
            alpha: br <= 0.01 ? 0 : Math.min(1, 0.35 + br * 0.65)
        };
    }

    getZone1LedColor(ledIdx) {
        const i = ledIdx * 3;
        const br = this.params.brightness;
        const scale = 0.25 + br * 0.75;
        return {
            r: clampByte(this.canvas.sideBuf[i] * scale),
            g: clampByte(this.canvas.sideBuf[i + 1] * scale),
            b: clampByte(this.canvas.sideBuf[i + 2] * scale),
            alpha: br <= 0.01 ? 0 : Math.min(1, 0.35 + br * 0.65)
        };
    }

    // -----------------------------------------------------------------------
    // 17 Efekt İmplementasyonu
    // -----------------------------------------------------------------------
    _stepAuroraWarp(c, elapsed) {
        const t = elapsed * 0.8;
        for (let r = 0; r < HW_ROWS; r++) {
            const v = r / (HW_ROWS - 1.0);
            for (let col = 0; col < ACTIVE_COLS; col++) {
                const u = col / (ACTIVE_COLS - 1.0);
                const qx = Math.sin(u * 3.2 + t * 0.7) + Math.cos(v * 2.8 + t * 0.5);
                const qy = Math.cos(u * 2.9 - t * 0.6) + Math.sin(v * 3.1 + t * 0.8);
                const rx = Math.sin(u * 4.0 + 3.5 * qx + t * 0.9);
                const ry = Math.cos(v * 3.5 + 3.5 * qy - t * 0.7);
                const f = Math.sin(u * 2.5 + 2.5 * rx) * Math.cos(v * 2.2 + 2.5 * ry);
                const [cr, cg, cb] = sampleIqPalette('AURORA', (f + 1.0) * 0.5);
                c.setPixel(r, col, cr, cg, cb);
            }
        }
        c.syncSideFromMatrix();
    }

    _stepPlasma(c, elapsed) {
        const ts = elapsed * 1.4;
        for (let r = 0; r < HW_ROWS; r++) {
            const v = r / (HW_ROWS - 1.0);
            for (let col = 0; col < ACTIVE_COLS; col++) {
                const u = col / (ACTIVE_COLS - 1.0);
                const val =
                    Math.sin(u * 5.0 + ts) +
                    Math.sin(v * 3.5 + ts * 0.7) +
                    Math.sin(u * 4.0 + v * 3.0 + ts * 1.1) +
                    Math.sin(Math.hypot(u - 0.5, v - 0.5) * 8.0 - ts * 1.5);
                const hue = (val * 0.125 + 0.5 + elapsed * 0.08);
                const [cr, cg, cb] = hsvToRgb(hue, 0.95, 1.0);
                c.setPixel(r, col, cr, cg, cb);
            }
        }
        c.setBarGradient(hsvToRgb(elapsed * 0.15), hsvToRgb(elapsed * 0.15 + 0.35));
    }

    _stepMetaballs(c, elapsed) {
        const pal = PALETTES[this.params.palette] || PALETTES.CYBERPUNK;
        const blobs = [
            { ax: 0.9, ay: 1.3, px: 0.0, py: 1.1, r2: 2.4 * 2.4 },
            { ax: 1.4, ay: 0.8, px: 2.2, py: 0.4, r2: 2.1 * 2.1 },
            { ax: 0.7, ay: 1.7, px: 4.1, py: 3.0, r2: 2.6 * 2.6 }
        ];
        const coords = blobs.map(b => [
            (Math.sin(elapsed * b.ay + b.py) * 0.5 + 0.5) * (HW_ROWS - 1),
            (Math.cos(elapsed * b.ax + b.px) * 0.5 + 0.5) * (ACTIVE_COLS - 1),
            b.r2
        ]);
        for (let r = 0; r < HW_ROWS; r++) {
            for (let col = 0; col < ACTIVE_COLS; col++) {
                let energy = 0;
                for (const [br, bc, r2] of coords) {
                    const dr = r - br;
                    const dc = (col - bc) * 0.65;
                    energy += r2 / (dr * dr + dc * dc + 0.35);
                }
                const tVal = Math.min(1.0, Math.max(0.0, (energy - 0.55) * 0.65));
                const [cr, cg, cb] = samplePalette(pal, tVal);
                c.setPixel(r, col, cr, cg, cb);
            }
        }
        c.setBarGradient(pal[1], pal[2]);
    }

    _stepWaveTank(c, dt, elapsed) {
        const st = this._state;
        st.accum += dt;
        const stepDt = 1 / 45;
        if (st.accum < stepDt) return;
        st.accum = Math.min(st.accum - stepDt, stepDt);

        if (elapsed >= st.nextDropAt) {
            const dr = 1 + Math.floor(Math.random() * (HW_ROWS - 2));
            const dc = 2 + Math.floor(Math.random() * (ACTIVE_COLS - 4));
            st.u[dr][dc] += randRange(2.5, 4.5);
            st.nextDropAt = elapsed + randRange(0.35, 0.75);
        }

        const nxt = Array.from({ length: HW_ROWS }, () => new Float32Array(ACTIVE_COLS));
        c.fade(0.2);

        for (let r = 0; r < HW_ROWS; r++) {
            for (let col = 0; col < ACTIVE_COLS; col++) {
                const up = r > 0 ? st.u[r - 1][col] : st.u[r][col];
                const dn = r < HW_ROWS - 1 ? st.u[r + 1][col] : st.u[r][col];
                const lt = col > 0 ? st.u[r][col - 1] : st.u[r][col];
                const rt = col < ACTIVE_COLS - 1 ? st.u[r][col + 1] : st.u[r][col];
                const lap = up + dn + lt + rt - 4.0 * st.u[r][col];
                const val = (2.0 * st.u[r][col] - st.prev[r][col] + 0.35 * lap) * 0.982;
                nxt[r][col] = val;

                const norm = Math.max(-1.0, Math.min(1.0, val * 0.4));
                const rgb = norm >= 0
                    ? lerpColor([0, 60, 180], [220, 255, 255], norm)
                    : lerpColor([0, 60, 180], [0, 5, 40], -norm);
                c.setPixel(r, col, rgb[0], rgb[1], rgb[2]);

                if (col === 0 && Math.abs(val) > 0.4) {
                    c.splashBoundary(0, Math.abs(val) * 0.35, rgb);
                }
            }
        }
        st.prev = st.u;
        st.u = nxt;
    }

    _stepPendulumWave(c, dt, elapsed) {
        c.fade(Math.pow(0.82, dt * 45));
        for (let col = 0; col < ACTIVE_COLS; col++) {
            const freq = 0.35 + col * 0.024;
            const phase = elapsed * freq * Math.PI * 2.0;
            const r1 = 2.5 + 2.2 * Math.sin(phase);
            const r2 = 2.5 - 2.2 * Math.sin(phase);
            const col1 = sampleIqPalette('ELECTRIC_PURPLE', (col / 15.0 + elapsed * 0.1) % 1.0);
            const col2 = sampleIqPalette('NEON_CYBER', (((col / 15.0 - elapsed * 0.1) % 1.0) + 1.0) % 1.0);
            c.setPixelSub(r1, col, col1[0], col1[1], col1[2]);
            c.setPixelSub(r2, col, col2[0], col2[1], col2[2]);
        }
        c.setBarGradient(
            sampleIqPalette('ELECTRIC_PURPLE', elapsed * 0.2),
            sampleIqPalette('NEON_CYBER', elapsed * 0.2)
        );
    }

    _stepSoapBubble(c, elapsed) {
        const t = elapsed * 0.6;
        for (let r = 0; r < HW_ROWS; r++) {
            for (let col = 0; col < ACTIVE_COLS; col++) {
                const d =
                    Math.sin(col * 0.38 + t * 0.7) * Math.cos(r * 0.65 - t * 0.5) +
                    Math.sin((r + col) * 0.26 + t * 0.9) + 1.6;
                const ir = 0.5 + 0.5 * Math.cos(4.0 * Math.PI * d / 0.65);
                const ig = 0.5 + 0.5 * Math.cos(4.0 * Math.PI * d / 0.53);
                const ib = 0.5 + 0.5 * Math.cos(4.0 * Math.PI * d / 0.44);
                c.setPixel(r, col, ir * 255, ig * 255, ib * 255);
            }
        }
        c.syncSideFromMatrix();
    }

    _stepCaustics(c, elapsed) {
        const ptsDef = [
            [0.8, 1.1, 0.5, 1.2], [1.3, 0.7, 2.1, 0.8], [0.9, 1.4, 4.0, 2.5],
            [1.1, 1.0, 1.7, 3.4], [0.6, 1.2, 3.3, 0.4], [1.4, 0.9, 5.2, 1.9]
        ];
        const pts = ptsDef.map(([ax, ay, px, py]) => [
            (Math.sin(elapsed * ay + py) * 0.5 + 0.5) * (HW_ROWS - 1),
            (Math.cos(elapsed * ax + px) * 0.5 + 0.5) * (ACTIVE_COLS - 1)
        ]);
        for (let r = 0; r < HW_ROWS; r++) {
            for (let col = 0; col < ACTIVE_COLS; col++) {
                let d1 = 999, d2 = 999;
                for (const [pr, pc] of pts) {
                    const d = Math.hypot(r - pr, col - pc);
                    if (d < d1) { d2 = d1; d1 = d; }
                    else if (d < d2) { d2 = d; }
                }
                const caustic = Math.min(1.0, Math.max(0.0, (0.22 / ((d2 - d1) + 0.09)) * 0.65));
                c.setPixel(r, col, caustic * 180, 30 + caustic * 220, 70 + caustic * 185);
            }
        }
        c.syncSideFromMatrix();
    }

    _stepBlackHole(c, dt, elapsed) {
        const st = this._state;
        st.accum += dt;
        const stepDt = 1 / 45;
        if (st.accum < stepDt) return;
        st.accum = Math.min(st.accum - stepDt, stepDt);

        c.fade(0.85);
        const centerR = 2.5, centerC = 7.5;
        const pulse = Math.sin(elapsed * 4.0) * 0.3 + 0.7;
        c.drawCircle(centerR, centerC, 0.8, [180 * pulse, 0, 255 * pulse], 0.8);

        const simStep = 0.05;
        for (const p of st.particles) {
            const dr = centerR - p.r;
            const dc = centerC - p.c;
            const distSq = dr * dr + dc * dc + 0.4;
            const dist = Math.sqrt(distSq);
            const acc = 16.0 / distSq;
            p.vr += (dr / dist) * acc * simStep;
            p.vc += (dc / dist) * acc * simStep;
            p.r += p.vr * simStep;
            p.c += p.vc * simStep;

            if (dist < 0.7 || dist > 11.0) {
                const ang = Math.random() * Math.PI * 2;
                const nd = randRange(4.5, 6.5);
                const sp = Math.sqrt(16.0 / nd);
                p.r = centerR + Math.sin(ang) * nd;
                p.c = centerC + Math.cos(ang) * nd;
                p.vr = -Math.cos(ang) * sp;
                p.vc = Math.sin(ang) * sp;
            }
            const spdMag = Math.hypot(p.vr, p.vc);
            const tSpd = Math.min(1.0, Math.max(0.0, (spdMag - 1.5) / 5.5));
            const rgb = lerpColor([255, 30, 20], [220, 255, 255], tSpd);
            c.setPixelSub(p.r, p.c, rgb[0], rgb[1], rgb[2]);
        }
        c.fillSide(110 * pulse, 0, 200 * pulse);
    }

    _stepCymatics(c, elapsed) {
        const modes = [[2, 3], [3, 4], [5, 2], [4, 5], [2, 5]];
        const idx = Math.floor(elapsed * 0.25) % modes.length;
        const nextIdx = (idx + 1) % modes.length;
        const blend = (elapsed * 0.25) % 1.0;
        const n = modes[idx][0] * (1 - blend) + modes[nextIdx][0] * blend;
        const m = modes[idx][1] * (1 - blend) + modes[nextIdx][1] * blend;

        for (let r = 0; r < HW_ROWS; r++) {
            const v = r / (HW_ROWS - 1.0);
            for (let col = 0; col < ACTIVE_COLS; col++) {
                const u = col / (ACTIVE_COLS - 1.0);
                const w = Math.cos(n * Math.PI * u) * Math.cos(m * Math.PI * v) -
                          Math.cos(m * Math.PI * u) * Math.cos(n * Math.PI * v);
                const intensity = Math.exp(-(w * w) / 0.07);
                const colRgb = sampleIqPalette('ELECTRIC_PURPLE', intensity);
                const finalRgb = lerpColor([5, 0, 20], colRgb, intensity);
                c.setPixel(r, col, finalRgb[0], finalRgb[1], finalRgb[2]);
            }
        }
        c.syncSideFromMatrix();
    }

    _stepWarpDrive(c, dt) {
        const st = this._state;
        st.accum += dt;
        const stepDt = 1 / 45;
        if (st.accum < stepDt) return;
        st.accum = Math.min(st.accum - stepDt, stepDt);

        c.fade(0.80);
        const centerR = 2.5, centerC = 7.5;
        for (const s of st.stars) {
            s.z -= 0.06 * 2.2;
            if (s.z <= 0.25) {
                s.x = randRange(-4.0, 4.0);
                s.y = randRange(-2.5, 2.5);
                s.z = randRange(5.5, 7.0);
            }
            const invZ = 1.0 / s.z;
            const colF = centerC + s.x * invZ * 3.8;
            const rowF = centerR + s.y * invZ * 2.6;
            if (rowF >= 0 && rowF < HW_ROWS && colF >= 0 && colF < ACTIVE_COLS) {
                const br = Math.min(1.0, Math.max(0.1, invZ * 0.45));
                const rgb = sampleIqPalette('SUNSET', br);
                c.setPixelSub(rowF, colF, rgb[0], rgb[1], rgb[2]);
            } else if (s.z < 1.0) {
                c.splashBoundary(colF, 0.6, [255, 220, 180]);
            }
        }
    }

    _stepBoids(c, dt, elapsed) {
        const st = this._state;
        st.accum += dt;
        const stepDt = 1 / 40;
        if (st.accum < stepDt) return;
        st.accum = Math.min(st.accum - stepDt, stepDt);

        c.fade(0.84);
        const simDt = 0.08;
        const boids = st.boids;
        for (let i = 0; i < boids.length; i++) {
            const b = boids[i];
            let sepR = 0, sepC = 0, cohR = 0, cohC = 0, cohCnt = 0;
            for (let j = 0; j < boids.length; j++) {
                if (i === j) continue;
                const o = boids[j];
                const dr = b.r - o.r;
                const dc = b.c - o.c;
                const d = Math.hypot(dr, dc);
                if (d < 1.8) {
                    sepR += dr / (d + 0.1);
                    sepC += dc / (d + 0.1);
                }
                if (d < 4.5) {
                    cohR += o.r;
                    cohC += o.c;
                    cohCnt++;
                }
            }
            if (cohCnt > 0) {
                cohR = (cohR / cohCnt - b.r) * 0.1;
                cohC = (cohC / cohCnt - b.c) * 0.1;
            }
            b.vr += (sepR * 0.4 + cohR) * simDt;
            b.vc += (sepC * 0.4 + cohC) * simDt;
            const spd = Math.hypot(b.vr, b.vc);
            if (spd > 2.2) {
                b.vr = (b.vr / spd) * 2.2;
                b.vc = (b.vc / spd) * 2.2;
            }
            b.r += b.vr * simDt;
            b.c += b.vc * simDt;
            if (b.r < 0.2) { b.vr = Math.abs(b.vr) * 0.9; b.r = 0.2; }
            if (b.r > HW_ROWS - 1.2) { b.vr = -Math.abs(b.vr) * 0.9; b.r = HW_ROWS - 1.2; }
            if (b.c < 0.2) { b.vc = Math.abs(b.vc) * 0.9; b.c = 0.2; c.splashBoundary(0, 0.45, [0, 255, 120]); }
            if (b.c > ACTIVE_COLS - 1.2) { b.vc = -Math.abs(b.vc) * 0.9; b.c = ACTIVE_COLS - 1.2; }

            const glow = Math.sin(elapsed * b.rate + b.phase) * 0.5 + 0.5;
            c.setPixelSub(b.r, b.c, 20 + glow * 80, 120 + glow * 135, 40 + glow * 180);
        }
    }

    _stepReactionDiffusion(c, dt) {
        const st = this._state;
        st.accum += dt;
        const stepDt = 1 / 35;
        if (st.accum < stepDt) return;
        st.accum = Math.min(st.accum - stepDt, stepDt);

        const { sh, sw } = st;
        const Du = 0.16, Dv = 0.08, F = 0.035, k = 0.062;
        for (let iter = 0; iter < 2; iter++) {
            const nu = Array.from({ length: sh }, () => new Float32Array(sw));
            const nv = Array.from({ length: sh }, () => new Float32Array(sw));
            for (let r = 0; r < sh; r++) {
                const up = (r - 1 + sh) % sh;
                const dn = (r + 1) % sh;
                for (let col = 0; col < sw; col++) {
                    const lt = (col - 1 + sw) % sw;
                    const rt = (col + 1) % sw;
                    const uVal = st.u[r][col];
                    const vVal = st.v[r][col];
                    const lapU = st.u[up][col] + st.u[dn][col] + st.u[r][lt] + st.u[r][rt] - 4.0 * uVal;
                    const lapV = st.v[up][col] + st.v[dn][col] + st.v[r][lt] + st.v[r][rt] - 4.0 * vVal;
                    const uvv = uVal * vVal * vVal;
                    nu[r][col] = uVal + (Du * lapU - uvv + F * (1.0 - uVal));
                    nv[r][col] = vVal + (Dv * lapV + uvv - (F + k) * vVal);
                }
            }
            st.u = nu;
            st.v = nv;
        }

        let totalV = 0;
        for (let r = 0; r < HW_ROWS; r++) {
            const sr = r * 2;
            for (let col = 0; col < ACTIVE_COLS; col++) {
                const sc = col * 2;
                const avgV = (st.v[sr][sc] + st.v[sr + 1][sc] + st.v[sr][sc + 1] + st.v[sr + 1][sc + 1]) * 0.25;
                totalV += avgV;
                const tVal = Math.min(1.0, Math.max(0.0, avgV * 2.8));
                const [cr, cg, cb] = sampleIqPalette('NEON_CYBER', tVal);
                c.setPixel(r, col, cr, cg, cb);
            }
        }
        // Aşırı doygunlukta otomatik yeniden tohumla
        if (totalV < 0.05) this._initEffectState('reaction_diffusion');
        c.syncSideFromMatrix();
    }

    _stepFire(c, dt, elapsed) {
        const st = this._state;
        st.accum += dt;
        const stepDt = 1 / 30;
        if (st.accum < stepDt) return;
        st.accum = Math.min(st.accum - stepDt, stepDt);

        const heat = st.heat;
        for (let x = 0; x < ACTIVE_COLS; x++) {
            heat[HW_ROWS - 1][x] = Math.random() > 0.12 ? randRange(0.65, 1.0) : 0.1;
        }
        for (let y = 0; y < HW_ROWS - 1; y++) {
            for (let x = 0; x < ACTIVE_COLS; x++) {
                const lt = heat[y + 1][(x - 1 + ACTIVE_COLS) % ACTIVE_COLS];
                const mid = heat[y + 1][x];
                const rt = heat[y + 1][(x + 1) % ACTIVE_COLS];
                heat[y][x] = Math.max(0.0, (lt + mid * 1.4 + rt) / 3.45 - randRange(0.04, 0.10));
            }
        }
        const variant = this.params.fireVariant || 'classic';
        const pal = FIRE_PALETTES[variant] || FIRE_PALETTES.classic;
        for (let y = 0; y < HW_ROWS; y++) {
            for (let x = 0; x < ACTIVE_COLS; x++) {
                const [cr, cg, cb] = samplePalette(pal, heat[y][x]);
                c.setPixel(y, x, cr, cg, cb);
            }
        }
        const fl = 160 + Math.sin(elapsed * 14.0) * 50;
        if (variant === 'blue')         c.fillSide((fl * 0.10) | 0, (fl * 0.58) | 0, fl | 0);
        else if (variant === 'arcane')  c.fillSide((fl * 0.72) | 0, (fl * 0.14) | 0, fl | 0);
        else if (variant === 'emerald') c.fillSide((fl * 0.12) | 0, fl | 0, (fl * 0.36) | 0);
        else if (variant === 'solar')   c.fillSide(fl | 0, (fl * 0.42) | 0, (fl * 0.10) | 0);
        else                            c.fillSide(fl | 0, (fl * 0.20) | 0, 0);
    }

    _stepGameOfLife(c, dt) {
        const st = this._state;
        st.accum += dt;
        const stepDt = 1 / 8;
        if (st.accum < stepDt) return;
        st.accum = Math.min(st.accum - stepDt, stepDt);

        c.fade(0.45);
        for (let r = 0; r < HW_ROWS; r++) {
            for (let col = 0; col < ACTIVE_COLS; col++) {
                if (st.grid[r][col]) {
                    const hue = (0.52 - Math.min(st.age[r][col], 12) * 0.04);
                    const [cr, cg, cb] = hsvToRgb(hue, 0.9, 1.0);
                    c.setPixel(r, col, cr, cg, cb);
                }
            }
        }

        const nxt = Array.from({ length: HW_ROWS }, () => new Uint8Array(ACTIVE_COLS));
        let alive = 0;
        for (let r = 0; r < HW_ROWS; r++) {
            for (let col = 0; col < ACTIVE_COLS; col++) {
                let n = 0;
                for (let dr = -1; dr <= 1; dr++) {
                    for (let dc = -1; dc <= 1; dc++) {
                        if (dr === 0 && dc === 0) continue;
                        n += st.grid[(r + dr + HW_ROWS) % HW_ROWS][(col + dc + ACTIVE_COLS) % ACTIVE_COLS];
                    }
                }
                if (st.grid[r][col]) {
                    if (n === 2 || n === 3) {
                        nxt[r][col] = 1;
                        st.age[r][col] = Math.min(255, st.age[r][col] + 1);
                        alive++;
                    } else {
                        st.age[r][col] = 0;
                    }
                } else if (n === 3) {
                    nxt[r][col] = 1;
                    st.age[r][col] = 1;
                    alive++;
                }
            }
        }

        const hash = nxt.map(row => row.join('')).join('|');
        if (alive < 4 || st.history.includes(hash)) {
            this._initEffectState('game_of_life');
        } else {
            st.history.push(hash);
            if (st.history.length > 6) st.history.shift();
            st.grid = nxt;
        }
        const [sr, sg, sb] = hsvToRgb(0.55 - (alive / (HW_ROWS * ACTIVE_COLS)) * 0.4, 0.8, 0.5);
        c.fillSide(sr, sg, sb);
    }

    _stepMatrixRain(c, dt) {
        const st = this._state;
        st.accum += dt;
        const stepDt = 1 / 38;
        if (st.accum < stepDt) return;
        st.accum = Math.min(st.accum - stepDt, stepDt);

        c.fade(0.75);
        c.fillSide(0, 48, 8);

        for (const d of st.drops) {
            d.row += d.speed * stepDt;
            const headR = Math.floor(d.row);
            if (headR - d.length >= HW_ROWS) {
                d.row = randRange(-4.5, -0.8);
                d.speed = randRange(3.0, 6.8);
            } else {
                for (let i = 0; i < d.length; i++) {
                    const r = headR - i;
                    if (r >= 0 && r < HW_ROWS) {
                        if (i === 0) {
                            c.setPixel(r, d.col, 180, 255, 190);
                        } else {
                            const f = (d.length - i) / d.length;
                            c.setPixel(r, d.col, 0, 220 * f, 55 * f);
                        }
                    }
                }
            }
        }

        const aliveBursts = [];
        for (const b of st.bursts) {
            b.r += b.vel * stepDt;
            b.life *= 0.90;
            const ri = Math.floor(b.r);
            if (ri >= 0 && ri < HW_ROWS && b.col >= 0 && b.col < ACTIVE_COLS) {
                const v = 255 * b.life;
                c.addPixel(ri, b.col, v, v, v);
            }
            if (b.r < HW_ROWS + 1 && b.life > 0.05) {
                aliveBursts.push(b);
            } else {
                c.splashBoundary(b.col, 0.9, [0, 255, 70]);
            }
        }
        st.bursts = aliveBursts;
        c.syncSideFromMatrix();
    }

    _stepCircadian(c, elapsed) {
        let c1, c2;
        if (this.params.circadianMode && this.params.circadianMode !== 'auto') {
            c1 = hexToRgbArr(this.params.circadianColor1 || '#00b4ff');
            c2 = hexToRgbArr(this.params.circadianColor2 || '#8ce6ff');
        } else {
            const d = new Date();
            const hour = d.getHours() + d.getMinutes() / 60.0;
            if (hour >= 6.0 && hour < 11.0) {
                c1 = [255, 120, 50]; c2 = [255, 190, 80];
            } else if (hour >= 11.0 && hour < 17.0) {
                c1 = [0, 180, 255]; c2 = [140, 230, 255];
            } else if (hour >= 17.0 && hour < 21.0) {
                c1 = [170, 40, 220]; c2 = [255, 90, 20];
            } else {
                c1 = [180, 45, 0]; c2 = [60, 15, 0];
            }
        }

        const breath = Math.sin(elapsed * ((Math.PI * 2.0) / 8.0) - Math.PI * 0.5) * 0.5 + 0.5;
        for (let r = 0; r < HW_ROWS; r++) {
            const wr = 1.0 - (r / 5.0) * 0.3;
            for (let col = 0; col < ACTIVE_COLS; col++) {
                const wc = Math.sin((col / 15.0) * Math.PI);
                const intensity = breath * (0.35 + 0.65 * wc * wr);
                const rgb = lerpColor(c1, c2, wc);
                c.setPixel(r, col, rgb[0] * intensity, rgb[1] * intensity, rgb[2] * intensity);
            }
        }
        c.syncSideFromMatrix();
    }

    _stepScrollText(c, elapsed) {
        const msg = (this.params.text || 'KB916L PRO').trim() || 'KB916L PRO';
        const fg = hexToRgbArr(this.params.textColor);
        const rainbow = !!this.params.textRainbow;

        c.clear();

        const upper = trUpper(msg);
        const cols = [];
        for (let chIdx = 0; chIdx < upper.length; chIdx++) {
            const glyph = FONT_5H[upper[chIdx]] || FONT_5H[' '];
            const width = glyph[0].length;
            for (let cx = 0; cx < width; cx++) {
                let mask = 0;
                for (let r = 0; r < 5; r++) {
                    if (glyph[r][cx] === '1') mask |= (1 << r);
                }
                cols.push([mask, chIdx]);
            }
            cols.push([0, chIdx]);
        }

        const textW = Math.max(1, cols.length);
        const viewW = 16.0;
        const totalSpan = viewW + textW + 3.0;
        const scroll = ((elapsed * 5.2) % totalSpan + totalSpan) % totalSpan;
        const textOriginX = viewW - scroll;

        for (let r = 0; r < 5; r++) {
            const rowBit = 1 << r;
            for (let col = 0; col < ACTIVE_COLS; col++) {
                const physX = KEY_PHYS_X[r][col];
                if (physX < 0) continue;
                const sampleX = physX - textOriginX;
                if (sampleX < -1.0 || sampleX >= textW + 1.0) continue;

                const x0 = Math.floor(sampleX);
                const frac = sampleX - x0;
                const c0 = (x0 >= 0 && x0 < cols.length) ? cols[x0] : null;
                const c1 = (x0 + 1 >= 0 && x0 + 1 < cols.length) ? cols[x0 + 1] : null;
                const v0 = c0 && (c0[0] & rowBit) ? 1.0 : 0.0;
                const v1 = c1 && (c1[0] & rowBit) ? 1.0 : 0.0;
                const rawA = v0 * (1.0 - frac) + v1 * frac;

                if (rawA > 0.06) {
                    const a = Math.min(1.0, Math.pow(rawA, 0.78));
                    const chIdx = (v1 > v0 && c1) ? c1[1] : (c0 ? c0[1] : 0);
                    const base = rainbow ? hsvToRgb(elapsed * 0.18 + chIdx * 0.13, 0.95, 1.0) : fg;
                    c.setPixel(r, col, base[0] * a, base[1] * a, base[2] * a);
                }
            }
        }

        const accent = rainbow ? hsvToRgb(elapsed * 0.18, 0.95, 1.0) : fg;
        const pulse = 0.10 + 0.05 * Math.sin(elapsed * 2.0);
        for (let col = 0; col < ACTIVE_COLS; col++) {
            c.setPixel(5, col, accent[0] * pulse, accent[1] * pulse, accent[2] * pulse);
        }
        c.fillSide(accent[0] * 0.25, accent[1] * 0.25, accent[2] * 0.25);
    }

    _stepSnakeFlow(c, dt, elapsed) {
        c.fade(Math.pow(0.84, dt * 40));
        const pal = PALETTES[this.params.palette] || PALETTES.CYBERPUNK;
        const stepCols = dt * 13.5;
        const snakes = this._state.snakes || [];

        for (const s of snakes) {
            if (s.right) {
                s.col += stepCols;
                if (s.col >= ACTIVE_COLS - 1) {
                    s.col = ACTIVE_COLS - 1;
                    s.right = false;
                    if (s.down) {
                        if (s.row + 1 < HW_ROWS) s.row++;
                        else { s.down = false; s.row = HW_ROWS - 2; }
                    } else if (s.row > 0) {
                        s.row--;
                    } else {
                        s.down = true;
                        s.row = 1;
                    }
                }
            } else {
                s.col -= stepCols;
                if (s.col <= 0) {
                    s.col = 0;
                    s.right = true;
                    if (s.down) {
                        if (s.row + 1 < HW_ROWS) s.row++;
                        else { s.down = false; s.row = HW_ROWS - 2; }
                    } else if (s.row > 0) {
                        s.row--;
                    } else {
                        s.down = true;
                        s.row = 1;
                    }
                }
            }

            const tPal = ((elapsed * 0.22 + s.hueOff) % 1.0 + 1.0) % 1.0;
            const bodyRgb = samplePalette(pal, tPal);
            const headRgb = lerpColor(bodyRgb, [255, 255, 255], 0.45);
            c.setPixelSub(s.row, s.col, headRgb[0], headRgb[1], headRgb[2]);
            const tailC = s.right ? Math.max(0, s.col - 0.85) : Math.min(ACTIVE_COLS - 1, s.col + 0.85);
            c.setPixelSub(s.row, tailC, bodyRgb[0], bodyRgb[1], bodyRgb[2]);
            if (s.col <= 1.2) c.splashBoundary(s.col, 0.75, bodyRgb);
        }
    }

    _stepLakeRipple(c, dt, elapsed) {
        c.fade(Math.pow(0.74, dt * 40));
        const st = this._state;
        if (!st.drops) st.drops = [];

        if (elapsed - (st.lastDropAt ?? -10) > 2.8) {
            st.lastDropAt = elapsed;
            if (st.drops.length >= 6) st.drops.shift();
            st.drops.push({
                r: 1 + Math.floor(Math.random() * (HW_ROWS - 2)),
                c: 2 + Math.floor(Math.random() * (ACTIVE_COLS - 4)),
                rad: 0.0,
                maxRad: 16.5,
                hue: (elapsed * 0.22 + Math.random() * 0.3) % 1.0
            });
        }

        const alive = [];
        for (const d of st.drops) {
            d.rad += dt * 11.5;
            if (d.rad < d.maxRad) {
                const fade = Math.pow(1.0 - d.rad / d.maxRad, 0.85);
                const col = hsvToRgb((d.hue + d.rad * 0.032) % 1.0, 0.95, 1.0);
                for (let r = 0; r < HW_ROWS; r++) {
                    for (let colIdx = 0; colIdx < ACTIVE_COLS; colIdx++) {
                        const dist = Math.hypot(colIdx - d.c, (r - d.r) * 1.85);
                        const diff = Math.abs(dist - d.rad);
                        if (diff < 1.15) {
                            const a = (1.0 - diff / 1.15) * fade;
                            c.addPixel(r, colIdx, col[0] * a, col[1] * a, col[2] * a);
                            if (colIdx === 0 && a > 0.25) c.splashBoundary(0, a * 0.65, col);
                        }
                    }
                }
                alive.push(d);
            }
        }
        st.drops = alive;
    }

    _stepMirrorShimmer(c, elapsed) {
        const pal = PALETTES[this.params.palette] || PALETTES.CYBERPUNK;
        const tau = Math.PI * 2.0;
        for (let r = 0; r < HW_ROWS; r++) {
            const isBottom = r >= 3;
            for (let col = 0; col < ACTIVE_COLS; col++) {
                const u = col / (ACTIVE_COLS - 1.0);
                const mirrorU = isBottom ? (1.0 - u) : u;
                const colorT = ((mirrorU * 0.55 + elapsed * 0.26) % 1.0 + 1.0) % 1.0;
                const breathPhase = (mirrorU * 1.15 + elapsed * 0.55) * tau;
                const breath = 0.14 + 0.86 * Math.pow(Math.sin(breathPhase) * 0.5 + 0.5, 1.35);
                const base = samplePalette(pal, colorT);
                c.setPixel(r, col, base[0] * breath, base[1] * breath, base[2] * breath);
            }
        }
        c.syncSideFromMatrix();
    }

    _stepHeartbeatPulse(c, elapsed) {
        const curve = [
            1.00, 0.82, 0.56, 0.35, 0.21, 0.14,
            0.72, 0.54, 0.36, 0.23, 0.15, 0.11,
            0.08, 0.07, 0.07, 0.07, 0.07, 0.07,
            0.07, 0.07, 0.07, 0.07, 0.07, 0.07
        ];
        const sampleHeart = (phase01) => {
            const p = (((phase01 % 1.0) + 1.0) % 1.0) * curve.length;
            const i0 = Math.floor(p) % curve.length;
            const i1 = (i0 + 1) % curve.length;
            const f = p - Math.floor(p);
            return curve[i0] * (1.0 - f) + curve[i1] * f;
        };

        const palName = this.params.palette || 'CYBERPUNK';
        const pal = PALETTES[palName] || PALETTES.CYBERPUNK;
        const basePhase = elapsed * 1.10;

        for (let r = 0; r < HW_ROWS; r++) {
            for (let col = 0; col < ACTIVE_COLS; col++) {
                const dist = Math.hypot(col - 7.5, (r - 2.5) * 1.5) / 9.0;
                const beatVal = sampleHeart(basePhase - dist * 0.12);
                const rgb = palName === 'LAVA'
                    ? lerpColor([160, 5, 18], [255, 65, 95], beatVal)
                    : samplePalette(pal, Math.min(1.0, Math.max(0.0, 0.20 + beatVal * 0.68)));
                c.setPixel(r, col, rgb[0] * beatVal, rgb[1] * beatVal, rgb[2] * beatVal);
            }
        }

        const barVal = sampleHeart(basePhase);
        const barRgb = palName === 'LAVA'
            ? lerpColor([160, 5, 18], [255, 65, 95], barVal)
            : samplePalette(pal, Math.min(1.0, Math.max(0.0, 0.25 + barVal * 0.65)));
        const lvl = Math.max(0.08, Math.min(1.0, barVal)) * BAR_LEDS;
        for (let i = 0; i < BAR_LEDS; i++) {
            const idx = BAR_LEDS - 1 - i;
            if (lvl >= i + 1) c.setSidePixel(idx, barRgb[0], barRgb[1], barRgb[2]);
            else if (lvl > i) {
                const m = lerpColor([10, 2, 6], barRgb, lvl - i);
                c.setSidePixel(idx, m[0], m[1], m[2]);
            } else c.setSidePixel(idx, 10, 2, 6);
        }
    }

    _stepThunderstorm(c, dt, elapsed) {
        const st = this._state;
        if (!st.drops) {
            st.drops = Array.from({ length: 8 }, (_, i) => ({ r: randRange(-3, 5), col: i * 2, spd: randRange(4.5, 8.5) }));
            st.flash = 0; st.boltCol = 7; st.nextBolt = 1.2;
        }
        for (let r = 0; r < HW_ROWS; r++) {
            for (let col = 0; col < ACTIVE_COLS; col++) {
                const wave = (Math.sin(col * 0.4 + elapsed * 0.8) * 0.5 + 0.5) * 14;
                c.setPixel(r, col, 3, (8 + wave * 0.6) | 0, (24 + wave) | 0);
            }
        }
        for (const d of st.drops) {
            d.r += d.spd * dt;
            if (d.r >= HW_ROWS + 1) {
                d.r = randRange(-3.5, -0.5);
                d.col = Math.floor(Math.random() * ACTIVE_COLS);
                d.spd = randRange(4.5, 8.5);
            }
            const ri = Math.floor(d.r);
            if (ri >= 0 && ri < HW_ROWS) {
                c.addPixel(ri, d.col, 24, 85, 160);
                if (ri > 0) c.addPixel(ri - 1, d.col, 8, 35, 80);
            }
        }
        if (elapsed >= st.nextBolt) {
            st.flash = 1.0;
            st.boltCol = 1 + Math.floor(Math.random() * (ACTIVE_COLS - 2));
            st.nextBolt = elapsed + randRange(1.6, 4.4);
        }
        if (st.flash > 0.02) {
            const f = st.flash;
            const bc = st.boltCol;
            for (let r = 0; r < HW_ROWS; r++) {
                const zig = (r % 2 === 0) ? 0 : (bc % 2 === 0 ? 1 : -1);
                const cm = Math.max(0, Math.min(ACTIVE_COLS - 1, bc + zig));
                c.addPixel(r, cm, 245 * f, 250 * f, 255 * f);
                for (const dc of [-2, -1, 1, 2]) {
                    const fo = Math.abs(dc) === 1 ? 0.45 : 0.18;
                    c.addPixel(r, cm + dc, 140 * f * fo, 195 * f * fo, 255 * f * fo);
                }
            }
            c.fillSide((180 * f) | 0, (215 * f) | 0, (255 * f) | 0);
            st.flash *= Math.max(0, 1.0 - dt * 6.5);
        } else {
            c.fillSide(6, 16, 42);
        }
    }

    _stepDvdBounce(c, dt, elapsed) {
        c.fade(Math.pow(0.76, dt * 40));
        const st = this._state;
        if (st.r === undefined) { st.r = 1.5; st.c = 4.0; st.vr = 3.2; st.vc = 6.4; st.hue = 0.05; st.cornerFlash = 0; }
        st.r += st.vr * dt;
        st.c += st.vc * dt;
        let hitR = false, hitC = false;
        const maxR = HW_ROWS - 2, maxC = ACTIVE_COLS - 3;
        if (st.r <= 0) { st.r = 0; st.vr = Math.abs(st.vr); hitR = true; }
        else if (st.r >= maxR) { st.r = maxR; st.vr = -Math.abs(st.vr); hitR = true; }
        if (st.c <= 0) { st.c = 0; st.vc = Math.abs(st.vc); hitC = true; }
        else if (st.c >= maxC) { st.c = maxC; st.vc = -Math.abs(st.vc); hitC = true; }
        if (hitR || hitC) {
            st.hue = (st.hue + 0.19) % 1.0;
            if (hitR && hitC) st.cornerFlash = 1.0;
        }
        if (st.cornerFlash > 0.02) {
            const f = st.cornerFlash;
            const party = hsvToRgb((elapsed * 2.5) % 1.0, 0.9, 1.0);
            for (let r = 0; r < HW_ROWS; r++) {
                for (let col = 0; col < ACTIVE_COLS; col++) {
                    c.addPixel(r, col, party[0] * f * 0.75, party[1] * f * 0.75, party[2] * f * 0.75);
                }
            }
            st.cornerFlash = Math.max(0, st.cornerFlash - dt * 1.4);
        }
        const rgb = hsvToRgb(st.hue, 0.95, 1.0);
        for (let dr = 0; dr < 2; dr++) {
            for (let dc = 0; dc < 3; dc++) {
                c.setPixelSub(st.r + dr, st.c + dc, rgb[0], rgb[1], rgb[2]);
            }
        }
        c.fillSide(rgb[0] >> 1, rgb[1] >> 1, rgb[2] >> 1);
    }

    _stepCustomPainter(c) {
        c.clear();
        const data = this.params.customColors;
        if (data && data.length >= HW_ROWS * ACTIVE_COLS * 3) {
            for (let r = 0; r < HW_ROWS; r++) {
                for (let col = 0; col < ACTIVE_COLS; col++) {
                    const i = (r * ACTIVE_COLS + col) * 3;
                    c.setPixel(r, col, data[i], data[i + 1], data[i + 2]);
                }
            }
        }
        c.syncSideFromMatrix();
    }
}
