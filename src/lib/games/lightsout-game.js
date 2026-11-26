// src/lib/games/lightsout-game.js
// KB916L Pro — Lights Out Bulmaca (Satır 1..4, Sütun 3..8 = 4x6 Orta Blok)

import { KB916L_KEYS } from '../config/keyboard-layout.js';

const R0 = 1, R1 = 4; // 4 satır
const C0 = 3, C1 = 8; // 6 sütun
const ROWS = R1 - R0 + 1;
const COLS = C1 - C0 + 1;

const KEY_BY_SCANCODE = new Map();
for (const k of KB916L_KEYS) {
    if (k.scancode != null && k.ledRow != null && k.ledCol != null) {
        KEY_BY_SCANCODE.set(k.scancode, k);
    }
}

export class LightsOutGame {
    constructor(onStateChange = null) {
        this.onStateChange = onStateChange;
        this.status = 'idle'; // 'idle' | 'playing' | 'won'
        this.level = 1;
        this.moves = 0;
        this.bestLevel = this._loadBest();
        this.grid = Array.from({ length: ROWS }, () => new Uint8Array(COLS));
        this.wonAt = 0;
    }

    _loadBest() {
        try { return Math.max(1, parseInt(localStorage.getItem('kb916_lightsout_best') || '1', 10) || 1); }
        catch { return 1; }
    }

    _saveBest() {
        try { localStorage.setItem('kb916_lightsout_best', String(this.bestLevel)); } catch {}
    }

    _notify() {
        if (this.onStateChange) this.onStateChange(this.getSnapshot());
    }

    _litCount() {
        let n = 0;
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) n += this.grid[r][c];
        return n;
    }

    getSnapshot() {
        return {
            status: this.status,
            level: this.level,
            moves: this.moves,
            litCount: this._litCount(),
            bestLevel: this.bestLevel
        };
    }

    _toggleCell(r, c) {
        const dirs = [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]];
        for (const [dr, dc] of dirs) {
            const nr = r + dr;
            const nc = c + dc;
            if (nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS) {
                this.grid[nr][nc] ^= 1;
            }
        }
    }

    _generateSolvableLevel(lvl) {
        for (let r = 0; r < ROWS; r++) this.grid[r].fill(0);
        // Çözülebilirlik garantisi: sıfır tahtadan başlayıp rastgele N hamle tersine uygula
        const clicks = Math.min(14, 2 + lvl);
        for (let i = 0; i < clicks; i++) {
            const r = Math.floor(Math.random() * ROWS);
            const c = Math.floor(Math.random() * COLS);
            this._toggleCell(r, c);
        }
        if (this._litCount() === 0) {
            this._toggleCell(1, 2);
            this._toggleCell(2, 3);
        }
    }

    start(level = 1) {
        this.level = Math.max(1, level);
        this.moves = 0;
        this.status = 'playing';
        this._generateSolvableLevel(this.level);
        this._notify();
    }

    stop() {
        this.status = 'idle';
        this._notify();
    }

    handleKeyPress(scancode, nowMs = performance.now()) {
        if (this.status !== 'playing') return false;
        const key = KEY_BY_SCANCODE.get(scancode);
        if (!key) return false;
        const r = key.ledRow - R0;
        const c = key.ledCol - C0;
        if (r < 0 || r >= ROWS || c < 0 || c >= COLS) return false;

        this._toggleCell(r, c);
        this.moves += 1;

        if (this._litCount() === 0) {
            this.status = 'won';
            this.wonAt = nowMs;
            if (this.level + 1 > this.bestLevel) {
                this.bestLevel = this.level + 1;
                this._saveBest();
            }
        }
        this._notify();
        return true;
    }

    tick(nowMs) {
        if (this.status === 'won' && (nowMs - this.wonAt) >= 1400) {
            this.start(this.level + 1);
        }
    }

    renderToCanvas(canvas, nowMs) {
        const t = nowMs * 0.001;
        canvas.clear();

        if (this.status === 'won') {
            const pulse = 0.55 + 0.45 * Math.sin(t * 14.0);
            for (let r = 0; r < ROWS; r++) {
                for (let c = 0; c < COLS; c++) {
                    canvas.setPixel(R0 + r, C0 + c, (20 * pulse) | 0, (255 * pulse) | 0, (130 * pulse) | 0);
                }
            }
            canvas.fillSide((20 * pulse) | 0, (255 * pulse) | 0, (130 * pulse) | 0);
            return;
        }

        const litPulse = 0.85 + 0.15 * Math.sin(t * 5.0);
        for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
                if (this.grid[r][c]) {
                    canvas.setPixel(R0 + r, C0 + c, (245 * litPulse) | 0, (166 * litPulse) | 0, (35 * litPulse) | 0);
                } else {
                    canvas.setPixel(R0 + r, C0 + c, 10, 14, 24);
                }
            }
        }

        // Sol 5 LED Bar: Kalan yanan ışık oranı (azaldıkça yeşile döner)
        const ratio = this._litCount() / (ROWS * COLS);
        const lit = Math.max(0.2, ratio) * 5.0;
        for (let i = 0; i < 5; i++) {
            const idx = 4 - i;
            if (lit >= i + 1) canvas.setSidePixel(idx, 245, 166, 35);
            else canvas.setSidePixel(idx, 8, 12, 18);
        }
    }
}
