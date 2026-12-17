/* =========================================================
   blynk-api.js - komunikasi dengan Blynk HTTP API.

   - Polling berantai (setTimeout), tidak pernah menumpuk request.
   - Timeout via AbortController, retry dengan exponential backoff.
   - Token tidak pernah ditulis ke log, console, atau pesan error.
   - Mode "proxy": browser memanggil proxy serverless Anda, token
     disimpan di server (lihat serverless/api.js).
   ========================================================= */
(function () {
  'use strict';
  const SFD = window.SFD, C = SFD.CONFIG, bus = SFD.bus;
  const PINS = ['v0', 'v1', 'v2', 'v3', 'v4', 'v5'];

  let running = false, timer = null, inflight = null, ctl = null;
  let fails = 0, gen = 0;
  let skipV5 = false;   // datastream V5 belum dibuat di template -> baca V0-V4 saja

  /* ---------- Error ---------- */
  const MSG = {
    config: 'Token Blynk belum diisi. Buka Pengaturan, atau coba Mode Demo.',
    auth: 'Token Blynk ditolak. Periksa token di Pengaturan.',
    'auth-proxy': 'Proxy menolak permintaan (origin belum diizinkan atau token di server salah).',
    network: 'Tidak dapat menghubungi server. Periksa internet. Jika internet normal, kemungkinan browser memblokir CORS (lihat README bagian proxy).',
    'offline-browser': 'Tidak ada koneksi internet.',
    timeout: 'Server tidak merespons (timeout).',
    server: 'Server bermasalah (HTTP {status}).',
    http: 'Permintaan ditolak server (HTTP {status}).',
    pin: 'Datastream tidak dikenali Blynk. Pastikan V0 sampai V5 sudah dibuat di template (V5 untuk buzzer).',
    'bad-response': 'Respons dari server tidak valid.',
    invalid: 'Perintah tidak valid.'
  };
  class ApiError extends Error {
    constructor(code, status) {
      const key = code === 'auth' && cfg().connection === 'proxy' ? 'auth-proxy' : code;
      super((MSG[key] || 'Terjadi kesalahan.').replace('{status}', status || ''));
      this.code = code;
      this.status = status;
    }
  }

  function cfg() { return SFD.storage.getConfig(); }
  function isConfigured(c) {
    c = c || cfg();
    return c.connection === 'proxy' ? !!c.proxyUrl : !!c.token;
  }

  /* ---------- URL (jangan pernah di-log) ---------- */
  function directUrl(c, endpoint) {
    return 'https://' + c.server + '/external/api/' + endpoint + '?token=' + encodeURIComponent(c.token);
  }
  function proxyUrl(c, action, extra) {
    let u;
    try { u = new URL(c.proxyUrl); } catch (e) { throw new ApiError('config'); }
    u.searchParams.set('action', action);
    if (extra) Object.keys(extra).forEach(function (k) { u.searchParams.set(k, extra[k]); });
    return u.toString();
  }
  function pinList() { return skipV5 ? PINS.slice(0, 5) : PINS; }
  function getUrl(c) {
    return c.connection === 'proxy'
      ? proxyUrl(c, 'get', { pins: pinList().join(',') })
      : directUrl(c, 'get') + '&' + pinList().join('&');
  }
  function hwUrl(c) {
    return c.connection === 'proxy' ? proxyUrl(c, 'hw') : directUrl(c, 'isHardwareConnected');
  }

  /* ---------- Request ---------- */
  async function request(url, opts, signal) {
    let res;
    try {
      res = await fetch(url, Object.assign({ cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: signal }, opts));
    } catch (e) {
      if (e && e.name === 'AbortError') throw new ApiError('timeout');
      throw new ApiError('network');
    }
    if (!res.ok) {
      let body = '';
      try { body = await res.text(); } catch (e) { /* abaikan */ }
      if (res.status === 401 || res.status === 403) throw new ApiError('auth', res.status);
      if (res.status === 400) throw new ApiError(/token/i.test(body) ? 'auth' : 'pin', 400);
      throw new ApiError(res.status >= 500 ? 'server' : 'http', res.status);
    }
    return res.text();
  }

  function num(v) {
    if (v == null || v === '') return null;
    const n = Number(v);
    return isFinite(n) ? n : null;
  }
  function bin(v) { const n = num(v); return n === null ? null : (n >= 1 ? 1 : 0); }

  async function fetchState(c, signal) {
    const hwP = request(hwUrl(c), {}, signal);
    const t0 = performance.now();
    const getP = (async function () {
      let txt;
      try { txt = await request(getUrl(c), {}, signal); }
      catch (e) {
        if (e.code === 'pin' && !skipV5) { skipV5 = true; txt = await request(getUrl(c), {}, signal); }
        else throw e;
      }
      return { txt: txt, ms: Math.round(performance.now() - t0) };
    })();
    const res = await Promise.all([hwP, getP]);
    let obj;
    try { obj = JSON.parse(res[1].txt); } catch (e) { throw new ApiError('bad-response'); }
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new ApiError('bad-response');
    const values = { pumpCmd: bin(obj.v0), gas: num(obj.v1), flame: bin(obj.v2), pump: bin(obj.v3), gasAlarm: bin(obj.v4) };
    if (!skipV5) values.buzzerCmd = bin(obj.v5);
    return { online: String(res[0]).trim().toLowerCase() === 'true', latency: res[1].ms, values: values };
  }

  /* ---------- Polling ---------- */
  function emitFail(e) {
    bus.emit('poll', { source: 'real', ok: false, error: { code: e.code || 'unknown', message: e.message || 'Kesalahan tidak diketahui.' } });
  }
  function schedule() {
    clearTimeout(timer);
    if (!running) return;
    const base = cfg().interval * 1000;
    const delay = fails ? Math.min(base * Math.pow(2, fails), C.BACKOFF_MAX_MS) : base;
    timer = setTimeout(tick, delay);
  }

  function tick() {
    if (!running) return Promise.resolve();
    if (inflight) return inflight;
    const c = cfg();
    const myGen = gen;
    if (!isConfigured(c)) { emitFail(new ApiError('config')); return Promise.resolve(); }
    if (navigator.onLine === false) { fails++; emitFail(new ApiError('offline-browser')); schedule(); return Promise.resolve(); }

    let me;
    me = inflight = (async function () {
      bus.emit('loading', { source: 'real', value: true });
      const myCtl = (ctl = new AbortController());
      const to = setTimeout(function () { myCtl.abort(); }, C.REQUEST_TIMEOUT_MS);
      try {
        const r = await fetchState(c, myCtl.signal);
        if (myGen !== gen) return;
        fails = 0;
        bus.emit('poll', { source: 'real', ok: true, at: Date.now(), online: r.online, latency: r.latency, values: r.values });
      } catch (e) {
        if (myGen !== gen) return;
        fails++;
        emitFail(e instanceof ApiError ? e : new ApiError('network'));
      } finally {
        clearTimeout(to);
        if (inflight === me) inflight = null;
        if (myGen === gen) { bus.emit('loading', { source: 'real', value: false }); schedule(); }
      }
    })();
    return inflight;
  }

  function start() { if (running) return; running = true; fails = 0; gen++; tick(); }
  function stop() {
    running = false; gen++;
    clearTimeout(timer); timer = null;
    if (ctl) { try { ctl.abort(); } catch (e) { /* abaikan */ } }
    inflight = null;
  }
  function restart() { stop(); start(); }
  function pollNow() {
    if (!running) return Promise.resolve();
    if (inflight) return inflight;
    clearTimeout(timer);
    return tick();
  }

  /* ---------- Uji koneksi (tanpa menyimpan) ---------- */
  async function test(c) {
    if (!isConfigured(c)) return { ok: false, error: { code: 'config', message: MSG.config } };
    const t = new AbortController();
    const to = setTimeout(function () { t.abort(); }, C.REQUEST_TIMEOUT_MS);
    try {
      const r = await fetchState(c, t.signal);
      return { ok: true, hardware: r.online, latency: r.latency, values: r.values };
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError('network');
      return { ok: false, error: { code: err.code, message: err.message } };
    } finally { clearTimeout(to); }
  }

  /* ---------- Kirim perintah (hanya V0 dan V5, nilai 0/1) ---------- */
  async function write(pin, value) {
    const c = cfg();
    if (!isConfigured(c)) throw new ApiError('config');
    if ((pin !== 'v0' && pin !== 'v5') || (value !== 0 && value !== 1)) throw new ApiError('invalid');
    const t = new AbortController();
    const to = setTimeout(function () { t.abort(); }, C.REQUEST_TIMEOUT_MS);
    try {
      if (c.connection === 'proxy') {
        await request(proxyUrl(c, 'set'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin: pin, value: value }) }, t.signal);
      } else {
        await request(directUrl(c, 'update') + '&' + pin + '=' + value, {}, t.signal);
      }
    } finally { clearTimeout(to); }
  }

  window.addEventListener('online', function () { fails = 0; pollNow(); });

  SFD.blynk = {
    start: start, stop: stop, restart: restart, pollNow: pollNow, test: test, write: write,
    isConfigured: isConfigured,
    supportsBuzzer: function () { return !skipV5; },
    resetCapabilities: function () { skipV5 = false; }
  };
})();
