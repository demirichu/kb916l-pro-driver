// js/config/lighting-modes.js

export const ZONE0_CONFIG = {
    0: {
        name: "Sabit Renk",
        icon: "fxStatic",
        hasSpeed: false,
        hasBg: false,
        hasFull: false,
        dirs: null,
        tip: "Tüm tuşlar seçili birincil renkte sabit yanar."
    },
    1: {
        name: "Nefes Alma",
        icon: "fxBreath",
        hasSpeed: true,
        hasBg: true,
        hasFull: true,
        dirs: null,
        tip: "Birincil ve ikincil renk arasında veya tam RGB spektrumunda yumuşak nefes alır."
    },
    2: {
        name: "Gökkuşağı Dalgası",
        icon: "fxWave",
        hasSpeed: true,
        hasBg: true,
        hasFull: true,
        dirs: [
            { val: 0, label: "Sağa", icon: "dirRight" },
            { val: 1, label: "Sola", icon: "dirLeft" },
            { val: 2, label: "Yukarı", icon: "dirUp" },
            { val: 3, label: "Aşağı", icon: "dirDown" },
            { val: 4, label: "Dışa", icon: "dirOut" },
            { val: 5, label: "İçe", icon: "dirIn" },
            { val: 6, label: "V Akış", icon: "dirChevron" }
        ],
        tip: "Seçilen akış yönüne göre klavye boyunca renk dalgası oluşturur."
    },
    3: {
        name: "Neon Döngü",
        icon: "fxNeon",
        hasSpeed: true,
        hasBg: true,
        hasFull: true,
        dirs: null,
        tip: "Tüm tuşlar eş zamanlı olarak renk spektrumundan geçer."
    },
    4: {
        name: "Radar Tarama",
        icon: "fxRadar",
        hasSpeed: true,
        hasBg: true,
        hasFull: true,
        dirs: [
            { val: 6, label: "Saat Yönü", icon: "dirCw" },
            { val: 7, label: "Saat Yönü Tersi", icon: "dirCcw" }
        ],
        tip: "Klavye merkezinden dairesel radar ışını taraması yapar."
    },
    6: {
        name: "Tepkili Tuş",
        icon: "fxReactive",
        hasSpeed: true,
        hasBg: true,
        hasFull: true,
        dirs: null,
        tip: "Bastığınız tuş birincil renkle parlar ve yavaşça arka plan rengine döner."
    },
    7: {
        name: "Satır Dalgası",
        icon: "fxAurora",
        hasSpeed: true,
        hasBg: true,
        hasFull: true,
        dirs: [
            { val: 4, label: "Tuştan Dışa", icon: "dirOut" },
            { val: 5, label: "Kenardan İçe", icon: "dirIn" }
        ],
        tip: "Bastığınız tuşun bulunduğu satır boyunca iki yöne dalga yayar."
    },
    8: {
        name: "Su Dalgası",
        icon: "fxRipple",
        hasSpeed: true,
        hasBg: true,
        hasFull: true,
        dirs: null,
        tip: "Bastığınız tuştan tüm klavyeye dairesel halka dalgası yayılır."
    },
    9: {
        name: "Yıldız Parıltısı",
        icon: "fxTwinkle",
        hasSpeed: true,
        hasBg: true,
        hasFull: true,
        dirs: null,
        tip: "Rastgele tuşlar yıldız gibi parıldayarak yanıp söner."
    },
    10: {
        name: "Oyun (WASD + Yön)",
        icon: "fxCustom",
        hasSpeed: false,
        hasBg: false,
        hasFull: false,
        dirs: null,
        tip: "Klavye belleğindeki özel tuş aydınlatma katmanını kullanır."
    },
    11: {
        name: "Artı Yayılım",
        icon: "fxCross",
        hasSpeed: true,
        hasBg: true,
        hasFull: true,
        dirs: null,
        tip: "Bastığınız tuşun satır ve sütun ekseni boyunca ışık yayar."
    },
    12: {
        name: "Yazma Hızı",
        icon: "fxSpeed",
        hasSpeed: false,
        hasBg: true,
        hasFull: true,
        dirs: [
            { val: 2, label: "Yukarı", icon: "dirUp" },
            { val: 3, label: "Aşağı", icon: "dirDown" }
        ],
        tip: "Yazma hızınız arttıkça yanan satır seviyesi yükselir."
    },
    14: {
        name: "Otomatik Halka",
        icon: "fxAutoRipple",
        hasSpeed: true,
        hasBg: true,
        hasFull: true,
        dirs: null,
        tip: "Rastgele noktalardan kendiliğinden dairesel ışık dalgaları üretir."
    },
    15: {
        name: "Şerit Akışı",
        icon: "fxStriation",
        hasSpeed: true,
        hasBg: true,
        hasFull: true,
        dirs: [
            { val: 6, label: "Sağa", icon: "dirRight" },
            { val: 7, label: "Sola", icon: "dirLeft" }
        ],
        tip: "Tüm satırlarda yatay şeritler halinde ışık çizgileri akar."
    },
    16: {
        name: "Havai Fişek",
        icon: "fxFireworks",
        hasSpeed: true,
        hasBg: true,
        hasFull: true,
        dirs: null,
        tip: "Basılan tuşun etrafında genişleyen ışık patlaması oluşturur."
    }
};

export const ZONE1_CONFIG = {
    0: {
        name: "Sabit Renk",
        icon: "fxStatic",
        hasSpeed: false,
        hasBg: false,
        hasFull: false,
        dirs: null,
        tip: "Sol ışık barı seçili renkte sabit yanar."
    },
    1: {
        name: "Nefes Alma",
        icon: "fxBreath",
        hasSpeed: true,
        hasBg: true,
        hasFull: true,
        dirs: null,
        tip: "Sol ışık barı yumuşak geçişlerle nefes alır."
    },
    2: {
        name: "Dikey Dalga",
        icon: "fxWave",
        hasSpeed: true,
        hasBg: true,
        hasFull: true,
        dirs: null,
        tip: "Renkler dikey ışık barı boyunca aşağı doğru akış gösterir."
    },
    4: {
        name: "Neon Akış",
        icon: "fxNeon",
        hasSpeed: true,
        hasBg: true,
        hasFull: true,
        dirs: null,
        tip: "Kesintisiz neon renk geçişi uygular."
    },
    5: {
        name: "Kapalı",
        icon: "fxOff",
        hasSpeed: false,
        hasBg: false,
        hasFull: false,
        dirs: null,
        tip: "Sol ışık barını tamamen kapatır."
    }
};


export const LIVE_EFFECTS_CONFIG = [
    // WebHID Canlı Shader & Demoscene Efektleri (Tarayıcıdan Canlı Akış + Önizleme)
    {
        id: 'aurora_warp',
        name: 'Kuzey Işıkları',
        icon: 'fxAuroraWarp',
        locked: false,
        hasSpeed: true,
        tip: 'Domain-Warped fBM akışkan kuzey ışıkları shaderı — gerçek zamanlı WebHID akışı.'
    },
    {
        id: 'plasma',
        name: 'Plazma',
        icon: 'fxPlasma',
        locked: false,
        hasSpeed: true,
        tip: '2D trigonometrik girişim plazma shaderı ve senkronize ışık barı.'
    },
    {
        id: 'metaballs',
        name: 'Metaballs',
        icon: 'fxMetaballs',
        locked: false,
        hasSpeed: true,
        hasPalette: true,
        tip: 'Birbirine kaynaşan organik enerji küreleri. Sağdan renk paletini değiştirebilirsiniz.'
    },
    {
        id: 'wave_tank',
        name: 'Su Tankı',
        icon: 'fxWaveTank',
        locked: false,
        hasSpeed: true,
        tip: 'Gerçek 2D dalga PDE simülasyonu — tuşlara tıklayarak veya basarak su damlası düşürebilirsiniz.'
    },
    {
        id: 'pendulum_wave',
        name: 'Sarkaç & DNA',
        icon: 'fxPendulum',
        locked: false,
        hasSpeed: true,
        tip: '16 sütunlu harmonik sarkaç dalgası ve çift sarmal ışık senkronizasyonu.'
    },
    {
        id: 'soap_bubble',
        name: 'Sabun Köpüğü',
        icon: 'fxBubble',
        locked: false,
        hasSpeed: true,
        tip: 'İnce film ışık girişimi ve sedefli renk kırılımları.'
    },
    {
        id: 'caustics',
        name: 'Su Altı Kırılımı',
        icon: 'fxCaustics',
        locked: false,
        hasSpeed: true,
        tip: 'Hücresel su altı ışık kırılmaları (Cellular Caustics).'
    },
    {
        id: 'black_hole',
        name: 'Kara Delik',
        icon: 'fxBlackHole',
        locked: false,
        hasSpeed: true,
        tip: 'Kepler yörüngeleri, kütle çekim sapanı ve hıza bağlı Doppler renk kayması.'
    },
    {
        id: 'cymatics',
        name: 'Akustik Kristal',
        icon: 'fxCymatics',
        locked: false,
        hasSpeed: true,
        tip: 'Chladni akustik titreşim düğüm desenleri ve harmonik mod geçişleri.'
    },
    {
        id: 'warp_drive',
        name: 'Hiperuzay',
        icon: 'fxWarpDrive',
        locked: false,
        hasSpeed: true,
        tip: '3D yıldız alanı perspektifiyle hiperuzay tüneli simülasyonu.'
    },
    {
        id: 'boids',
        name: 'Ateşböceği',
        icon: 'fxBoids',
        locked: false,
        hasSpeed: true,
        tip: 'Otonom Boids sürü yapay zekası ve biyolüminesans parıltılar.'
    },
    {
        id: 'reaction_diffusion',
        name: 'Canlı Mercan',
        icon: 'fxCoral',
        locked: false,
        hasSpeed: true,
        tip: 'Gray-Scott tepkime-difüzyon denklemiyle canlı organik hücre bölünmesi.'
    },
    {
        id: 'fire',
        name: 'Alev Fırtınası',
        icon: 'fxFire',
        locked: false,
        hasSpeed: true,
        hasFireVariant: true,
        tip: '16 sütunluk dinamik alev simülasyonu — Klasik, Mavi Plazma, Arkane Mor, Zümrüt veya Güneş alevi varyantları.'
    },
    {
        id: 'game_of_life',
        name: 'Yaşam Oyunu',
        icon: 'fxLife',
        locked: false,
        hasSpeed: true,
        tip: "Conway's Game of Life — yaşa göre renklenen hücre kolonisi ve otomatik yeniden doğuş."
    },
    {
        id: 'matrix_rain',
        name: 'Matrix Yağmuru',
        icon: 'fxMatrix',
        locked: false,
        hasSpeed: true,
        tip: '16 sütunluk dijital kod yağmuru. Sayfa odaklıyken bastığınız tuşlardan akkor şelale fırlatır.'
    },
    {
        id: 'circadian',
        name: 'Sirkadiyen Nefes',
        icon: 'fxCircadian',
        locked: false,
        hasSpeed: true,
        hasCircadian: true,
        tip: 'Merkezden kenarlara doğru nefes alan organik biyofilik ritim (8 sn koherens). Otomatik saat spektrumu veya kendi renk çiftinizi seçin.'
    },
    {
        id: 'scroll_text',
        name: 'Kayan Yazı',
        icon: 'fxText',
        locked: false,
        hasSpeed: true,
        hasText: true,
        tip: 'KB916L Pro fiziksel tuş koordinatlarına hizalanmış 5-satır değişken genişlikli Türkçe font ile akıcı kayan yazı.'
    },
    {
        id: 'snake_flow',
        name: 'Yılan Akışı',
        icon: 'fxSnake',
        locked: false,
        hasSpeed: true,
        hasPalette: true,
        tip: 'Klavyeyi satır satır tarayıp kenarlardan seken zıt yönlü çift ışık yılanı ve parlak kuyruk izi.'
    },
    {
        id: 'lake_ripple',
        name: 'Göl Dalgası',
        icon: 'fxLake',
        locked: false,
        hasSpeed: true,
        tip: 'Saf siyah zeminde bastığınız tuştan dışa doğru renk değiştirerek yayılan keskin göl halkaları (boşta kendiliğinden damlar).'
    },
    {
        id: 'mirror_shimmer',
        name: 'Ayna Parıltı',
        icon: 'fxShimmer',
        locked: false,
        hasSpeed: true,
        hasPalette: true,
        tip: 'Üst 3 ve alt 3 satırın zıt ayna fazında aktığı, hiç sönmeden yumuşak parıldayan çift rampa efekti.'
    },
    {
        id: 'heartbeat_pulse',
        name: 'Kalp Atışı',
        icon: 'fxHeart',
        locked: false,
        hasSpeed: true,
        hasPalette: true,
        tip: '66 BPM biyolojik çift vuruşlu (sistol + diyastol + dinlenme) merkezden dışa yayılan gerçekçi nabız ritmi.'
    },
    {
        id: 'thunderstorm',
        name: 'Fırtına & Şimşek',
        icon: 'fxStorm',
        locked: false,
        hasSpeed: true,
        tip: 'Koyu lacivert yağmur zemini üstünde çatallanan beyaz-mavi yıldırım çakmaları ve sol barda gök gürültüsü.'
    },
    {
        id: 'dvd_bounce',
        name: 'DVD Logosu',
        icon: 'fxDvd',
        locked: false,
        hasSpeed: true,
        tip: 'Kenarlardan sekip renk değiştiren ikonik 2x3 ışık bloğu — tam köşeye denk gelince tüm klavye kutlama yapar!'
    },
    {
        id: 'custom_painter',
        name: 'Tuş Boyama',
        icon: 'fxPaint',
        locked: false,
        hasSpeed: false,
        hasPainter: true,
        tip: 'Yukarıdaki klavyede tuşlara tıklayarak kendi özel renk haritanı boya veya FPS / MOBA / Kodlama şablonlarını tek tıkla uygula.'
    },

    // Masaüstü Uygulaması Gerektiren Efektler (Kilitli)
    {
        id: 'audio_visualizer',
        name: 'Ses Görselleştirici',
        icon: 'fxAudio',
        locked: true,
        hasSpeed: true,
        hasPalette: true,
        hasAudioVariant: true,
        lockReason: 'Uygulama gerekli',
        tip: 'Gerçek zamanlı sistem sesi (Windows WASAPI / Linux PipeWire-PulseAudio Loopback) + 1024-nokta FFT ses görselleştirici. 6 farklı stüdyo modu, dinamik Auto-Gain ve 5 renk paletiyle çalışır (FN Yön tuşu mod değiştirir).'
    },
    {
        id: 'ambilight',
        name: 'Ambilight',
        icon: 'fxAmbilight',
        locked: true,
        lockReason: 'Uygulama gerekli'
    },
    {
        id: 'system_pulse',
        name: 'Sistem Nabzı',
        icon: 'fxTelemetry',
        locked: true,
        lockReason: 'Uygulama gerekli'
    },
    {
        id: 'context_orchestrator',
        name: 'Akıllı Orkestratör',
        icon: 'fxOrchestrator',
        locked: true,
        lockReason: 'Uygulama gerekli'
    },
    {
        id: 'fluid_typing',
        name: 'Akışkan Yazı',
        icon: 'fxFluidTyping',
        locked: true,
        lockReason: 'Uygulama gerekli'
    },
    {
        id: 'cursor_kinetics',
        name: 'İmleç Kinetiği',
        icon: 'fxCursor',
        locked: true,
        lockReason: 'Uygulama gerekli'
    },
    {
        id: 'the_observer',
        name: 'Gözlemci',
        icon: 'fxObserver',
        locked: true,
        hasSpeed: true,
        lockReason: 'Uygulama gerekli',
        tip: 'Markov geçiş modeliyle bir sonraki tuşunu öngörür: doğru tahminde ışık köprüsü, sürpriz tuşta mor kırılma, Backspace ile çözülme ve yan barda güven ölçer.'
    },
    {
        id: 'gravity_well',
        name: 'Kütleçekimi',
        icon: 'fxGravity',
        locked: true,
        hasSpeed: true,
        lockReason: 'Uygulama gerekli',
        tip: 'Sık kullandığın tuşlar kalıcı kütle kazanır ve ışık parçacıklarını yörüngesine çeker. Space tuşu tüm sistemde yerçekimi anomalisi patlatır.'
    },
    {
        id: 'entropy_field',
        name: 'Entropi',
        icon: 'fxEntropy',
        locked: true,
        hasSpeed: true,
        lockReason: 'Uygulama gerekli',
        tip: 'Zamanla artan termodinamik düzensizlik: ritmik ve düzenli yazmak geometrik düzeni geri kurar, düzensiz basışlar sistemi parçalar.'
    },
    {
        id: 'keypress_heatmap',
        name: 'Tuş Isı Haritası',
        icon: 'fxHeatmap',
        locked: true,
        hasSpeed: false,
        lockReason: 'Uygulama gerekli',
        tip: 'Oturum boyunca hangi tuşlara ne kadar bastığını soğuktan sıcağa (mavi → cyan → sarı → kızıl) canlı gösterir.'
    },
    {
        id: 'neural_bloom',
        name: 'Dijital Organizma',
        icon: 'fxNeuralBloom',
        locked: true,
        hasSpeed: true,
        lockReason: 'Uygulama gerekli',
        tip: 'Tuş vuruşlarıyla beslenen biyolüminesans hücre kolonisi: enerji komşulara dallanarak yayılır, yan bar metabolizmayı gösterir.'
    }
];

export const LIVE_PALETTES = [
    { id: 'CYBERPUNK', label: 'Cyberpunk', swatch: 'linear-gradient(135deg, #ff0080, #00f0ff)' },
    { id: 'SYNTHWAVE', label: 'Synthwave', swatch: 'linear-gradient(135deg, #8c00ff, #ffc832)' },
    { id: 'LAVA',      label: 'Lava',      swatch: 'linear-gradient(135deg, #b40a00, #ffe650)' },
    { id: 'OCEAN',     label: 'Okyanus',   swatch: 'linear-gradient(135deg, #003cb4, #b4ffff)' },
    { id: 'TOXIC',     label: 'Toksik',    swatch: 'linear-gradient(135deg, #008c14, #e6ffb4)' }
];

export const CIRCADIAN_PRESETS = [
    { id: 'auto',     label: 'Otomatik (Saat)', c1: null,      c2: null,      swatch: 'linear-gradient(135deg, #ff7832, #00b4ff, #b42d00)' },
    { id: 'candle',   label: 'Gece Koru',       c1: '#b42d00', c2: '#3c0f00', swatch: 'linear-gradient(135deg, #b42d00, #3c0f00)' },
    { id: 'crimson',  label: 'Kızıl Nabız',     c1: '#ff1e00', c2: '#550500', swatch: 'linear-gradient(135deg, #ff1e00, #550500)' },
    { id: 'dawn',     label: 'Şafak Altını',    c1: '#ff7832', c2: '#ffbe50', swatch: 'linear-gradient(135deg, #ff7832, #ffbe50)' },
    { id: 'sky',      label: 'Gökyüzü',         c1: '#00b4ff', c2: '#8ce6ff', swatch: 'linear-gradient(135deg, #00b4ff, #8ce6ff)' },
    { id: 'twilight', label: 'Alacakaranlık',   c1: '#aa28dc', c2: '#ff5a14', swatch: 'linear-gradient(135deg, #aa28dc, #ff5a14)' },
    { id: 'emerald',  label: 'Derin Zümrüt',    c1: '#00b894', c2: '#043b2e', swatch: 'linear-gradient(135deg, #00b894, #043b2e)' },
    { id: 'amethyst', label: 'Ametist Gece',    c1: '#a855f7', c2: '#2e0a59', swatch: 'linear-gradient(135deg, #a855f7, #2e0a59)' }
];

export const FIRE_VARIANTS = [
    { id: 'classic', label: 'Klasik Alev',    swatch: 'linear-gradient(135deg, #b40a00, #ff6e00, #ffe650)' },
    { id: 'blue',    label: 'Mavi Alev',      swatch: 'linear-gradient(135deg, #000c5a, #0073ff, #5aebff)' },
    { id: 'arcane',  label: 'Arkane Mor',     swatch: 'linear-gradient(135deg, #200052, #9612ff, #ff4be1)' },
    { id: 'emerald', label: 'Zümrüt Simya',   swatch: 'linear-gradient(135deg, #003010, #00d24b, #8cff41)' },
    { id: 'solar',   label: 'Güneş Plazması', swatch: 'linear-gradient(135deg, #5f0016, #eb122d, #ffc619)' }
];

export const AUDIO_VARIANTS = [
    { id: 'spectrum_peak',  label: 'Stüdyo Spektrum',  swatch: 'linear-gradient(135deg, #00f0ff, #ff0080, #ffffff)' },
    { id: 'mirror_wave',    label: 'Ayna Spektrum',    swatch: 'linear-gradient(135deg, #8c00ff, #00f0ff, #8c00ff)' },
    { id: 'bass_shockwave', label: 'Bas Şok Dalgası',  swatch: 'linear-gradient(135deg, #ff2a55, #ffc832, #ffffff)' },
    { id: 'spectrogram',    label: 'Mel Şelale',       swatch: 'linear-gradient(135deg, #0b0630, #ff408c, #ffe650)' },
    { id: 'stereo_horizon', label: 'Stereo Ufuk L/R',  swatch: 'linear-gradient(135deg, #00d2ff, #ffffff, #ff0080)' },
    { id: 'cyber_aurora',   label: 'Sesli Kutup Işığı',swatch: 'linear-gradient(135deg, #00ffb4, #0077ff, #c800ff)' }
];

// Donanım Zone 0 (0..4) ile birebir eşleşen 5 kademeli Canlı RGB parlaklık ve hız tablosu
export const LIVE_BRIGHTNESS_LEVELS = [0, 25, 50, 75, 100];
export const LIVE_SPEED_LEVELS = [0.30, 0.65, 1.00, 1.60, 2.30];

export function brightnessPctToLevel(pct) {
    const val = Math.max(0, Math.min(100, Number(pct) || 0));
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < LIVE_BRIGHTNESS_LEVELS.length; i++) {
        const d = Math.abs(LIVE_BRIGHTNESS_LEVELS[i] - val);
        if (d < bestDist) {
            bestDist = d;
            best = i;
        }
    }
    return best;
}

export function levelToBrightnessPct(level) {
    const idx = Math.max(0, Math.min(4, Math.round(Number(level) || 0)));
    return LIVE_BRIGHTNESS_LEVELS[idx];
}

export function speedToLevel(speed) {
    const val = Number(speed);
    if (!Number.isFinite(val)) return 2;
    let best = 0;
    let bestDist = Infinity;
    for (let i = 0; i < LIVE_SPEED_LEVELS.length; i++) {
        const d = Math.abs(LIVE_SPEED_LEVELS[i] - val);
        if (d < bestDist) {
            bestDist = d;
            best = i;
        }
    }
    return best;
}

export function levelToSpeed(level) {
    const idx = Math.max(0, Math.min(4, Math.round(Number(level) || 0)));
    return LIVE_SPEED_LEVELS[idx];
}
