// src/lib/hid/hid-transport.js — WebHID + Tauri v2 Çift Modlu Transport
import { log } from '../ui/terminal-logger.js';
import { parseInputReport, buildHeartbeat } from './protocol.js';

export const VID = 0x2E3C;
export const PID = 0xC365;
export const USAGE_PAGE = 0xFF1B;

export const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;

export async function tauriInvoke(cmd, args = {}) {
    const { invoke } = await import('@tauri-apps/api/core');
    return invoke(cmd, args);
}

export async function tauriListen(event, handler) {
    const { listen } = await import('@tauri-apps/api/event');
    return listen(event, handler);
}

class HidTransport {
    constructor() {
        this.device = null;
        this.heartbeatTimer = null;
        this.reconnectTimer = null;
        this.isReconnecting = false;
        this.expectingReset = false;
        this.lastFlashWriteTime = 0;
        this.FLASH_COOLDOWN_MS = 150;
        this.listeners = new Map();

        this._initGlobalListeners();
    }

    on(event, callback) {
        if (!this.listeners.has(event)) this.listeners.set(event, []);
        this.listeners.get(event).push(callback);
    }

    off(event, callback) {
        if (!this.listeners.has(event)) return;
        this.listeners.set(event, this.listeners.get(event).filter(cb => cb !== callback));
    }

    emit(event, ...args) {
        if (!this.listeners.has(event)) return;
        for (const cb of this.listeners.get(event)) {
            try { cb(...args); } catch (err) { console.error(`Listener error for ${event}:`, err); }
        }
    }

    _initGlobalListeners() {
        if (isTauri) {
            tauriListen('hid-report', ({ payload }) => {
                const arr = new Uint8Array(payload.data);
                const parsed = parseInputReport(payload.report_id, arr);
                this.emit('report', parsed, payload.report_id, arr);
            });

            tauriListen('hid-connected', async ({ payload }) => {
                if (this.isConnected()) return;
                log(`Klavye arka plan HID servisi tarafından algılandı (${payload?.product_name || 'KB916L Pro'}).`);
                await this.openDevice({
                    opened: true,
                    productName: payload?.product_name || 'KB916L Pro',
                    _tauri: true
                });
            });

            tauriListen('hid-disconnected', ({ payload }) => {
                const wasReset = this.expectingReset;
                log(wasReset ? 'USB soft-reset nedeniyle bağlantı geçici olarak ayrıldı.' : 'Donanım bağlantısı koptu.');
                this.teardownDevice(wasReset ? 'reset' : (payload || 'unplugged'));
                if (wasReset) {
                    this.isReconnecting = true;
                    this.emit('status', 'reconnecting', 'Klavye yeniden başlatılıyor (USB Reset)...', 'Yeniden Bağlanılıyor...', true);
                    this._scheduleAutoReconnect(1200);
                } else {
                    this.emit('status', 'disconnected', 'Klavye bağlantısı kesildi. Lütfen cihazı bağlayın.', 'Klavyeyi Bağla', false);
                }
            });
            return;
        }

        if (typeof navigator === 'undefined' || !navigator.hid) return;

        navigator.hid.addEventListener('disconnect', (event) => {
            if (event.device.vendorId === VID && event.device.productId === PID) {
                const wasReset = this.expectingReset;
                log(wasReset ? 'USB soft-reset nedeniyle bağlantı geçici olarak ayrıldı.' : 'Donanım bağlantısı koptu.');
                this.teardownDevice(wasReset ? 'reset' : 'unplugged');

                if (wasReset) {
                    this.isReconnecting = true;
                    this.emit('status', 'reconnecting', 'Klavye yeniden başlatılıyor (USB Reset)...', 'Yeniden Bağlanılıyor...', true);
                    this._scheduleAutoReconnect(1200);
                } else {
                    this.emit('status', 'disconnected', 'Klavye bağlantısı kesildi. Lütfen cihazı bağlayın.', 'Klavyeyi Bağla', false);
                }
            }
        });

        navigator.hid.addEventListener('connect', async (event) => {
            const dev = event.device;
            if (dev.vendorId === VID && dev.productId === PID) {
                log(`Klavye USB hattında algılandı (VID 0x${dev.vendorId.toString(16)}).`);
                setTimeout(async () => {
                    if (this.isConnected()) return;
                    const target = await this.getGrantedDevice() || dev;
                    if (target) await this.openDevice(target);
                }, 400);
            }
        });
    }

    _scheduleAutoReconnect(delayMs) {
        if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            this.attemptAutoReconnect();
        }, delayMs);
    }

    async getGrantedDevice() {
        if (isTauri) {
            try {
                const st = await tauriInvoke('hid_status');
                if (st?.connected) return { opened: true, productName: st.product_name, _tauri: true };
                const res = await tauriInvoke('hid_connect');
                return { opened: true, productName: res.product_name, _tauri: true };
            } catch {
                return null;
            }
        }
        if (!navigator.hid) return null;
        try {
            const granted = await navigator.hid.getDevices();
            return granted.find(d =>
                d.vendorId === VID &&
                d.productId === PID &&
                d.collections.some(c => c.usagePage === USAGE_PAGE)
            ) || granted.find(d => d.vendorId === VID && d.productId === PID) || null;
        } catch {
            return null;
        }
    }

    async requestDevice() {
        if (isTauri) {
            const res = await tauriInvoke('hid_connect');
            return { opened: true, productName: res.product_name, _tauri: true };
        }
        if (!navigator.hid) {
            throw new Error('Tarayıcınız WebHID desteklemiyor. Google Chrome veya Microsoft Edge kullanın.');
        }

        let target = await this.getGrantedDevice();
        if (!target) {
            const devices = await navigator.hid.requestDevice({
                filters: [{ vendorId: VID, productId: PID, usagePage: USAGE_PAGE }]
            });
            if (!devices || !devices.length) throw new Error('Cihaz seçimi iptal edildi.');
            target = devices.find(d => d.collections.some(c => c.usagePage === USAGE_PAGE)) || devices[0];
        }
        return target;
    }

    async openDevice(device) {
        if (!device) return false;
        if (this.device === device && this.device.opened) return true;
        try {
            if (!isTauri && !device.opened) await device.open();
            if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
            this.device = device;
            this.isReconnecting = false;
            this.expectingReset = false;

            if (!isTauri) {
                this.device.oninputreport = (event) => {
                    const arr = new Uint8Array(event.data.buffer);
                    const parsed = parseInputReport(event.reportId, arr);
                    this.emit('report', parsed, event.reportId, arr);
                };
            }

            this.startHeartbeat();
            this.emit('status', 'connected', 'Bağlandı', 'Bağlı', true);
            this.emit('connected', device);
            log(`Bağlantı kuruldu: ${device.productName || 'KB916L Pro'}`);
            return true;
        } catch (err) {
            log(`Açılış Hatası: ${err.message}`, 'error');
            this.emit('error', err);
            return false;
        }
    }

    async teardownDevice(reason = 'manual') {
        if (this.heartbeatTimer) { clearInterval(this.heartbeatTimer); this.heartbeatTimer = null; }
        if (reason !== 'reset' && this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }

        const hadDevice = !!this.device;
        if (this.device) {
            const old = this.device;
            this.device = null;
            if (isTauri && reason === 'manual') {
                try { await tauriInvoke('hid_disconnect'); } catch {}
            } else if (!isTauri) {
                try { old.oninputreport = null; if (old.opened) await old.close(); } catch {}
            }
        }

        if (reason !== 'reset') {
            this.isReconnecting = false;
            this.expectingReset = false;
        }
        if (hadDevice || reason === 'manual') this.emit('disconnected', reason);
    }

    startHeartbeat() {
        if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
        this.heartbeatTimer = setInterval(async () => {
            if (!this.isConnected() || this.isReconnecting) return;
            const ok = await this.sendReportFast(0x01, buildHeartbeat());
            if (!ok) {
                const wasReset = this.expectingReset;
                log('Heartbeat kesildi, oturum kapatılıyor.', 'warn');
                await this.teardownDevice(wasReset ? 'reset' : 'lost');
                if (wasReset) {
                    this.isReconnecting = true;
                    this.emit('status', 'reconnecting', 'Klavye yeniden başlatılıyor (USB Reset)...', 'Yeniden Bağlanılıyor...', true);
                    this._scheduleAutoReconnect(1200);
                } else {
                    this.emit('status', 'disconnected', 'Klavye bağlantısı koptu. Lütfen tekrar bağlayın.', 'Klavyeyi Bağla', false);
                }
            }
        }, 2500);
    }

    async attemptAutoReconnect() {
        if (this.isConnected()) return;
        try {
            const target = await this.getGrantedDevice();
            if (target && await this.openDevice(target)) {
                log('Otomatik yeniden bağlantı başarılı.');
                return;
            }
        } catch {}
        this.isReconnecting = false;
        this.expectingReset = false;
        this.emit('status', 'ready_reconnect', 'USB sıfırlama tamamlandı — Yeniden bağlanmak için tıklayın.', 'Tek Tıkla Bağlan', false);
    }

    async sendReport(reportId, dataArray, isFlashWrite = false) {
        if (!this.isConnected()) return false;
        if (isFlashWrite) {
            const elapsed = Date.now() - this.lastFlashWriteTime;
            if (elapsed < this.FLASH_COOLDOWN_MS) {
                await new Promise(r => setTimeout(r, this.FLASH_COOLDOWN_MS - elapsed));
            }
            this.lastFlashWriteTime = Date.now();
        }
        if (!this.isConnected()) return false;

        const pkt = new Uint8Array(63);
        for (let i = 0; i < Math.min(pkt.length, dataArray.length); i++) pkt[i] = dataArray[i];
        return this.sendReportFast(reportId, pkt);
    }

    async sendReportFast(reportId, pkt63) {
        if (!this.isConnected()) return false;
        try {
            if (isTauri) {
                await tauriInvoke('hid_send_report', { reportId, data: Array.from(pkt63) });
            } else {
                await this.device.sendReport(reportId, pkt63);
            }
            return true;
        } catch (err) {
            log(`Gönderim hatası: ${err?.message || err}`, 'warn');
            return false;
        }
    }

    isConnected() {
        return !!(this.device && this.device.opened);
    }
}

export const transport = new HidTransport();
