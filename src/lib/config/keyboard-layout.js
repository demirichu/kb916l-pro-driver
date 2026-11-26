// js/config/keyboard-layout.js

/**
 * Havit Gamenote KB916L Pro (75% ISO + Sol Dikey 5-LED Difüzör + Sağ Üst Rotary Knob)
 * Tüm ölçüler standart keycap birimidir (1u = 1.0). Toplam genişlik: 16.0u, yükseklik: 6.18u.
 * ledRow / ledCol değerleri donanımdaki 6x16 aktif (6x22 toplam) LED matrisiyle 1:1 eşleşir.
 */
export const KB_BOUNDS = {
    widthU: 16.0,
    heightU: 6.18
};

export const ZONE1_DIFFUSER = {
    x: 1.24,
    y: 0.06,
    w: 0.24,
    h: 0.88,
    ledCount: 5
};

export const ROTARY_KNOB = {
    cx: 15.44,
    cy: 0.50,
    r: 0.52
};

export const KB916L_KEYS = [
    // Row 0: Function Row (y = 0.00) — (0,1) ESC-F1 arası boşluktur
    { id: 'esc', label: 'ESC', scancode: 0x29, x: 0.00, y: 0.00, w: 1.00, h: 1.00, row: 0, ledRow: 0, ledCol: 0, style: 'esc' },
    { id: 'f1',  label: 'F1',  fnIcon: 'fnMusic',     scancode: 0x3A, x: 2.00, y: 0.00, w: 1.00, h: 1.00, row: 0, ledRow: 0, ledCol: 2 },
    { id: 'f2',  label: 'F2',  fnIcon: 'fnVolDown',   scancode: 0x3B, x: 3.00, y: 0.00, w: 1.00, h: 1.00, row: 0, ledRow: 0, ledCol: 3 },
    { id: 'f3',  label: 'F3',  fnIcon: 'fnVolUp',     scancode: 0x3C, x: 4.00, y: 0.00, w: 1.00, h: 1.00, row: 0, ledRow: 0, ledCol: 4 },
    { id: 'f4',  label: 'F4',  fnIcon: 'fnMute',      scancode: 0x3D, x: 5.00, y: 0.00, w: 1.00, h: 1.00, row: 0, ledRow: 0, ledCol: 5 },
    { id: 'f5',  label: 'F5',  fnIcon: 'fnStop',      scancode: 0x3E, x: 6.35, y: 0.00, w: 1.00, h: 1.00, row: 0, ledRow: 0, ledCol: 7 },
    { id: 'f6',  label: 'F6',  fnIcon: 'fnPrev',      scancode: 0x3F, x: 7.35, y: 0.00, w: 1.00, h: 1.00, row: 0, ledRow: 0, ledCol: 8 },
    { id: 'f7',  label: 'F7',  fnIcon: 'fnPlayPause', scancode: 0x40, x: 8.35, y: 0.00, w: 1.00, h: 1.00, row: 0, ledRow: 0, ledCol: 9 },
    { id: 'f8',  label: 'F8',  fnIcon: 'fnNext',      scancode: 0x41, x: 9.35, y: 0.00, w: 1.00, h: 1.00, row: 0, ledRow: 0, ledCol: 10 },
    { id: 'f9',  label: 'F9',  fnIcon: 'fnMail',      scancode: 0x42, x: 10.70, y: 0.00, w: 1.00, h: 1.00, row: 0, ledRow: 0, ledCol: 11 },
    { id: 'f10', label: 'F10', fnIcon: 'fnHome',      scancode: 0x43, x: 11.70, y: 0.00, w: 1.00, h: 1.00, row: 0, ledRow: 0, ledCol: 12 },
    { id: 'f11', label: 'F11', fnIcon: 'fnComputer',  scancode: 0x44, x: 12.70, y: 0.00, w: 1.00, h: 1.00, row: 0, ledRow: 0, ledCol: 13 },
    { id: 'f12', label: 'F12', fnIcon: 'fnCalc',      scancode: 0x45, x: 13.70, y: 0.00, w: 1.00, h: 1.00, row: 0, ledRow: 0, ledCol: 14 },

    // Row 1: Number Row (y = 1.18)
    { id: 'grv', label: '`',    sub: '~', scancode: 0x35, x: 0.00, y: 1.18, w: 1.00, h: 1.00, row: 1, ledRow: 1, ledCol: 0 },
    { id: '1',   label: '1',    sub: '!', scancode: 0x1E, x: 1.00, y: 1.18, w: 1.00, h: 1.00, row: 1, ledRow: 1, ledCol: 1 },
    { id: '2',   label: '2',    sub: '@', scancode: 0x1F, x: 2.00, y: 1.18, w: 1.00, h: 1.00, row: 1, ledRow: 1, ledCol: 2 },
    { id: '3',   label: '3',    sub: '#', scancode: 0x20, x: 3.00, y: 1.18, w: 1.00, h: 1.00, row: 1, ledRow: 1, ledCol: 3 },
    { id: '4',   label: '4',    sub: '$', scancode: 0x21, x: 4.00, y: 1.18, w: 1.00, h: 1.00, row: 1, ledRow: 1, ledCol: 4 },
    { id: '5',   label: '5',    sub: '%', scancode: 0x22, x: 5.00, y: 1.18, w: 1.00, h: 1.00, row: 1, ledRow: 1, ledCol: 5 },
    { id: '6',   label: '6',    sub: '^', scancode: 0x23, x: 6.00, y: 1.18, w: 1.00, h: 1.00, row: 1, ledRow: 1, ledCol: 6 },
    { id: '7',   label: '7',    sub: '&', scancode: 0x24, x: 7.00, y: 1.18, w: 1.00, h: 1.00, row: 1, ledRow: 1, ledCol: 7 },
    { id: '8',   label: '8',    sub: '*', scancode: 0x25, x: 8.00, y: 1.18, w: 1.00, h: 1.00, row: 1, ledRow: 1, ledCol: 8 },
    { id: '9',   label: '9',    sub: '(', scancode: 0x26, x: 9.00, y: 1.18, w: 1.00, h: 1.00, row: 1, ledRow: 1, ledCol: 9 },
    { id: '0',   label: '0',    sub: ')', scancode: 0x27, x: 10.00, y: 1.18, w: 1.00, h: 1.00, row: 1, ledRow: 1, ledCol: 10 },
    { id: 'min', label: '-',    sub: '_', scancode: 0x2D, x: 11.00, y: 1.18, w: 1.00, h: 1.00, row: 1, ledRow: 1, ledCol: 11 },
    { id: 'eql', label: '=',    sub: '+', scancode: 0x2E, x: 12.00, y: 1.18, w: 1.00, h: 1.00, row: 1, ledRow: 1, ledCol: 12 },
    { id: 'bsp', label: 'BKSP', icon: 'backspace', scancode: 0x2A, x: 13.00, y: 1.18, w: 2.00, h: 1.00, row: 1, ledRow: 1, ledCol: 14 },
    { id: 'ins', label: 'Ins',  fnIcon: 'fnRgbMode',   scancode: 0x49, x: 15.00, y: 1.18, w: 1.00, h: 1.00, row: 1, ledRow: 1, ledCol: 15 },

    // Row 2: QWERTY Row (y = 2.18)
    { id: 'tab', label: 'Tab',   scancode: 0x2B, x: 0.00, y: 2.18, w: 1.50, h: 1.00, row: 2, ledRow: 2, ledCol: 0 },
    { id: 'q',   label: 'Q',     scancode: 0x14, x: 1.50, y: 2.18, w: 1.00, h: 1.00, row: 2, ledRow: 2, ledCol: 1 },
    { id: 'w',   label: 'W',     scancode: 0x1A, x: 2.50, y: 2.18, w: 1.00, h: 1.00, row: 2, ledRow: 2, ledCol: 2 },
    { id: 'e',   label: 'E',     scancode: 0x08, x: 3.50, y: 2.18, w: 1.00, h: 1.00, row: 2, ledRow: 2, ledCol: 3 },
    { id: 'r',   label: 'R',     scancode: 0x15, x: 4.50, y: 2.18, w: 1.00, h: 1.00, row: 2, ledRow: 2, ledCol: 4 },
    { id: 't',   label: 'T',     scancode: 0x17, x: 5.50, y: 2.18, w: 1.00, h: 1.00, row: 2, ledRow: 2, ledCol: 5 },
    { id: 'y',   label: 'Y',     scancode: 0x1C, x: 6.50, y: 2.18, w: 1.00, h: 1.00, row: 2, ledRow: 2, ledCol: 6 },
    { id: 'u',   label: 'U',     scancode: 0x18, x: 7.50, y: 2.18, w: 1.00, h: 1.00, row: 2, ledRow: 2, ledCol: 7 },
    { id: 'i',   label: 'I',     scancode: 0x0C, x: 8.50, y: 2.18, w: 1.00, h: 1.00, row: 2, ledRow: 2, ledCol: 8 },
    { id: 'o',   label: 'O',     scancode: 0x12, x: 9.50, y: 2.18, w: 1.00, h: 1.00, row: 2, ledRow: 2, ledCol: 9 },
    { id: 'p',   label: 'P',     scancode: 0x13, x: 10.50, y: 2.18, w: 1.00, h: 1.00, row: 2, ledRow: 2, ledCol: 10 },
    { id: 'lbr', label: 'Ğ',     sub: '[', scancode: 0x2F, x: 11.50, y: 2.18, w: 1.00, h: 1.00, row: 2, ledRow: 2, ledCol: 11 },
    { id: 'rbr', label: 'Ü',     sub: ']', scancode: 0x30, x: 12.50, y: 2.18, w: 1.00, h: 1.00, row: 2, ledRow: 2, ledCol: 12 },
    { id: 'ent', label: 'Enter', icon: 'enter', scancode: 0x28, x: 13.50, y: 2.18, w: 1.50, h: 2.00, row: 2, ledRow: 3, ledCol: 14, shape: 'iso-enter', style: 'accent' },
    { id: 'del', label: 'Del',   fnIcon: 'fnRgbColor',  scancode: 0x4C, x: 15.00, y: 2.18, w: 1.00, h: 1.00, row: 2, ledRow: 2, ledCol: 15 },

    // Row 3: Home Row (y = 3.18)
    { id: 'cap', label: 'Caps', scancode: 0x39, x: 0.00, y: 3.18, w: 1.75, h: 1.00, row: 3, ledRow: 3, ledCol: 0 },
    { id: 'a',   label: 'A',    fnLabel: 'Win',        scancode: 0x04, x: 1.75, y: 3.18, w: 1.00, h: 1.00, row: 3, ledRow: 3, ledCol: 2 },
    { id: 's',   label: 'S',    fnLabel: 'Mac',        scancode: 0x16, x: 2.75, y: 3.18, w: 1.00, h: 1.00, row: 3, ledRow: 3, ledCol: 3 },
    { id: 'd',   label: 'D',    scancode: 0x07, x: 3.75, y: 3.18, w: 1.00, h: 1.00, row: 3, ledRow: 3, ledCol: 4 },
    { id: 'f',   label: 'F',    scancode: 0x09, x: 4.75, y: 3.18, w: 1.00, h: 1.00, row: 3, ledRow: 3, ledCol: 5 },
    { id: 'g',   label: 'G',    scancode: 0x0A, x: 5.75, y: 3.18, w: 1.00, h: 1.00, row: 3, ledRow: 3, ledCol: 6 },
    { id: 'h',   label: 'H',    scancode: 0x0B, x: 6.75, y: 3.18, w: 1.00, h: 1.00, row: 3, ledRow: 3, ledCol: 7 },
    { id: 'j',   label: 'J',    scancode: 0x0D, x: 7.75, y: 3.18, w: 1.00, h: 1.00, row: 3, ledRow: 3, ledCol: 8 },
    { id: 'k',   label: 'K',    scancode: 0x0E, x: 8.75, y: 3.18, w: 1.00, h: 1.00, row: 3, ledRow: 3, ledCol: 9 },
    { id: 'l',   label: 'L',    scancode: 0x0F, x: 9.75, y: 3.18, w: 1.00, h: 1.00, row: 3, ledRow: 3, ledCol: 10 },
    { id: 'scl', label: 'Ş',    sub: ';', scancode: 0x33, x: 10.75, y: 3.18, w: 1.00, h: 1.00, row: 3, ledRow: 3, ledCol: 11 },
    { id: 'quo', label: 'İ',    sub: '\'', scancode: 0x34, x: 11.75, y: 3.18, w: 1.00, h: 1.00, row: 3, ledRow: 3, ledCol: 12 },
    { id: 'hsh', label: ',',    sub: '#', scancode: 0x32, x: 12.75, y: 3.18, w: 1.00, h: 1.00, row: 3, ledRow: 3, ledCol: 13 },
    { id: 'pgu', label: 'PgUp', fnIcon: 'fnSideMode',  scancode: 0x4B, x: 15.00, y: 3.18, w: 1.00, h: 1.00, row: 3, ledRow: 3, ledCol: 15 },

    // Row 4: Shift Row (y = 4.18)
    { id: 'lsh', label: 'Shift', icon: 'shift', scancode: 0xE1, x: 0.00, y: 4.18, w: 1.25, h: 1.00, row: 4, ledRow: 4, ledCol: 0 },
    { id: 'iso', label: '<',     sub: '>', scancode: 0x64, x: 1.25, y: 4.18, w: 1.00, h: 1.00, row: 4, ledRow: 4, ledCol: 1 },
    { id: 'z',   label: 'Z',     scancode: 0x1D, x: 2.25, y: 4.18, w: 1.00, h: 1.00, row: 4, ledRow: 4, ledCol: 2 },
    { id: 'x',   label: 'X',     scancode: 0x1B, x: 3.25, y: 4.18, w: 1.00, h: 1.00, row: 4, ledRow: 4, ledCol: 3 },
    { id: 'c',   label: 'C',     scancode: 0x06, x: 4.25, y: 4.18, w: 1.00, h: 1.00, row: 4, ledRow: 4, ledCol: 4 },
    { id: 'v',   label: 'V',     scancode: 0x19, x: 5.25, y: 4.18, w: 1.00, h: 1.00, row: 4, ledRow: 4, ledCol: 5 },
    { id: 'b',   label: 'B',     scancode: 0x05, x: 6.25, y: 4.18, w: 1.00, h: 1.00, row: 4, ledRow: 4, ledCol: 6 },
    { id: 'n',   label: 'N',     scancode: 0x11, x: 7.25, y: 4.18, w: 1.00, h: 1.00, row: 4, ledRow: 4, ledCol: 7 },
    { id: 'm',   label: 'M',     scancode: 0x10, x: 8.25, y: 4.18, w: 1.00, h: 1.00, row: 4, ledRow: 4, ledCol: 8 },
    { id: 'com', label: 'Ö',     sub: ',', scancode: 0x36, x: 9.25, y: 4.18, w: 1.00, h: 1.00, row: 4, ledRow: 4, ledCol: 9 },
    { id: 'dot', label: 'Ç',     sub: '.', scancode: 0x37, x: 10.25, y: 4.18, w: 1.00, h: 1.00, row: 4, ledRow: 4, ledCol: 10 },
    { id: 'sls', label: '.',     sub: '/', scancode: 0x38, x: 11.25, y: 4.18, w: 1.00, h: 1.00, row: 4, ledRow: 4, ledCol: 11 },
    { id: 'rsh', label: 'Shift', icon: 'shift', scancode: 0xE5, x: 12.25, y: 4.18, w: 1.75, h: 1.00, row: 4, ledRow: 4, ledCol: 13 },
    { id: 'up',  label: 'Up',    icon: 'up',    fnIcon: 'fnBriUp',    scancode: 0x52, x: 14.00, y: 4.18, w: 1.00, h: 1.00, row: 4, ledRow: 4, ledCol: 14, style: 'accent' },
    { id: 'pgd', label: 'PgDn',  fnIcon: 'fnSideColor', scancode: 0x4E, x: 15.00, y: 4.18, w: 1.00, h: 1.00, row: 4, ledRow: 4, ledCol: 15 },

    // Row 5: Bottom Modifiers & Arrows (y = 5.18)
    { id: 'lct', label: 'Ctrl',  scancode: 0xE0, x: 0.00, y: 5.18, w: 1.25, h: 1.00, row: 5, ledRow: 5, ledCol: 0 },
    { id: 'lwn', label: 'Win',   fnIcon: 'fnLock',      scancode: 0xE3, x: 1.25, y: 5.18, w: 1.25, h: 1.00, row: 5, ledRow: 5, ledCol: 1 },
    { id: 'lal', label: 'Alt',   scancode: 0xE2, x: 2.50, y: 5.18, w: 1.25, h: 1.00, row: 5, ledRow: 5, ledCol: 2 },
    { id: 'spc', label: '',      scancode: 0x2C, x: 3.75, y: 5.18, w: 6.25, h: 1.00, row: 5, ledRow: 5, ledCol: 6, style: 'accent' },
    { id: 'ral', label: 'Alt',   scancode: 0xE6, x: 10.00, y: 5.18, w: 1.25, h: 1.00, row: 5, ledRow: 5, ledCol: 10 },
    { id: 'fn',  label: 'Fn',    scancode: null, x: 11.25, y: 5.18, w: 1.25, h: 1.00, row: 5, ledRow: 5, ledCol: 11 },
    { id: 'lft', label: 'Left',  icon: 'left',  fnIcon: 'fnSpdDown',  scancode: 0x50, x: 13.00, y: 5.18, w: 1.00, h: 1.00, row: 5, ledRow: 5, ledCol: 13, style: 'accent' },
    { id: 'dwn', label: 'Down',  icon: 'down',  fnIcon: 'fnBriDown',  scancode: 0x51, x: 14.00, y: 5.18, w: 1.00, h: 1.00, row: 5, ledRow: 5, ledCol: 14, style: 'accent' },
    { id: 'rgt', label: 'Right', icon: 'right', fnIcon: 'fnSpdUp',    scancode: 0x4F, x: 15.00, y: 5.18, w: 1.00, h: 1.00, row: 5, ledRow: 5, ledCol: 15, style: 'accent' }
];
