// src/lib/games/snake-game.js
// KB916L Pro — 6x16 Fiziksel LED Matrisi + 5-LED Sol Bar için Nokia Tarzı Yılan Oyunu

import { KB916L_KEYS } from '../config/keyboard-layout.js';

export const GRID_ROWS = 6;
export const GRID_COLS = 16;

// Yalnızca fiziksel LED'i bulunan 81 tuş (yem asla boşlukta doğmaz)
const VALID_CELLS = KB916L_KEYS
    .filter(k => k.ledRow != null && k.ledCol != null && k.ledRow < GRID_ROWS && k.ledCol < GRID_COLS)
    .map(k => ({ r: k.ledRow, c: k.ledCol }));

const SPEED_PRESETS = {
    chill:   { baseMs: 215, minMs: 115, stepMs: 4 },
    classic: { baseMs: 150, minMs: 78,  stepMs: 3.5 },
    turbo:   { baseMs: 102, minMs: 58,  stepMs: 2.5 }
};

export class SnakeGame {
    constructor(onStateChange = null) {
        this.onStateChange = onStateChange;
        this.status = 'idle'; // 'idle' | 'playing' | 'paused' | 'gameover'
        this.wallMode = 'wrap'; // 'wrap' | 'solid'
        this.difficulty = 'classic'; // 'chill' | 'classic' | 'turbo'

        this.snake = [];
        this.dir = { r: 0, c: 1 };
        this.dirQueue = [];
        this.food = { r: 2, c: 11 };
        this.bonusFood = null; // { r, c, expiresAt }
        this.applesEaten = 0;

        this.score = 0;
        this.highScore = this._loadHighScore();
        this.lastStepAt = 0;
        this.eatFlash = 0;
        this.gameOverAt = 0;
        this.renderTime = 0;

        this._resetBoard();
    }

    _loadHighScore() {
        try {
            return Math.max(0, parseInt(localStorage.getItem('kb916_snake_best') || '0', 10) || 0);
        } catch {
            return 0;
        }
    }

    _saveHighScore() {
        try {
            localStorage.setItem('kb916_snake_best', String(this.highScore));
        } catch {}
    }

    _notify() {
        if (this.onStateChange) {
            this.onStateChange(this.getSnapshot());
        }
    }

    getSnapshot() {
        return {
            status: this.status,
            score: this.score,
            highScore: this.highScore,
            length: this.snake.length,
            applesEaten: this.applesEaten,
            wallMode: this.wallMode,
            difficulty: this.difficulty,
            hasBonus: !!this.bonusFood
        };
    }

    setOptions({ wallMode, difficulty } = {}) {
        if (wallMode === 'wrap' || wallMode === 'solid') this.wallMode = wallMode;
        if (SPEED_PRESETS[difficulty]) this.difficulty = difficulty;
        this._notify();
    }

    _resetBoard() {
        this.snake = [
            { r: 2, c: 5 },
            { r: 2, c: 4 },
            { r: 2, c: 3 }
        ];
        this.dir = { r: 0, c: 1 };
        this.dirQueue = [];
        this.applesEaten = 0;
        this.score = 0;
        this.bonusFood = null;
        this.eatFlash = 0;
        this.food = this._spawnFood(false);
    }

    start() {
        this._resetBoard();
        this.status = 'playing';
        this.lastStepAt = performance.now();
        this._notify();
    }

    togglePause() {
        if (this.status === 'playing') {
            this.status = 'paused';
            this._notify();
        } else if (this.status === 'paused') {
            this.status = 'playing';
            this.lastStepAt = performance.now();
            this._notify();
        } else if (this.status === 'idle' || this.status === 'gameover') {
            this.start();
        }
    }

    stop() {
        this.status = 'idle';
        this.dirQueue = [];
        this._notify();
    }

    queueDirection(dr, dc) {
        if (this.status === 'idle') {
            this.start();
        }
        if (this.status !== 'playing') return;

        const last = this.dirQueue.length > 0 ? this.dirQueue[this.dirQueue.length - 1] : this.dir;
        // 180 derece geri dönüşü ve aynı yön tekrarını engelle
        if ((last.r + dr === 0 && last.c + dc === 0) || (last.r === dr && last.c === dc)) {
            return;
        }
        if (this.dirQueue.length < 3) {
            this.dirQueue.push({ r: dr, c: dc });
        }
    }

    _isOccupied(r, c, ignoreTail = false) {
        const len = ignoreTail ? this.snake.length - 1 : this.snake.length;
        for (let i = 0; i < len; i++) {
            if (this.snake[i].r === r && this.snake[i].c === c) return true;
        }
        return false;
    }

    _spawnFood(isBonus) {
        const candidates = VALID_CELLS.filter(cell => {
            if (this._isOccupied(cell.r, cell.c)) return false;
            if (!isBonus && this.bonusFood && this.bonusFood.r === cell.r && this.bonusFood.c === cell.c) return false;
            if (isBonus && this.food && this.food.r === cell.r && this.food.c === cell.c) return false;
            return true;
        });
        if (!candidates.length) return { r: 2, c: 8 };
        return { ...candidates[Math.floor(Math.random() * candidates.length)] };
    }

    _currentIntervalMs() {
        const cfg = SPEED_PRESETS[this.difficulty] || SPEED_PRESETS.classic;
        return Math.max(cfg.minMs, cfg.baseMs - this.applesEaten * cfg.stepMs);
    }

    tick(nowMs) {
        this.renderTime = nowMs * 0.001;
        this.eatFlash = Math.max(0, this.eatFlash - 0.06);

        if (this.status !== 'playing') return;

        if (this.bonusFood && nowMs >= this.bonusFood.expiresAt) {
            this.bonusFood = null;
            this._notify();
        }

        const interval = this._currentIntervalMs();
        if (nowMs - this.lastStepAt < interval) return;
        this.lastStepAt = nowMs;

        if (this.dirQueue.length > 0) {
            this.dir = this.dirQueue.shift();
        }

        const head = this.snake[0];
        let nr = head.r + this.dir.r;
        let nc = head.c + this.dir.c;

        if (this.wallMode === 'solid') {
            if (nr < 0 || nr >= GRID_ROWS || nc < 0 || nc >= GRID_COLS) {
                this._triggerGameOver(nowMs);
                return;
            }
        } else {
            nr = (nr + GRID_ROWS) % GRID_ROWS;
            nc = (nc + GRID_COLS) % GRID_COLS;
        }

        const ateMain = this.food && nr === this.food.r && nc === this.food.c;
        const ateBonus = this.bonusFood && nr === this.bonusFood.r && nc === this.bonusFood.c;

        // Kendi gövdesine çarpma kontrolü (elma yenmediyse kuyruk ucu hareket edeceği için hariç)
        if (this._isOccupied(nr, nc, !ateMain && !ateBonus)) {
            this._triggerGameOver(nowMs);
            return;
        }

        this.snake.unshift({ r: nr, c: nc });

        if (ateMain) {
            this.applesEaten += 1;
            this.score += 10;
            this.eatFlash = 1.0;
            if (this.score > this.highScore) {
                this.highScore = this.score;
                this._saveHighScore();
            }
            this.food = this._spawnFood(false);

            // Her 5 elmada bir 6.5 saniyelik Altın Bonus Elma (+30 puan)
            if (this.applesEaten % 5 === 0 && !this.bonusFood) {
                const pos = this._spawnFood(true);
                this.bonusFood = { r: pos.r, c: pos.c, expiresAt: nowMs + 6500 };
            }
            this._notify();
        } else if (ateBonus) {
            this.score += 30;
            this.eatFlash = 1.0;
            this.bonusFood = null;
            if (this.score > this.highScore) {
                this.highScore = this.score;
                this._saveHighScore();
            }
            this._notify();
        } else {
            this.snake.pop();
        }
    }

    _triggerGameOver(nowMs) {
        this.status = 'gameover';
        this.gameOverAt = nowMs;
        this.dirQueue = [];
        if (this.score > this.highScore) {
            this.highScore = this.score;
            this._saveHighScore();
        }
        this._notify();
    }

    /** KBCanvas (6x22 + 5-LED bar) üzerine anlık oyun karesini çizer */
    renderToCanvas(canvas, nowMs) {
        const t = nowMs * 0.001;
        canvas.clear();

        // Duvar modu açıksa kenarlara çok silik koyu amber çerçeve
        if (this.wallMode === 'solid' && this.status !== 'gameover') {
            for (let c = 0; c < GRID_COLS; c++) {
                canvas.setPixel(0, c, 12, 6, 2);
                canvas.setPixel(GRID_ROWS - 1, c, 12, 6, 2);
            }
            for (let r = 0; r < GRID_ROWS; r++) {
                canvas.setPixel(r, 0, 12, 6, 2);
                canvas.setPixel(r, GRID_COLS - 1, 12, 6, 2);
            }
        }

        // Game Over kırmızı flaş + yanıp sönen yılan
        if (this.status === 'gameover') {
            const age = (nowMs - this.gameOverAt) * 0.001;
            const shock = Math.max(0, 1.0 - age * 2.2);
            if (shock > 0.02) {
                canvas.fill((190 * shock) | 0, (12 * shock) | 0, (16 * shock) | 0);
            }
            const blink = Math.sin(age * 11.0) > -0.15;
            if (blink) {
                for (let i = 0; i < this.snake.length; i++) {
                    const seg = this.snake[i];
                    if (i === 0) canvas.setPixel(seg.r, seg.c, 255, 80, 60);
                    else canvas.setPixel(seg.r, seg.c, 220, 20, 20);
                }
            }
            const barBlink = Math.sin(age * 11.0) > 0 ? 235 : 35;
            canvas.fillSide(barBlink, 12, 18);
            return;
        }

        // Ana Elma (nabız gibi atan parlak kızıl)
        if (this.food) {
            const pulse = 0.72 + 0.28 * Math.sin(t * 7.5);
            canvas.setPixel(this.food.r, this.food.c, (255 * pulse) | 0, (24 * pulse) | 0, (42 * pulse) | 0);
        }

        // Bonus Altın Elma (hızlı yanıp sönen parlak amber-altın)
        if (this.bonusFood) {
            const pulse = 0.60 + 0.40 * Math.sin(t * 14.0);
            canvas.setPixel(this.bonusFood.r, this.bonusFood.c, (255 * pulse) | 0, (190 * pulse) | 0, (15 * pulse) | 0);
        }

        // Yılan Gövdesi (kuyruktan kafaya, kafa en parlak)
        const pausedDim = this.status === 'paused' ? (0.45 + 0.35 * Math.sin(t * 4.5)) : 1.0;
        const len = Math.max(1, this.snake.length);
        for (let i = len - 1; i >= 0; i--) {
            const seg = this.snake[i];
            if (i === 0) {
                // Kafa: parlak beyaz-limon
                canvas.setPixel(seg.r, seg.c, (225 * pausedDim) | 0, (255 * pausedDim) | 0, (185 * pausedDim) | 0);
            } else {
                const k = 1.0 - (i / Math.max(2, len)) * 0.62;
                const g = (255 * k * pausedDim) | 0;
                const b = (78 * k * pausedDim) | 0;
                const r = (18 * k * pausedDim) | 0;
                canvas.setPixel(seg.r, seg.c, r, g, b);
            }
        }

        // Sol 5 LED Bar: Skor ilerleme göstergesi + elma yeme parlaması
        const level = Math.min(1.0, (this.applesEaten % 10) / 10.0 + (this.applesEaten > 0 && this.applesEaten % 10 === 0 ? 1.0 : 0.1));
        const flash = this.eatFlash;
        const barR = (18 + flash * 235) | 0;
        const barG = (225 + flash * 30) | 0;
        const barB = (95 + flash * 120) | 0;
        const lit = level * 5.0;
        for (let i = 0; i < 5; i++) {
            const idx = 4 - i;
            if (lit >= i + 1) {
                canvas.setSidePixel(idx, barR, barG, barB);
            } else if (lit > i) {
                const f = lit - i;
                canvas.setSidePixel(idx, (barR * f) | 0, (barG * f) | 0, (barB * f) | 0);
            } else {
                canvas.setSidePixel(idx, (10 * pausedDim) | 0, (22 * pausedDim) | 0, (14 * pausedDim) | 0);
            }
        }
    }
}
