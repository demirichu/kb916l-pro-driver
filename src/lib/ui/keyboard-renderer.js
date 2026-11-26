// js/ui/keyboard-renderer.js
import { KB916L_KEYS, KB_BOUNDS, ZONE1_DIFFUSER, ROTARY_KNOB } from '../config/keyboard-layout.js';
import { PRCS_PAIR_PALETTE, FN_LOCKED_KEY_IDS } from '../config/key-definitions.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
    }
    return el;
}

function buildIsoEnterPath(x, y, w, h, topW, botW, r = 4) {
    const xL = x;
    const xR = x + w;
    const xStep = x + (w - botW);
    const yTop = y;
    const yMid = y + h * 0.5;
    const yBot = y + h;

    return [
        `M ${xL + r} ${yTop}`,
        `L ${xR - r} ${yTop}`,
        `Q ${xR} ${yTop} ${xR} ${yTop + r}`,
        `L ${xR} ${yBot - r}`,
        `Q ${xR} ${yBot} ${xR - r} ${yBot}`,
        `L ${xStep + r} ${yBot}`,
        `Q ${xStep} ${yBot} ${xStep} ${yBot - r}`,
        `L ${xStep} ${yMid + r}`,
        `Q ${xStep} ${yMid} ${xStep - r} ${yMid}`,
        `L ${xL + r} ${yMid}`,
        `Q ${xL} ${yMid} ${xL} ${yMid - r}`,
        `L ${xL} ${yTop + r}`,
        `Q ${xL} ${yTop} ${xL + r} ${yTop}`,
        'Z'
    ].join(' ');
}

export class KeyboardRenderer {
    constructor(containerEl, lightingEngine, callbacks = {}) {
        this.container = containerEl;
        this.lighting = lightingEngine;
        this.liveShader = callbacks.liveShader || null;
        this.onKeyClick = callbacks.onKeyClick || null;
        this.onZone1Click = callbacks.onZone1Click || null;
        this.onPerfSelectionChange = callbacks.onPerfSelectionChange || null;
        this.canCustomPaint = callbacks.canCustomPaint || null;
        this.onCustomPaintKeys = callbacks.onCustomPaintKeys || null;

        this.U = 54;
        this.PAD_X = 24;
        this.PAD_Y = 22;
        this.GAP = 4.5;

        this.activeTab = 'performance';
        this.pickMode = false;
        this.busyDimmed = false;

        this.globalActuation = {
            travelMm: 1.70,
            rapidTrigger: false,
            separateSens: false,
            pressSensitivityMm: 0.05,
            releaseSensitivityMm: 0.05
        };
        this.actuationState = { ...this.globalActuation };
        this.perfPreviewGlobal = false; // Yalnızca kullanıcı Global modda slider sürüklerken true olur
        this.perfSelectedKeys = new Set();
        this.perKeyActuation = {};

        this.calibrationState = { active: false, calibratedKeyIds: new Set() };
        this.advancedState = { selectedKeyId: null, rulesByKeyId: {} };

        this.prcsState = { enabled: true, pairs: [], hoverIndex: -1 };
        this.winLockState = { win: true, shiftTab: false, altTab: false, altF4: false };
        this.capsLockOn = false;
        this.keyMapState = { layer: 0, bindings: {}, selectedKeyId: null };
        this.activeLightZone = 0;

        this.keyNodes = new Map();
        this.scancodeToKey = new Map();
        this.zone1LedEls = [];
        this.zone1FrameEl = null;
        this.marqueeEl = null;

        // Sürükleyerek Çoklu Tuş Seçimi (Paint + Marquee Kutu)
        this._drag = null;
        this._suppressNextKeyClick = false;
        this._onWindowPointerMove = (ev) => this._handlePointerMove(ev);
        this._onWindowPointerUp = (ev) => this._handlePointerUp(ev);

        this.rafId = null;
        this._buildSvg();
        this._bindDragSelection();
        this.startLoop();
    }

    _buildSvg() {
        const totalW = KB_BOUNDS.widthU * this.U + this.PAD_X * 2;
        const totalH = KB_BOUNDS.heightU * this.U + this.PAD_Y * 2;

        const svg = svgEl('svg', {
            class: 'kb-svg',
            viewBox: `0 0 ${totalW} ${totalH}`,
            role: 'img',
            'aria-label': 'Havit Gamenote KB916L Pro 75% ISO Klavye Düzeni'
        });

        const defs = svgEl('defs');

        const chassisGrad = svgEl('linearGradient', { id: 'kbChassisGrad', x1: '0%', y1: '0%', x2: '0%', y2: '100%' });
        chassisGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#181a20' }));
        chassisGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#101216' }));
        defs.appendChild(chassisGrad);

        const knobGrad = svgEl('radialGradient', { id: 'kbKnobGrad', cx: '35%', cy: '30%', r: '70%' });
        knobGrad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': '#3f434e' }));
        knobGrad.appendChild(svgEl('stop', { offset: '60%', 'stop-color': '#1e2027' }));
        knobGrad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': '#121318' }));
        defs.appendChild(knobGrad);

        const auraFilter = svgEl('filter', { id: 'kbRemapAura', x: '-35%', y: '-35%', width: '170%', height: '170%' });
        auraFilter.appendChild(svgEl('feGaussianBlur', { stdDeviation: '2.4', result: 'blur' }));
        defs.appendChild(auraFilter);

        svg.appendChild(defs);

        const c = 12;
        const chassisPath = [
            `M ${c} 2`,
            `L ${totalW - c} 2`,
            `L ${totalW - 2} ${c}`,
            `L ${totalW - 2} ${totalH - c}`,
            `L ${totalW - c} ${totalH - 2}`,
            `L ${c} ${totalH - 2}`,
            `L 2 ${totalH - c}`,
            `L 2 ${c}`,
            'Z'
        ].join(' ');

        svg.appendChild(svgEl('path', {
            d: chassisPath,
            fill: 'url(#kbChassisGrad)',
            stroke: '#2b2e3a',
            'stroke-width': '1.5'
        }));

        svg.appendChild(svgEl('rect', {
            x: this.PAD_X - 8,
            y: this.PAD_Y - 8,
            width: KB_BOUNDS.widthU * this.U + 16,
            height: KB_BOUNDS.heightU * this.U + 16,
            rx: 8,
            fill: '#0a0b0e',
            stroke: '#1e2028',
            'stroke-width': '1'
        }));

        this._renderZone1Diffuser(svg);
        this._renderRotaryKnob(svg);

        for (const key of KB916L_KEYS) {
            if (key.scancode !== null && key.scancode !== undefined) {
                this.scancodeToKey.set(key.scancode, key);
            }
            this._renderKey(svg, key);
        }

        // Çoklu seçim dikdörtgeni (Marquee Box — en üst katman)
        this.marqueeEl = svgEl('rect', {
            class: 'kb-marquee-rect',
            x: 0,
            y: 0,
            width: 0,
            height: 0,
            rx: 4,
            fill: 'rgba(56, 189, 248, 0.14)',
            stroke: '#38bdf8',
            'stroke-width': '1.4',
            'stroke-dasharray': '4 3',
            opacity: '0',
            'pointer-events': 'none'
        });
        svg.appendChild(this.marqueeEl);

        this.container.innerHTML = '';
        this.container.appendChild(svg);
        this.svg = svg;
        this.refreshOverlays();
    }

    // ============================
    // Sürükleyerek Çoklu Tuş Seçimi (Performans Sekmesi)
    // ============================
    _canPerfMultiDrag() {
        return this.activeTab === 'performance'
            && !this.calibrationState.active
            && !this.pickMode
            && !this.busyDimmed;
    }

    _canCustomPaintDrag() {
        return !this.calibrationState.active
            && !this.pickMode
            && !this.busyDimmed
            && typeof this.canCustomPaint === 'function'
            && !!this.canCustomPaint();
    }

    _clientToSvgPoint(clientX, clientY) {
        if (!this.svg) return { x: 0, y: 0 };
        const ctm = this.svg.getScreenCTM();
        if (!ctm) return { x: 0, y: 0 };
        const inv = ctm.inverse();
        return {
            x: clientX * inv.a + clientY * inv.c + inv.e,
            y: clientX * inv.b + clientY * inv.d + inv.f
        };
    }

    _keyIdAtClientPoint(clientX, clientY) {
        const el = document.elementFromPoint(clientX, clientY);
        const keyGroup = el ? el.closest?.('.kb-key') : null;
        return keyGroup ? keyGroup.getAttribute('data-key-id') : null;
    }

    _bindDragSelection() {
        if (!this.svg) return;

        this.svg.addEventListener('pointerdown', (ev) => {
            if (ev.button !== 0) return;
            if (ev.target.closest?.('.kb-zone1-hit')) return;

            const isPerfDrag = this._canPerfMultiDrag();
            const isRgbDrag = !isPerfDrag && this._canCustomPaintDrag();
            if (!isPerfDrag && !isRgbDrag) return;

            const keyGroup = ev.target.closest?.('.kb-key');
            ev.preventDefault();

            if (isRgbDrag) {
                if (keyGroup) {
                    const startId = keyGroup.getAttribute('data-key-id');
                    if (!startId) return;
                    this._drag = {
                        kind: 'rgb_paint',
                        visited: new Set([startId])
                    };
                    this._suppressNextKeyClick = true;
                    if (this.onCustomPaintKeys) this.onCustomPaintKeys([startId], false);
                } else {
                    const pt = this._clientToSvgPoint(ev.clientX, ev.clientY);
                    this._drag = {
                        kind: 'rgb_marquee',
                        startX: pt.x,
                        startY: pt.y,
                        moved: false,
                        selectedIds: new Set()
                    };
                }
            } else if (keyGroup) {
                // Tuş üzerinden başlatıldı -> Boyayarak (Paint) çoklu seçim / kaldırma
                const startId = keyGroup.getAttribute('data-key-id');
                if (!startId) return;
                const mode = this.perfSelectedKeys.has(startId) ? 'remove' : 'add';
                const next = new Set(this.perfSelectedKeys);
                if (mode === 'add') next.add(startId);
                else next.delete(startId);

                this._drag = {
                    kind: 'paint',
                    mode,
                    visited: new Set([startId]),
                    selection: next
                };
                this._suppressNextKeyClick = true;
                this.perfSelectedKeys = next;
                this.perfPreviewGlobal = false;
                this.refreshOverlays();
                if (this.onPerfSelectionChange) this.onPerfSelectionChange(new Set(next), false);
            } else {
                // Boş kasa/plate üzerinden başlatıldı -> Kutu (Marquee) ile toplu seçim
                const pt = this._clientToSvgPoint(ev.clientX, ev.clientY);
                const additive = ev.shiftKey || ev.ctrlKey || ev.metaKey;
                this._drag = {
                    kind: 'marquee',
                    startX: pt.x,
                    startY: pt.y,
                    moved: false,
                    baseSelection: additive ? new Set(this.perfSelectedKeys) : new Set(),
                    selection: new Set(this.perfSelectedKeys)
                };
            }

            window.addEventListener('pointermove', this._onWindowPointerMove);
            window.addEventListener('pointerup', this._onWindowPointerUp);
            window.addEventListener('pointercancel', this._onWindowPointerUp);
        });
    }

    _handlePointerMove(ev) {
        if (!this._drag) return;

        if (this._drag.kind === 'rgb_paint') {
            const overId = this._keyIdAtClientPoint(ev.clientX, ev.clientY);
            if (overId && !this._drag.visited.has(overId)) {
                this._drag.visited.add(overId);
                if (this.onCustomPaintKeys) this.onCustomPaintKeys([overId], false);
            }
        } else if (this._drag.kind === 'rgb_marquee') {
            const pt = this._clientToSvgPoint(ev.clientX, ev.clientY);
            const x = Math.min(this._drag.startX, pt.x);
            const y = Math.min(this._drag.startY, pt.y);
            const w = Math.abs(pt.x - this._drag.startX);
            const h = Math.abs(pt.y - this._drag.startY);

            if (!this._drag.moved && (w > 4 || h > 4)) this._drag.moved = true;
            if (!this._drag.moved) return;

            if (this.marqueeEl) {
                this.marqueeEl.setAttribute('x', x.toFixed(1));
                this.marqueeEl.setAttribute('y', y.toFixed(1));
                this.marqueeEl.setAttribute('width', w.toFixed(1));
                this.marqueeEl.setAttribute('height', h.toFixed(1));
                this.marqueeEl.setAttribute('opacity', '1');
            }

            const next = new Set();
            for (const [kid, node] of this.keyNodes.entries()) {
                const r = node.rect;
                if (!r) continue;
                const overlaps = !(r.x + r.w < x || r.x > x + w || r.y + r.h < y || r.y > y + h);
                if (overlaps) next.add(kid);
            }
            this._drag.selectedIds = next;
        } else if (this._drag.kind === 'paint') {
            const overId = this._keyIdAtClientPoint(ev.clientX, ev.clientY);
            if (overId && !this._drag.visited.has(overId)) {
                this._drag.visited.add(overId);
                if (this._drag.mode === 'add') this._drag.selection.add(overId);
                else this._drag.selection.delete(overId);

                this.perfSelectedKeys = new Set(this._drag.selection);
                this.refreshOverlays();
                if (this.onPerfSelectionChange) this.onPerfSelectionChange(new Set(this.perfSelectedKeys), false);
            }
        } else if (this._drag.kind === 'marquee') {
            const pt = this._clientToSvgPoint(ev.clientX, ev.clientY);
            const x = Math.min(this._drag.startX, pt.x);
            const y = Math.min(this._drag.startY, pt.y);
            const w = Math.abs(pt.x - this._drag.startX);
            const h = Math.abs(pt.y - this._drag.startY);

            if (!this._drag.moved && (w > 4 || h > 4)) {
                this._drag.moved = true;
            }
            if (!this._drag.moved) return;

            if (this.marqueeEl) {
                this.marqueeEl.setAttribute('x', x.toFixed(1));
                this.marqueeEl.setAttribute('y', y.toFixed(1));
                this.marqueeEl.setAttribute('width', w.toFixed(1));
                this.marqueeEl.setAttribute('height', h.toFixed(1));
                this.marqueeEl.setAttribute('opacity', '1');
            }

            const next = new Set(this._drag.baseSelection);
            for (const [kid, node] of this.keyNodes.entries()) {
                const r = node.rect;
                if (!r) continue;
                const overlaps = !(r.x + r.w < x || r.x > x + w || r.y + r.h < y || r.y > y + h);
                if (overlaps) next.add(kid);
            }

            this._drag.selection = next;
            this.perfSelectedKeys = new Set(next);
            this.perfPreviewGlobal = false;
            this.refreshOverlays();
            if (this.onPerfSelectionChange) this.onPerfSelectionChange(new Set(next), false);
        }
    }

    _handlePointerUp() {
        if (!this._drag) return;
        const drag = this._drag;
        this._drag = null;

        window.removeEventListener('pointermove', this._onWindowPointerMove);
        window.removeEventListener('pointerup', this._onWindowPointerUp);
        window.removeEventListener('pointercancel', this._onWindowPointerUp);

        if (this.marqueeEl) {
            this.marqueeEl.setAttribute('opacity', '0');
            this.marqueeEl.setAttribute('width', '0');
            this.marqueeEl.setAttribute('height', '0');
        }

        if (drag.kind === 'rgb_paint') {
            if (this.onCustomPaintKeys) this.onCustomPaintKeys([], true);
        } else if (drag.kind === 'rgb_marquee' && drag.moved && drag.selectedIds?.size > 0) {
            if (this.onCustomPaintKeys) this.onCustomPaintKeys([...drag.selectedIds], true);
        } else if (drag.kind === 'paint' || (drag.kind === 'marquee' && drag.moved)) {
            if (this.onPerfSelectionChange) {
                this.onPerfSelectionChange(new Set(drag.selection), true);
            }
        }

        setTimeout(() => { this._suppressNextKeyClick = false; }, 0);
    }

    _renderZone1Diffuser(svg) {
        const x = this.PAD_X + ZONE1_DIFFUSER.x * this.U;
        const y = this.PAD_Y + ZONE1_DIFFUSER.y * this.U;
        const w = ZONE1_DIFFUSER.w * this.U;
        const h = ZONE1_DIFFUSER.h * this.U;

        const g = svgEl('g', { class: 'kb-zone1-hit', 'data-zone': '1', 'data-tip': 'Sol Işık Barı' });

        const frame = svgEl('rect', {
            class: 'zone1-frame',
            x: x - 2,
            y: y - 2,
            width: w + 4,
            height: h + 4,
            rx: 5,
            fill: '#111319',
            stroke: '#2e3240',
            'stroke-width': '1.2'
        });
        g.appendChild(frame);
        this.zone1FrameEl = frame;

        const segH = (h - 4) / ZONE1_DIFFUSER.ledCount;
        this.zone1LedEls = [];
        for (let i = 0; i < ZONE1_DIFFUSER.ledCount; i++) {
            const led = svgEl('rect', {
                x: x + 1,
                y: y + 2 + i * segH,
                width: w - 2,
                height: Math.max(3, segH - 1.5),
                rx: 2,
                fill: '#232630'
            });
            g.appendChild(led);
            this.zone1LedEls.push(led);
        }

        g.addEventListener('click', () => {
            if (this.onZone1Click) this.onZone1Click();
        });

        svg.appendChild(g);
    }

    _renderRotaryKnob(svg) {
        const cx = this.PAD_X + ROTARY_KNOB.cx * this.U;
        const cy = this.PAD_Y + ROTARY_KNOB.cy * this.U;
        const r = ROTARY_KNOB.r * this.U;

        const g = svgEl('g', { 'data-tip': 'Ses Kontrol Çarkı' });

        g.appendChild(svgEl('circle', {
            cx, cy, r: r + 2.5,
            fill: '#08090c',
            stroke: '#252833',
            'stroke-width': '1.2'
        }));

        g.appendChild(svgEl('circle', {
            cx, cy, r,
            fill: 'url(#kbKnobGrad)',
            stroke: '#3a3e4a',
            'stroke-width': '1.2'
        }));

        for (let i = 0; i < 24; i++) {
            const ang = (i / 24) * Math.PI * 2;
            const x1 = cx + Math.cos(ang) * (r - 3.5);
            const y1 = cy + Math.sin(ang) * (r - 3.5);
            const x2 = cx + Math.cos(ang) * (r - 0.5);
            const y2 = cy + Math.sin(ang) * (r - 0.5);
            g.appendChild(svgEl('line', {
                x1, y1, x2, y2,
                stroke: 'rgba(255,255,255,0.14)',
                'stroke-width': '1'
            }));
        }

        g.appendChild(svgEl('circle', {
            cx, cy, r: r * 0.68,
            fill: '#181a20',
            stroke: '#2d313d',
            'stroke-width': '1'
        }));

        svg.appendChild(g);
    }

    _getBaseColors(key) {
        if (key.style === 'esc') {
            return { cap: '#d4d6dc', top: '#e4e6eb', stroke: '#9ca3af', text: '#111318', sub: '#52525b' };
        }
        if (key.style === 'accent') {
            return { cap: '#7d818b', top: '#9498a3', stroke: '#5c606a', text: '#111318', sub: '#3f3f46' };
        }
        return { cap: '#17191f', top: '#1f222a', stroke: '#2c303b', text: '#e4e4e7', sub: '#71717a' };
    }

    _renderKey(svg, key) {
        const g = svgEl('g', { class: 'kb-key', 'data-key-id': key.id });
        const x = this.PAD_X + key.x * this.U + this.GAP * 0.5;
        const y = this.PAD_Y + key.y * this.U + this.GAP * 0.5;
        const w = key.w * this.U - this.GAP;
        const h = key.h * this.U - this.GAP;

        const palette = this._getBaseColors(key);
        let auraEl, glowEl, capEl, topEl;

        if (key.shape === 'iso-enter') {
            const topW = w;
            const botW = 1.25 * this.U - this.GAP;
            const dOuter = buildIsoEnterPath(x, y, w, h, topW, botW, 6);
            const inset = 3.5;
            const dInner = buildIsoEnterPath(x + inset, y + inset - 1, w - inset * 2, h - inset * 2, topW - inset * 2, botW - inset * 2, 4);

            auraEl = svgEl('path', {
                d: dOuter,
                fill: 'none',
                stroke: '#f59e0b',
                'stroke-width': '4',
                filter: 'url(#kbRemapAura)',
                opacity: '0',
                'pointer-events': 'none'
            });
            glowEl = svgEl('path', {
                d: dOuter,
                fill: 'none',
                stroke: 'transparent',
                'stroke-width': '3',
                opacity: '0',
                'pointer-events': 'none'
            });
            capEl = svgEl('path', {
                class: 'key-cap',
                d: dOuter,
                fill: palette.cap,
                stroke: palette.stroke,
                'stroke-width': '1.2'
            });
            topEl = svgEl('path', {
                d: dInner,
                fill: palette.top,
                opacity: '0.92',
                'pointer-events': 'none'
            });
        } else {
            auraEl = svgEl('rect', {
                x: x - 1,
                y: y - 1,
                width: w + 2,
                height: h + 2,
                rx: 7,
                fill: 'none',
                stroke: '#f59e0b',
                'stroke-width': '3.5',
                filter: 'url(#kbRemapAura)',
                opacity: '0',
                'pointer-events': 'none'
            });
            glowEl = svgEl('rect', {
                x: x - 1,
                y: y - 1,
                width: w + 2,
                height: h + 2,
                rx: 7,
                fill: 'none',
                stroke: 'transparent',
                'stroke-width': '2.6',
                opacity: '0',
                'pointer-events': 'none'
            });
            capEl = svgEl('rect', {
                class: 'key-cap',
                x, y, width: w, height: h,
                rx: 6,
                fill: palette.cap,
                stroke: palette.stroke,
                'stroke-width': '1.15'
            });
            topEl = svgEl('rect', {
                x: x + 3.5,
                y: y + 2.5,
                width: Math.max(4, w - 7),
                height: Math.max(4, h - 7),
                rx: 4,
                fill: palette.top,
                opacity: '0.9',
                'pointer-events': 'none'
            });
        }

        g.appendChild(auraEl);
        g.appendChild(glowEl);
        g.appendChild(capEl);
        g.appendChild(topEl);

        const cx = key.shape === 'iso-enter' ? (x + w - (1.25 * this.U - this.GAP) * 0.5) : (x + w * 0.5);
        const cy = key.shape === 'iso-enter' ? (y + h * 0.45) : (y + h * 0.53);
        const hasFn = !!(key.fnIcon || key.fnLabel);
        const fnColor = key.style === 'accent' ? '#2c303a' : '#8b909e';

        if (key.icon) {
            const glyphY = hasFn ? (y + 21.5) : cy;
            this._renderKeyGlyph(g, key.icon, cx, glyphY, palette.text);
        } else if (key.label) {
            const fontSize = key.label.length > 3
                ? (hasFn ? 9.5 : 10)
                : key.label.length > 2
                    ? (hasFn ? 10 : 11)
                    : key.label.length > 1
                        ? (hasFn ? 10.5 : 11)
                        : (key.sub ? 11.5 : (hasFn ? 11.5 : 12.5));
            const labelY = key.sub ? (y + 24.5) : (hasFn ? (y + 24.5) : (cy + 3));
            const txt = svgEl('text', {
                class: 'kb-legend-main',
                x: key.sub ? (x + 9.5) : cx,
                y: labelY,
                'text-anchor': key.sub ? 'start' : 'middle',
                fill: palette.text,
                'font-size': fontSize
            });
            txt.textContent = key.label;
            g.appendChild(txt);

            if (key.sub) {
                const subTxt = svgEl('text', {
                    class: 'kb-legend-sub',
                    x: x + w - 8.5,
                    y: y + h - 10,
                    'text-anchor': 'end',
                    fill: palette.sub,
                    'font-size': '9.5'
                });
                subTxt.textContent = key.sub;
                g.appendChild(subTxt);
            }
        }

        if (key.fnIcon) {
            this._renderFnGlyph(g, key.fnIcon, cx, y + h - 12.5, fnColor);
        } else if (key.fnLabel) {
            const fnTxt = svgEl('text', {
                class: 'kb-legend-sub',
                x: cx,
                y: y + h - 9.5,
                'text-anchor': 'middle',
                fill: fnColor,
                'font-size': '8',
                'font-weight': '600',
                'pointer-events': 'none'
            });
            fnTxt.textContent = key.fnLabel;
            g.appendChild(fnTxt);
        }

        const badgeX = key.shape === 'iso-enter' ? (x + w - 8) : (x + w - 6);
        const badgeEl = svgEl('text', {
            class: 'kb-badge-text',
            x: badgeX,
            y: y + 11,
            'text-anchor': 'end',
            'font-size': '8',
            fill: 'var(--accent)',
            opacity: '0'
        });
        g.appendChild(badgeEl);

        const rtLineX = key.shape === 'iso-enter' ? (x + w - (1.25 * this.U - this.GAP) + 8) : (x + 8);
        const rtLineW = key.shape === 'iso-enter' ? ((1.25 * this.U - this.GAP) - 16) : Math.max(8, w - 16);
        const rtLineEl = svgEl('rect', {
            x: rtLineX,
            y: y + h - 5.5,
            width: rtLineW,
            height: 2,
            rx: 1,
            fill: 'var(--accent)',
            opacity: '0',
            'pointer-events': 'none'
        });
        g.appendChild(rtLineEl);

        g.addEventListener('click', (ev) => {
            if (this._suppressNextKeyClick) return;
            this.lighting.triggerKey(key);
            if (this.liveShader && this.liveShader.enabled) this.liveShader.triggerKey(key);
            this.flashKeyPress(key.scancode);
            if (this.onKeyClick) this.onKeyClick(key, ev);
        });

        svg.appendChild(g);
        this.keyNodes.set(key.id, {
            group: g, auraEl, glowEl, capEl, topEl, badgeEl, rtLineEl, key, palette,
            rect: { x, y, w, h }
        });
    }

    _renderKeyGlyph(g, icon, cx, cy, color) {
        const p = (d) => svgEl('path', {
            d,
            fill: 'none',
            stroke: color,
            'stroke-width': '1.6',
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round',
            'pointer-events': 'none'
        });
        if (icon === 'up') g.appendChild(p(`M ${cx - 4} ${cy + 2} L ${cx} ${cy - 3} L ${cx + 4} ${cy + 2}`));
        else if (icon === 'down') g.appendChild(p(`M ${cx - 4} ${cy - 2} L ${cx} ${cy + 3} L ${cx + 4} ${cy - 2}`));
        else if (icon === 'left') g.appendChild(p(`M ${cx + 2} ${cy - 4} L ${cx - 3} ${cy} L ${cx + 2} ${cy + 4}`));
        else if (icon === 'right') g.appendChild(p(`M ${cx - 2} ${cy - 4} L ${cx + 3} ${cy} L ${cx - 2} ${cy + 4}`));
        else if (icon === 'enter') g.appendChild(p(`M ${cx + 5} ${cy - 4} L ${cx + 5} ${cy + 2} L ${cx - 5} ${cy + 2} M ${cx - 2} ${cy - 1} L ${cx - 5} ${cy + 2} L ${cx - 2} ${cy + 5}`));
        else if (icon === 'backspace') g.appendChild(p(`M ${cx + 8} ${cy} L ${cx - 7} ${cy} M ${cx - 3} ${cy - 4} L ${cx - 7} ${cy} L ${cx - 3} ${cy + 4}`));
        else if (icon === 'shift') g.appendChild(p(`M ${cx} ${cy - 5} L ${cx - 5} ${cy + 1} L ${cx - 2} ${cy + 1} L ${cx - 2} ${cy + 5} L ${cx + 2} ${cy + 5} L ${cx + 2} ${cy + 1} L ${cx + 5} ${cy + 1} Z`));
    }

    _renderFnGlyph(g, icon, cx, cy, color) {
        const fg = svgEl('g', {
            class: 'kb-fn-glyph',
            'pointer-events': 'none',
            opacity: '0.88'
        });
        const strokePath = (d, sw = 1.15) => svgEl('path', {
            d,
            fill: 'none',
            stroke: color,
            'stroke-width': String(sw),
            'stroke-linecap': 'round',
            'stroke-linejoin': 'round'
        });
        const fillPath = (d) => svgEl('path', { d, fill: color });
        const circle = (x, y, r, fill = 'none', sw = 1.15) => svgEl('circle', {
            cx: x, cy: y, r,
            fill,
            stroke: fill === 'none' ? color : 'none',
            'stroke-width': String(sw)
        });
        const sunRays = (rIn, rOut, sw = 1.05) => {
            let d = '';
            for (let i = 0; i < 8; i++) {
                const a = (i * Math.PI) / 4;
                const x1 = (cx + Math.cos(a) * rIn).toFixed(2);
                const y1 = (cy + Math.sin(a) * rIn).toFixed(2);
                const x2 = (cx + Math.cos(a) * rOut).toFixed(2);
                const y2 = (cy + Math.sin(a) * rOut).toFixed(2);
                d += `M ${x1} ${y1} L ${x2} ${y2} `;
            }
            return strokePath(d.trim(), sw);
        };

        switch (icon) {
            case 'fnMusic': // F1: ♫
                fg.appendChild(strokePath(`M ${cx - 1.5} ${cy + 2.6} L ${cx - 1.5} ${cy - 3.2} L ${cx + 3.4} ${cy - 4.0} L ${cx + 3.4} ${cy + 1.8}`));
                fg.appendChild(circle(cx - 2.8, cy + 2.8, 1.35, color));
                fg.appendChild(circle(cx + 2.1, cy + 2.0, 1.35, color));
                break;
            case 'fnVolDown': // F2: speaker + 1 wave
                fg.appendChild(fillPath(`M ${cx - 4.4} ${cy - 1.5} L ${cx - 2.3} ${cy - 1.5} L ${cx - 0.1} ${cy - 3.5} L ${cx - 0.1} ${cy + 3.5} L ${cx - 2.3} ${cy + 1.5} L ${cx - 4.4} ${cy + 1.5} Z`));
                fg.appendChild(strokePath(`M ${cx + 1.7} ${cy - 1.7} Q ${cx + 3.2} ${cy} ${cx + 1.7} ${cy + 1.7}`, 1.15));
                break;
            case 'fnVolUp': // F3: speaker + 2 waves
                fg.appendChild(fillPath(`M ${cx - 4.8} ${cy - 1.5} L ${cx - 2.8} ${cy - 1.5} L ${cx - 0.6} ${cy - 3.5} L ${cx - 0.6} ${cy + 3.5} L ${cx - 2.8} ${cy + 1.5} L ${cx - 4.8} ${cy + 1.5} Z`));
                fg.appendChild(strokePath(`M ${cx + 1.2} ${cy - 1.6} Q ${cx + 2.5} ${cy} ${cx + 1.2} ${cy + 1.6} M ${cx + 2.8} ${cy - 3.0} Q ${cx + 5.0} ${cy} ${cx + 2.8} ${cy + 3.0}`, 1.1));
                break;
            case 'fnMute': // F4: speaker + x
                fg.appendChild(fillPath(`M ${cx - 4.6} ${cy - 1.5} L ${cx - 2.6} ${cy - 1.5} L ${cx - 0.4} ${cy - 3.5} L ${cx - 0.4} ${cy + 3.5} L ${cx - 2.6} ${cy + 1.5} L ${cx - 4.6} ${cy + 1.5} Z`));
                fg.appendChild(strokePath(`M ${cx + 1.4} ${cy - 1.7} L ${cx + 4.4} ${cy + 1.7} M ${cx + 4.4} ${cy - 1.7} L ${cx + 1.4} ${cy + 1.7}`, 1.15));
                break;
            case 'fnStop': // F5: ■
                fg.appendChild(svgEl('rect', { x: cx - 2.8, y: cy - 2.8, width: 5.6, height: 5.6, rx: 0.8, fill: color }));
                break;
            case 'fnPrev': // F6: |◄◄
                fg.appendChild(svgEl('rect', { x: cx - 4.6, y: cy - 2.8, width: 1.2, height: 5.6, rx: 0.4, fill: color }));
                fg.appendChild(fillPath(`M ${cx - 3.2} ${cy} L ${cx + 0.6} ${cy - 2.8} L ${cx + 0.6} ${cy + 2.8} Z M ${cx + 0.6} ${cy} L ${cx + 4.4} ${cy - 2.8} L ${cx + 4.4} ${cy + 2.8} Z`));
                break;
            case 'fnPlayPause': // F7: ►||
                fg.appendChild(fillPath(`M ${cx - 4.4} ${cy - 2.9} L ${cx - 0.1} ${cy} L ${cx - 4.4} ${cy + 2.9} Z`));
                fg.appendChild(svgEl('rect', { x: cx + 1.1, y: cy - 2.8, width: 1.3, height: 5.6, rx: 0.4, fill: color }));
                fg.appendChild(svgEl('rect', { x: cx + 3.2, y: cy - 2.8, width: 1.3, height: 5.6, rx: 0.4, fill: color }));
                break;
            case 'fnNext': // F8: ►►|
                fg.appendChild(fillPath(`M ${cx - 4.4} ${cy - 2.8} L ${cx - 0.6} ${cy} L ${cx - 4.4} ${cy + 2.8} Z M ${cx - 0.6} ${cy - 2.8} L ${cx + 3.2} ${cy} L ${cx - 0.6} ${cy + 2.8} Z`));
                fg.appendChild(svgEl('rect', { x: cx + 3.4, y: cy - 2.8, width: 1.2, height: 5.6, rx: 0.4, fill: color }));
                break;
            case 'fnMail': // F9: envelope
                fg.appendChild(svgEl('rect', { x: cx - 4.6, y: cy - 3.0, width: 9.2, height: 6.0, rx: 1.0, fill: 'none', stroke: color, 'stroke-width': '1.1' }));
                fg.appendChild(strokePath(`M ${cx - 4.2} ${cy - 2.5} L ${cx} ${cy + 0.6} L ${cx + 4.2} ${cy - 2.5}`, 1.05));
                break;
            case 'fnHome': // F10: house
                fg.appendChild(strokePath(`M ${cx - 4.4} ${cy - 0.2} L ${cx} ${cy - 3.8} L ${cx + 4.4} ${cy - 0.2}`, 1.15));
                fg.appendChild(strokePath(`M ${cx - 3.1} ${cy - 0.6} L ${cx - 3.1} ${cy + 3.3} L ${cx + 3.1} ${cy + 3.3} L ${cx + 3.1} ${cy - 0.6}`, 1.1));
                fg.appendChild(svgEl('rect', { x: cx - 0.9, y: cy + 0.8, width: 1.8, height: 2.5, fill: color }));
                break;
            case 'fnComputer': // F11: monitor
                fg.appendChild(svgEl('rect', { x: cx - 4.4, y: cy - 3.4, width: 8.8, height: 5.4, rx: 0.9, fill: 'none', stroke: color, 'stroke-width': '1.1' }));
                fg.appendChild(strokePath(`M ${cx} ${cy + 2.0} L ${cx} ${cy + 3.4} M ${cx - 2.4} ${cy + 3.5} L ${cx + 2.4} ${cy + 3.5}`, 1.1));
                break;
            case 'fnCalc': // F12: calculator
                fg.appendChild(svgEl('rect', { x: cx - 3.4, y: cy - 3.9, width: 6.8, height: 7.8, rx: 1.0, fill: 'none', stroke: color, 'stroke-width': '1.05' }));
                fg.appendChild(svgEl('rect', { x: cx - 2.1, y: cy - 2.7, width: 4.2, height: 1.6, rx: 0.3, fill: color }));
                fg.appendChild(circle(cx - 1.5, cy + 0.5, 0.55, color));
                fg.appendChild(circle(cx, cy + 0.5, 0.55, color));
                fg.appendChild(circle(cx + 1.5, cy + 0.5, 0.55, color));
                fg.appendChild(circle(cx - 1.5, cy + 2.3, 0.55, color));
                fg.appendChild(circle(cx, cy + 2.3, 0.55, color));
                fg.appendChild(circle(cx + 1.5, cy + 2.3, 0.55, color));
                break;
            case 'fnLock': // Win: padlock
                fg.appendChild(strokePath(`M ${cx - 1.9} ${cy - 0.6} L ${cx - 1.9} ${cy - 2.1} A 1.9 1.9 0 0 1 ${cx + 1.9} ${cy - 2.1} L ${cx + 1.9} ${cy - 0.6}`, 1.1));
                fg.appendChild(svgEl('rect', { x: cx - 3.2, y: cy - 0.6, width: 6.4, height: 4.5, rx: 0.9, fill: color }));
                break;
            case 'fnRgbMode': // Ins: sun outline (backlight mode)
                fg.appendChild(circle(cx, cy, 2.0, 'none', 1.1));
                fg.appendChild(sunRays(3.0, 4.4, 1.0));
                break;
            case 'fnRgbColor': // Del: sun with inner dot (backlight color)
                fg.appendChild(circle(cx, cy, 2.2, 'none', 1.1));
                fg.appendChild(circle(cx, cy, 0.95, color));
                fg.appendChild(sunRays(3.1, 4.4, 1.0));
                break;
            case 'fnSideMode': // PgUp: light bar capsule outline
                fg.appendChild(svgEl('rect', { x: cx - 4.8, y: cy - 2.1, width: 9.6, height: 4.2, rx: 2.1, fill: 'none', stroke: color, 'stroke-width': '1.1' }));
                fg.appendChild(strokePath(`M ${cx - 2.4} ${cy} L ${cx + 2.4} ${cy}`, 1.0));
                break;
            case 'fnSideColor': // PgDn: light bar capsule with segments
                fg.appendChild(svgEl('rect', { x: cx - 4.8, y: cy - 2.1, width: 9.6, height: 4.2, rx: 2.1, fill: 'none', stroke: color, 'stroke-width': '1.1' }));
                fg.appendChild(strokePath(`M ${cx - 1.6} ${cy - 1.9} L ${cx - 1.6} ${cy + 1.9} M ${cx + 1.6} ${cy - 1.9} L ${cx + 1.6} ${cy + 1.9}`, 1.0));
                break;
            case 'fnBriUp': // Up: bright sun (larger rays)
                fg.appendChild(circle(cx, cy, 2.1, 'none', 1.15));
                fg.appendChild(sunRays(3.0, 4.6, 1.15));
                break;
            case 'fnBriDown': // Down: dim sun (compact rays)
                fg.appendChild(circle(cx, cy, 1.75, 'none', 1.1));
                fg.appendChild(sunRays(2.6, 3.6, 1.0));
                break;
            case 'fnSpdDown': // Left: circle with minus ⊖
                fg.appendChild(circle(cx, cy, 3.7, 'none', 1.15));
                fg.appendChild(strokePath(`M ${cx - 1.9} ${cy} L ${cx + 1.9} ${cy}`, 1.2));
                break;
            case 'fnSpdUp': // Right: circle with plus ⊕
                fg.appendChild(circle(cx, cy, 3.7, 'none', 1.15));
                fg.appendChild(strokePath(`M ${cx - 1.9} ${cy} L ${cx + 1.9} ${cy} M ${cx} ${cy - 1.9} L ${cx} ${cy + 1.9}`, 1.2));
                break;
        }
        g.appendChild(fg);
    }

    // ============================
    // Durum Güncelleyiciler
    // ============================
    setActiveTab(tabName) {
        this.activeTab = tabName;
        this.refreshOverlays();
    }

    setPickMode(active) {
        this.pickMode = !!active;
        for (const node of this.keyNodes.values()) {
            node.group.classList.toggle('is-pick-mode', this.pickMode && node.key.scancode !== null);
        }
    }

    setBusyDimmed(dimmed) {
        this.busyDimmed = !!dimmed;
        if (this.container) {
            this.container.classList.toggle('is-busy-dimmed', this.busyDimmed);
        }
    }

    setActuationState(state, previewGlobal = false) {
        this.actuationState = { ...this.actuationState, ...state };
        this.perfPreviewGlobal = !!previewGlobal;
        this.refreshOverlays();
    }

    setPerfSelection(selectedIds, perKeyMap = null, globalState = null, previewGlobal = false) {
        this.perfSelectedKeys = new Set(selectedIds || []);
        if (perKeyMap !== null) {
            this.perKeyActuation = { ...perKeyMap };
        }
        if (globalState !== null) {
            this.globalActuation = { ...this.globalActuation, ...globalState };
        }
        this.perfPreviewGlobal = !!previewGlobal;
        this.refreshOverlays();
    }

    setCalibrationState(active, calibratedKeyIds = null) {
        this.calibrationState.active = !!active;
        if (calibratedKeyIds !== null) {
            this.calibrationState.calibratedKeyIds = new Set(calibratedKeyIds);
        } else if (!active) {
            this.calibrationState.calibratedKeyIds.clear();
        }
        this.refreshOverlays();
    }

    setAdvancedState(state) {
        this.advancedState = { ...this.advancedState, ...state };
        this.refreshOverlays();
    }

    setPrcsState(state) {
        this.prcsState = { ...this.prcsState, ...state };
        this.refreshOverlays();
    }

    setKeyMapState(state) {
        this.keyMapState = { ...this.keyMapState, ...state };
        this.refreshOverlays();
    }

    setCapsLockState(enabled) {
        const next = !!enabled;
        if (this.capsLockOn === next) return;
        this.capsLockOn = next;
        this.refreshOverlays();
    }

    setWinLockState(state) {
        this.winLockState = { ...this.winLockState, ...state };
        this.refreshOverlays();
    }

    setActiveLightZone(zone) {
        this.activeLightZone = zone;
        this.refreshOverlays();
    }

    flashKeyPress(scancode) {
        if (scancode === null || scancode === undefined) return;
        const key = this.scancodeToKey.get(scancode);
        if (!key) return;
        this.lighting.triggerKey(key);
        if (this.liveShader && this.liveShader.enabled) this.liveShader.triggerKey(key);
        const node = this.keyNodes.get(key.id);
        if (!node) return;
        node.group.classList.add('is-pressed');
        clearTimeout(node._pressTimer);
        node._pressTimer = setTimeout(() => {
            node.group.classList.remove('is-pressed');
        }, 160);
    }

    refreshOverlays() {
        const prcsMap = new Map();
        if (this.prcsState.pairs && this.prcsState.pairs.length) {
            this.prcsState.pairs.forEach((pair, idx) => {
                const color = PRCS_PAIR_PALETTE[idx % PRCS_PAIR_PALETTE.length];
                const info = { idx, color, hovered: this.prcsState.hoverIndex === idx };
                prcsMap.set(pair.key1, info);
                prcsMap.set(pair.key2, info);
            });
        }

        const lockedScancodes = new Set();
        if (this.winLockState.win) lockedScancodes.add(0xE3);
        if (this.winLockState.shiftTab) { lockedScancodes.add(0xE1); lockedScancodes.add(0x2B); }
        if (this.winLockState.altTab) { lockedScancodes.add(0xE2); lockedScancodes.add(0x2B); }
        if (this.winLockState.altF4) { lockedScancodes.add(0xE2); lockedScancodes.add(0x3D); }

        const bindings = this.keyMapState.bindings || {};
        const selectedKeyId = this.keyMapState.selectedKeyId;
        const isFnLayer = this.keyMapState.layer === 2;
        const hasPerfSelection = this.perfSelectedKeys.size > 0;
        const calActive = this.calibrationState.active;
        const calSet = this.calibrationState.calibratedKeyIds;
        const advRules = this.advancedState.rulesByKeyId || {};
        const advSelected = this.advancedState.selectedKeyId;

        for (const node of this.keyNodes.values()) {
            const { key, auraEl, badgeEl, rtLineEl, capEl, palette, group } = node;
            auraEl.setAttribute('opacity', '0');
            auraEl.setAttribute('stroke', '#f59e0b');
            badgeEl.setAttribute('opacity', '0');
            rtLineEl.setAttribute('opacity', '0');
            rtLineEl.setAttribute('fill', 'var(--accent)');
            group.classList.remove('is-prcs-hover', 'is-selected-keymap', 'is-fn-locked', 'is-perf-selected', 'is-cal-done');
            capEl.setAttribute('stroke', palette.stroke);
            capEl.setAttribute('stroke-width', '1.15');

            if (calActive) {
                const done = calSet.has(key.id);
                if (done) {
                    group.classList.add('is-cal-done');
                    auraEl.setAttribute('stroke', '#22c55e');
                    auraEl.setAttribute('opacity', '0.72');
                    capEl.setAttribute('stroke', '#22c55e');
                    capEl.setAttribute('stroke-width', '2');
                    badgeEl.textContent = 'OK';
                    badgeEl.setAttribute('fill', '#4ade80');
                    badgeEl.setAttribute('opacity', '1');
                } else {
                    badgeEl.textContent = 'BAS';
                    badgeEl.setAttribute('fill', '#71717a');
                    badgeEl.setAttribute('opacity', '0.55');
                }
                continue;
            }

            const customBind = bindings[key.id];

            if (this.activeTab === 'performance') {
                const isSelected = this.perfSelectedKeys.has(key.id);
                const keyCfg = this.perKeyActuation[key.id];
                const isCustomKey = !!keyCfg;

                // 1) Seçili tuş varsa -> yalnızca seçili tuşlar slider/switch'i önizler, diğerleri kendi gerçek değerinde kalır.
                // 2) "Tüm Klavye" modunda (seçim yokken) -> özel (per-key) ayarı olan tuşlara dokunulmaz, her zaman kendi
                //    gerçek mm + RT değerini (amber) korur; yalnızca ayarlanmamış global tuşlar önizlenir ve güncellenir!
                let displayTravel;
                let displayRt;
                if (hasPerfSelection) {
                    if (isSelected) {
                        displayTravel = this.actuationState.travelMm;
                        displayRt = this.actuationState.rapidTrigger;
                    } else if (isCustomKey) {
                        displayTravel = keyCfg.travelMm;
                        displayRt = keyCfg.rapidTrigger;
                    } else {
                        displayTravel = this.globalActuation.travelMm;
                        displayRt = this.globalActuation.rapidTrigger;
                    }
                } else if (isCustomKey) {
                    displayTravel = keyCfg.travelMm;
                    displayRt = keyCfg.rapidTrigger;
                } else if (this.perfPreviewGlobal) {
                    displayTravel = this.actuationState.travelMm;
                    displayRt = this.actuationState.rapidTrigger;
                } else {
                    displayTravel = this.globalActuation.travelMm;
                    displayRt = this.globalActuation.rapidTrigger;
                }

                const isTargeted = hasPerfSelection ? isSelected : !isCustomKey;
                badgeEl.textContent = Number(displayTravel).toFixed(2);

                if (isSelected) {
                    group.classList.add('is-perf-selected');
                    auraEl.setAttribute('stroke', '#38bdf8');
                    auraEl.setAttribute('opacity', '0.55');
                    capEl.setAttribute('stroke', '#38bdf8');
                    capEl.setAttribute('stroke-width', '2.1');
                    badgeEl.setAttribute('fill', key.style === 'esc' || key.style === 'accent' ? '#0c4a6e' : '#38bdf8');
                    badgeEl.setAttribute('opacity', '1');
                } else if (isCustomKey) {
                    capEl.setAttribute('stroke', '#f5a623');
                    capEl.setAttribute('stroke-width', '1.6');
                    badgeEl.setAttribute('fill', key.style === 'esc' || key.style === 'accent' ? '#78350f' : '#fbbf24');
                    badgeEl.setAttribute('opacity', hasPerfSelection ? '0.68' : '0.96');
                } else {
                    badgeEl.setAttribute('fill', key.style === 'esc' || key.style === 'accent' ? '#18181b' : '#a1a1aa');
                    badgeEl.setAttribute('opacity', isTargeted ? '0.88' : '0.35');
                }

                if (displayRt) {
                    rtLineEl.setAttribute('fill', isSelected ? '#38bdf8' : 'var(--accent)');
                    rtLineEl.setAttribute('opacity', isSelected ? '0.95' : (isCustomKey ? (hasPerfSelection ? '0.65' : '0.90') : (isTargeted ? '0.90' : '0.30')));
                }
            } else if (this.activeTab === 'prcs') {
                const pInfo = key.scancode !== null ? prcsMap.get(key.scancode) : null;
                if (pInfo) {
                    const activeAlpha = this.prcsState.enabled ? '1' : '0.45';
                    badgeEl.textContent = `P${pInfo.idx + 1}`;
                    badgeEl.setAttribute('fill', pInfo.color);
                    badgeEl.setAttribute('opacity', activeAlpha);
                    capEl.setAttribute('stroke', pInfo.color);
                    capEl.setAttribute('stroke-width', pInfo.hovered ? '2.4' : '1.8');
                    if (pInfo.hovered) {
                        group.classList.add('is-prcs-hover');
                    }
                }
            } else if (this.activeTab === 'advanced') {
                const rule = advRules[key.id];
                if (rule) {
                    const color = rule.type === 'dks' ? '#a855f7' : (rule.type === 'tgl' ? '#22c55e' : '#38bdf8');
                    auraEl.setAttribute('stroke', color);
                    auraEl.setAttribute('opacity', '0.72');
                    capEl.setAttribute('stroke', color);
                    capEl.setAttribute('stroke-width', '1.8');
                    badgeEl.textContent = rule.type === 'dks' ? 'DKS' : (rule.type === 'tgl' ? 'TGL' : 'MT');
                    badgeEl.setAttribute('fill', color);
                    badgeEl.setAttribute('opacity', '1');
                }
                if (advSelected && advSelected === key.id) {
                    group.classList.add('is-selected-keymap');
                    capEl.setAttribute('stroke', '#f4f4f5');
                    capEl.setAttribute('stroke-width', '2.2');
                }
            } else if (this.activeTab === 'keymap') {
                const fnLocked = isFnLayer && FN_LOCKED_KEY_IDS.has(key.id);
                const advRuleOnL0 = !isFnLayer ? advRules[key.id] : null;
                if (fnLocked) {
                    group.classList.add('is-fn-locked');
                    capEl.setAttribute('stroke', '#991b1b');
                    capEl.setAttribute('stroke-width', '1.5');
                    badgeEl.textContent = 'FN';
                    badgeEl.setAttribute('fill', '#ef4444');
                    badgeEl.setAttribute('opacity', '0.78');
                } else if (advRuleOnL0) {
                    const color = advRuleOnL0.type === 'dks' ? '#a855f7' : (advRuleOnL0.type === 'tgl' ? '#22c55e' : '#38bdf8');
                    auraEl.setAttribute('stroke', color);
                    auraEl.setAttribute('opacity', '0.68');
                    capEl.setAttribute('stroke', color);
                    capEl.setAttribute('stroke-width', '1.75');
                    badgeEl.textContent = advRuleOnL0.type === 'dks' ? 'DKS' : (advRuleOnL0.type === 'tgl' ? 'TGL' : 'MT');
                    badgeEl.setAttribute('fill', color);
                    badgeEl.setAttribute('opacity', '0.98');
                } else if (customBind) {
                    auraEl.setAttribute('opacity', '0.78');
                    capEl.setAttribute('stroke', '#d97706');
                    capEl.setAttribute('stroke-width', '1.75');
                    badgeEl.textContent = customBind.badge || 'MAP';
                    badgeEl.setAttribute('fill', '#fbbf24');
                    badgeEl.setAttribute('opacity', '0.98');
                }
                if (selectedKeyId && selectedKeyId === key.id && !fnLocked) {
                    group.classList.add('is-selected-keymap');
                    capEl.setAttribute('stroke', '#f4f4f5');
                    capEl.setAttribute('stroke-width', '2.1');
                }
            } else if (this.activeTab === 'winlock') {
                if (key.scancode !== null && lockedScancodes.has(key.scancode)) {
                    badgeEl.textContent = 'LOCK';
                    badgeEl.setAttribute('fill', '#f5a623');
                    badgeEl.setAttribute('opacity', '0.95');
                    capEl.setAttribute('stroke', '#f5a623');
                    capEl.setAttribute('stroke-width', '1.8');
                }
            }
        }

        if (this.zone1FrameEl) {
            const highlightZ1 = this.activeTab === 'lighting' && this.activeLightZone === 1;
            this.zone1FrameEl.setAttribute('stroke', highlightZ1 ? '#f5a623' : '#2e3240');
            this.zone1FrameEl.setAttribute('stroke-width', highlightZ1 ? '1.8' : '1.2');
        }
    }

    // ============================
    // 60 FPS Onboard RGB Döngüsü
    // ============================
    startLoop() {
        if (this.rafId) return;
        const frame = () => {
            this._renderLedFrame();
            this.rafId = requestAnimationFrame(frame);
        };
        this.rafId = requestAnimationFrame(frame);
    }

    stopLoop() {
        if (this.rafId) {
            cancelAnimationFrame(this.rafId);
            this.rafId = null;
        }
    }

    _renderLedFrame() {
        const nowMs = performance.now();
        const nowSec = nowMs * 0.001;
        const useLive = !!(this.liveShader && this.liveShader.enabled);

        if (useLive) {
            this.liveShader.step(nowMs);
        } else {
            this.lighting.tick(nowSec);
        }

        if (this.busyDimmed || this.calibrationState.active) {
            for (const node of this.keyNodes.values()) {
                node.glowEl.setAttribute('opacity', '0');
                if (node.key.id === 'cap' || node.key.id === 'rsh') {
                    node.topEl.setAttribute('fill', node.palette.top);
                }
            }
            for (const el of this.zone1LedEls) {
                el.setAttribute('fill', '#171920');
            }
            return;
        }

        const intensityScale = (this.activeTab === 'lighting' || this.activeTab === 'misc') ? 0.96 : 0.36;

        for (const node of this.keyNodes.values()) {
            const suppressStatusLeds = this.activeTab === 'misc' && useLive;
            const isCapsLed = !suppressStatusLeds && this.capsLockOn && node.key.id === 'cap';
            const isPrcsLed = !suppressStatusLeds && this.prcsState.enabled && node.key.id === 'rsh';

            if (isCapsLed || isPrcsLed) {
                node.glowEl.setAttribute('stroke', '#ffffff');
                node.glowEl.setAttribute('opacity', '0.96');
                node.topEl.setAttribute('fill', '#343846');
                continue;
            }

            if (node.key.id === 'cap' || node.key.id === 'rsh') {
                node.topEl.setAttribute('fill', node.palette.top);
            }

            const c = useLive
                ? this.liveShader.getKeyColor(node.key)
                : this.lighting.computeZone0KeyColor(node.key, nowSec, KB_BOUNDS);

            if (c.alpha <= 0.01 || (useLive && c.r < 3 && c.g < 3 && c.b < 3)) {
                node.glowEl.setAttribute('opacity', '0');
            } else {
                node.glowEl.setAttribute('stroke', `rgb(${c.r}, ${c.g}, ${c.b})`);
                node.glowEl.setAttribute('opacity', (c.alpha * intensityScale).toFixed(2));
            }
        }

        const count = this.zone1LedEls.length;
        for (let i = 0; i < count; i++) {
            const c = useLive
                ? this.liveShader.getZone1LedColor(i)
                : this.lighting.computeZone1LedColor(i, count, nowSec);
            const el = this.zone1LedEls[i];
            if (c.alpha <= 0.01) {
                el.setAttribute('fill', '#22252f');
            } else {
                el.setAttribute('fill', `rgb(${c.r}, ${c.g}, ${c.b})`);
            }
        }
    }
}
