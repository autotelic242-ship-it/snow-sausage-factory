(() => {
'use strict';

const Viewport = {
  app: null,
  game: null,
  overlay: null,
  observer: null,
  last: { width: 0, height: 0, left: 0, top: 0 },

  init() {
    this.app = document.getElementById('app');
    this.game = document.getElementById('game');
    if (!this.app || !this.game) return;

    this.applyBaseStyle(this.game);
    this.fit();

    window.addEventListener('resize', () => this.fit(), { passive: true });
    window.addEventListener('orientationchange', () => {
      setTimeout(() => this.fit(), 80);
      setTimeout(() => this.fit(), 350);
    }, { passive: true });

    if (window.visualViewport) {
      visualViewport.addEventListener('resize', () => this.fit(), { passive: true });
      visualViewport.addEventListener('scroll', () => this.fit(), { passive: true });
    }

    if ('ResizeObserver' in window) {
      this.observer = new ResizeObserver(() => this.fit());
      this.observer.observe(this.app);
    }
  },

  applyBaseStyle(canvas) {
    Object.assign(canvas.style, {
      position: 'absolute',
      margin: '0',
      transform: 'none',
      transformOrigin: 'center center',
      display: 'block'
    });
  },

  calculate(availableWidth, availableHeight) {
    const safeWidth = Math.max(1, Number(availableWidth) || 1);
    const safeHeight = Math.max(1, Number(availableHeight) || 1);
    const aspect = 720 / 1280;

    let width;
    let height;
    if (safeWidth / safeHeight > aspect) {
      height = safeHeight;
      width = height * aspect;
    } else {
      width = safeWidth;
      height = width / aspect;
    }

    width = Math.max(1, Math.round(width));
    height = Math.max(1, Math.round(height));
    return {
      width,
      height,
      left: Math.round((safeWidth - width) / 2),
      top: Math.round((safeHeight - height) / 2)
    };
  },

  registerOverlay(canvas) {
    this.overlay = canvas;
    this.applyBaseStyle(canvas);
    canvas.style.pointerEvents = 'none';
    canvas.style.zIndex = '2';
    this.game.style.zIndex = '1';
    this.fit(true);
  },

  fit(force = false) {
    if (!this.app || !this.game) return;

    const availableWidth = Math.max(1, this.app.clientWidth);
    const availableHeight = Math.max(1, this.app.clientHeight);
    const fitted = this.calculate(availableWidth, availableHeight);
    const { width, height, left, top } = fitted;

    if (!force &&
        width === this.last.width &&
        height === this.last.height &&
        left === this.last.left &&
        top === this.last.top) return;

    this.last = { width, height, left, top };

    for (const canvas of [this.game, this.overlay]) {
      if (!canvas) continue;
      canvas.style.left = `${left}px`;
      canvas.style.top = `${top}px`;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    }

    document.documentElement.style.setProperty('--game-width', `${width}px`);
    document.documentElement.style.setProperty('--game-height', `${height}px`);
  }
};

window.V261Viewport = Viewport;

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => Viewport.init(), { once: true });
} else {
  Viewport.init();
}
})();