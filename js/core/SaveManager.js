window.V8 = window.V8 || {};

V8.SaveManager = class SaveManager {
  constructor(key, version, options = {}) {
    this.key = key;
    this.version = version;
    this.backupKey = `${key}${options.backupSuffix || '.backup'}`;
    this.emergencyKey = `${key}${options.emergencySuffix || '.emergency'}`;
    this.lastStatus = { source: 'none', recovered: false, reason: '' };
  }

  static checksum(text) {
    let hash = 0x811c9dc5;
    for (let index = 0; index < text.length; index += 1) {
      hash ^= text.charCodeAt(index);
      hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(16).padStart(8, '0');
  }

  _encode(payload) {
    const payloadText = JSON.stringify(payload);
    return JSON.stringify({
      version: this.version,
      savedAt: Date.now(),
      checksum: V8.SaveManager.checksum(payloadText),
      payload
    });
  }

  _decode(raw, source) {
    if (!raw) return null;
    const record = JSON.parse(raw);
    if (!record || record.version !== this.version || !record.payload) return null;
    const payloadText = JSON.stringify(record.payload);
    if (record.checksum && record.checksum !== V8.SaveManager.checksum(payloadText)) {
      throw new Error(`checksum mismatch: ${source}`);
    }
    return record.payload;
  }

  load() {
    this.lastStatus = { source: 'none', recovered: false, reason: '' };
    try {
      const primary = this._decode(localStorage.getItem(this.key), 'primary');
      if (primary) {
        this.lastStatus = { source: 'primary', recovered: false, reason: '' };
        return primary;
      }
    } catch (error) {
      this.lastStatus.reason = error?.message || 'primary invalid';
    }

    for (const [key, source] of [[this.backupKey, 'backup'], [this.emergencyKey, 'emergency']]) {
      try {
        const recovered = this._decode(localStorage.getItem(key), source);
        if (recovered) {
          this.lastStatus = { source, recovered: true, reason: this.lastStatus.reason };
          return recovered;
        }
      } catch (error) {
        this.lastStatus.reason += `; ${error?.message || source + ' invalid'}`;
      }
    }
    return null;
  }

  save(payload) {
    try {
      const current = localStorage.getItem(this.key);
      if (current) localStorage.setItem(this.backupKey, current);
      const encoded = this._encode(payload);
      localStorage.setItem(this.key, encoded);
      const verified = this._decode(localStorage.getItem(this.key), 'verify');
      if (!verified) throw new Error('save verification failed');
      this.lastStatus = { source: 'primary', recovered: false, reason: '' };
      return true;
    } catch (error) {
      try {
        localStorage.setItem(this.emergencyKey, this._encode(payload));
        this.lastStatus = { source: 'emergency', recovered: true, reason: error?.message || 'primary save failed' };
        return true;
      } catch {
        this.lastStatus = { source: 'none', recovered: false, reason: error?.message || 'save failed' };
        return false;
      }
    }
  }

  clear() {
    for (const key of [this.key, this.backupKey, this.emergencyKey]) {
      try { localStorage.removeItem(key); } catch {}
    }
  }

  export() {
    try { return localStorage.getItem(this.key) || localStorage.getItem(this.backupKey) || ''; } catch { return ''; }
  }

  status() {
    return { ...this.lastStatus };
  }
};
