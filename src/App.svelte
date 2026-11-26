<script>
  import { onMount } from 'svelte';
  import { driver, TAB_TITLES } from './stores/driver.svelte.js';
  import ConnectGate from './components/ConnectGate.svelte';
  import Sidebar from './components/Sidebar.svelte';
  import KeyboardStage from './components/KeyboardStage.svelte';
  import Overlays from './components/Overlays.svelte';
  import PerformanceTab from './components/tabs/PerformanceTab.svelte';
  import PrcsTab from './components/tabs/PrcsTab.svelte';
  import AdvancedTab from './components/tabs/AdvancedTab.svelte';
  import KeyMapTab from './components/tabs/KeyMapTab.svelte';
  import LightingTab from './components/tabs/LightingTab.svelte';
  import WinLockTab from './components/tabs/WinLockTab.svelte';
  import AppSettingsTab from './components/tabs/AppSettingsTab.svelte';
  import MiscTab from './components/tabs/MiscTab.svelte';

  onMount(() => {
    driver.init(); 
    
    if (driver.isTauri) {
      window.addEventListener('contextmenu', (e) => {
        e.preventDefault();
      });

      window.addEventListener('keydown', (e) => {
        if (
          e.key === 'F12' || 
          (e.ctrlKey && e.shiftKey && (e.key === 'I' || e.key === 'J' || e.key === 'C')) ||
          (e.ctrlKey && e.key === 'U')
        ) {
          e.preventDefault();
          e.stopPropagation();
        }
      });
    }
  });
</script>

{#if driver.gateVisible}
  <ConnectGate />
{/if}

<div
  class="grid grid-cols-[236px_1fr] min-h-screen w-full transition-opacity duration-[240ms] max-[1060px]:grid-cols-[204px_1fr] max-[760px]:grid-cols-1"
  class:hidden={driver.gateVisible}
>
  <Sidebar />

  <main class="flex flex-col min-w-0 min-h-screen">
    <header class="h-[48px] px-7 border-b border-[var(--border-subtle)] bg-[#09090b]/84 backdrop-blur-[8px] sticky top-0 z-20 flex items-center justify-between gap-4">
      <h2 class="text-[15px] font-bold tracking-[-0.01em]">{TAB_TITLES[driver.activeTab] || 'KB916L Pro'}</h2>
      <div class="flex items-center gap-2">
        <span class="chip font-mono">{driver.stageBadges[0]}</span>
        <span class="chip chip-accent font-mono">{driver.stageBadges[1]}</span>
      </div>
    </header>

    <div class="flex-1 w-full max-w-[1180px] mx-auto pt-[14px] px-6 pb-5 flex flex-col gap-[14px] max-[760px]:p-4">
      {#if driver.activeTab !== 'settings'}
        <KeyboardStage />
      {/if}

      {#if driver.activeTab === 'performance'}
        <PerformanceTab />
      {:else if driver.activeTab === 'prcs'}
        <PrcsTab />
      {:else if driver.activeTab === 'advanced'}
        <AdvancedTab />
      {:else if driver.activeTab === 'keymap'}
        <KeyMapTab />
      {:else if driver.activeTab === 'lighting'}
        <LightingTab />
      {:else if driver.activeTab === 'winlock'}
        <WinLockTab />
      {:else if driver.activeTab === 'misc'}
        <MiscTab />
      {:else if driver.isTauri && driver.activeTab === 'settings'}
        <AppSettingsTab />
      {/if}
    </div>
  </main>
</div>

<Overlays />
