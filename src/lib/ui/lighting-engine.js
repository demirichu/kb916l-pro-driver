// js/ui/lighting-engine.js

function hexToRgb(hex) {
    if (!hex || typeof hex !== 'string') return { r: 0, g: 240, b: 255 };
    const clean = hex.replace('#', '');
    return {
        r: parseInt(clean.substring(0, 2), 16) || 0,
        g: parseInt(clean.substring(2, 4), 16) || 0,
        b: parseInt(clean.substring(4, 6), 16) || 0
    };
}

function hslToRgb(h, s = 1, l = 0.5) {
    h = ((h % 1) + 1) % 1;
    const hue2rgb = (p, q, t) => {
        if (t < 0) t += 1;
        if (t > 1) t -= 1;
        if (t < 1 / 6) return p + (q - p) * 6 * t;
        if (t < 1 / 2) return q;
        if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
        return p;
    };
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    return {
        r: Math.round(hue2rgb(p, q, h + 1 / 3) * 255),
        g: Math.round(hue2rgb(p, q, h) * 255),
        b: Math.round(hue2rgb(p, q, h - 1 / 3) * 255)
    };
}

function lerpRgb(a, b, t) {
    const k = Math.max(0, Math.min(1, t));
    return {
        r: Math.round(a.r + (b.r - a.r) * k),
        g: Math.round(a.g + (b.g - a.g) * k),
        b: Math.round(a.b + (b.b - a.b) * k)
    };
}

function scaleRgb(c, factor) {
    return {
        r: Math.max(0, Math.min(255, Math.round(c.r * factor))),
        g: Math.max(0, Math.min(255, Math.round(c.g * factor))),
        b: Math.max(0, Math.min(255, Math.round(c.b * factor)))
    };
}

export class LightingEngine {
    constructor() {
        this.zones = {
            0: {
                mode: 2,
                brightness: 4,
                speed: 3,
                primaryColor: '#00f0ff',
                secondaryColor: '#ff0055',
                direction: 0,
                fullColor: true
            },
            1: {
                mode: 2,
                brightness: 4,
                speed: 3,
                primaryColor: '#00f0ff',
                secondaryColor: '#ff0055',
                direction: 0,
                fullColor: true
            }
        };

        this.pulses = [];
        this.autoRippleLast = 0;
        this.recentPressTimestamps = [];
        this.twinkleSeeds = new Map();
    }

    setZoneConfig(zone, cfg) {
        if (!this.zones[zone]) return;
        this.zones[zone] = { ...this.zones[zone], ...cfg };
    }

    getZoneConfig(zone) {
        return { ...this.zones[zone] };
    }

    triggerKey(key) {
        if (!key) return;
        const now = performance.now() * 0.001;
        this.pulses.push({
            x: key.x + key.w * 0.5,
            y: key.y + key.h * 0.5,
            row: key.row,
            id: key.id,
            t0: now,
            hue: Math.random()
        });
        if (this.pulses.length > 24) {
            this.pulses.shift();
        }
        this.recentPressTimestamps.push(now);
        if (this.recentPressTimestamps.length > 32) {
            this.recentPressTimestamps.shift();
        }
    }

    _prunePulses(now) {
        this.pulses = this.pulses.filter(p => (now - p.t0) < 2.2);
        this.recentPressTimestamps = this.recentPressTimestamps.filter(ts => (now - ts) < 1.8);
    }

    _speedFactor(speed) {
        return 0.35 + (Math.max(0, Math.min(4, speed)) * 0.35);
    }

    computeZone0KeyColor(key, nowSec, bounds) {
        const cfg = this.zones[0];
        const brightScale = Math.max(0, Math.min(4, cfg.brightness)) / 4;
        if (brightScale <= 0) return { r: 0, g: 0, b: 0, alpha: 0 };

        const pri = hexToRgb(cfg.primaryColor);
        const sec = hexToRgb(cfg.secondaryColor);
        const spd = this._speedFactor(cfg.speed);
        const nx = (key.x + key.w * 0.5) / bounds.widthU;
        const ny = (key.y + key.h * 0.5) / bounds.heightU;

        let color = pri;
        const mode = Number(cfg.mode);

        if (mode === 0 || mode === 10) {
            // Sabit / Özel Katman
            color = pri;
        } else if (mode === 1) {
            // Nefes Alma
            const wave = 0.5 + 0.5 * Math.sin(nowSec * spd * 2.1);
            if (cfg.fullColor) {
                const hue = (nowSec * spd * 0.14) % 1;
                color = scaleRgb(hslToRgb(hue), 0.2 + 0.8 * wave);
            } else {
                color = lerpRgb(sec, pri, wave);
            }
        } else if (mode === 2) {
            // Gökkuşağı Dalgası (0..6)
            let coord = -nx;
            const d = Number(cfg.direction) || 0;
            if (d === 0) coord = -nx;                                    // Sağa
            else if (d === 1) coord = nx;                                // Sola
            else if (d === 2) coord = ny;                                // Yukarı
            else if (d === 3) coord = -ny;                               // Aşağı
            else if (d === 4) coord = -Math.abs(nx - 0.5) * 2;           // Dışa
            else if (d === 5) coord = Math.abs(nx - 0.5) * 2;            // İçe
            else if (d === 6) coord = -(Math.abs(nx - 0.5) * 1.4 + ny * 0.7); // V Akış

            const phase = coord * 0.85 + nowSec * spd * 0.45;
            if (cfg.fullColor) {
                color = hslToRgb(phase);
            } else {
                const mix = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
                color = lerpRgb(sec, pri, mix);
            }
        } else if (mode === 3) {
            // Neon Döngü
            const phase = nowSec * spd * 0.25;
            color = cfg.fullColor
                ? hslToRgb(phase)
                : lerpRgb(sec, pri, 0.5 + 0.5 * Math.sin(phase * Math.PI * 2));
        } else if (mode === 4) {
            // Radar Tarama (6: Saat Yönü, 7: Saat Yönü Tersi)
            const dx = nx - 0.5;
            const dy = (ny - 0.5) * 0.7;
            const angle = (Math.atan2(dy, dx) / (Math.PI * 2)) + 0.5;
            const t = nowSec * spd * 0.45;
            const isCcw = Number(cfg.direction) === 7;
            const trailDist = isCcw
                ? (((angle + t) % 1) + 1) % 1
                : (((t - angle) % 1) + 1) % 1;
            const intensity = 1 - trailDist;

            if (cfg.fullColor) {
                color = hslToRgb(trailDist);
            } else {
                color = lerpRgb(sec, pri, Math.pow(intensity, 2.2));
            }
        } else if (mode === 6) {
            // Tepkili Tuş
            let intensity = 0;
            let hitHue = 0;
            for (const p of this.pulses) {
                if (p.id === key.id) {
                    const age = (nowSec - p.t0) * spd * 1.1;
                    if (age < 1) {
                        intensity = Math.max(intensity, 1 - age);
                        hitHue = p.hue;
                    }
                }
            }
            const activeCol = cfg.fullColor ? hslToRgb(hitHue) : pri;
            color = lerpRgb(scaleRgb(sec, 0.35), activeCol, intensity);
        } else if (mode === 7) {
            // Satır Dalgası (4: Tuştan Dışa, 5: Kenardan İçe)
            let intensity = 0;
            let hitHue = 0;
            const kx = key.x + key.w * 0.5;
            const isInward = Number(cfg.direction) === 5;
            for (const p of this.pulses) {
                if (p.row === key.row) {
                    const age = (nowSec - p.t0) * spd * 1.4;
                    const dist = Math.abs(kx - p.x) / bounds.widthU;
                    const target = isInward ? (1 - dist) : dist;
                    const delta = Math.abs(age - target);
                    if (delta < 0.22 && age < 1.3) {
                        const v = (1 - delta / 0.22) * Math.max(0, 1 - age * 0.7);
                        if (v > intensity) {
                            intensity = v;
                            hitHue = p.hue;
                        }
                    }
                }
            }
            const activeCol = cfg.fullColor ? hslToRgb(hitHue + nx * 0.4) : pri;
            color = lerpRgb(scaleRgb(sec, 0.3), activeCol, intensity);
        } else if (mode === 8 || mode === 14) {
            // Su Dalgası / Otomatik Halka
            if (mode === 14 && (nowSec - this.autoRippleLast) > (1.3 / spd)) {
                this.autoRippleLast = nowSec;
                this.pulses.push({
                    x: Math.random() * bounds.widthU,
                    y: Math.random() * bounds.heightU,
                    row: Math.floor(Math.random() * 6),
                    id: '__auto',
                    t0: nowSec,
                    hue: Math.random()
                });
            }
            let intensity = 0;
            let hitHue = 0;
            const kx = key.x + key.w * 0.5;
            const ky = key.y + key.h * 0.5;
            for (const p of this.pulses) {
                const age = (nowSec - p.t0) * spd * 0.9;
                const dist = Math.hypot((kx - p.x) / bounds.widthU, (ky - p.y) / bounds.widthU);
                const delta = Math.abs(age - dist);
                if (delta < 0.16 && age < 1.4) {
                    const v = (1 - delta / 0.16) * Math.max(0, 1 - age * 0.65);
                    if (v > intensity) {
                        intensity = v;
                        hitHue = p.hue;
                    }
                }
            }
            const activeCol = cfg.fullColor ? hslToRgb(hitHue + nx * 0.3) : pri;
            color = lerpRgb(scaleRgb(sec, 0.28), activeCol, intensity);
        } else if (mode === 9) {
            // Yıldız Parıltısı
            if (!this.twinkleSeeds.has(key.id)) {
                this.twinkleSeeds.set(key.id, Math.random() * 100);
            }
            const seed = this.twinkleSeeds.get(key.id);
            const spark = Math.pow(0.5 + 0.5 * Math.sin(nowSec * spd * 3.1 + seed), 5);
            const activeCol = cfg.fullColor ? hslToRgb((seed * 0.17 + nowSec * 0.08) % 1) : pri;
            color = lerpRgb(scaleRgb(sec, 0.25), activeCol, spark);
        } else if (mode === 11) {
            // Artı Yayılım
            let intensity = 0;
            let hitHue = 0;
            const kx = key.x + key.w * 0.5;
            for (const p of this.pulses) {
                const age = (nowSec - p.t0) * spd * 1.25;
                if (age < 1.0 && (p.row === key.row || Math.abs(kx - p.x) < 0.75)) {
                    const v = 1 - age;
                    if (v > intensity) {
                        intensity = v;
                        hitHue = p.hue;
                    }
                }
            }
            const activeCol = cfg.fullColor ? hslToRgb(hitHue) : pri;
            color = lerpRgb(scaleRgb(sec, 0.28), activeCol, intensity);
        } else if (mode === 12) {
            // Yazma Hızı (2: Yukarı, 3: Aşağı)
            const level = Math.min(1, this.recentPressTimestamps.length / 8);
            const isDown = Number(cfg.direction) === 3;
            const threshold = isDown ? ny : (1 - ny);
            const lit = threshold <= (level + 0.15) ? 1 : 0;
            const activeCol = cfg.fullColor ? hslToRgb(threshold * 0.7 + nowSec * 0.1) : pri;
            color = lit ? activeCol : scaleRgb(sec, 0.25);
        } else if (mode === 15) {
            // Şerit Akışı (6: Sağa, 7: Sola)
            const dir = Number(cfg.direction) === 7 ? 1 : -1;
            const stripe = ((nx + dir * nowSec * spd * 0.55 + key.row * 0.19) % 1 + 1) % 1;
            const glow = Math.pow(Math.max(0, 1 - Math.abs(stripe - 0.5) * 3.2), 1.8);
            const activeCol = cfg.fullColor ? hslToRgb(nx + nowSec * 0.15) : pri;
            color = lerpRgb(scaleRgb(sec, 0.25), activeCol, glow);
        } else if (mode === 16) {
            // Havai Fişek
            let intensity = 0;
            let hitHue = 0;
            const kx = key.x + key.w * 0.5;
            const ky = key.y + key.h * 0.5;
            for (const p of this.pulses) {
                const age = (nowSec - p.t0) * spd * 1.3;
                const dist = Math.hypot(kx - p.x, ky - p.y);
                const radius = age * 4.2;
                if (Math.abs(dist - radius) < 1.1 && age < 1.0) {
                    const v = (1 - Math.abs(dist - radius) / 1.1) * (1 - age);
                    if (v > intensity) {
                        intensity = v;
                        hitHue = p.hue + dist * 0.08;
                    }
                }
            }
            const activeCol = cfg.fullColor ? hslToRgb(hitHue) : pri;
            color = lerpRgb(scaleRgb(sec, 0.22), activeCol, intensity);
        }

        const scaled = scaleRgb(color, brightScale);
        return { ...scaled, alpha: brightScale };
    }

    computeZone1LedColor(ledIndex, ledCount, nowSec) {
        const cfg = this.zones[1];
        const mode = Number(cfg.mode);
        const brightScale = Math.max(0, Math.min(4, cfg.brightness)) / 4;
        if (mode === 5 || brightScale <= 0) {
            return { r: 0, g: 0, b: 0, alpha: 0 };
        }

        const pri = hexToRgb(cfg.primaryColor);
        const sec = hexToRgb(cfg.secondaryColor);
        const spd = this._speedFactor(cfg.speed);
        const ny = ledIndex / Math.max(1, ledCount - 1);

        let color = pri;
        if (mode === 0) {
            color = pri;
        } else if (mode === 1) {
            const wave = 0.5 + 0.5 * Math.sin(nowSec * spd * 2.1);
            color = cfg.fullColor
                ? scaleRgb(hslToRgb((nowSec * spd * 0.14) % 1), 0.25 + 0.75 * wave)
                : lerpRgb(sec, pri, wave);
        } else if (mode === 2) {
            // Donanım sadece aşağı yönlü dikey dalgayı destekler
            const phase = -ny * 0.7 + nowSec * spd * 0.5;
            color = cfg.fullColor
                ? hslToRgb(phase)
                : lerpRgb(sec, pri, 0.5 + 0.5 * Math.sin(phase * Math.PI * 2));
        } else if (mode === 4) {
            const phase = nowSec * spd * 0.28;
            color = cfg.fullColor
                ? hslToRgb(phase)
                : lerpRgb(sec, pri, 0.5 + 0.5 * Math.sin(phase * Math.PI * 2));
        }

        const scaled = scaleRgb(color, brightScale);
        return { ...scaled, alpha: brightScale };
    }

    tick(nowSec) {
        this._prunePulses(nowSec);
    }
}
