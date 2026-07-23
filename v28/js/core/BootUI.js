window.V8 = window.V8 || {};

V8.BootUI = {
  progress(value, assetName = '', detail = {}) {
    window.__BOOT_PROGRESS__ = Math.max(0, Math.min(1, Number(value) || 0));
    const coverBar = document.querySelector('#apk-cover .apk-cover-progress > span');
    const coverStatus = document.querySelector('#apk-cover .apk-status');
    if (coverBar) { coverBar.style.animation = 'none'; coverBar.style.width = `${Math.round(window.__BOOT_PROGRESS__ * 100)}%`; coverBar.style.transform = 'none'; }
    if (coverStatus) coverStatus.textContent = `载入本地资源 ${Math.round(window.__BOOT_PROGRESS__ * 100)}%`;
    const bar = document.querySelector('#loading-bar > span');
    const label = document.querySelector('#loading-label');
    const percent = Math.round(value * 100);
    if (bar) bar.style.width = `${percent}%`;
    if (label) {
      const fallbackCount = detail?.fallbacks?.length || 0;
      label.textContent = `加载资源 ${percent}%${assetName ? ` · ${assetName}` : ''}${fallbackCount ? ` · ${fallbackCount}项降级` : ''}`;
    }
  },
  hide() {
    const loading = document.getElementById('loading');
    if (loading) {
      loading.classList.add('hidden');
      loading.hidden = true;
      loading.style.display = 'none';
    }
    window.__GAME_READY__ = true;
    window.dispatchEvent(new CustomEvent('v8-game-ready'));
  },
  error(error) {
    window.__BOOT_FAILED__ = String(error?.message || error || '资源加载失败');
    window.dispatchEvent(new CustomEvent('v8-game-error', { detail: window.__BOOT_FAILED__ }));
    const label = document.querySelector('#loading-label');
    if (label) label.textContent = error?.message || '资源加载失败';
  }
};
