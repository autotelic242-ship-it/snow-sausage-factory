window.V8 = window.V8 || {};

V8.BootUI = {
  progress(value, assetName = '', detail = {}) {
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
    document.getElementById('loading')?.classList.add('hidden');
  },
  error(error) {
    const label = document.querySelector('#loading-label');
    if (label) label.textContent = error?.message || '资源加载失败';
  }
};
