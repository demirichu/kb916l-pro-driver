// js/config/key-definitions.js

/**
 * Standart USB HID Usage Table (Page 0x07 - Keyboard/Keypad) Scancode Haritası
 * ISO-TR fiziksel tuşları (0x32 IntlHash, 0x64 IntlBackslash) ve F13-F24 dahildir.
 */
export const HID_KEY_MAP = {
    // Harfler (0x04 - 0x1D)
    0x04: { name: 'A', code: 'KeyA' },
    0x05: { name: 'B', code: 'KeyB' },
    0x06: { name: 'C', code: 'KeyC' },
    0x07: { name: 'D', code: 'KeyD' },
    0x08: { name: 'E', code: 'KeyE' },
    0x09: { name: 'F', code: 'KeyF' },
    0x0A: { name: 'G', code: 'KeyG' },
    0x0B: { name: 'H', code: 'KeyH' },
    0x0C: { name: 'I', code: 'KeyI' },
    0x0D: { name: 'J', code: 'KeyJ' },
    0x0E: { name: 'K', code: 'KeyK' },
    0x0F: { name: 'L', code: 'KeyL' },
    0x10: { name: 'M', code: 'KeyM' },
    0x11: { name: 'N', code: 'KeyN' },
    0x12: { name: 'O', code: 'KeyO' },
    0x13: { name: 'P', code: 'KeyP' },
    0x14: { name: 'Q', code: 'KeyQ' },
    0x15: { name: 'R', code: 'KeyR' },
    0x16: { name: 'S', code: 'KeyS' },
    0x17: { name: 'T', code: 'KeyT' },
    0x18: { name: 'U', code: 'KeyU' },
    0x19: { name: 'V', code: 'KeyV' },
    0x1A: { name: 'W', code: 'KeyW' },
    0x1B: { name: 'X', code: 'KeyX' },
    0x1C: { name: 'Y', code: 'KeyY' },
    0x1D: { name: 'Z', code: 'KeyZ' },

    // Sayılar (0x1E - 0x27)
    0x1E: { name: '1', code: 'Digit1' },
    0x1F: { name: '2', code: 'Digit2' },
    0x20: { name: '3', code: 'Digit3' },
    0x21: { name: '4', code: 'Digit4' },
    0x22: { name: '5', code: 'Digit5' },
    0x23: { name: '6', code: 'Digit6' },
    0x24: { name: '7', code: 'Digit7' },
    0x25: { name: '8', code: 'Digit8' },
    0x26: { name: '9', code: 'Digit9' },
    0x27: { name: '0', code: 'Digit0' },

    // Temel Kontroller (0x28 - 0x2C)
    0x28: { name: 'Enter', code: 'Enter' },
    0x29: { name: 'Esc', code: 'Escape' },
    0x2A: { name: 'Backspace', code: 'Backspace' },
    0x2B: { name: 'Tab', code: 'Tab' },
    0x2C: { name: 'Space', code: 'Space' },

    // Semboller & ISO Tuşları (0x2D - 0x39, 0x64)
    0x2D: { name: '-', code: 'Minus' },
    0x2E: { name: '=', code: 'Equal' },
    0x2F: { name: 'Ğ / [', code: 'BracketLeft' },
    0x30: { name: 'Ü / ]', code: 'BracketRight' },
    0x31: { name: '\\ |', code: 'Backslash' },
    0x32: { name: ', / #', code: 'IntlHash' },
    0x33: { name: 'Ş / ;', code: 'Semicolon' },
    0x34: { name: 'İ / \'', code: 'Quote' },
    0x35: { name: '" / `', code: 'Backquote' },
    0x36: { name: 'Ö / ,', code: 'Comma' },
    0x37: { name: 'Ç / .', code: 'Period' },
    0x38: { name: '. / /', code: 'Slash' },
    0x39: { name: 'Caps', code: 'CapsLock' },
    0x64: { name: '< >', code: 'IntlBackslash' },

    // Fonksiyon Tuşları (0x3A - 0x45, 0x68 - 0x73)
    0x3A: { name: 'F1', code: 'F1' },
    0x3B: { name: 'F2', code: 'F2' },
    0x3C: { name: 'F3', code: 'F3' },
    0x3D: { name: 'F4', code: 'F4' },
    0x3E: { name: 'F5', code: 'F5' },
    0x3F: { name: 'F6', code: 'F6' },
    0x40: { name: 'F7', code: 'F7' },
    0x41: { name: 'F8', code: 'F8' },
    0x42: { name: 'F9', code: 'F9' },
    0x43: { name: 'F10', code: 'F10' },
    0x44: { name: 'F11', code: 'F11' },
    0x45: { name: 'F12', code: 'F12' },
    0x68: { name: 'F13', code: 'F13' },
    0x69: { name: 'F14', code: 'F14' },
    0x6A: { name: 'F15', code: 'F15' },
    0x6B: { name: 'F16', code: 'F16' },
    0x6C: { name: 'F17', code: 'F17' },
    0x6D: { name: 'F18', code: 'F18' },
    0x6E: { name: 'F19', code: 'F19' },
    0x6F: { name: 'F20', code: 'F20' },
    0x70: { name: 'F21', code: 'F21' },
    0x71: { name: 'F22', code: 'F22' },
    0x72: { name: 'F23', code: 'F23' },
    0x73: { name: 'F24', code: 'F24' },

    // Sistem, Navigasyon & Düzenleme (0x46 - 0x52)
    0x46: { name: 'PrtSc', code: 'PrintScreen' },
    0x47: { name: 'ScrLk', code: 'ScrollLock' },
    0x48: { name: 'Pause', code: 'Pause' },
    0x49: { name: 'Ins', code: 'Insert' },
    0x4A: { name: 'Home', code: 'Home' },
    0x4B: { name: 'PgUp', code: 'PageUp' },
    0x4C: { name: 'Del', code: 'Delete' },
    0x4D: { name: 'End', code: 'End' },
    0x4E: { name: 'PgDn', code: 'PageDown' },
    0x4F: { name: 'Right', code: 'ArrowRight' },
    0x50: { name: 'Left', code: 'ArrowLeft' },
    0x51: { name: 'Down', code: 'ArrowDown' },
    0x52: { name: 'Up', code: 'ArrowUp' },

    // Değiştirici Tuşlar (Modifiers - 0xE0 - 0xE7)
    0xE0: { name: 'L_Ctrl', code: 'ControlLeft' },
    0xE1: { name: 'L_Shift', code: 'ShiftLeft' },
    0xE2: { name: 'L_Alt', code: 'AltLeft' },
    0xE3: { name: 'L_Win', code: 'MetaLeft' },
    0xE4: { name: 'R_Ctrl', code: 'ControlRight' },
    0xE5: { name: 'R_Shift', code: 'ShiftRight' },
    0xE6: { name: 'R_Alt', code: 'AltRight' },
    0xE7: { name: 'R_Win', code: 'MetaRight' }
};

export const CODE_TO_HID = {};
for (const [scancodeStr, info] of Object.entries(HID_KEY_MAP)) {
    CODE_TO_HID[info.code] = parseInt(scancodeStr, 10);
}

// FN katmanında donanımsal olarak değiştirilemeyen 27 kilitli tuş (KB916L Pro)
export const FN_LOCKED_KEY_IDS = new Set([
    'esc', 'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f10', 'f11', 'f12',
    'bsp', 'ins', 'del', 'a', 's', 'pgu', 'rsh', 'up', 'pgd', 'lwn', 'fn', 'lft', 'dwn', 'rgt'
]);

// Donanım numaraları gizli — doğrudan işlev odaklı öncelik modelleri
export const PRCS_MODELS = [
    {
        id: 0,
        title: 'Son Girdi',
        short: 'Son',
        desc: 'Son basılan tuşa öncelik verir',
        icon: 'priorityLast'
    },
    {
        id: 1,
        title: '1. Tuş Öncelikli',
        short: 'Tuş 1',
        desc: 'İkisi birlikte basılınca daima 1. tuş kazanır',
        icon: 'priorityFirst'
    },
    {
        id: 2,
        title: '2. Tuş Öncelikli',
        short: 'Tuş 2',
        desc: 'İkisi birlikte basılınca daima 2. tuş kazanır',
        icon: 'priorityLast'
    },
    {
        id: 3,
        title: 'Nötr (İptal)',
        short: 'Nötr',
        desc: 'İkisi birlikte basılınca ikisini de iptal eder',
        icon: 'priorityNeutral'
    }
];

export const PRCS_PAIR_PALETTE = [
    '#f5a623',
    '#38bdf8',
    '#a855f7',
    '#22c55e',
    '#f43f5e',
    '#14b8a6',
    '#fb923c',
    '#818cf8'
];

/**
 * Tuş Atama (Key Map) kategorileri — Her öğe Wireshark ile doğrulanmış
 * 4-baytlık donanım kaydını (Opcode 0x18: [Type, P1, P2, P3]) taşır.
 */
export const KEYMAP_CATEGORIES = [
    {
        id: 'nav',
        label: 'Nav & F',
        items: [
            { id: 'home',   label: 'Home',          badge: 'HOME', desc: 'Satır başı',     bytes: [0x00, 0x4A, 0x00, 0x00] },
            { id: 'end',    label: 'End',           badge: 'END',  desc: 'Satır sonu',     bytes: [0x00, 0x4D, 0x00, 0x00] },
            { id: 'prtsc',  label: 'Print Screen',  badge: 'PRT',  desc: 'Ekran görüntüsü',bytes: [0x00, 0x46, 0x00, 0x00] },
            { id: 'scrlk',  label: 'Scroll Lock',   badge: 'SCR',  desc: 'Kaydırma kilidi',bytes: [0x00, 0x47, 0x00, 0x00] },
            { id: 'pause',  label: 'Pause / Break', badge: 'PAU',  desc: 'Duraklat',       bytes: [0x00, 0x48, 0x00, 0x00] },
            { id: 'ins',    label: 'Insert',        badge: 'INS',  desc: 'Ekleme modu',    bytes: [0x00, 0x49, 0x00, 0x00] },
            { id: 'del',    label: 'Delete',        badge: 'DEL',  desc: 'Sil',            bytes: [0x00, 0x4C, 0x00, 0x00] },
            { id: 'pgup',   label: 'Page Up',       badge: 'PGU',  desc: 'Sayfa yukarı',   bytes: [0x00, 0x4B, 0x00, 0x00] },
            { id: 'pgdn',   label: 'Page Down',     badge: 'PGD',  desc: 'Sayfa aşağı',    bytes: [0x00, 0x4E, 0x00, 0x00] },
            { id: 'fn_key', label: 'FN Katman',     badge: 'FN',   desc: 'FN değiştirici', bytes: [0x01, 0x00, 0x00, 0x00] },
            { id: 'f13',    label: 'F13',           badge: 'F13',  desc: 'Ek F tuşu',      bytes: [0x00, 0x68, 0x00, 0x00] },
            { id: 'f14',    label: 'F14',           badge: 'F14',  desc: 'Ek F tuşu',      bytes: [0x00, 0x69, 0x00, 0x00] },
            { id: 'f15',    label: 'F15',           badge: 'F15',  desc: 'Ek F tuşu',      bytes: [0x00, 0x6A, 0x00, 0x00] },
            { id: 'f16',    label: 'F16',           badge: 'F16',  desc: 'Ek F tuşu',      bytes: [0x00, 0x6B, 0x00, 0x00] },
            { id: 'f17',    label: 'F17',           badge: 'F17',  desc: 'Ek F tuşu',      bytes: [0x00, 0x6C, 0x00, 0x00] },
            { id: 'f18',    label: 'F18',           badge: 'F18',  desc: 'Ek F tuşu',      bytes: [0x00, 0x6D, 0x00, 0x00] },
            { id: 'f19',    label: 'F19',           badge: 'F19',  desc: 'Ek F tuşu',      bytes: [0x00, 0x6E, 0x00, 0x00] },
            { id: 'f20',    label: 'F20',           badge: 'F20',  desc: 'Ek F tuşu',      bytes: [0x00, 0x6F, 0x00, 0x00] }
        ]
    },
    {
        id: 'media',
        label: 'Medya',
        items: [
            { id: 'play_pause', label: 'Oynat / Duraklat', badge: 'PLAY', desc: 'Medya kontrol',   bytes: [0x07, 0x13, 0x00, 0x00] },
            { id: 'next_track', label: 'Sonraki Parça',    badge: 'NEXT', desc: 'İleri atla',      bytes: [0x07, 0x14, 0x00, 0x00] },
            { id: 'prev_track', label: 'Önceki Parça',     badge: 'PREV', desc: 'Geri atla',       bytes: [0x07, 0x15, 0x00, 0x00] },
            { id: 'stop_track', label: 'Durdur',           badge: 'STOP', desc: 'Medyayı durdur',  bytes: [0x07, 0x16, 0x00, 0x00] },
            { id: 'vol_up',     label: 'Ses Artır',        badge: 'VOL+', desc: 'Sesi yükselt',    bytes: [0x07, 0x10, 0x00, 0x00] },
            { id: 'vol_down',   label: 'Ses Azalt',        badge: 'VOL-', desc: 'Sesi kıs',        bytes: [0x07, 0x11, 0x00, 0x00] },
            { id: 'vol_mute',   label: 'Sesi Kapat',       badge: 'MUTE', desc: 'Sessize al',      bytes: [0x07, 0x12, 0x00, 0x00] },
            { id: 'scr_br_up',  label: 'Ekran Parlaklık +',badge: 'BR+',  desc: 'Monitör parlak+', bytes: [0x07, 0x38, 0x00, 0x00] },
            { id: 'scr_br_dn',  label: 'Ekran Parlaklık -',badge: 'BR-',  desc: 'Monitör parlak-', bytes: [0x07, 0x39, 0x00, 0x00] },
            { id: 'calc',       label: 'Hesap Makinesi',   badge: 'CALC', desc: 'Uygulama başlat', bytes: [0x07, 0x32, 0x00, 0x00] },
            { id: 'this_pc',    label: 'Bu Bilgisayar',    badge: 'PC',   desc: 'Dosya gezgini',   bytes: [0x07, 0x34, 0x00, 0x00] },
            { id: 'player',     label: 'Medya Oynatıcı',   badge: 'PLYR', desc: 'Varsayılan player',bytes: [0x07, 0x30, 0x00, 0x00] },
            { id: 'browser',    label: 'Tarayıcı',         badge: 'WEB',  desc: 'Web tarayıcı',    bytes: [0x07, 0x23, 0x00, 0x00] },
            { id: 'email',      label: 'E-Posta',          badge: 'MAIL', desc: 'Posta istemcisi', bytes: [0x07, 0x20, 0x00, 0x00] },
            { id: 'search',     label: 'Arama',            badge: 'SRCH', desc: 'Sistem araması',  bytes: [0x07, 0x21, 0x00, 0x00] }
        ]
    },
    {
        id: 'mouse',
        label: 'Fare',
        items: [
            { id: 'mouse_l',  label: 'Sol Tık',         badge: 'M1',   desc: 'Fare sol buton',      bytes: [0x12, 0x00, 0x01, 0x00] },
            { id: 'mouse_r',  label: 'Sağ Tık',         badge: 'M2',   desc: 'Fare sağ buton',      bytes: [0x12, 0x00, 0x02, 0x00] },
            { id: 'mouse_m',  label: 'Orta Tık',        badge: 'M3',   desc: 'Tekerlek tıklama',    bytes: [0x12, 0x00, 0x04, 0x00] },
            { id: 'mouse_b4', label: 'Fare Geri',       badge: 'M4',   desc: 'Yan buton 4 (Geri)',  bytes: [0x12, 0x00, 0x08, 0x00] },
            { id: 'mouse_b5', label: 'Fare İleri',      badge: 'M5',   desc: 'Yan buton 5 (İleri)', bytes: [0x12, 0x00, 0x10, 0x00] },
            { id: 'scroll_u', label: 'Tekerlek Yukarı', badge: 'SCR+', desc: 'Yukarı kaydır',       bytes: [0x12, 0x01, 0x01, 0x00] },
            { id: 'scroll_d', label: 'Tekerlek Aşağı',  badge: 'SCR-', desc: 'Aşağı kaydır',        bytes: [0x12, 0x01, 0xFF, 0x00] }
        ]
    },
    {
        id: 'shortcuts',
        label: 'Kısayol',
        items: [
            { id: 'copy',     label: 'Kopyala',           badge: 'COPY', desc: 'Ctrl + C', bytes: [0x13, 0xE0, 0x06, 0x00] },
            { id: 'paste',    label: 'Yapıştır',          badge: 'PAST', desc: 'Ctrl + V', bytes: [0x13, 0xE0, 0x19, 0x00] },
            { id: 'cut',      label: 'Kes',               badge: 'CUT',  desc: 'Ctrl + X', bytes: [0x13, 0xE0, 0x1B, 0x00] },
            { id: 'save',     label: 'Kaydet',            badge: 'SAVE', desc: 'Ctrl + S', bytes: [0x13, 0xE0, 0x16, 0x00] },
            { id: 'find',     label: 'Bul',               badge: 'FIND', desc: 'Ctrl + F', bytes: [0x13, 0xE0, 0x09, 0x00] },
            { id: 'new_doc',  label: 'Yeni',              badge: 'NEW',  desc: 'Ctrl + N', bytes: [0x13, 0xE0, 0x11, 0x00] },
            { id: 'print',    label: 'Yazdır',            badge: 'PRNT', desc: 'Ctrl + P', bytes: [0x13, 0xE0, 0x13, 0x00] },
            { id: 'desktop',  label: 'Masaüstünü Göster', badge: 'DESK', desc: 'Win + D',  bytes: [0x13, 0xE3, 0x07, 0x00] },
            { id: 'explorer', label: 'Dosya Gezgini',     badge: 'EXPL', desc: 'Win + E',  bytes: [0x13, 0xE3, 0x08, 0x00] },
            { id: 'close_win',label: 'Pencereyi Kapat',   badge: 'CLOS', desc: 'Alt + F4', bytes: [0x13, 0xE2, 0x3D, 0x00] },
            { id: 'lock_pc',  label: 'Bilgisayarı Kilitle',badge:'LOCK', desc: 'Win + L',  bytes: [0x13, 0xE3, 0x0F, 0x00] }
        ]
    },
    {
        id: 'led_sys',
        label: 'Işık & Kilit',
        items: [
            { id: 'sys_winlock', label: 'Win Kilitle / Aç',    badge: 'WINL', desc: 'WinLock anahtarı',   bytes: [0x11, 0x02, 0x00, 0x00] },
            { id: 'sys_kblock',  label: 'Klavyeyi Kilitle',    badge: 'KBLK', desc: 'Tüm tuşları kilitle',bytes: [0x11, 0x00, 0x00, 0x00] },
            { id: 'led_all_off', label: 'Tüm Işıkları Kapat',  badge: 'LOFF', desc: 'Tuş + Bar kapalı',   bytes: [0x11, 0x04, 0x00, 0x00] },
            { id: 'led_kb_off',  label: 'Tuş Işığını Kapat',   badge: 'KBOF', desc: 'Sadece tuş LED',     bytes: [0x11, 0x04, 0x01, 0x00] },
            { id: 'led_sb_off',  label: 'Sol Barı Kapat',      badge: 'SBOF', desc: 'Sadece sol bar',     bytes: [0x11, 0x04, 0x02, 0x00] },
            { id: 'led_kb_pau',  label: 'Tuş Işığını Duraklat',badge: 'KBPA', desc: 'Animasyonu dondur',  bytes: [0x11, 0x05, 0x00, 0x00] },
            { id: 'led_sb_pau',  label: 'Sol Barı Duraklat',   badge: 'SBPA', desc: 'Bar efektini dondur',bytes: [0x11, 0x06, 0x00, 0x00] },
            { id: 'led_cycle',   label: 'Tuş Modu Değiştir',   badge: 'MODE', desc: 'Tüm ışık modları',   bytes: [0x02, 0x02, 0x00, 0x00] },
            { id: 'led_static',  label: 'Sabit Işık Modu',     badge: 'STAT', desc: 'Sabit renk modu',    bytes: [0x02, 0x03, 0x00, 0x00] },
            { id: 'led_global',  label: 'Genel Işık Modu',     badge: 'GLBL', desc: 'Global aydınlatma',  bytes: [0x02, 0x00, 0x00, 0x00] },
            { id: 'led_interact',label: 'Etkileşimli Işık',    badge: 'INTR', desc: 'Tuşa basış tepkisi', bytes: [0x02, 0x01, 0x00, 0x00] },
            { id: 'led_br_up',   label: 'Parlaklık +',         badge: 'LBR+', desc: 'Tuş parlaklığı +',   bytes: [0x03, 0x00, 0x00, 0x00] },
            { id: 'led_br_dn',   label: 'Parlaklık -',         badge: 'LBR-', desc: 'Tuş parlaklığı -',   bytes: [0x03, 0x01, 0x00, 0x00] },
            { id: 'led_sp_up',   label: 'Efekt Hızı +',        badge: 'SPD+', desc: 'Animasyon hızı +',   bytes: [0x04, 0x00, 0x00, 0x00] },
            { id: 'led_sp_dn',   label: 'Efekt Hızı -',        badge: 'SPD-', desc: 'Animasyon hızı -',   bytes: [0x04, 0x01, 0x00, 0x00] },
            { id: 'led_dir_lp',  label: 'Akış Yönü Döngü',     badge: 'DIR',  desc: 'Yönü değiştir',      bytes: [0x05, 0x02, 0x00, 0x00] },
            { id: 'led_dir_next',label: 'Akış Yönü İleri',     badge: 'DIR+', desc: 'Yön +1',             bytes: [0x05, 0x00, 0x00, 0x00] },
            { id: 'led_dir_prev',label: 'Akış Yönü Geri',      badge: 'DIR-', desc: 'Yön -1',             bytes: [0x05, 0x01, 0x00, 0x00] },
            { id: 'led_full',    label: 'Full Color Modu',     badge: 'RGB',  desc: 'RGB spektrum aç/kapa',bytes: [0x06, 0x00, 0x00, 0x00] },
            { id: 'led_fg',      label: 'Ön Plan Rengi',       badge: 'FG',   desc: 'Birincil rengi çevir',bytes: [0x06, 0x01, 0x00, 0x00] },
            { id: 'led_bg',      label: 'Arka Plan Rengi',     badge: 'BG',   desc: 'İkincil rengi çevir', bytes: [0x06, 0x02, 0x00, 0x00] },
            { id: 'led_custom1', label: 'Özel Profil 1',       badge: 'CST1', desc: 'Özel tuş LED profil 1', bytes: [0x08, 0x00, 0x00, 0x00] },
            { id: 'led_custom2', label: 'Özel Profil 2',       badge: 'CST2', desc: 'Özel tuş LED profil 2', bytes: [0x08, 0x01, 0x00, 0x00] },
            { id: 'led_rec',     label: 'Işık Kayıt Modu',     badge: 'REC',  desc: 'Onboard ışık kaydı', bytes: [0x09, 0x00, 0x00, 0x00] },
            { id: 'sb_cycle',    label: 'Sol Bar Modu',        badge: 'SBM',  desc: 'Bar efektini çevir', bytes: [0x0A, 0x02, 0x00, 0x00] },
            { id: 'sb_br_up',    label: 'Sol Bar Parlaklık +', badge: 'SB+',  desc: 'Bar parlaklığı +',   bytes: [0x0B, 0x00, 0x00, 0x00] },
            { id: 'sb_br_dn',    label: 'Sol Bar Parlaklık -', badge: 'SB-',  desc: 'Bar parlaklığı -',   bytes: [0x0B, 0x01, 0x00, 0x00] },
            { id: 'sb_sp_up',    label: 'Sol Bar Hız +',       badge: 'SBS+', desc: 'Bar animasyon hızı +', bytes: [0x0C, 0x00, 0x00, 0x00] },
            { id: 'sb_sp_dn',    label: 'Sol Bar Hız -',       badge: 'SBS-', desc: 'Bar animasyon hızı -', bytes: [0x0C, 0x01, 0x00, 0x00] },
            { id: 'sb_full',     label: 'Sol Bar Full Color',  badge: 'SBRG', desc: 'Bar full color modu', bytes: [0x0D, 0x00, 0x00, 0x00] },
            { id: 'sb_fg',       label: 'Sol Bar Ön Renk',     badge: 'SBFG', desc: 'Bar ön plan rengi',  bytes: [0x0D, 0x01, 0x00, 0x00] },
            { id: 'sb_bg',       label: 'Sol Bar Arka Renk',   badge: 'SBBG', desc: 'Bar arka plan rengi', bytes: [0x0D, 0x02, 0x00, 0x00] }
        ]
    }
];

export function findKeyMapPresetById(presetId) {
    for (const cat of KEYMAP_CATEGORIES) {
        const found = cat.items.find(i => i.id === presetId);
        if (found) return found;
    }
    return null;
}

export function getKeyName(scancode) {
    return HID_KEY_MAP[scancode]?.name || `0x${scancode.toString(16).toUpperCase()}`;
}
