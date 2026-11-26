<script>
  import { onMount } from 'svelte';
  import { driver } from '../stores/driver.svelte.js';
  import { KeyboardRenderer } from '../lib/ui/keyboard-renderer.js';
  import Icon from './Icon.svelte';

  let canvasEl = $state(null);

  onMount(() => {
    const renderer = new KeyboardRenderer(canvasEl, driver.lightingEngine, {
      liveShader: driver.liveShader,
      onKeyClick: (key, ev) => driver.handleVirtualKeyClick(key, ev),
      onZone1Click: () => driver.handleZone1Click(),
      onPerfSelectionChange: (nextSet, isFinal) => driver.handlePerfDragSelection(nextSet, isFinal),
      canCustomPaint: () => driver.isCustomPainterActive(),
      onCustomPaintKeys: (keyIds, isFinal) => driver.paintKeysOnCustom(keyIds, isFinal)
    });
    driver.attachKeyboard(renderer);
    return () => {
      renderer.stopLoop();
      driver.keyboard = null;
    };
  });
</script>

<section class="bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-[var(--radius-lg)] pt-[11px] px-[18px] pb-[13px] flex flex-col gap-2 relative">
  <div class="flex items-center justify-between gap-3 min-h-[22px]">
    <div class="flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
      <Icon name="info" size={14} class="text-[var(--accent)]" />
      <span>{driver.stageHint}</span>
    </div>
  </div>
  <div bind:this={canvasEl} class="kb-svg-wrap"></div>
</section>
