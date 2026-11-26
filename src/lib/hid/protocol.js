// js/hid/protocol.js
import { devWarn } from '../ui/terminal-logger.js';

export let DEV_MODE = true;

export const KEYMAP_LAYER_DEFAULT = 0x00;
export const KEYMAP_LAYER_FN = 0x02;

const BLOCKED_DANGEROUS_OPCODES = new Set([
    0xAA, // Nuvoton ISP entry
    0xEE, // Bootloader jump
    0xA0, // Firmware erase
    0xFA, // Mass erase
    0xFD, // Sector erase
    0xFE, // System reset / DFU
    0xFF  // Uninitialized / Flash corrupt
]);

const KNOWN_SAFE_OPCODES = new Set([
    0x01, // Heartbeat / Telemetri
    0x02, // Side light info
    0x07, // Zone 0 RGB (Matris)
    0x08, // Zone 1 RGB (Difüzör)
    0x0A, // RGB Mode Table Query
    0x0D, // Firmware Version & Build Date Query (startup_read Confirmed)
    0x0E, // Device Capabilities Query
    0x0F, // Canlı RGB Frame Chunk Akışı
    0x14, // Win Lock & Özel Modlar
    0x15, // Device UUID Query (startup_read Confirmed)
    0x17, // Canlı RGB Akış Modu (Enter / Exit)
    0x18, // KeyMap Download (Layer 0x00 Default & Layer 0x02 FN — Wireshark Confirmed)
    0x19, // Macro Download (10 Slot x 5 Chunk — Wireshark Confirmed)
    0x21, // Polling Rate (0x09) + Actuation/RT Set (0x00/0x0C/0x0D) + Per-Key Read (0x05) + Calibration (0x0F/0x10)
    0x22, // SeniorKey (DKS / MT / TGL — 40 Slot — KeyMap Download Confirmed)
    0x24, // Snap Tap / PRCS (Hardware Confirmed)
    0x29, // Legacy / Experimental
    0x90  // Legacy / Fallback
]);

export function validatePacket(packet) {
    if (!(packet instanceof Uint8Array)) {
        throw new Error("Protokol Hatası: Paket Uint8Array tipinde olmalıdır.");
    }
    if (packet.length !== 63) {
        throw new Error(`Protokol Hatası: Paket uzunluğu tam 63 byte olmalıdır! (Alınan: ${packet.length} byte)`);
    }

    const opcode = packet[0];

    if (BLOCKED_DANGEROUS_OPCODES.has(opcode)) {
        throw new Error(`HARD-BRICK KORUMASI: Tehlikeli Opcode 0x${opcode.toString(16).toUpperCase()} donanıma gönderilemez!`);
    }

    if (!KNOWN_SAFE_OPCODES.has(opcode)) {
        if (!DEV_MODE) {
            throw new Error(`Güvenlik Koruması: Bilinmeyen Opcode 0x${opcode.toString(16).toUpperCase()} engellendi.`);
        } else {
            devWarn(`Bilinmeyen / Deneysel Opcode 0x${opcode.toString(16).toUpperCase()} gönderiliyor.`);
        }
    }

    return true;
}

// 1. HEARTBEAT & DEVICE INFO (OPCODE 0x01 / 0x0D / 0x15)
export function buildHeartbeat() {
    const pkt = new Uint8Array(63);
    pkt[0] = 0x01;
    pkt[4] = 0x01;
    validatePacket(pkt);
    return pkt;
}

export function buildFirmwareInfoQueryPacket() {
    const pkt = new Uint8Array(63);
    pkt[0] = 0x0D;
    validatePacket(pkt);
    return pkt;
}

export function buildDeviceUuidQueryPacket() {
    const pkt = new Uint8Array(63);
    pkt[0] = 0x15;
    validatePacket(pkt);
    return pkt;
}

// 2. POLLING RATE (OPCODE 0x21, Subcmd 0x09)
const RATE_MAP = { 1000: 1, 2000: 2, 4000: 4, 8000: 8 };

export function buildPollingRatePacket(hz) {
    const rateByte = RATE_MAP[hz] || 1;
    const pkt = new Uint8Array(63);
    pkt[0] = 0x21;
    pkt[4] = 0x18;
    pkt[5] = 0x09;
    pkt[6] = 0x01; // Set
    pkt[7] = rateByte;
    validatePacket(pkt);
    return pkt;
}

export function buildPollingRateQueryPacket() {
    const pkt = new Uint8Array(63);
    pkt[0] = 0x21;
    pkt[4] = 0x18;
    pkt[5] = 0x09;
    pkt[6] = 0x00; // Query
    validatePacket(pkt);
    return pkt;
}

// 3. ONBOARD RGB LIGHTING (OPCODE 0x07 / 0x08)
export function buildLightingPacket(zone, options = {}) {
    const opcode = (zone === 1) ? 0x08 : 0x07;
    let {
        mode = 0,
        brightness = 4,
        speed = 4,
        r = 0, g = 240, b = 255,
        bgR = 255, bgG = 0, bgB = 85,
        direction = 0,
        fullColor = 0
    } = options;

    brightness = Math.max(0, Math.min(4, Number(brightness) || 0));
    speed = Math.max(0, Math.min(4, Number(speed) || 0));

    const pkt = new Uint8Array(63);
    pkt[0] = opcode;
    pkt[4] = 0x0C;
    pkt[5] = mode & 0xFF;
    pkt[6] = brightness & 0xFF;
    pkt[7] = speed & 0xFF;
    pkt[8] = r & 0xFF;
    pkt[9] = g & 0xFF;
    pkt[10] = b & 0xFF;
    pkt[11] = bgR & 0xFF;
    pkt[12] = bgG & 0xFF;
    pkt[13] = bgB & 0xFF;
    pkt[14] = direction & 0xFF;
    pkt[15] = fullColor ? 1 : 0;

    validatePacket(pkt);
    return pkt;
}

export function buildLightingQueryPacket(zone) {
    const opcode = (zone === 1) ? 0x08 : 0x07;
    const pkt = new Uint8Array(63);
    pkt[0] = opcode;
    pkt[1] = 0x01; // Query
    validatePacket(pkt);
    return pkt;
}

// 4. WIN LOCK (OPCODE 0x14)
export function buildWinLockPacket({ win = 0, shiftTab = 0, altTab = 0, altF4 = 0 } = {}) {
    const pkt = new Uint8Array(63);
    pkt[0] = 0x14;
    pkt[4] = 0x01;
    pkt[12] = win ? 1 : 0;
    pkt[13] = shiftTab ? 1 : 0;
    pkt[14] = altF4 ? 1 : 0;
    pkt[15] = altTab ? 1 : 0;
    validatePacket(pkt);
    return pkt;
}

// 4B. FACTORY RESET (OPCODE 0x14, Subcmd 0x03 — Hardware Confirmed)
export function buildFactoryResetPacket() {
    const pkt = new Uint8Array(63);
    pkt[0] = 0x14; // Opcode: SYSTEM_CONTROL
    pkt[1] = 0x03; // Subcmd: RESTORE_FACTORY_DEFAULTS
    pkt[4] = 0x01; // Payload Length: 1 byte
    pkt[5] = 0x01; // Execute flag
    validatePacket(pkt);
    return pkt;
}

// 5. HALL EFFECT ACTUATION, PER-KEY READ & CALIBRATION (OPCODE 0x21 — %100 Wireshark Doğrulamalı)
export function buildKeyMaskFromKeys(keys = []) {
    const mask = new Uint8Array(22);
    for (const k of keys) {
        if (k.ledRow == null || k.ledCol == null) continue;
        if (k.ledRow < 0 || k.ledRow > 5 || k.ledCol < 0 || k.ledCol > 21) continue;
        mask[k.ledCol] |= (1 << k.ledRow);
    }
    return mask;
}

export function buildActuationPacket({
    travelMm = 1.70,
    rapidTrigger = true,
    separateSens = false,
    pressSensitivityMm = 0.05,
    releaseSensitivityMm = 0.05,
    keyMask = null
} = {}) {
    const travelVal = Math.max(10, Math.min(400, Math.round(Number(travelMm) * 100)));
    const resetVal = (rapidTrigger && separateSens) ? Math.max(1, travelVal - 1) : travelVal;
    const pressVal = Math.max(1, Math.min(200, Math.round(Number(pressSensitivityMm) * 100)));
    const releaseVal = separateSens
        ? Math.max(1, Math.min(200, Math.round(Number(releaseSensitivityMm) * 100)))
        : pressVal;

    // 0x00 = RT Kapalı, 0x0C = RT Açık (Birleşik), 0x0D = RT Açık (Ayrı Basma / Bırakma)
    let modeByte = 0x00;
    if (rapidTrigger) {
        modeByte = separateSens ? 0x0D : 0x0C;
    }

    const pkt = new Uint8Array(63);
    pkt[0] = 0x21;
    pkt[4] = 0x18;
    pkt[5] = modeByte;

    const hasCustomMask = keyMask && keyMask.length === 22 && keyMask.some(b => b !== 0);
    if (hasCustomMask) {
        for (let i = 0; i < 22; i++) pkt[6 + i] = keyMask[i] & 0xFF;
    } else {
        for (let c = 0; c < 22; c++) pkt[6 + c] = 0x3F;
    }

    pkt[28] = travelVal & 0xFF;
    pkt[29] = resetVal & 0xFF;
    pkt[30] = pressVal & 0xFF;
    pkt[31] = releaseVal & 0xFF;
    pkt[32] = (travelVal >> 8) & 0xFF;
    pkt[33] = (resetVal >> 8) & 0xFF;
    pkt[34] = (pressVal >> 8) & 0xFF;
    pkt[35] = (releaseVal >> 8) & 0xFF;

    validatePacket(pkt);
    return pkt;
}

// Per-Key Actuation Read (0x21 Subcmd 0x05 — startup_read.pcapng %100 Doğrulamalı)
export function buildPerKeyActuationQueryPacket(ledRow, ledCol) {
    const pkt = new Uint8Array(63);
    pkt[0] = 0x21;
    pkt[4] = 0x18;
    pkt[5] = 0x05;
    pkt[6] = ledRow & 0xFF;
    pkt[7] = ledCol & 0xFF;
    validatePacket(pkt);
    return pkt;
}

// Donanımsal Hall Effect Kalibrasyonu (0x21 Subcmd 0x0F Başlat / 0x10 Bitir — calibration.pcapng %100 Doğrulamalı)
export function buildCalibrationStartPacket() {
    const pkt = new Uint8Array(63);
    pkt[0] = 0x21;
    pkt[4] = 0x18;
    pkt[5] = 0x0F;
    validatePacket(pkt);
    return pkt;
}

export function buildCalibrationStopPacket() {
    const pkt = new Uint8Array(63);
    pkt[0] = 0x21;
    pkt[4] = 0x18;
    pkt[5] = 0x10;
    validatePacket(pkt);
    return pkt;
}

// 6. SNAP TAP / PRCS (OPCODE 0x24)
export function buildPrcsGlobalSwitch(enabled) {
    const pkt = new Uint8Array(63);
    pkt[0] = 0x24;
    pkt[1] = 0x03;
    pkt[4] = 0x01;
    pkt[5] = enabled ? 0x01 : 0x00;
    validatePacket(pkt);
    return pkt;
}

export function buildSnapTapChunks(pairs = []) {
    const chunk0 = new Uint8Array(63);
    chunk0[0] = 0x24;
    chunk0[1] = 0x00;
    chunk0[3] = 0x00;
    chunk0[4] = 0x28;

    for (let i = 0; i < 10; i++) {
        const pair = pairs[i];
        const offset = 5 + (i * 4);
        if (pair) {
            chunk0[offset] = 0x01;
            chunk0[offset + 1] = (pair.model !== undefined ? pair.model : 0) & 0xFF;
            chunk0[offset + 2] = pair.key1 & 0xFF;
            chunk0[offset + 3] = pair.key2 & 0xFF;
        }
    }
    validatePacket(chunk0);

    const chunk1 = new Uint8Array(63);
    chunk1[0] = 0x24;
    chunk1[1] = 0x00;
    chunk1[3] = 0x01;
    chunk1[4] = 0x28;

    for (let i = 0; i < 10; i++) {
        const pair = pairs[10 + i];
        const offset = 5 + (i * 4);
        if (pair) {
            chunk1[offset] = 0x01;
            chunk1[offset + 1] = (pair.model !== undefined ? pair.model : 0) & 0xFF;
            chunk1[offset + 2] = pair.key1 & 0xFF;
            chunk1[offset + 3] = pair.key2 & 0xFF;
        }
    }
    validatePacket(chunk1);

    return [chunk0, chunk1];
}

export function buildSnapTapReadPairsPacket(chunkIndex = 0) {
    const pkt = new Uint8Array(63);
    pkt[0] = 0x24;
    pkt[1] = 0x01;
    pkt[3] = chunkIndex & 0xFF;
    pkt[4] = 0x01;
    validatePacket(pkt);
    return pkt;
}

export function buildSnapTapReadSwitchPacket() {
    const pkt = new Uint8Array(63);
    pkt[0] = 0x24;
    pkt[1] = 0x02;
    pkt[4] = 0x01;
    validatePacket(pkt);
    return pkt;
}

// 7. KEYMAP DOWNLOAD (OPCODE 0x18 — Layer 0x00 Default & Layer 0x02 FN, 10 Chunk = 528 Byte)
export function buildKeyMapLayerChunks(layerId = KEYMAP_LAYER_DEFAULT, bindingsMap = {}, keysList = []) {
    const table = new Uint8Array(528);

    for (const k of keysList) {
        if (k.ledRow == null || k.ledCol == null) continue;
        const slot = (k.ledRow * 22) + k.ledCol;
        if (slot < 0 || slot >= 132) continue;
        const off = slot * 4;

        const custom = bindingsMap ? bindingsMap[k.id] : null;
        if (custom && Array.isArray(custom.bytes) && custom.bytes.length === 4) {
            table[off]     = custom.bytes[0] & 0xFF;
            table[off + 1] = custom.bytes[1] & 0xFF;
            table[off + 2] = custom.bytes[2] & 0xFF;
            table[off + 3] = custom.bytes[3] & 0xFF;
        } else if (k.id === 'fn' || k.scancode === null) {
            table[off] = 0x01;
        } else {
            table[off]     = 0x00;
            table[off + 1] = k.scancode & 0xFF;
        }
    }

    const chunks = [];
    for (let c = 0; c < 10; c++) {
        const len = c < 9 ? 56 : 24;
        const pkt = new Uint8Array(63);
        pkt[0] = 0x18;
        pkt[1] = layerId & 0xFF;
        pkt[3] = c & 0xFF;
        pkt[4] = len & 0xFF;
        pkt.set(table.subarray(c * 56, c * 56 + len), 5);
        validatePacket(pkt);
        chunks.push(pkt);
    }
    return chunks;
}

// 8. SENIOR KEY: DKS & MT (OPCODE 0x22 — dksmt.pcapng & dks.pcapng %100 Doğrulamalı)
export function buildSeniorKeyEmptyPacket(slot = 0) {
    const pkt = new Uint8Array(63);
    pkt[0] = 0x22;
    pkt[1] = Math.max(0, Math.min(39, slot)) & 0xFF;
    pkt[4] = 0x32; // 50 byte payload
    validatePacket(pkt);
    return pkt;
}

export function buildModTapPacket({
    slot = 0,
    holdBytes = [0x00, 0x04, 0x00, 0x00],
    tapBytes = [0x00, 0x05, 0x00, 0x00],
    holdDurationMs = 200
} = {}) {
    const pkt = new Uint8Array(63);
    pkt[0] = 0x22;
    pkt[1] = Math.max(0, Math.min(39, slot)) & 0xFF;
    pkt[4] = 0x32;
    pkt[5] = 0x02; // Type: MT

    for (let i = 0; i < 4; i++) pkt[6 + i] = (holdBytes[i] || 0) & 0xFF;
    for (let i = 0; i < 4; i++) pkt[10 + i] = (tapBytes[i] || 0) & 0xFF;

    // 10 ms biriminde (örn: 480ms = 48 = 0x30)
    const ticks10ms = Math.max(5, Math.min(250, Math.round(Number(holdDurationMs) / 10)));
    pkt[14] = ticks10ms & 0xFF;

    validatePacket(pkt);
    return pkt;
}

export function buildTglPacket({
    slot = 0,
    keyBytes = [0x00, 0x04, 0x00, 0x00]
} = {}) {
    const pkt = new Uint8Array(63);
    pkt[0] = 0x22;
    pkt[1] = Math.max(0, Math.min(39, slot)) & 0xFF;
    pkt[4] = 0x32; // 50 byte payload
    pkt[5] = 0x03; // Type: TGL (Wireshark TGL.pcapng Pkt #412 Confirmed)

    for (let i = 0; i < 4; i++) pkt[6 + i] = (keyBytes[i] || 0) & 0xFF;

    validatePacket(pkt);
    return pkt;
}

export function buildDksPacket({
    slot = 0,
    topMm = 1.5,
    bottomMm = 3.0,
    rows = []
} = {}) {
    const pkt = new Uint8Array(63);
    pkt[0] = 0x22;
    pkt[1] = Math.max(0, Math.min(39, slot)) & 0xFF;
    pkt[4] = 0x32;
    pkt[5] = 0x01; // Type: DKS

    const topDeci = Math.max(1, Math.min(39, Math.round(Number(topMm) * 10)));
    const botDeci = Math.max(topDeci + 1, Math.min(40, Math.round(Number(bottomMm) * 10)));
    pkt[6] = topDeci & 0xFF;  // Aşama 1 (İlk basış)
    pkt[7] = botDeci & 0xFF;  // Aşama 2 (Dip basış)
    pkt[8] = botDeci & 0xFF;  // Aşama 3 (Dipten kalkış)
    pkt[9] = topDeci & 0xFF;  // Aşama 4 (Tam bırakış)

    // 4 satır x 8 byte: [4-byte action] + [s0, s1, s2, s3] (0x02 = aktif, 0x00 = kapalı)
    for (let r = 0; r < 4; r++) {
        const row = rows[r];
        if (!row || !Array.isArray(row.bytes)) continue;
        const off = 10 + (r * 8);
        for (let i = 0; i < 4; i++) pkt[off + i] = (row.bytes[i] || 0) & 0xFF;
        const stages = Array.isArray(row.stages) ? row.stages : [false, false, false, false];
        for (let s = 0; s < 4; s++) pkt[off + 4 + s] = stages[s] ? 0x02 : 0x00;
    }

    validatePacket(pkt);
    return pkt;
}

export function buildRawPacket(opcode, payloadBytes = []) {
    if (!DEV_MODE) {
        throw new Error("Ham paket enjeksiyonu sadece DEV_MODE = true iken kullanılabilir!");
    }
    const pkt = new Uint8Array(63);
    pkt[0] = opcode & 0xFF;
    for (let i = 0; i < Math.min(62, payloadBytes.length); i++) {
        pkt[1 + i] = payloadBytes[i] & 0xFF;
    }
    validatePacket(pkt);
    return pkt;
}

function decodeAscii(arr, start, len) {
    let out = '';
    const end = Math.min(arr.length, start + len);
    for (let i = start; i < end; i++) {
        const b = arr[i];
        if (b === 0) break;
        if (b >= 32 && b <= 126) out += String.fromCharCode(b);
    }
    return out.trim();
}

export function parseInputReport(reportId, dataViewOrArray) {
    const arr = new Uint8Array(
        dataViewOrArray.buffer ? dataViewOrArray.buffer : dataViewOrArray
    );
    const opcode = arr[0];

    if (opcode === 0x0D) {
        const chunk = arr[3];
        const len = arr[4] || 50;
        const text = decodeAscii(arr, 5, len);
        return { type: 'fw_info', chunk, text, raw: arr };
    }

    if (opcode === 0x15) {
        const len = arr[4] || 32;
        const uuid = decodeAscii(arr, 5, len);
        return { type: 'device_uuid', uuid, raw: arr };
    }

    if (opcode === 0x21) {
        const subcmd = arr[5];
        if (subcmd === 0x09) {
            const code = arr[6];
            const hz = { 1: 1000, 2: 2000, 4: 4000, 8: 8000 }[code] || 1000;
            return { type: 'polling', rateHz: hz, rawCode: code };
        }
        if (subcmd === 0x05 && arr[4] === 0x0C) {
            const modeByte = arr[6];
            const travelVal = arr[7] | (arr[11] << 8);
            const resetVal = arr[8] | (arr[12] << 8);
            const pressVal = arr[9] | (arr[13] << 8);
            const releaseVal = arr[10] | (arr[14] << 8);
            const ledRow = arr[15];
            const ledCol = arr[16];
            return {
                type: 'per_key_actuation',
                ledRow,
                ledCol,
                modeByte,
                rapidTrigger: modeByte === 0x0C || modeByte === 0x0D,
                separateSens: modeByte === 0x0D,
                travelMm: Number((travelVal / 100).toFixed(2)),
                resetMm: Number((resetVal / 100).toFixed(2)),
                pressSensitivityMm: Number((pressVal / 100).toFixed(2)),
                releaseSensitivityMm: Number((releaseVal / 100).toFixed(2)),
                raw: arr
            };
        }
        if (subcmd === 0x0F && arr[4] === 0x18) {
            const active = arr[6] === 0x01;
            const mask = arr.slice(7, 29); // 22-byte matrix bitmask (calibration.pcapng)
            return { type: 'calibration_state', active, mask, raw: arr };
        }
        return { type: 'actuation_ack', status: arr[4], subcmd, raw: arr };
    }

    if (opcode === 0x18) {
        return { type: 'keymap_ack', layer: arr[1], chunk: arr[3], raw: arr };
    }

    if (opcode === 0x22) {
        return { type: 'seniorkey_ack', slot: arr[1], raw: arr };
    }

    if (opcode === 0x07 || opcode === 0x08) {
        const toHex = (n) => n.toString(16).padStart(2, '0');
        return {
            type: 'lighting',
            subcmd: arr[1],
            zone: opcode === 0x07 ? 0 : 1,
            mode: arr[5],
            brightness: arr[6],
            speed: arr[7],
            r: arr[8], g: arr[9], b: arr[10],
            hexColor: `#${toHex(arr[8])}${toHex(arr[9])}${toHex(arr[10])}`,
            bgR: arr[11], bgG: arr[12], bgB: arr[13],
            hexBgColor: `#${toHex(arr[11])}${toHex(arr[12])}${toHex(arr[13])}`,
            direction: arr[14],
            fullColor: arr[15] === 1
        };
    }

    if (opcode === 0x14) {
        return { type: 'winlock_ack' };
    }

    if (opcode === 0x24) {
        const subcmd = arr[1];
        if (subcmd === 0x01) {
            const chunk = arr[3];
            const pairs = [];
            for (let i = 0; i < 10; i++) {
                const offset = 5 + (i * 4);
                const status = arr[offset];
                if (status === 1) {
                    pairs.push({
                        slot: (chunk * 10) + i,
                        model: arr[offset + 1],
                        key1: arr[offset + 2],
                        key2: arr[offset + 3]
                    });
                }
            }
            return { type: 'snaptap_read_pairs', chunk, pairs, raw: arr };
        } else if (subcmd === 0x02) {
            return { type: 'snaptap_read_switch', enabled: arr[5] === 1, raw: arr };
        } else if (subcmd === 0x00) {
            return { type: 'snaptap_pairs_ack', chunk: arr[3], raw: arr };
        } else if (subcmd === 0x03) {
            return { type: 'snaptap_switch_ack', enabled: arr[5] === 1, raw: arr };
        }
        return { type: 'snaptap_ack', subcmd, raw: arr };
    }

    if (opcode === 0x01) {
        return { type: 'heartbeat', raw: arr };
    }

    return { type: 'unknown', opcode, raw: arr };
}

// 9. CANLI RGB AKIŞ PROTOKOLÜ (OPCODE 0x17 & 0x0F)
export function buildLiveModePacket(enabled) {
    const pkt = new Uint8Array(63);
    pkt[0] = 0x17;
    pkt[4] = 0x01;
    pkt[5] = enabled ? 0x01 : 0x00;
    validatePacket(pkt);
    return pkt;
}

export function createLiveChunkTemplates(zone, totalLeds) {
    const templates = [];
    let chunkIdx = 0;
    let offsetLed = 0;
    while (offsetLed < totalLeds) {
        const chunkLeds = Math.min(18, totalLeds - offsetLed);
        const byteLen = chunkLeds * 3;
        const pkt = new Uint8Array(63);
        pkt[0] = 0x0F;
        pkt[1] = zone & 0xFF;
        pkt[2] = 0x00;
        pkt[3] = chunkIdx & 0xFF;
        pkt[4] = byteLen & 0xFF;
        validatePacket(pkt);
        templates.push({ pkt, srcOffset: offsetLed * 3, byteLen });
        offsetLed += chunkLeds;
        chunkIdx += 1;
    }
    return templates;
}
