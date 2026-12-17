/* =========================================================
   storage.js - pembungkus LocalStorage (namespace "sfd.").
   Jika LocalStorage tidak tersedia (mode privat), data
   disimpan di memori selama sesi.
   ========================================================= */
(function () {
  'use strict';
  const SFD = window.SFD;
  const NS = 'sfd.';
  const mem = {};

  function read(key) {
    try {
      const v = localStorage.getItem(NS + key);
      return v == null ? undefined : JSON.parse(v);
    } catch (e) { return mem[key]; }
  }
  function write(key, value) {
    try { localStorage.setItem(NS + key, JSON.stringify(value)); delete mem[key]; return true; }
    catch (e) { mem[key] = value; return false; }
  }
  function remove(key) {
    try { localStorage.removeItem(NS + key); } catch (e) { /* abaikan */ }
    delete mem[key];
  }

  const DEFAULT_CONFIG = { connection: 'direct', token: '', server: 'blynk.cloud', interval: 2, proxyUrl: '' };
  const DEFAULT_PREFS = { theme: null, sound: true, notify: false, mode: 'real' };

  SFD.storage = {
    get(key, fallback) { const v = read(key); return v === undefined ? fallback : v; },
    set: write,
    remove: remove,

    getConfig() {
      const c = Object.assign({}, DEFAULT_CONFIG, read('config') || {});
      c.interval = SFD.clamp(parseInt(c.interval, 10) || DEFAULT_CONFIG.interval, 1, 60);
      if (SFD.CONFIG.SERVERS.indexOf(c.server) < 0) c.server = DEFAULT_CONFIG.server;
      return c;
    },
    saveConfig(cfg) { return write('config', Object.assign({}, DEFAULT_CONFIG, cfg)); },
    clearConfig() { remove('config'); remove('lastReading'); },

    getPrefs() { return Object.assign({}, DEFAULT_PREFS, read('prefs') || {}); },
    setPref(key, value) { const p = this.getPrefs(); p[key] = value; write('prefs', p); return p; }
  };
})();
