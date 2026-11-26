// src/lib/games/reflex-game.js
// KB916L Pro — 6x16 Fiziksel LED Matrisi için Refleks / Aim Testi (Whack-a-Mole)

import { KB916L_KEYS } from '../config/keyboard-layout.js';

const UNSAFE_OR_MOD_IDS = new Set([
    'esc', 'fn', 'lwn', 'lct', 'lal', 'ral', 'cap', 'tab',
    'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f10', 'f11', 'f12'
]);

const ALPHA_KEYS = KB916L_KEYS.filter(k =>
    k.scancode >= 0x04 && k.scancode <= 0x1D && k.ledRow != null && k.ledCol != null
);

const ALPHANUM_KEYS = KB916L_KEYS.filter(k =>
    ((k.scancode >= 0x04 && k.scancode <= 0x1D) || (k.scancode >= 0x1E && k.scancode <= 0x27)) &&
    k.ledRow != null && k.ledCol != null
);

const FULL_SAFE_KEYS = KB916L_KEYS.filter(k =>
    k.scancode != null && k.ledRow != null && k.ledCol != null && !UNSAFE_OR_MOD_IDS.has(k.id)
);

const KEY_BY_SCANCODE = new Map();
for (const k of KB916L_KEYS) {
    if (k.scancode != null) KEY_BY_SCANCODE.set(k.scancode, k);
}

const SPRINT_TARGET_COUNT = 30;
const RUSH_DURATION_MS = 30000;

export class ReflexGame {
    constructor(onStateChange = null) {
        this.onStateChange = onStateChange;
        this.status = 'idle'; // 'idle' | 'playing' | 'finished'
        this.mode = 'sprint30'; // 'sprint30' | 'rush30'
        this.area = 'alpha'; // 'alpha' | 'alphanum' | 'full'

        this.target = null;
        this.targetSpawnedAt = 0;
        this.startedAt = 0;
        this.finishedAt = 0;
        this.remainingMs = RUSH_DURATION_MS;

        this.hits = 0;
        this.misses = 0;
        this.streak = 0;
        this.maxStreak = 0;
        this.score = 0;

        this.lastMs = 0;
        this.bestMs = 0;
        this.totalReactionMs = 0;

        this.bestAvgSprint = this._loadNum('kb916_reflex_best_avg', 0);
        this.bestRushScore = this._loadNum('kb916_reflex_best_rush', 0);

        // Görsel efektler: { r, c, color:[r,g,b], bornAt, durationMs }
        this.flashes = [];
        this.barFlash = 0;
    }

    _loadNum(key, fallback) {
        try {
            const v = parseInt(localStorage.getItem(key) || '', 10);
            return Number.isFinite(v) && v >= 0 ? v : fallback;
        } catch {
            return fallback;
        }
    }

    _saveNum(key, val) {
        try { localStorage.setItem(key, String(Math.round(val))); } catch {}
    }

    _notify() {
        if (this.onStateChange) this.onStateChange(this.getSnapshot());
    }

    _pool() {
        if (this.area === 'alphanum') return ALPHANUM_KEYS;
        if (this.area === 'full') return FULL_SAFE_KEYS;
        return ALPHA_KEYS;
    }

    getSnapshot() {
        const total = this.hits + this.misses;
        const avgMs = this.hits > 0 ? Math.round(this.totalReactionMs / this.hits) : 0;
        const accuracy = total > 0 ? Math.round((this.hits / total) * 100) : 100;
        return {
            status: this.status,
            mode: this.mode,
            area: this.area,
            hits: this.hits,
            misses: this.misses,
            targetGoal: SPRINT_TARGET_COUNT,
            streak: this.streak,
            maxStreak: this.maxStreak,
            score: this.score,
            lastMs: this.lastMs,
            avgMs,
            bestMs: this.bestMs,
            accuracy,
            remainingSec: Math.max(0, this.remainingMs / 1000),
            bestAvgSprint: this.bestAvgSprint,
            bestRushScore: this.bestRushScore,
            targetLabel: this.target ? (this.target.label || this.target.id.toUpperCase()) : '-'
        };
    }

    setOptions({ mode, area } = {}) {
        if (mode === 'sprint30' || mode === 'rush30') this.mode = mode;
        if (area === 'alpha' || area === 'alphanum' || area === 'full') this.area = area;
        if (this.status === 'playing') {
            this.start();
        } else {
            this._notify();
        }
    }

    start() {
        const now = performance.now();
        this.status = 'playing';
        this.startedAt = now;
        this.finishedAt = 0;
        this.remainingMs = RUSH_DURATION_MS;
        this.hits = 0;
        this.misses = 0;
        this.streak = 0;
        this.maxStreak = 0;
        this.score = 0;
        this.lastMs = 0;
        this.bestMs = 0;
        this.totalReactionMs = 0;
        this.flashes = [];
        this.barFlash = 0;
        this._spawnNext(now);
        this._notify();
    }

    stop() {
        this.status = 'idle';
        this.target = null;
        this.flashes = [];
        this._notify();
    }

    _spawnNext(nowMs) {
        const pool = this._pool();
        if (!pool.length) return;
        let pick = pool[Math.floor(Math.random() * pool.length)];
        if (pool.length > 1 && this.target && pick.id === this.target.id) {
            const idx = pool.indexOf(pick);
            pick = pool[(idx + 1 + Math.floor(Math.random() * (pool.length - 1))) % pool.length];
        }
        this.target = pick;
        this.targetSpawnedAt = nowMs;
    }

    handleKeyPress(scancode, nowMs = performance.now()) {
        if (this.status !== 'playing' || !this.target) return false;

        if (scancode === this.target.scancode) {
            const reaction = Math.max(1, Math.round(nowMs - this.targetSpawnedAt));
            this.hits += 1;
            this.streak += 1;
            if (this.streak > this.maxStreak) this.maxStreak = this.streak;
            this.lastMs = reaction;
            this.totalReactionMs += reaction;
            if (this.bestMs === 0 || reaction < this.bestMs) this.bestMs = reaction;

            const speedBonus = Math.max(0, Math.round((600 - reaction) * 0.25));
            this.score += 100 + Math.min(150, this.streak * 10) + speedBonus;
            this.barFlash = 1.0;

            this.flashes.push({
                r: this.target.ledRow,
                c: this.target.ledCol,
                color: [16, 255, 130],
                bornAt: nowMs,
                durationMs: 260,
                ring: true
            });

            if (this.mode === 'sprint30' && this.hits >= SPRINT_TARGET_COUNT) {
                this._finish(nowMs);
            } else {
                this._spawnNext(nowMs);
                this._notify();
            }
            return true;
        }

        // Yanlış tuş
        this.misses += 1;
        this.streak = 0;
        const pressedKey = KEY_BY_SCANCODE.get(scancode);
        if (pressedKey && pressedKey.ledRow != null && pressedKey.ledCol != null) {
            this.flashes.push({
                r: pressedKey.ledRow,
                c: pressedKey.ledCol,
                color: [255, 28, 45],
                bornAt: nowMs,
                durationMs: 240,
                ring: false
            });
        }
        this._notify();
        return false;
    }

    _finish(nowMs) {
        this.status = 'finished';
        this.finishedAt = nowMs;
        this.target = null;

        if (this.mode === 'sprint30' && this.hits > 0) {
            const avg = Math.round(this.totalReactionMs / this.hits);
            if (this.bestAvgSprint === 0 || avg < this.bestAvgSprint) {
                this.bestAvgSprint = avg;
                this._saveNum('kb916_reflex_best_avg', avg);
            }
        } else if (this.mode === 'rush30') {
            if (this.score > this.bestRushScore) {
                this.bestRushScore = this.score;
                this._saveNum('kb916_reflex_best_rush', this.score);
            }
        }
        this._notify();
    }

    tick(nowMs) {
        this.barFlash = Math.max(0, this.barFlash - 0.08);
        if (this.flashes.length) {
            this.flashes = this.flashes.filter(f => (nowMs - f.bornAt) < f.durationMs);
        }

        if (this.status === 'playing' && this.mode === 'rush30') {
            const prevSec = Math.ceil(this.remainingMs / 100);
            this.remainingMs = Math.max(0, RUSH_DURATION_MS - (nowMs - this.startedAt));
            if (this.remainingMs <= 0) {
                this._finish(nowMs);
            } else if (Math.ceil(this.remainingMs / 100) !== prevSec) {
                this._notify();
            }
        }
    }

    renderToCanvas(canvas, nowMs) {
        const t = nowMs * 0.001;
        canvas.clear();

        // Oyun alanı rehberi: aktif havuzdaki tuşlara çok silik koyu mavi zemin
        if (this.status === 'playing') {
            const pool = this._pool();
            for (const k of pool) {
                canvas.setPixel(k.ledRow, k.ledCol, 5, 11, 20);
            }
        } else if (this.status === 'finished') {
            const age = (nowMs - this.finishedAt) * 0.001;
            const wave = 0.55 + 0.45 * Math.sin(age * 4.5);
            for (const k of ALPHA_KEYS) {
                canvas.setPixel(k.ledRow, k.ledCol, (18 * wave) | 0, (190 * wave) | 0, (110 * wave) | 0);
            }
            canvas.fillSide((30 * wave) | 0, (235 * wave) | 0, (130 * wave) | 0);
            return;
        }

        // Vuruş & hata flaşları
        for (const f of this.flashes) {
            const k = 1.0 - (nowMs - f.bornAt) / f.durationMs;
            if (k <= 0) continue;
            canvas.addPixel(f.r, f.c, f.color[0] * k, f.color[1] * k, f.color[2] * k);
            if (f.ring) {
                const halo = k * 0.38;
                for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
                    canvas.addPixel(f.r + dr, f.c + dc, f.color[0] * halo, f.color[1] * halo, f.color[2] * halo);
                }
            }
        }

        // Aktif hedef tuş: parlak nabızlı cyan -> bekledikçe amber/kızıl uyarısı
        if (this.status === 'playing' && this.target) {
            const waitSec = (nowMs - this.targetSpawnedAt) * 0.001;
            const pulse = 0.80 + 0.20 * Math.sin(t * 14.0);
            let r, g, b;
            if (waitSec < 0.45) {
                r = 0; g = 245 * pulse; b = 255 * pulse;
            } else if (waitSec < 0.9) {
                r = 255 * pulse; g = 180 * pulse; b = 20;
            } else {
                r = 255 * pulse; g = 60 * pulse; b = 35;
            }
            canvas.setPixel(this.target.ledRow, this.target.ledCol, r | 0, g | 0, b | 0);
        }

        // Sol 5 LED Bar: Sprint'te ilerleme, Rush'ta kalan süre
        const ratio = this.mode === 'sprint30'
            ? Math.min(1.0, this.hits / SPRINT_TARGET_COUNT)
            : Math.max(0.0, this.remainingMs / RUSH_DURATION_MS);
        const lit = ratio * 5.0;
        const br = (20 + this.barFlash * 220) | 0;
        const bg = (210 + this.barFlash * 45) | 0;
        const bb = (255) | 0;
        for (let i = 0; i < 5; i++) {
            const idx = 4 - i;
            if (lit >= i + 1) {
                canvas.setSidePixel(idx, br, bg, bb);
            } else if (lit > i) {
                const frac = lit - i;
                canvas.setSidePixel(idx, (br * frac) | 0, (bg * frac) | 0, (bb * frac) | 0);
            } else {
                canvas.setSidePixel(idx, 6, 12, 22);
            }
        }
    }
}
