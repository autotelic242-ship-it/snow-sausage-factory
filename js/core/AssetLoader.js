window.V8 = window.V8 || {};

V8.AssetLoader = class AssetLoader {
  static urlCache = new Map();
  static placeholder(name = 'asset') {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const context = canvas.getContext('2d');
    context.fillStyle = '#d7edf4';
    context.fillRect(0, 0, 64, 64);
    context.strokeStyle = '#52758a';
    context.lineWidth = 4;
    context.strokeRect(3, 3, 58, 58);
    context.fillStyle = '#315064';
    context.font = '700 9px Arial';
    context.textAlign = 'center';
    context.fillText(String(name).slice(0, 9), 32, 35);
    return canvas;
  }

  static loadImage(name, src, timeoutMs = 15000, retries = 2) {
    const version = encodeURIComponent(window.GAME_CONFIG?.game?.contentVersion || '');
    const apkMode=document.documentElement.classList.contains('apk-mode');
    const url = apkMode ? src : `${src}${src.includes('?') ? '&' : '?'}v=${version}`;

    if (!this.urlCache.has(url)) {
      this.urlCache.set(url, new Promise((resolve) => {
        let attempt = 0;
        const run = () => {
          const image = new Image();
          image.decoding = 'async';
          let settled = false;
          const finish = async (success) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (success) {
              // image.onload already guarantees the bitmap is usable. Some Android
              // WebView builds can leave image.decode() pending forever for local
              // WebP files, which previously froze the whole boot sequence.
              if (!apkMode && typeof image.decode === 'function') {
                Promise.race([
                  image.decode().catch(() => undefined),
                  new Promise(done => setTimeout(done, 1200))
                ]).finally(() => resolve({ asset: image, fallback: false }));
              } else {
                resolve({ asset: image, fallback: false });
              }
              return;
            }
            attempt += 1;
            if (attempt <= retries) setTimeout(run, 160 * attempt);
            else resolve({ asset: V8.AssetLoader.placeholder('asset'), fallback: true });
          };
          const timer = setTimeout(() => finish(false), timeoutMs);
          image.onload = () => {
            const sourceScale = Number(window.ASSET_SOURCE_SCALE?.[src] || 1);
            try {
              Object.defineProperty(image, '__sourceScale', { value: sourceScale, configurable: true });
              Object.defineProperty(image, '__logicalWidth', { value: (image.naturalWidth || image.width) / sourceScale, configurable: true });
              Object.defineProperty(image, '__logicalHeight', { value: (image.naturalHeight || image.height) / sourceScale, configurable: true });
            } catch {}
            finish(true);
          };
          image.onerror = () => finish(false);
          image.src = url;
        };
        run();
      }));
    }

    return this.urlCache.get(url).then(result => ({
      name,
      asset: result.asset,
      fallback: result.fallback
    }));
  }

  static async load(manifest, onProgress = () => {}, options = {}) {
    const entries = Object.entries(manifest);
    const apkMode = document.documentElement.classList.contains('apk-mode');
    const assets = {};
    const fallbacks = [];
    const concurrency = apkMode ? 2 : Math.max(2, Math.min(8, options.concurrency || 4));
    let cursor = 0;
    let completed = 0;

    const worker = async () => {
      while (cursor < entries.length) {
        const index = cursor++;
        const [name, src] = entries[index];
        const result = await V8.AssetLoader.loadImage(
          name,
          src,
          options.timeoutMs || (apkMode ? 8000 : 15000),
          options.retries ?? (apkMode ? 1 : 2)
        );
        assets[name] = result.asset;
        if (result.fallback) fallbacks.push(name);
        completed += 1;
        onProgress(completed / entries.length, name, { fallbacks: [...fallbacks] });
        await new Promise(done => apkMode ? setTimeout(done, 0) : requestAnimationFrame(done));
      }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, entries.length) }, worker));
    Object.defineProperty(assets, '__fallbacks', { value: fallbacks, enumerable: false });
    return assets;
  }
};
