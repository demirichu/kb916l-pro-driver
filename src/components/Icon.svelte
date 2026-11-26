<script>
  import {
    Keyboard, RectangleVertical, Check, AlertTriangle, Info, Trash2, RefreshCw,
    Sparkles, Lock, Zap, Gauge, Layers, LayoutGrid, Sun, LogOut, SlidersHorizontal,
    Save, Plus, Crosshair, ArrowRight, ArrowLeft, ArrowUp, ArrowDown, ArrowLeftRight,
    RotateCw, RotateCcw, ChevronsDown, MoveHorizontal, Waves, Activity, CircleDot,
    Radio, Disc, Star, BarChart2, AlignLeft, Ban, Flame, Binary, Moon, Type,
    Monitor, Cpu, Droplet, MousePointer, Orbit, Diamond, Compass, GitBranch,
    Circle, Square, Shrink, Expand, Eye, Shuffle, Sprout, AudioLines, Heart, Gamepad2, Brain, CloudLightning, Tv, Paintbrush, Timer, Lightbulb, Music
  } from 'lucide-svelte';

  let { name = 'spark', size = 15, class: className = '' } = $props();

  const MAP = {
    keyboard: Keyboard, diffuserBar: RectangleVertical, check: Check, alert: AlertTriangle,
    info: Info, trash: Trash2, refresh: RefreshCw, spark: Sparkles, lock: Lock, lockSmall: Lock,
    zap: Zap, gauge: Gauge, layers: Layers, grid: LayoutGrid, sun: Sun, logout: LogOut,
    sliders: SlidersHorizontal, save: Save, plus: Plus, target: Crosshair, gamepad: Gamepad2, brain: Brain,
    // PRCS Priority
    priorityLast: ArrowRight, priorityNeutral: Ban, priorityFirst: ArrowLeft, priorityBoth: ArrowLeftRight,
    // Zone 0/1 Effects
    fxStatic: Sun, fxBreath: Activity, fxWave: Waves, fxNeon: CircleDot, fxRadar: Radio,
    fxReactive: Square, fxAurora: MoveHorizontal, fxRipple: Disc, fxTwinkle: Star,
    fxCustom: LayoutGrid, fxCross: Plus, fxSpeed: BarChart2, fxAutoRipple: Circle,
    fxStriation: AlignLeft, fxFireworks: Sparkles, fxOff: Ban,
    // Directions
    dirRight: ArrowRight, dirLeft: ArrowLeft, dirUp: ArrowUp, dirDown: ArrowDown,
    dirOut: Expand, dirIn: Shrink, dirChevron: ChevronsDown, dirCw: RotateCw, dirCcw: RotateCcw,
    // Live Shaders
    fxAuroraWarp: Waves, fxPlasma: CircleDot, fxMetaballs: Disc, fxWaveTank: Waves,
    fxPendulum: Activity, fxBubble: Circle, fxCaustics: Diamond, fxBlackHole: Orbit,
    fxCymatics: Diamond, fxWarpDrive: Compass, fxBoids: Sparkles, fxCoral: GitBranch,
    fxFire: Flame, fxLife: LayoutGrid, fxMatrix: Binary, fxCircadian: Moon, fxText: Type,
    fxAmbilight: Monitor, fxTelemetry: Cpu, fxOrchestrator: Layers, fxFluidTyping: Droplet,
    fxCursor: MousePointer,
    fxObserver: Eye,
    fxGravity: Orbit,
    fxEntropy: Shuffle,
    fxNeuralBloom: Sprout,
    fxAudio: AudioLines,
    fxSnake: GitBranch,
    fxLake: Disc,
    fxShimmer: Sparkles,
    fxHeart: Heart,
    fxStorm: CloudLightning,
    fxDvd: Tv,
    fxPaint: Paintbrush,
    fxHeatmap: Flame,
    timer: Timer,
    lightbulb: Lightbulb,
    music: Music
  };

  let Comp = $derived(MAP[name] || Sparkles);
</script>

<Comp {size} strokeWidth={1.85} class={`shrink-0 ${className}`} />
