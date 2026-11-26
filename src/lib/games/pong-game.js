// src/lib/games/pong-game.js
// KB916L Pro — 6x16 LED Matrisi için 2 Kişilik / AI Pong

const ROWS = 6;
const COLS = 16;
const WIN_SCORE = 7;

export class PongGame {
    constructor(onStateChange = null) {
        this.onStateChange = onStateChange;
        this.status = 'idle'; // 'idle' | 'playing' | 'gameover'
        this.mode = 'ai'; // 'ai' | '2p'
        this.scoreL = 0;
        this.scoreR = 0;
        this.winner = null; // 'L' | 'R' | null

        this.padL = 2; // top row of 2-tall paddle (0..4)
        this.padR = 2;
        this.ballR = 2.5;
        this.ballC = 7.5;
        this.vr = 2.8;
        this.vc = 7.5;
        this.lastTickAt = 0;
        this.aiAccum = 0;
        this.goalFlash = 0;
        this.goalColor = [0, 240, 255];
    }

    _notify() {
        if (this.onStateChange) this.onStateChange(this.getSnapshot());
    }

    getSnapshot() {
        return {
            status: this.status,
            mode: this.mode,
            scoreL: this.scoreL,
            scoreR: this.scoreR,
            winner: this.winner,
            winScore: WIN_SCORE
        };
    }

    setOptions({ mode } = {}) {
        if (mode === 'ai' || mode === '2p') {
            this.mode = mode;
            if (this.status === 'playing') this.start();
            else this._notify();
        }
    }

    _serve(dirRight) {
        this.ballR = 1.5 + Math.random() * 3.0;
        this.ballC = 7.5;
        this.vr = (Math.random() > 0.5 ? 1 : -1) * (2.6 + Math.random() * 1.6);
        this.vc = (dirRight ? 1 : -1) * 7.8;
    }

    start() {
        this.status = 'playing';
        this.scoreL = 0;
        this.scoreR = 0;
        this.winner = null;
        this.padL = 2;
        this.padR = 2;
        this.goalFlash = 0;
        this.lastTickAt = performance.now();
        this._serve(Math.random() > 0.5);
        this._notify();
    }

    stop() {
        this.status = 'idle';
        this._notify();
    }

    moveLeft(dr) {
        if (this.status !== 'playing') return;
        this.padL = Math.max(0, Math.min(ROWS - 2, this.padL + dr));
    }

    moveRight(dr) {
        if (this.status !== 'playing' || this.mode !== '2p') return;
        this.padR = Math.max(0, Math.min(ROWS - 2, this.padR + dr));
    }

    tick(nowMs) {
        const dt = Math.min(0.06, Math.max(0.001, (nowMs - this.lastTickAt) * 0.001));
        this.lastTickAt = nowMs;
        this.goalFlash = Math.max(0, this.goalFlash - dt * 2.8);

        if (this.status !== 'playing') return;

        // AI sağ raket kontrolü
        if (this.mode === 'ai') {
            this.aiAccum += dt;
            if (this.aiAccum >= 0.095) {
                this.aiAccum = 0;
                const center = this.padR + 0.5;
                if (this.vc > 0) {
                    if (this.ballR > center + 0.45 && this.padR < ROWS - 2) this.padR += 1;
                    else if (this.ballR < center - 0.45 && this.padR > 0) this.padR -= 1;
                }
            }
        }

        this.ballR += this.vr * dt;
        this.ballC += this.vc * dt;

        // Üst / Alt duvar sekmesi
        if (this.ballR <= 0) { this.ballR = 0; this.vr = Math.abs(this.vr); }
        else if (this.ballR >= ROWS - 1) { this.ballR = ROWS - 1; this.vr = -Math.abs(this.vr); }

        // Sol raket çarpışması (col 0..1)
        if (this.vc < 0 && this.ballC <= 1.25 && this.ballC >= 0.0) {
            if (this.ballR >= this.padL - 0.45 && this.ballR <= this.padL + 1.45) {
                this.ballC = 1.25;
                this.vc = Math.min(14.5, Math.abs(this.vc) * 1.07);
                const offset = this.ballR - (this.padL + 0.5);
                this.vr = (this.vr + offset * 2.2);
                if (Math.abs(this.vr) > 6.0) this.vr = Math.sign(this.vr) * 6.0;
            }
        }

        // Sağ raket çarpışması (col 14..15)
        if (this.vc > 0 && this.ballC >= COLS - 2.25 && this.ballC <= COLS - 1.0) {
            if (this.ballR >= this.padR - 0.45 && this.ballR <= this.padR + 1.45) {
                this.ballC = COLS - 2.25;
                this.vc = -Math.min(14.5, Math.abs(this.vc) * 1.07);
                const offset = this.ballR - (this.padR + 0.5);
                this.vr = (this.vr + offset * 2.2);
                if (Math.abs(this.vr) > 6.0) this.vr = Math.sign(this.vr) * 6.0;
            }
        }

        // Gol kontrolü
        if (this.ballC < -0.4) {
            this.scoreR += 1;
            this.goalFlash = 1.0;
            this.goalColor = [255, 45, 110];
            if (this.scoreR >= WIN_SCORE) {
                this.status = 'gameover';
                this.winner = 'R';
            } else {
                this._serve(false);
            }
            this._notify();
        } else if (this.ballC > COLS - 0.6) {
            this.scoreL += 1;
            this.goalFlash = 1.0;
            this.goalColor = [0, 230, 255];
            if (this.scoreL >= WIN_SCORE) {
                this.status = 'gameover';
                this.winner = 'L';
            } else {
                this._serve(true);
            }
            this._notify();
        }
    }

    renderToCanvas(canvas, nowMs) {
        canvas.clear();

        if (this.goalFlash > 0.02) {
            const f = this.goalFlash * 0.45;
            canvas.fill((this.goalColor[0] * f) | 0, (this.goalColor[1] * f) | 0, (this.goalColor[2] * f) | 0);
        }

        // Orta saha çizgisi (çok silik)
        for (let r = 0; r < ROWS; r += 2) {
            canvas.setPixel(r, 7, 14, 18, 28);
            canvas.setPixel(r, 8, 14, 18, 28);
        }

        // Sol Raket (Cyan) & Sağ Raket (Kızıl-Pembe)
        for (let dr = 0; dr < 2; dr++) {
            canvas.setPixel(this.padL + dr, 0, 0, 235, 255);
            canvas.setPixel(this.padR + dr, COLS - 1, 255, 45, 120);
        }

        // Top (Parlak Beyaz-Altın)
        if (this.status === 'playing') {
            canvas.setPixelSub(this.ballR, this.ballC, 255, 245, 165);
        } else if (this.status === 'gameover') {
            const pulse = 0.55 + 0.45 * Math.sin(nowMs * 0.01);
            const winCol = this.winner === 'L' ? [0, 235, 255] : [255, 45, 120];
            for (let r = 0; r < ROWS; r++) {
                canvas.setPixel(r, this.winner === 'L' ? 0 : COLS - 1, (winCol[0] * pulse) | 0, (winCol[1] * pulse) | 0, (winCol[2] * pulse) | 0);
            }
        }

        // Sol 5 LED Bar: Sol Oyuncu skoru
        const lit = (this.scoreL / WIN_SCORE) * 5.0;
        for (let i = 0; i < 5; i++) {
            const idx = 4 - i;
            if (lit >= i + 1) canvas.setSidePixel(idx, 0, 230, 255);
            else if (lit > i) {
                const f = lit - i;
                canvas.setSidePixel(idx, 0, (230 * f) | 0, (255 * f) | 0);
            } else canvas.setSidePixel(idx, 6, 12, 20);
        }
    }
}
