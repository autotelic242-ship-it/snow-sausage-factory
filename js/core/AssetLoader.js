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
    const url = `${src}${src.includes('?') ? '&' : '?'}v=${version}`;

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
              try { await image.decode?.(); } catch {}
              resolve({ asset: image, fallback: false });
              return;
            }
            attempt += 1;
            if (attempt <= retries) setTimeout(run, 160 * attempt);
            else resolve({ asset: V8.AssetLoader.placeholder('asset'), fallback: true });
          };
          const timer = setTimeout(() => finish(false), timeoutMs);
          image.onload = () => finish(true);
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
    const assets = {};
    const fallbacks = [];
    const concurrency = Math.max(2, Math.min(8, options.concurrency || 4));
    let cursor = 0;
    let completed = 0;

    const worker = async () => {
      while (cursor < entries.length) {
        const index = cursor++;
        const [name, src] = entries[index];
        const result = await V8.AssetLoader.loadImage(
          name,
          src,
          options.timeoutMs || 15000,
          options.retries ?? 2
        );
        assets[name] = result.asset;
        if (result.fallback) fallbacks.push(name);
        completed += 1;
        onProgress(completed / entries.length, name, { fallbacks: [...fallbacks] });
        await new Promise(requestAnimationFrame);
      }
    };

    await Promise.all(Array.from({ length: Math.min(concurrency, entries.length) }, worker));
    Object.defineProperty(assets, '__fallbacks', { value: fallbacks, enumerable: false });
    return assets;
  }
};
