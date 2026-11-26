// src/lib/games/simon-game.js
// KB916L Pro — 6x16 Fiziksel LED Matrisi için Simon Says (Hafıza Oyunu)

const PADS_4 = [
    { id: 'q', label: 'Q', scancode: 0x14, r: 2, c: 1, color: [255, 32, 72],  dim: [34, 4, 10],  freq: 329.63 }, // Kızıl (E4)
    { id: 'e', label: 'E', scancode: 0x08, r: 2, c: 3, color: [0, 185, 255],  dim: [0, 24, 38],  freq: 440.00 }, // Mavi (A4)
    { id: 'a', label: 'A', scancode: 0x04, r: 3, c: 2, color: [0, 238, 105],  dim: [0, 32, 14],  freq: 554.37 }, // Zümrüt (C#5)
    { id: 'd', label: 'D', scancode: 0x07, r: 3, c: 4, color: [255, 184, 0],  dim: [36, 24, 0],  freq: 659.25 }  // Amber (E5)
];

const PADS_6 = [
    { id: 'q', label: 'Q', scancode: 0x14, r: 2, c: 1, color: [255, 32, 72],  dim: [34, 4, 10],  freq: 293.66 }, // Kızıl (D4)
    { id: 'w', label: 'W', scancode: 0x1A, r: 2, c: 2, color: [185, 55, 255], dim: [26, 8, 38],  freq: 369.99 }, // Mor (F#4)
    { id: 'e', label: 'E', scancode: 0x08, r: 2, c: 3, color: [0, 185, 255],  dim: [0, 24, 38],  freq: 440.00 }, // Mavi (A4)
    { id: 'a', label: 'A', scancode: 0x04, r: 3, c: 2, color: [0, 238, 105],  dim: [0, 32, 14],  freq: 523.25 }, // Zümrüt (C5)
    { id: 's', label: 'S', scancode: 0x16, r: 3, c: 3, color: [0, 248, 225],  dim: [0, 32, 28],  freq: 587.33 }, // Cyan (D5)
    { id: 'd', label: 'D', scancode: 0x07, r: 3, c: 4, color: [255, 184, 0],  dim: [36, 24, 0],  freq: 659.25 }  // Amber (E5)
];

export class SimonGame {
    constructor(onStateChange = null) {
        this.onStateChange = onStateChange;
        this.status = 'idle'; // 'idle' | 'showing' | 'input' | 'levelup' | 'gameover'
        this.padMode = 'classic4'; // 'classic4' | 'pro6'
        this.soundEnabled = true;

        this.sequence = [];
        this.inputIndex = 0;
        this.level = 0;
        this.highLevel = this._loadBest();

        // Playback timeline
        this.showStep = 0;
        this.stepStartedAt = 0;
        this.litPadIdx = -1;
        this.litUntil = 0;
        this.phaseUntil = 0;
        this.gameOverAt = 0;

        this._audioCtx = null;
    }

    _loadBest() {
        try {
            return Math.max(0, parseInt(localStorage.getItem('kb916_simon_best') || '0', 10) || 0);
        } catch {
            return 0;
        }
    }

    _saveBest() {
        try { localStorage.setItem('kb916_simon_best', String(this.highLevel)); } catch {}
    }

    _notify() {
        if (this.onStateChange) this.onStateChange(this.getSnapshot());
    }

    getPads() {
        return this.padMode === 'pro6' ? PADS_6 : PADS_4;
    }

    getSnapshot() {
        return {
            status: this.status,
            padMode: this.padMode,
            soundEnabled: this.soundEnabled,
            level: this.level,
            highLevel: this.highLevel,
            progress: this.inputIndex,
            totalSteps: this.sequence.length,
            pads: this.getPads().map(p => ({ id: p.id, label: p.label, color: `rgb(${p.color.join(',')})` }))
        };
    }

    setOptions({ padMode, soundEnabled } = {}) {
        if (padMode === 'classic4' || padMode === 'pro6') {
            const changed = this.padMode !== padMode;
            this.padMode = padMode;
            if (changed && this.status !== 'idle') {
                this.start();
                return;
            }
        }
        if (soundEnabled !== undefined) this.soundEnabled = !!soundEnabled;
        this._notify();
    }

    _playTone(freq, durationMs = 210, type = 'triangle') {
        if (!this.soundEnabled || typeof window === 'undefined') return;
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx) return;
            if (!this._audioCtx) this._audioCtx = new Ctx();
            if (this._audioCtx.state === 'suspended') this._audioCtx.resume();
            const now = this._audioCtx.currentTime;
            const osc = this._audioCtx.createOscillator();
            const gain = this._audioCtx.createGain();
            osc.type = type;
            osc.frequency.setValueAtTime(freq, now);
            gain.gain.setValueAtTime(0.001, now);
            gain.gain.linearRampToValueAtTime(0.07, now + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0008, now + durationMs / 1000);
            osc.connect(gain);
            gain.connect(this._audioCtx.destination);
            osc.start(now);
            osc.stop(now + durationMs / 1000 + 0.02);
        } catch {}
    }

    start() {
        this.sequence = [];
        this.level = 0;
        this.inputIndex = 0;
        this.litPadIdx = -1;
        this._advanceLevel(performance.now());
    }

    stop() {
        this.status = 'idle';
        this.litPadIdx = -1;
        this._notify();
    }

    _advanceLevel(nowMs) {
        const pads = this.getPads();
        const nextPad = Math.floor(Math.random() * pads.length);
        this.sequence.push(nextPad);
        this.level = this.sequence.length;
        this.inputIndex = 0;
        this.status = 'showing';
        this.showStep = -1; // başlangıçta kısa bekleme
        this.stepStartedAt = nowMs + 320;
        this.litPadIdx = -1;
        this._notify();
    }

    handleKeyPress(scancode, nowMs = performance.now()) {
        if (this.status !== 'input') return false;
        const pads = this.getPads();
        const idx = pads.findIndex(p => p.scancode === scancode);
        if (idx === -1) return false;

        this.litPadIdx = idx;
        this.litUntil = nowMs + 240;

        if (idx === this.sequence[this.inputIndex]) {
            this._playTone(pads[idx].freq, 190, 'triangle');
            this.inputIndex += 1;

            if (this.inputIndex >= this.sequence.length) {
                if (this.level > this.highLevel) {
                    this.highLevel = this.level;
                    this._saveBest();
                }
                this.status = 'levelup';
                this.phaseUntil = nowMs + 620;
            }
            this._notify();
            return true;
        }

        // Yanlış adım -> Game Over
        this._playTone(130, 380, 'sawtooth');
        this.status = 'gameover';
        this.gameOverAt = nowMs;
        this._notify();
        return false;
    }

    tick(nowMs) {
        if (this.status === 'showing') {
            const onMs = Math.max(210, 440 - this.level * 18);
            const gapMs = Math.max(95, 190 - this.level * 7);
            const stride = onMs + gapMs;

            if (this.showStep === -1) {
                if (nowMs >= this.stepStartedAt) {
                    this.showStep = 0;
                    this.stepStartedAt = nowMs;
                    const pIdx = this.sequence[0];
                    this.litPadIdx = pIdx;
                    this._playTone(this.getPads()[pIdx].freq, onMs * 0.85, 'triangle');
                }
                return;
            }

            const elapsed = nowMs - this.stepStartedAt;
            if (elapsed < onMs) {
                this.litPadIdx = this.sequence[this.showStep];
            } else if (elapsed < stride) {
                this.litPadIdx = -1;
            } else {
                this.showStep += 1;
                if (this.showStep >= this.sequence.length) {
                    this.status = 'input';
                    this.litPadIdx = -1;
                    this._notify();
                } else {
                    this.stepStartedAt = nowMs;
                    const pIdx = this.sequence[this.showStep];
                    this.litPadIdx = pIdx;
                    this._playTone(this.getPads()[pIdx].freq, onMs * 0.85, 'triangle');
                }
            }
        } else if (this.status === 'input') {
            if (this.litPadIdx !== -1 && nowMs >= this.litUntil) {
                this.litPadIdx = -1;
            }
        } else if (this.status === 'levelup') {
            if (nowMs >= this.phaseUntil) {
                this._advanceLevel(nowMs);
            }
        }
    }

    renderToCanvas(canvas, nowMs) {
        const t = nowMs * 0.001;
        canvas.clear();
        const pads = this.getPads();

        if (this.status === 'gameover') {
            const age = (nowMs - this.gameOverAt) * 0.001;
            const blink = Math.sin(age * 11.0) > -0.1 ? 210 : 25;
            for (const p of pads) {
                canvas.setPixel(p.r, p.c, blink, 14, 24);
            }
            canvas.fillSide(blink, 12, 20);
            return;
        }

        if (this.status === 'levelup') {
            const pulse = 0.65 + 0.35 * Math.sin(t * 16.0);
            for (const p of pads) {
                canvas.setPixel(p.r, p.c, (20 * pulse) | 0, (255 * pulse) | 0, (125 * pulse) | 0);
            }
            canvas.fillSide((20 * pulse) | 0, (255 * pulse) | 0, (125 * pulse) | 0);
            return;
        }

        // Tüm pad'leri kısık renkleriyle çiz
        for (let i = 0; i < pads.length; i++) {
            const p = pads[i];
            const isLit = i === this.litPadIdx;
            if (isLit) {
                canvas.setPixel(p.r, p.c, p.color[0], p.color[1], p.color[2]);
                // Etrafındaki 4 komşu tuşta yumuşak halo parıltısı (klavyede çok net belli olur)
                for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
                    canvas.addPixel(p.r + dr, p.c + dc, p.color[0] * 0.30, p.color[1] * 0.30, p.color[2] * 0.30);
                }
            } else {
                canvas.setPixel(p.r, p.c, p.dim[0], p.dim[1], p.dim[2]);
            }
        }

        // Sol 5 LED Bar: İzle (Amber) vs Senin Sıran (Zümrüt ilerleme)
        if (this.status === 'showing') {
            const wave = 0.45 + 0.55 * Math.sin(t * 7.0);
            canvas.fillSide((245 * wave) | 0, (166 * wave) | 0, (35 * wave) | 0);
        } else if (this.status === 'input') {
            const ratio = this.sequence.length > 0 ? (this.inputIndex / this.sequence.length) : 0;
            const lit = Math.max(0.2, ratio) * 5.0;
            for (let i = 0; i < 5; i++) {
                const idx = 4 - i;
                if (lit >= i + 1) canvas.setSidePixel(idx, 16, 235, 130);
                else if (lit > i) {
                    const f = lit - i;
                    canvas.setSidePixel(idx, (16 * f) | 0, (235 * f) | 0, (130 * f) | 0);
                } else canvas.setSidePixel(idx, 8, 22, 16);
            }
        }
    }
}
