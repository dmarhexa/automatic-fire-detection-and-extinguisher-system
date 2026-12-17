/* =========================================================
   utils.js - konfigurasi global, event bus, helper DOM,
   format waktu Indonesia, toast, modal konfirmasi.
   ========================================================= */
(function () {
  'use strict';
  const SFD = (window.SFD = window.SFD || {});

  SFD.CONFIG = {
    VERSION: '1.4.0',
    GAS_MAX: 4095,
    // Ambang sesuai spesifikasi proyek. Sesuaikan dengan firmware ESP32 Anda
    // (kode ESP32 bisa memakai angka lain, mis. 2000 / 1700). Status alarm
    // aktual tetap dibaca dari V4, nilai ini hanya untuk gauge dan grafik.
    GAS_WASPADA: 280,
    GAS_ALARM: 350,
    CHART_WINDOW_MS: 5 * 60 * 1000,
    LOG_MAX: 500,
    REQUEST_TIMEOUT_MS: 8000,
    BACKOFF_MAX_MS: 30000,
    NOTIFY_COOLDOWN_MS: 30000,
    PUMP_MAX_MS: 30000,
    BUZZER_MAX_MS: 60000,
    SERVERS: ['blynk.cloud', 'sgp1.blynk.cloud'],
    PIN: { PUMP_CMD: 'v0', GAS: 'v1', FLAME: 'v2', PUMP: 'v3', GAS_ALARM: 'v4', BUZZER_CMD: 'v5' },
    PIN_INFO: [
      { pin: 'V0', key: 'pumpCmd', fn: 'Switch pompa manual', op: 'Read/Write' },
      { pin: 'V1', key: 'gas', fn: 'Nilai gas MQ-2', op: 'Read' },
      { pin: 'V2', key: 'flame', fn: 'Status flame sensor', op: 'Read' },
      { pin: 'V3', key: 'pump', fn: 'Status pompa', op: 'Read' },
      { pin: 'V4', key: 'gasAlarm', fn: 'Status alarm gas', op: 'Read' },
      { pin: 'V5', key: 'buzzerCmd', fn: 'Switch buzzer manual', op: 'Read/Write' }
    ]
  };

  /* ---------- Event bus ---------- */
  const handlers = {};
  SFD.bus = {
    on(evt, fn) { (handlers[evt] = handlers[evt] || []).push(fn); },
    emit(evt, payload) {
      (handlers[evt] || []).slice().forEach(function (fn) {
        try { fn(payload); } catch (e) { console.error('[SFD] handler "' + evt + '" gagal:', e && e.message); }
      });
    }
  };

  /* ---------- DOM ---------- */
  SFD.$ = function (sel, root) { return (root || document).querySelector(sel); };
  SFD.$$ = function (sel, root) { return Array.from((root || document).querySelectorAll(sel)); };
  SFD.el = function (tag, props) {
    const n = document.createElement(tag);
    if (props) {
      Object.keys(props).forEach(function (k) {
        const v = props[k];
        if (v == null || v === false) return;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k.indexOf('on') === 0 && typeof v === 'function') n.addEventListener(k.slice(2), v);
        else n.setAttribute(k, v === true ? '' : v);
      });
    }
    for (let i = 2; i < arguments.length; i++) {
      [].concat(arguments[i]).forEach(function (c) {
        if (c == null || c === false) return;
        n.append(c.nodeType ? c : document.createTextNode(String(c)));
      });
    }
    return n;
  };
  SFD.icons = function () {
    if (window.lucide && typeof window.lucide.createIcons === 'function') window.lucide.createIcons();
  };
  // Ganti ikon Lucide di dalam container (tombol) dengan ikon lain.
  SFD.setIcon = function (container, name) {
    const old = container.querySelector('svg, i');
    const n = SFD.el('i', { 'data-lucide': name });
    if (old) old.replaceWith(n); else container.prepend(n);
    SFD.icons();
  };
  SFD.reducedMotion = function () {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  };
  SFD.setText = function (el, text) { if (el && el.textContent !== text) el.textContent = text; };
  SFD.clamp = function (n, a, b) { return Math.min(b, Math.max(a, n)); };
  SFD.sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  /* ---------- Format Indonesia ---------- */
  SFD.fmt = {
    time(ts) {
      return ts ? new Date(ts).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '--';
    },
    date(ts) {
      return ts ? new Date(ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '--';
    },
    dateLong(ts) {
      return new Date(ts).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    },
    num(n) { return n == null ? '--' : Math.round(n).toLocaleString('id-ID'); },
    ago(ms) {
      const s = Math.max(0, Math.round(ms / 1000));
      if (s < 2) return 'baru saja';
      if (s < 60) return s + ' detik lalu';
      if (s < 3600) return Math.floor(s / 60) + ' menit lalu';
      return Math.floor(s / 3600) + ' jam lalu';
    }
  };

  /* ---------- Animasi angka ---------- */
  SFD.animateNumber = function (el, to, opts) {
    if (!el) return;
    if (to == null || !isFinite(to)) { el.textContent = '--'; delete el.dataset.v; return; }
    const from = el.dataset.v != null ? Number(el.dataset.v) : to;
    el.dataset.v = String(to);
    if (from === to || SFD.reducedMotion()) { el.textContent = SFD.fmt.num(to); return; }
    const dur = (opts && opts.duration) || 400;
    const t0 = performance.now();
    cancelAnimationFrame(el._raf);
    (function step(t) {
      const p = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      el.textContent = SFD.fmt.num(from + (to - from) * e);
      if (p < 1) el._raf = requestAnimationFrame(step);
    })(t0);
  };

  /* ---------- Toast ---------- */
  SFD.toast = function (message, type, ms) {
    const box = SFD.$('#toasts');
    if (!box) return;
    const t = SFD.el('div', { class: 'toast toast--' + (type || 'info'), role: type === 'danger' ? 'alert' : 'status' }, message);
    box.append(t);
    requestAnimationFrame(function () { t.classList.add('show'); });
    setTimeout(function () {
      t.classList.remove('show');
      setTimeout(function () { t.remove(); }, 300);
    }, ms || 4200);
    while (box.children.length > 4) box.firstElementChild.remove();
  };

  /* ---------- Modal konfirmasi ---------- */
  SFD.confirm = function (opts) {
    return new Promise(function (resolve) {
      const root = SFD.$('#modal-root');
      const prevFocus = document.activeElement;
      const done = function (val) {
        backdrop.classList.remove('show');
        document.removeEventListener('keydown', onKey);
        setTimeout(function () { backdrop.remove(); if (prevFocus && prevFocus.focus) prevFocus.focus(); }, 230);
        resolve(val);
      };
      const onKey = function (e) {
        if (e.key === 'Escape') done(false);
        if (e.key === 'Tab') {
          const f = SFD.$$('button', modal);
          const first = f[0], last = f[f.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      };
      const okBtn = SFD.el('button', { class: 'btn' + (opts.danger ? ' btn--danger' : ''), type: 'button', onclick: function () { done(true); } }, opts.confirmText || 'Ya');
      const cancelBtn = SFD.el('button', { class: 'btn btn--ghost', type: 'button', onclick: function () { done(false); } }, opts.cancelText || 'Batal');
      const modal = SFD.el('div', { class: 'modal', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': 'modal-title', 'aria-describedby': 'modal-msg' },
        SFD.el('h2', { id: 'modal-title' }, opts.title || 'Konfirmasi'),
        SFD.el('p', { id: 'modal-msg', class: 'muted' }, opts.message || ''),
        SFD.el('div', { class: 'modal__actions' }, cancelBtn, okBtn));
      const backdrop = SFD.el('div', { class: 'modal-backdrop', onclick: function (e) { if (e.target === backdrop) done(false); } }, modal);
      root.append(backdrop);
      document.addEventListener('keydown', onKey);
      requestAnimationFrame(function () { backdrop.classList.add('show'); (opts.danger ? cancelBtn : okBtn).focus(); });
    });
  };
})();
