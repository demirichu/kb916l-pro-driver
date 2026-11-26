// js/api/kb916l-api.js
import { transport } from '../hid/hid-transport.js';
import * as protocol from '../hid/protocol.js';
import { KB916L_KEYS } from '../config/keyboard-layout.js';
import { findKeyMapPresetById } from '../config/key-definitions.js';
import { log, showToast } from '../ui/terminal-logger.js';

function hexToRgb(hex) {
    if (!hex) return { r: 0, g: 240, b: 255 };
    const clean = hex.replace('#', '');
    return {
        r: parseInt(clean.substring(0, 2), 16) || 0,
        g: parseInt(clean.substring(2, 4), 16) || 0,
        b: parseInt(clean.substring(4, 6), 16) || 0
    };
}

function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

class KB916LProApi {
    constructor() {
        this.transport = transport;
        this.protocol = protocol;
        this._listeners = new Map();

        this._watchdogTimer = null;
        this._watchdogInFlight = false;
        this._actuationKeys = KB916L_KEYS.filter(k => k.ledRow != null && k.ledCol != null);
        this._actuationCoordToId = new Map(this._actuationKeys.map(k => [`${k.ledRow}:${k.ledCol}`, k.id]));
        this._wdActCursor = 0;
        this._wdActBuffer = {};
        this._busyWriting = false;
        this._calibrating = false;
        this._lastUserWriteAt = 0;
        this._liveStreaming = false;
        this._liveFrameBusy = false;
        this._liveFrameCounter = 0;
        this._liveBrightness = 0.55;
        this._liveGamma = 2.2;
        this._liveLut = new Uint8Array(256);
        this._liveZ0Scaled = new Uint8Array(132 * 3);
        this._liveZ1Scaled = new Uint8Array(45 * 3);
        this._liveEnterPkt = protocol.buildLiveModePacket(true);
        this._liveExitPkt = protocol.buildLiveModePacket(false);
        this._liveZ0Chunks = protocol.createLiveChunkTemplates(0, 132);
        this._liveZ1Chunks = protocol.createLiveChunkTemplates(1, 45);
        this._rebuildLiveLut();

        this.transport.on('status', (state, text, btnText, btnSecondary) => {
            this._emit('status', { state, text, btnText, btnSecondary });
        });

        this.transport.on('connected', (device) => {
            // Watchdog ilk tam senkronizasyon bitince başlatılır (çakışma önlenir)
            this.stopWatchdog();
            this._emit('connected', device);
        });

        this.transport.on('disconnected', (reason) => {
            this._liveStreaming = false;
            this._liveFrameBusy = false;
            this._calibrating = false;
            this._wdActCursor = 0;
            this._wdActBuffer = {};
            this.stopWatchdog();
            this._emit('disconnected', reason);
        });

        this.transport.on('report', (parsed) => {
            this._emit('report', parsed);
            if (parsed.type === 'fw_info') {
                this._emit('fw_info', parsed);
            } else if (parsed.type === 'device_uuid') {
                this._emit('device_uuid', parsed.uuid);
            } else if (parsed.type === 'polling') {
                this._emit('polling_rate', parsed.rateHz);
            } else if (parsed.type === 'per_key_actuation') {
                this._emit('per_key_actuation', parsed);
            } else if (parsed.type === 'calibration_state') {
                this._emit('calibration_state', parsed);
            } else if (parsed.type === 'actuation_ack') {
                this._emit('actuation_ack', parsed);
            } else if (parsed.type === 'keymap_ack') {
                this._emit('keymap_ack', parsed);
            } else if (parsed.type === 'seniorkey_ack') {
                this._emit('seniorkey_ack', parsed);
            } else if (parsed.type === 'lighting') {
                this._emit('lighting', parsed);
            } else if (parsed.type === 'winlock_ack') {
                this._emit('winlock_ack');
            } else if (parsed.type === 'snaptap_read_pairs') {
                this._emit('snaptap_read_pairs', parsed);
            } else if (parsed.type === 'snaptap_read_switch') {
                this._emit('snaptap_read_switch', parsed.enabled);
            } else if (parsed.type === 'snaptap_pairs_ack') {
                this._emit('snaptap_pairs_ack', parsed);
            } else if (parsed.type === 'snaptap_switch_ack') {
                this._emit('snaptap_switch_ack', parsed);
            } else if (parsed.type === 'snaptap' || parsed.type?.startsWith('snaptap_')) {
                this._emit('snaptap', parsed);
            }
        });
    }

    on(event, callback) {
        if (!this._listeners.has(event)) {
            this._listeners.set(event, []);
        }
        this._listeners.get(event).push(callback);
    }

    off(event, callback) {
        if (!this._listeners.has(event)) return;
        this._listeners.set(
            event,
            this._listeners.get(event).filter(cb => cb !== callback)
        );
    }

    _emit(event, data) {
        if (!this._listeners.has(event)) return;
        for (const cb of this._listeners.get(event)) {
            try {
                cb(data);
            } catch (e) {
                console.error(`API event error (${event}):`, e);
            }
        }
    }

    isConnected() {
        return this.transport.isConnected();
    }

    getDeviceName() {
        return this.transport.device?.productName || 'KB916L Pro';
    }

    markUserWrite() {
        this._lastUserWriteAt = Date.now();
        this._wdActCursor = 0;
        this._wdActBuffer = {};
    }

    async connect() {
        const device = await this.transport.requestDevice();
        return await this.transport.openDevice(device);
    }

    async disconnect() {
        if (this._calibrating) {
            await this.stopCalibration();
        }
        await this.exitLiveStreamMode();
        this.stopWatchdog();
        await this.transport.teardownDevice('manual');
        this.transport.emit('status', 'disconnected', 'Bağlantı kapatıldı. Devam etmek için klavyeyi bağlayın.', 'Klavyeyi Bağla', false);
    }

    // ==========================================
    // Arka Plan Donanım Watchdog (Otomatik İzleme)
    // ==========================================
    startWatchdog(intervalMs = 2800) {
        this.stopWatchdog();
        this._watchdogTimer = setInterval(() => {
            this.pollHardwareSnapshot({ isWatchdog: true });
        }, intervalMs);
    }

    stopWatchdog() {
        if (this._watchdogTimer) {
            clearInterval(this._watchdogTimer);
            this._watchdogTimer = null;
        }
        this._watchdogInFlight = false;
    }

    async pollHardwareSnapshot({ isWatchdog = false } = {}) {
        if (!this.isConnected()) return false;
        if (this.transport.expectingReset || this.transport.isReconnecting) return false;
        if (this._busyWriting || this._watchdogInFlight || this._liveStreaming || this._calibrating) return false;

        if (isWatchdog) {
            if (typeof document !== 'undefined' && document.hidden) return false;
            if ((Date.now() - this._lastUserWriteAt) < 2000) return false;
        }

        this._watchdogInFlight = true;
        if (isWatchdog) {
            this._emit('watchdog_tick');
        } else {
            this._emit('sync_start');
        }

        try {
            const gap = isWatchdog ? 55 : 65;
            if (!isWatchdog) {
                this._emit('sync_progress', 'Firmware, UUID ve Polling Rate okunuyor...');
                await delay(80);
                if (!this.isConnected() || this._busyWriting) return false;
                await this.getFirmwareInfo();
                await delay(65);
                if (!this.isConnected() || this._busyWriting) return false;
                await this.getDeviceUuid();
                await delay(65);
            }
            if (!this.isConnected() || this._busyWriting) return false;

            await this.getPollingRate();
            await delay(gap);
            if (!this.isConnected() || this._busyWriting) return false;

            if (!isWatchdog) this._emit('sync_progress', 'RGB aydınlatma ve PRCS kuralları okunuyor...');
            await this.getLighting(0);
            await delay(gap);
            if (!this.isConnected() || this._busyWriting) return false;

            await this.getLighting(1);
            await delay(gap);
            if (!this.isConnected() || this._busyWriting) return false;

            await this.readSnapTap(gap);
            await delay(isWatchdog ? 75 : 130);

            // İlk bağlantıda 81 tuşun tamamını oku; arka plan watchdog'da her turda 21 tuşluk dilim (4 turda ~11 sn tam kapsam, sıfır çakışma)
            if (!isWatchdog && this.isConnected() && !this._busyWriting) {
                this._wdActCursor = 0;
                this._wdActBuffer = {};
                await this.readAllPerKeyActuation({
                    onProgress: (done, total) => {
                        this._emit('sync_progress', `Manyetik switch ayarları okunuyor (${done} / ${total})...`);
                    }
                });
            } else if (isWatchdog && this.isConnected() && !this._busyWriting && !this._liveStreaming && !this._calibrating) {
                await this._pollActuationSlice(21);
            }

            if (!isWatchdog) {
                this._emit('sync_done');
                if (this.isConnected()) this.startWatchdog();
            }
            return true;
        } catch (err) {
            log(`Donanım okuma uyarısı: ${err.message}`, 'warn');
            if (!isWatchdog) {
                this._emit('sync_done');
                if (this.isConnected()) this.startWatchdog();
            }
            return false;
        } finally {
            this._watchdogInFlight = false;
        }
    }

    async syncAllFromHardware() {
        return await this.pollHardwareSnapshot({ isWatchdog: false });
    }

    async getFirmwareInfo() {
        const pkt = protocol.buildFirmwareInfoQueryPacket();
        return await this.transport.sendReport(0x01, pkt, false);
    }

    async getDeviceUuid() {
        const pkt = protocol.buildDeviceUuidQueryPacket();
        return await this.transport.sendReport(0x01, pkt, false);
    }

    async _pollActuationSlice(batchSize = 21) {
        const total = this._actuationKeys.length;
        if (!total || !this.isConnected() || this._busyWriting || this._liveStreaming || this._calibrating) return;
        const startWriteAt = this._lastUserWriteAt;
        const start = this._wdActCursor;
        const slice = this._actuationKeys.slice(start, start + batchSize);
        if (!slice.length) {
            this._wdActCursor = 0;
            this._wdActBuffer = {};
            return;
        }

        const sliceResults = {};
        const onRow = (info) => {
            const keyId = this._actuationCoordToId.get(`${info.ledRow}:${info.ledCol}`);
            if (keyId) {
                sliceResults[keyId] = {
                    travelMm: info.travelMm,
                    rapidTrigger: info.rapidTrigger,
                    separateSens: info.separateSens,
                    pressSensitivityMm: info.pressSensitivityMm,
                    releaseSensitivityMm: info.releaseSensitivityMm
                };
            }
        };

        this.on('per_key_actuation', onRow);
        try {
            for (const k of slice) {
                if (!this.isConnected() || this._busyWriting || this._liveStreaming || this._calibrating || this._lastUserWriteAt !== startWriteAt) {
                    return;
                }
                const pkt = protocol.buildPerKeyActuationQueryPacket(k.ledRow, k.ledCol);
                await this.transport.sendReportFast(0x01, pkt);
                await delay(4);
            }

            const t0 = Date.now();
            while (Object.keys(sliceResults).length < slice.length && (Date.now() - t0) < 110) {
                if (!this.isConnected() || this._busyWriting || this._lastUserWriteAt !== startWriteAt) return;
                await delay(15);
            }
        } finally {
            this.off('per_key_actuation', onRow);
        }

        if (this._lastUserWriteAt !== startWriteAt || this._busyWriting || !this.isConnected()) return;

        Object.assign(this._wdActBuffer, sliceResults);
        this._wdActCursor = start + slice.length;

        if (this._wdActCursor >= total) {
            const snapshot = { ...this._wdActBuffer };
            this._wdActCursor = 0;
            this._wdActBuffer = {};
            // Yalnızca tam/neredeyse tam tarama tamamlandıysa fark kontrolü için yayınla
            if (Object.keys(snapshot).length >= Math.floor(total * 0.92)) {
                this._emit('per_key_actuation_watchdog', snapshot);
            }
        }
    }

    // 1. Hall Effect Actuation & Per-Key Read (Opcode 0x21 — 81/81 retry destekli tam okuma)
    async readAllPerKeyActuation({ stepGapMs = 5, onProgress = null } = {}) {
        if (!this.isConnected()) return null;
        const coordToId = new Map();
        const keyById = new Map();
        for (const k of KB916L_KEYS) {
            if (k.ledRow != null && k.ledCol != null) {
                coordToId.set(`${k.ledRow}:${k.ledCol}`, k.id);
                keyById.set(k.id, k);
            }
        }

        const results = {};
        const totalKeys = coordToId.size;
        let lastProgressEmit = 0;

        const onRow = (info) => {
            const keyId = coordToId.get(`${info.ledRow}:${info.ledCol}`);
            if (keyId) {
                results[keyId] = {
                    travelMm: info.travelMm,
                    rapidTrigger: info.rapidTrigger,
                    separateSens: info.separateSens,
                    pressSensitivityMm: info.pressSensitivityMm,
                    releaseSensitivityMm: info.releaseSensitivityMm
                };
                const count = Object.keys(results).length;
                if (onProgress && (count === totalKeys || count - lastProgressEmit >= 8)) {
                    lastProgressEmit = count;
                    onProgress(count, totalKeys);
                }
            }
        };

        this.on('per_key_actuation', onRow);
        try {
            if (onProgress) onProgress(0, totalKeys);

            // 1. Tur: Tüm 81 tuşu sorgula
            for (const k of KB916L_KEYS) {
                if (!this.isConnected() || this._busyWriting) break;
                if (k.ledRow == null || k.ledCol == null) continue;
                const pkt = protocol.buildPerKeyActuationQueryPacket(k.ledRow, k.ledCol);
                await this.transport.sendReportFast(0x01, pkt);
                if (stepGapMs > 0) await delay(stepGapMs);
            }

            // Cevapların tamamlanması için bekle (erken biterse hemen çık)
            const waitForAll = async (maxMs) => {
                const start = Date.now();
                while (Object.keys(results).length < totalKeys && (Date.now() - start) < maxMs) {
                    if (!this.isConnected()) break;
                    await delay(20);
                }
            };
            await waitForAll(280);

            // 2. Tur (Retry): Kaçan tuş varsa yalnızca onları tekrar sorgula
            const missingIds = [...keyById.keys()].filter(id => !results[id]);
            if (missingIds.length > 0 && this.isConnected() && !this._busyWriting) {
                for (const id of missingIds) {
                    const k = keyById.get(id);
                    const pkt = protocol.buildPerKeyActuationQueryPacket(k.ledRow, k.ledCol);
                    await this.transport.sendReportFast(0x01, pkt);
                    await delay(8);
                }
                await waitForAll(260);
            }

            if (onProgress) onProgress(Object.keys(results).length, totalKeys);
        } finally {
            this.off('per_key_actuation', onRow);
        }

        if (Object.keys(results).length > 0) {
            this._emit('per_key_actuation_loaded', results);
        }
        return results;
    }

    async setActuation({
        travelMm = 1.70,
        rapidTrigger = true,
        separateSens = false,
        pressSensitivityMm = 0.05,
        releaseSensitivityMm = 0.05,
        keyMask = null,
        selectedKeys = null,
        silent = false,
        timeoutMs = 700
    } = {}) {
        if (!this.isConnected()) return false;
        this._busyWriting = true;
        this.markUserWrite();

        const resolvedMask = keyMask || (Array.isArray(selectedKeys) && selectedKeys.length > 0
            ? protocol.buildKeyMaskFromKeys(selectedKeys)
            : null);

        const ackPromise = new Promise((resolve) => {
            let done = false;
            const finish = (gotAck) => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                this.off('actuation_ack', onAck);
                resolve(gotAck);
            };
            const onAck = () => finish(true);
            const timer = setTimeout(() => finish(false), timeoutMs);
            this.on('actuation_ack', onAck);
        });

        try {
            const pkt = protocol.buildActuationPacket({
                travelMm,
                rapidTrigger,
                separateSens,
                pressSensitivityMm,
                releaseSensitivityMm,
                keyMask: resolvedMask
            });
            const ok = await this.transport.sendReport(0x01, pkt, true);
            if (!ok) return false;
            await ackPromise;

            if (!silent) {
                const scopeLabel = (Array.isArray(selectedKeys) && selectedKeys.length > 0)
                    ? `${selectedKeys.length} seçili tuşa`
                    : 'tüm klavyeye';
                showToast(`Tetikleme (${Number(travelMm).toFixed(2)} mm) ${scopeLabel} uygulandı.`, 'success');
            }
            return true;
        } finally {
            this.markUserWrite();
            this._busyWriting = false;
        }
    }

    // 1B. Donanımsal Hall Effect Kalibrasyonu (Opcode 0x21 Subcmd 0x0F / 0x10)
    async startCalibration() {
        if (!this.isConnected()) return false;
        this._calibrating = true;
        this.markUserWrite();
        const pkt = protocol.buildCalibrationStartPacket();
        const ok = await this.transport.sendReport(0x01, pkt, false);
        if (!ok) this._calibrating = false;
        return ok;
    }

    async stopCalibration() {
        const wasCal = this._calibrating;
        this._calibrating = false;
        this.markUserWrite();
        if (!this.isConnected() || !wasCal) return false;
        const pkt = protocol.buildCalibrationStopPacket();
        return await this.transport.sendReport(0x01, pkt, true);
    }

    // 2. Snap Tap / PRCS (Opcode 0x24)
    async setSnapTapGlobalSwitchAndWaitAck(enabled, { timeoutMs = 900 } = {}) {
        if (!this.isConnected()) return false;
        this._busyWriting = true;
        this.markUserWrite();
        const startedAt = Date.now();

        try {
            localStorage.setItem('kb916_prcs_enabled', JSON.stringify(!!enabled));
        } catch (e) {}

        const ackPromise = new Promise((resolve) => {
            let done = false;
            const finish = (gotAck) => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                this.off('snaptap_switch_ack', onAck);
                resolve(gotAck);
            };
            const onAck = () => finish(true);
            const timer = setTimeout(() => finish(false), timeoutMs);
            this.on('snaptap_switch_ack', onAck);
        });

        try {
            const pkt = protocol.buildPrcsGlobalSwitch(enabled);
            const ok = await this.transport.sendReport(0x01, pkt, true);
            if (!ok) return false;
            await ackPromise;
            const elapsed = Date.now() - startedAt;
            if (elapsed < 220) await delay(220 - elapsed);
            return true;
        } finally {
            this.markUserWrite();
            this._busyWriting = false;
        }
    }

    async setSnapTapPairsAndWaitAck(pairs = [], { timeoutMs = 1400 } = {}) {
        if (!this.isConnected()) return false;
        if (!Array.isArray(pairs)) throw new Error("setSnapTapPairs dizi bekler.");
        if (pairs.length > 20) throw new Error(`En fazla 20 tuş çifti eklenebilir.`);

        this._busyWriting = true;
        this.markUserWrite();
        const startedAt = Date.now();

        let ackCount = 0;
        const ackPromise = new Promise((resolve) => {
            let done = false;
            const finish = (gotAck) => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                this.off('snaptap_pairs_ack', onAck);
                resolve(gotAck);
            };
            const onAck = () => {
                ackCount += 1;
                if (ackCount >= 2) finish(true);
            };
            const timer = setTimeout(() => finish(ackCount > 0), timeoutMs);
            this.on('snaptap_pairs_ack', onAck);
        });

        try {
            const [chunk0, chunk1] = protocol.buildSnapTapChunks(pairs);
            const ok0 = await this.transport.sendReport(0x01, chunk0, true);
            const ok1 = await this.transport.sendReport(0x01, chunk1, true);
            if (!ok0 || !ok1) return false;

            await ackPromise;
            try {
                localStorage.setItem('kb916_prcs_pairs', JSON.stringify(pairs));
            } catch (e) {}

            const elapsed = Date.now() - startedAt;
            if (elapsed < 280) await delay(280 - elapsed);
            return true;
        } finally {
            this.markUserWrite();
            this._busyWriting = false;
        }
    }

    async readSnapTap(stepGapMs = 60) {
        const swPkt = protocol.buildSnapTapReadSwitchPacket();
        await this.transport.sendReport(0x01, swPkt, false);
        await delay(stepGapMs);
        if (!this.isConnected()) return false;

        const c0Pkt = protocol.buildSnapTapReadPairsPacket(0);
        await this.transport.sendReport(0x01, c0Pkt, false);
        await delay(stepGapMs);
        if (!this.isConnected()) return false;

        const c1Pkt = protocol.buildSnapTapReadPairsPacket(1);
        await this.transport.sendReport(0x01, c1Pkt, false);
        return true;
    }

    // 3. Polling Rate (Opcode 0x21, Subcmd 0x09)
    async setPollingRate(hz) {
        this.markUserWrite();
        this.stopWatchdog();
        const pkt = protocol.buildPollingRatePacket(hz);
        this.transport.expectingReset = true;

        try {
            await this.transport.sendReport(0x01, pkt, true);
        } catch (e) {}

        await this.transport.teardownDevice('reset');
        this.transport.isReconnecting = true;
        this.transport.emit(
            'status',
            'reconnecting',
            `${hz} Hz uygulanıyor — Klavye yeniden başlatılıyor...`,
            'Yeniden Bağlanılıyor...',
            true
        );
        this.transport._scheduleAutoReconnect(1250);
        return true;
    }

    async getPollingRate() {
        const pkt = protocol.buildPollingRateQueryPacket();
        return await this.transport.sendReport(0x01, pkt, false);
    }

    // 4. Onboard Lighting (Opcode 0x07 / 0x08)
    async setLighting(zone = 0, {
        mode = 0,
        brightness = 4,
        speed = 4,
        primaryColor = '#00f0ff',
        secondaryColor = '#ff0055',
        direction = 0,
        fullColor = false
    } = {}, { silent = false } = {}) {
        this.markUserWrite();
        const pri = typeof primaryColor === 'string' ? hexToRgb(primaryColor) : primaryColor;
        const sec = typeof secondaryColor === 'string' ? hexToRgb(secondaryColor) : secondaryColor;

        const pkt = protocol.buildLightingPacket(zone, {
            mode,
            brightness,
            speed,
            r: pri.r, g: pri.g, b: pri.b,
            bgR: sec.r, bgG: sec.g, bgB: sec.b,
            direction,
            fullColor: fullColor ? 1 : 0
        });

        const ok = await this.transport.sendReport(0x01, pkt, true);
        if (ok && !silent) {
            showToast("Işık ayarları klavyeye uygulandı.", 'success');
        }
        return ok;
    }

    async getLighting(zone = 0) {
        const pkt = protocol.buildLightingQueryPacket(zone);
        return await this.transport.sendReport(0x01, pkt, false);
    }

    // 5. WinLock (Opcode 0x14)
    async setWinLock({ win = 0, shiftTab = 0, altTab = 0, altF4 = 0 } = {}, { silent = false } = {}) {
        this.markUserWrite();
        try {
            localStorage.setItem('kb916_winlock', JSON.stringify({
                win: !!win,
                shiftTab: !!shiftTab,
                altTab: !!altTab,
                altF4: !!altF4
            }));
        } catch (e) {}

        const pkt = protocol.buildWinLockPacket({ win, shiftTab, altTab, altF4 });
        const ok = await this.transport.sendReport(0x01, pkt, true);
        if (ok && !silent) {
            showToast("WinLock ayarları klavyeye kaydedildi.", 'success');
        }
        return ok;
    }

    // 5B. Donanımsal Fabrika Ayarlarına Sıfırlama (Opcode 0x14, Subcmd 0x03)
    async factoryResetAndWaitAck() {
        if (!this.isConnected()) return false;
        if (this._calibrating) {
            await this.stopCalibration();
        }
        await this.exitLiveStreamMode();

        this._busyWriting = true;
        this.markUserWrite();
        try {
            const ackPromise = new Promise((resolve) => {
                let done = false;
                const finish = (val) => {
                    if (done) return;
                    done = true;
                    clearTimeout(timer);
                    this.off('winlock_ack', onAck);
                    resolve(val);
                };
                const onAck = () => finish(true);
                const timer = setTimeout(() => finish(false), 1500);
                this.on('winlock_ack', onAck);
            });

            const pkt = protocol.buildFactoryResetPacket();
            const ok = await this.transport.sendReport(0x01, pkt, true);
            if (!ok) return false;

            await ackPromise;
            // LED sürücüsü ~0.5 sn sönüp fabrika gökkuşağı modunda yeniden başlar (USB kopmaz)
            await delay(750);

            try {
                localStorage.removeItem('kb916_keymap_v5');
                localStorage.removeItem('kb916_keymap');
                localStorage.removeItem('kb916_senior_v6');
                localStorage.removeItem('kb916_prcs_pairs');
                localStorage.removeItem('kb916_winlock');
            } catch (e) {}

            return true;
        } finally {
            this.markUserWrite();
            this._busyWriting = false;
        }
    }

    // 6. Key Map (0x18) + SeniorKey DKS/MT (0x22) Atomik Yazıcı
    async writeKeyMapAndSeniorKeysAndWaitAck({
        layer0Bindings = {},
        layerFnBindings = {},
        seniorRules = [],
        layers = [protocol.KEYMAP_LAYER_DEFAULT, protocol.KEYMAP_LAYER_FN],
        syncSeniorSlots = false,
        clearAllSeniorSlots = false,
        timeoutMs = 2600
    } = {}) {
        if (!this.isConnected()) return false;
        this._busyWriting = true;
        this.markUserWrite();
        const startedAt = Date.now();

        const effectiveL0 = { ...layer0Bindings };
        const seniorPackets = [];

        if (clearAllSeniorSlots || syncSeniorSlots || (Array.isArray(seniorRules) && seniorRules.length > 0)) {
            const bySlot = new Map();
            (seniorRules || []).forEach((rule, idx) => {
                const slot = rule.slot !== undefined ? rule.slot : idx;
                if (slot >= 0 && slot < 40) {
                    bySlot.set(slot, rule);
                    if (rule.keyId) {
                        effectiveL0[rule.keyId] = {
                            id: `senior_${slot}`,
                            label: rule.name || `${rule.type.toUpperCase()}${slot + 1}`,
                            badge: rule.type === 'dks' ? 'DKS' : (rule.type === 'tgl' ? 'TGL' : 'MT'),
                            bytes: [0x17, slot & 0xFF, 0x00, 0x00]
                        };
                    }
                }
            });

            const maxSlot = clearAllSeniorSlots ? 40 : (syncSeniorSlots ? Math.min(40, Math.max(bySlot.size + 4, 10)) : 0);
            const slotsToSend = new Set(bySlot.keys());
            if (syncSeniorSlots || clearAllSeniorSlots) {
                for (let s = 0; s < maxSlot; s++) slotsToSend.add(s);
            }

            for (const slot of [...slotsToSend].sort((a, b) => a - b)) {
                const rule = bySlot.get(slot);
                if (!rule) {
                    seniorPackets.push(protocol.buildSeniorKeyEmptyPacket(slot));
                } else if (rule.type === 'mt') {
                    seniorPackets.push(protocol.buildModTapPacket({
                        slot,
                        holdBytes: rule.holdBytes,
                        tapBytes: rule.tapBytes,
                        holdDurationMs: rule.holdDurationMs
                    }));
                } else if (rule.type === 'dks') {
                    seniorPackets.push(protocol.buildDksPacket({
                        slot,
                        topMm: rule.topMm,
                        bottomMm: rule.bottomMm,
                        rows: rule.rows
                    }));
                } else if (rule.type === 'tgl') {
                    seniorPackets.push(protocol.buildTglPacket({
                        slot,
                        keyBytes: rule.keyBytes
                    }));
                }
            }
        }

        const keymapPackets = [];
        for (const layerId of layers) {
            const mapObj = (layerId === protocol.KEYMAP_LAYER_FN) ? layerFnBindings : effectiveL0;
            keymapPackets.push(...protocol.buildKeyMapLayerChunks(layerId, mapObj, KB916L_KEYS));
        }

        const expectedKmAcks = keymapPackets.length;
        const expectedSrAcks = seniorPackets.length;
        let kmAcks = 0;
        let srAcks = 0;

        const ackPromise = new Promise((resolve) => {
            let done = false;
            const finish = (gotAck) => {
                if (done) return;
                done = true;
                clearTimeout(timer);
                this.off('keymap_ack', onKm);
                this.off('seniorkey_ack', onSr);
                resolve(gotAck);
            };
            const check = () => {
                if (kmAcks >= expectedKmAcks && srAcks >= expectedSrAcks) finish(true);
            };
            const onKm = () => { kmAcks += 1; check(); };
            const onSr = () => { srAcks += 1; check(); };
            const timer = setTimeout(() => finish((kmAcks + srAcks) > 0), timeoutMs);
            this.on('keymap_ack', onKm);
            this.on('seniorkey_ack', onSr);
        });

        try {
            const now = Date.now();
            const elapsedFlash = now - this.transport.lastFlashWriteTime;
            if (elapsedFlash < this.transport.FLASH_COOLDOWN_MS) {
                await delay(this.transport.FLASH_COOLDOWN_MS - elapsedFlash);
            }

            for (let i = 0; i < seniorPackets.length; i++) {
                const ok = await this.transport.sendReportFast(0x01, seniorPackets[i]);
                if (!ok) return false;
                await delay(5);
            }
            for (let i = 0; i < keymapPackets.length; i++) {
                const ok = await this.transport.sendReportFast(0x01, keymapPackets[i]);
                if (!ok) return false;
                if (i < keymapPackets.length - 1) await delay(6);
            }
            this.transport.lastFlashWriteTime = Date.now();

            await ackPromise;
            const elapsed = Date.now() - startedAt;
            if (elapsed < 260) await delay(260 - elapsed);
            return true;
        } finally {
            this.markUserWrite();
            this._busyWriting = false;
        }
    }

    saveKeyMapLocal(layersObj) {
        try {
            localStorage.setItem('kb916_keymap_v5', JSON.stringify({
                layer0: layersObj?.layer0 || {},
                layerFn: layersObj?.layerFn || {}
            }));
        } catch (e) {}
    }

    loadKeyMapLocal() {
        const hydrateEntry = (entry) => {
            if (!entry || typeof entry !== 'object') return null;
            if (Array.isArray(entry.bytes) && entry.bytes.length === 4) return entry;
            if (entry.scancode !== undefined) {
                return { ...entry, bytes: [0x00, entry.scancode & 0xFF, 0x00, 0x00] };
            }
            const preset = findKeyMapPresetById(entry.id);
            if (preset && preset.bytes) {
                return { ...entry, bytes: [...preset.bytes] };
            }
            return null;
        };

        const hydrateMap = (obj) => {
            const out = {};
            if (!obj || typeof obj !== 'object') return out;
            for (const [k, v] of Object.entries(obj)) {
                const h = hydrateEntry(v);
                if (h) out[k] = h;
            }
            return out;
        };

        try {
            const rawV5 = localStorage.getItem('kb916_keymap_v5');
            if (rawV5) {
                const parsed = JSON.parse(rawV5);
                return {
                    layer0: hydrateMap(parsed.layer0),
                    layerFn: hydrateMap(parsed.layerFn)
                };
            }
            const rawOld = localStorage.getItem('kb916_keymap');
            if (rawOld) {
                return {
                    layer0: hydrateMap(JSON.parse(rawOld)),
                    layerFn: {}
                };
            }
        } catch (e) {}
        return { layer0: {}, layerFn: {} };
    }

    saveSeniorRulesLocal(rules = []) {
        try {
            localStorage.setItem('kb916_senior_v6', JSON.stringify(rules || []));
        } catch (e) {}
    }

    loadSeniorRulesLocal() {
        try {
            const raw = localStorage.getItem('kb916_senior_v6');
            const parsed = raw ? JSON.parse(raw) : [];
            return Array.isArray(parsed) ? parsed : [];
        } catch (e) {
            return [];
        }
    }

    // 6A. Çoklu Profil Deposu (localStorage Quick-Swap)
    loadProfilesStore() {
        try {
            const raw = localStorage.getItem('kb916_profiles_v7');
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && Array.isArray(parsed.profiles)) {
                    return {
                        activeProfileId: parsed.activeProfileId || null,
                        profiles: parsed.profiles
                    };
                }
            }
        } catch (e) {}
        return { activeProfileId: null, profiles: [] };
    }

    saveProfilesStore(store) {
        try {
            localStorage.setItem('kb916_profiles_v7', JSON.stringify({
                activeProfileId: store?.activeProfileId || null,
                profiles: Array.isArray(store?.profiles) ? store.profiles : []
            }));
        } catch (e) {}
    }

    // 6B. Canlı RGB Akış Motoru (Opcode 0x17 + 0x0F, Gamma 2.2 LUT, Anti-Watchdog)
    _rebuildLiveLut() {
        const scale = 255.0 * this._liveBrightness;
        const g = this._liveGamma;
        for (let i = 0; i < 256; i++) {
            this._liveLut[i] = Math.min(255, Math.max(0, Math.round(Math.pow(i / 255.0, g) * scale)));
        }
    }

    setLiveStreamBrightness(level01) {
        this._liveBrightness = Math.max(0.0, Math.min(1.0, Number(level01) || 0));
        this._rebuildLiveLut();
    }

    isLiveStreaming() {
        return this._liveStreaming;
    }

    enterLiveStreamMode() {
        this._liveStreaming = true;
        this.markUserWrite();
    }

    async exitLiveStreamMode() {
        const wasStreaming = this._liveStreaming;
        this._liveStreaming = false;
        this.markUserWrite();
        if (wasStreaming && this.isConnected()) {
            let guard = 0;
            while (this._liveFrameBusy && guard < 15) {
                await delay(10);
                guard++;
            }
            await this.transport.sendReportFast(0x01, this._liveExitPkt);
        }
    }

    async pushLiveFrame(z0Rgb396, z1Rgb135) {
        if (!this._liveStreaming || !this.isConnected() || this._liveFrameBusy || this._busyWriting || this._calibrating) {
            return false;
        }
        this._liveFrameBusy = true;
        try {
            const lut = this._liveLut;
            const z0Out = this._liveZ0Scaled;
            const z1Out = this._liveZ1Scaled;

            for (let i = 0; i < 396; i++) z0Out[i] = lut[z0Rgb396[i]];
            for (let i = 0; i < 135; i++) z1Out[i] = lut[z1Rgb135[i]];

            this._liveFrameCounter = (this._liveFrameCounter + 1) >>> 0;
            const fc = this._liveFrameCounter;

            const dummyOffset = 16 * 3;
            z0Out[dummyOffset] = fc & 0xFF;
            z0Out[dummyOffset + 1] = (fc >> 8) & 0xFF;
            z0Out[0] ^= (fc & 1);
            z1Out[0] ^= (fc & 1);

            if (!await this.transport.sendReportFast(0x01, this._liveEnterPkt)) return false;

            for (let c = 0; c < this._liveZ0Chunks.length; c++) {
                const ch = this._liveZ0Chunks[c];
                ch.pkt.set(z0Out.subarray(ch.srcOffset, ch.srcOffset + ch.byteLen), 5);
                if (!await this.transport.sendReportFast(0x01, ch.pkt)) return false;
            }

            for (let c = 0; c < this._liveZ1Chunks.length; c++) {
                const ch = this._liveZ1Chunks[c];
                ch.pkt.set(z1Out.subarray(ch.srcOffset, ch.srcOffset + ch.byteLen), 5);
                if (!await this.transport.sendReportFast(0x01, ch.pkt)) return false;
            }

            return true;
        } finally {
            this._liveFrameBusy = false;
        }
    }

    // 7. Raw Injection (Dev Mode)
    async sendRawOpcode(opcode, payloadBytes = []) {
        const pkt = protocol.buildRawPacket(opcode, payloadBytes);
        return await this.transport.sendReport(0x01, pkt, false);
    }
}

export const kb = new KB916LProApi();

if (typeof window !== 'undefined') {
    window.kb = kb;
}
