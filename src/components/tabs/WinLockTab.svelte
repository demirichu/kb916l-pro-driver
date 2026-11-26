<script>
  import { driver } from '../../stores/driver.svelte.js';
  import Icon from '../Icon.svelte';

  const LOCKS = [
    { key: 'win', title: 'Windows Key', sub: 'Başlat menüsü tuşunu devre dışı bırakır' },
    { key: 'shiftTab', title: 'SHIFT + TAB', sub: 'Steam arayüz kısayolunu engeller' },
    { key: 'altTab', title: 'ALT + TAB', sub: 'Pencere değiştiriciyi engeller' },
    { key: 'altF4', title: 'ALT + F4', sub: 'Yanlışlıkla pencere kapatmayı engeller' }
  ];
</script>

<section class="tab-fade">
  <div class="card">
    <div class="mb-3">
      <div class="text-[15px] font-bold text-[var(--text-primary)] flex items-center gap-2">
        <Icon name="lock" size={16} class="text-[var(--accent)]" />
        <span>WinLock Ayarları</span>
        <span class="chip font-mono">FN + Win</span>
      </div>
      <p class="text-[12px] text-[var(--text-secondary)] leading-[1.5] mt-[3px]">
        Klavyede FN + Win kilidi aktifken engellenecek sistem kısayollarını seçin.
      </p>
    </div>

    <div class="grid grid-cols-2 gap-3 mb-[18px] max-[820px]:grid-cols-1">
      {#each LOCKS as item}
        {@const checked = driver.winLock[item.key]}
        <label class="lock-tile" class:is-checked={checked}>
          <div>
            <div class="text-[13px] font-semibold text-[var(--text-primary)] font-mono">{item.title}</div>
            <div class="text-[12px] text-[var(--text-muted)] mt-[2px]">{item.sub}</div>
          </div>
          <span class="switch">
            <input type="checkbox" {checked} onchange={(e) => driver.updateWinLock({ [item.key]: e.currentTarget.checked })} />
            <span class="switch-track"></span>
          </span>
        </label>
      {/each}
    </div>

    <button type="button" class="btn btn-primary" onclick={() => driver.saveWinLock()}>
      <Icon name="save" size={15} />
      <span>WinLock Ayarlarını Kaydet</span>
    </button>
  </div>
</section>
