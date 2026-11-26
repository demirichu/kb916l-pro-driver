// src/lib/games/rhythm-game.js
// KB916L Pro — 4-Şerit Ritim Oyunu (D · F · J · K)

// 4 şerit sütunları (klavyede D=c4, F=c5, J=c8, K=c9)
const LANES = [
    { key: 'D', scancode: 0x07, col: 4, color: [0, 235, 255],  freq: 261.63 }, // C4
    { key: 'F', scancode: 0x09, col: 5, color: [255, 65, 150], freq: 329.63 }, // E4
    { key: 'J', scancode: 0x0D, col: 8, color: [255, 195, 20], freq: 392.00 }, // G4
    { key: 'K', scancode: 0x0E, col: 9, color: [30, 245, 130], freq: 523.25 }  // C5
];

const HIT_ROW = 3.0; // D F J K tuşları fiziksel olarak Satır 3'te!

export class RhythmGame {
    constructor(onStateChange = null) {
        this.onStateChange = onStateChange;
        this.status = 'idle'; // 'idle' | 'playing' | 'gameover'
        this.bpm = 115;

        this.notes = []; // { lane, row, hit }
        this.laneFlash = [0, 0, 0, 0];
        this.laneColor = [[0, 255, 120], [0, 255, 120], [0, 255, 120], [0, 255, 120]];
        this.score = 0;
        this.highScore = this._loadBest();
        this.combo = 0;
        this.maxCombo = 0;
        this.hp = 5;
        this.lastJudge = '';

        this.lastTickAt = 0;
        this.spawnAccum = 0;
        this._audioCtx = null;
    }

    _loadBest() {
        try { return Math.max(0, parseInt(localStorage.getItem('kb916_rhythm_best') || '0', 10) || 0); }
        catch { return 0; }
    }

    _saveBest() {
        try { localStorage.setItem('kb916_rhythm_best', String(this.highScore)); } catch {}
    }

    _notify() {
        if (this.onStateChange) this.onStateChange(this.getSnapshot());
    }

    getSnapshot() {
        return {
            status: this.status,
            bpm: this.bpm,
            score: this.score,
            highScore: this.highScore,
            combo: this.combo,
            maxCombo: this.maxCombo,
            hp: this.hp,
            lastJudge: this.lastJudge
        };
    }

    setOptions({ bpm } = {}) {
        if (bpm && bpm >= 80 && bpm <= 170) {
            this.bpm = bpm;
            this._notify();
        }
    }

    _beep(freq, dur = 0.09, type = 'triangle') {
        if (typeof window === 'undefined') return;
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            if (!this._audioCtx) this._audioCtx = new Ctx();
            if (this._audioCtx.state === 'suspended') this._audioCtx.resume();
            const now = this._audioCtx.currentTime;
            const osc = this._audioCtx.createOscillator();
            const g = this._audioCtx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, now);
            g.gain.setValueAtTime(0.06, now);
            g.gain.exponentialRampToValueAtTime(0.001, now + dur);
            osc.connect(g);
            g.connect(this._audioCtx.destination);
            osc.start(now);
            osc.stop(now + dur + 0.01);
        } catch {}
    }

    start() {
        this.status = 'playing';
        this.notes = [];
        this.laneFlash = [0, 0, 0, 0];
        this.score = 0;
        this.combo = 0;
        this.maxCombo = 0;
        this.hp = 5;
        this.lastJudge = 'BAŞLA!';
        this.lastTickAt = performance.now();
        this.spawnAccum = 0.4;
        this._notify();
    }

    stop() {
        this.status = 'idle';
        this.notes = [];
        this._notify();
    }

    handleKeyPress(scancode) {
        if (this.status !== 'playing') return false;
        const laneIdx = LANES.findIndex(l => l.scancode === scancode);
        if (laneIdx === -1) return false;

        // En yakın notayı bul
        let bestIdx = -1;
        let bestDist = 99;
        for (let i = 0; i < this.notes.length; i++) {
            const n = this.notes[i];
            if (n.lane !== laneIdx || n.hit) continue;
            const d = Math.abs(n.row - HIT_ROW);
            if (d < bestDist) { bestDist = d; bestIdx = i; }
        }

        if (bestIdx !== -1 && bestDist <= 0.95) {
            this.notes[bestIdx].hit = true;
            const perfect = bestDist <= 0.48;
            this.combo += 1;
            if (this.combo > this.maxCombo) this.maxCombo = this.combo;
            this.score += (perfect ? 100 : 60) + Math.min(100, this.combo * 5);
            if (this.score > this.highScore) {
                this.highScore = this.score;
                this._saveBest();
            }
            this.lastJudge = perfect ? 'PERFECT' : 'GOOD';
            this.laneFlash[laneIdx] = 1.0;
            this.laneColor[laneIdx] = perfect ? [30, 255, 140] : [255, 200, 30];
            this._beep(LANES[laneIdx].freq, 0.1, 'triangle');
            this._notify();
            return true;
        }

        // Boşa basış
        this.combo = 0;
        this.lastJudge = 'MISS';
        this.laneFlash[laneIdx] = 0.9;
        this.laneColor[laneIdx] = [255, 30, 45];
        this._beep(125, 0.12, 'sawtooth');
        this._notify();
        return false;
    }

    tick(nowMs) {
        const dt = Math.min(0.06, Math.max(0.001, (nowMs - this.lastTickAt) * 0.001));
        this.lastTickAt = nowMs;

        for (let i = 0; i < 4; i++) {
            this.laneFlash[i] = Math.max(0, this.laneFlash[i] - dt * 4.2);
        }

        if (this.status !== 'playing') return;

        const beatSec = 60.0 / this.bpm;
        const speedRowsPerSec = 2.5 + (this.bpm - 80) * 0.032;

        this.spawnAccum += dt;
        if (this.spawnAccum >= beatSec) {
            this.spawnAccum -= beatSec;
            const lane = Math.floor(Math.random() * 4);
            this.notes.push({ lane, row: -0.3, hit: false });
        }

        const alive = [];
        let missed = false;
        for (const n of this.notes) {
            if (n.hit) continue;
            n.row += speedRowsPerSec * dt;
            if (n.row > HIT_ROW + 1.15) {
                missed = true;
                this.combo = 0;
                this.hp = Math.max(0, this.hp - 1);
                this.lastJudge = 'MISS';
                this.laneFlash[n.lane] = 0.9;
                this.laneColor[n.lane] = [255, 30, 45];
            } else {
                alive.push(n);
            }
        }
        this.notes = alive;

        if (this.hp <= 0) {
            this.status = 'gameover';
            this._beep(110, 0.35, 'sawtooth');
            this._notify();
        } else if (missed) {
            this._notify();
        }
    }

    renderToCanvas(canvas, nowMs) {
        canvas.clear();

        // 4 şerit rehberi & vuruş çizgisi (Satır 3: D, F, J, K)
        for (let i = 0; i < 4; i++) {
            const lane = LANES[i];
            for (let r = 0; r <= 4; r++) {
                canvas.setPixel(r, lane.col, 8, 10, 18);
            }
            // Vuruş tuşu sabit vurgusu
            canvas.setPixel(3, lane.col, (lane.color[0] * 0.25) | 0, (lane.color[1] * 0.25) | 0, (lane.color[2] * 0.25) | 0);

            if (this.laneFlash[i] > 0.02) {
                const f = this.laneFlash[i];
                const fc = this.laneColor[i];
                canvas.setPixel(3, lane.col, (fc[0] * f) | 0, (fc[1] * f) | 0, (fc[2] * f) | 0);
                canvas.setPixel(4, lane.col, (fc[0] * f * 0.6) | 0, (fc[1] * f * 0.6) | 0, (fc[2] * f * 0.6) | 0);
            }
        }

        // Akan notalar (sub-pixel)
        for (const n of this.notes) {
            if (n.hit) continue;
            const lane = LANES[n.lane];
            const nearHit = Math.abs(n.row - HIT_ROW) <= 0.5;
            const rgb = nearHit ? [255, 255, 255] : lane.color;
            canvas.setPixelSub(n.row, lane.col, rgb[0], rgb[1], rgb[2]);
        }

        // Sol 5 LED Bar: Kalan Can (HP 0..5)
        for (let i = 0; i < 5; i++) {
            const idx = 4 - i;
            if (i < this.hp) {
                const col = this.hp <= 2 ? [255, 45, 55] : [30, 235, 130];
                canvas.setSidePixel(idx, col[0], col[1], col[2]);
            } else {
                canvas.setSidePixel(idx, 12, 6, 8);
            }
        }
    }
}
