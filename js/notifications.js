/* =========================================================
   notifications.js - suara alarm (Web Audio), notifikasi browser
   (Notification API) dan panel kejadian terbaru di header.

   Batasan yang disengaja:
   - Hanya bekerja saat halaman terbuka. Tidak ada push server.
   - Suara baru bisa berbunyi setelah pengguna berinteraksi dengan
     halaman (aturan autoplay browser).
   - Notifikasi memakai deteksi perubahan status + cooldown agar
     tidak berulang setiap polling.
   ========================================================= */
(function () {
  'use strict';
  const SFD = window.SFD, C = SFD.CONFIG, bus = SFD.bus;

  let ctx = null, level = 'none', loop = null, muted = false, beat = 0, hinted = false;
  const lastNotif = {};
  const prefs = function () { return SFD.storage.getPrefs(); };

  /* ---------- Audio ---------- */
  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      try { ctx = new AC(); } catch (e) { return null; }
    }
    if (ctx.state === 'suspended') ctx.resume().catch(function () { /* menunggu interaksi */ });
    return ctx;
  }
  function tone(freq, dur, vol) {
    if (!ctx || ctx.state !== 'running') return false;
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.value = freq;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(ctx.destination);
    o.start(t); o.stop(t + dur + 0.02);
    return true;
  }
  function playBeat() {
    if (level === 'none' || muted || !prefs().sound) return;
    if (!ctx || ctx.state !== 'running') {
      if (!hinted) { hinted = true; SFD.toast('Ketuk halaman sekali untuk mengaktifkan suara alarm.', 'warning', 6000); }
      return;
    }
    if (level === 'fire') tone(beat % 2 ? 660 : 880, 0.32, 0.2);
    else if (level === 'gas' && beat % 3 === 0) tone(700, 0.25, 0.14);
    beat++;
  }
  function stopLoop() { if (loop) clearInterval(loop); loop = null; }
  function startLoop() { stopLoop(); beat = 0; playBeat(); loop = setInterval(playBeat, 400); }

  function emitAlarm() {
    bus.emit('alarm', { level: level, muted: muted, soundOn: prefs().sound, playing: level !== 'none' && !muted && prefs().sound });
  }
  function setAlarm(next) {
    if (next === level) return;
    level = next; muted = false; hinted = false;
    stopLoop();
    if (level !== 'none') startLoop();
    emitAlarm();
  }
  function mute() { muted = true; emitAlarm(); }

  /* ---------- Notifikasi browser ---------- */
  function permission() { return 'Notification' in window ? Notification.permission : 'unsupported'; }

  function show(title, body, tag) {
    const opts = { body: body, tag: tag, icon: 'assets/icons/icon-192.png' };
    const fallback = function () { try { new Notification(title, opts); } catch (e) { /* tidak didukung */ } };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration().then(function (reg) {
        if (reg && reg.showNotification) reg.showNotification(title, opts); else fallback();
      }).catch(fallback);
    } else fallback();
  }

  // kind: 'fire' | 'gas' | 'offline'. Dipanggil hanya saat status BERUBAH.
  function event(kind, title, body) {
    const now = Date.now();
    if (lastNotif[kind] && now - lastNotif[kind] < C.NOTIFY_COOLDOWN_MS) return;
    lastNotif[kind] = now;
    if (!prefs().notify || permission() !== 'granted') return;
    const demo = SFD.state.data.mode === 'demo';
    show((demo ? '[DEMO] ' : '') + title, body, 'sfd-' + kind);
  }

  async function setNotify(on) {
    if (on && permission() !== 'granted') {
      if (permission() === 'unsupported') { SFD.toast('Browser ini tidak mendukung notifikasi.', 'warning'); on = false; }
      else {
        let r = 'denied';
        try { r = await Notification.requestPermission(); } catch (e) { /* abaikan */ }
        if (r !== 'granted') {
          on = false;
          SFD.toast('Izin notifikasi tidak diberikan. Ubah lewat pengaturan situs di browser.', 'warning', 6000);
        }
      }
    }
    SFD.storage.setPref('notify', on);
    bus.emit('prefs');
    return on;
  }
  function setSound(on) {
    SFD.storage.setPref('sound', on);
    if (on) ensure();
    if (level !== 'none') { if (on) startLoop(); else stopLoop(); }
    bus.emit('prefs');
    emitAlarm();
  }
  function test() {
    ensure();
    setTimeout(function () {
      const ok = tone(880, 0.35, 0.2);
      SFD.toast(ok ? 'Uji suara dikirim.' : 'Suara belum aktif. Ketuk halaman lalu coba lagi.', ok ? 'success' : 'warning');
    }, 120);
    if (prefs().notify && permission() === 'granted') show('Uji notifikasi', 'Notifikasi Smart Fire Detector berfungsi.', 'sfd-test');
  }

  /* ---------- Panel di header ---------- */
  let panel, btn, list, dot;
  function renderPanel() {
    list.replaceChildren();
    const items = SFD.history.recent(5);
    if (!items.length) list.append(SFD.el('li', {}, SFD.el('span', { class: 'muted' }, 'Belum ada kejadian.')));
    items.forEach(function (e) {
      const t = SFD.history.TYPES[e.type];
      list.append(SFD.el('li', {}, SFD.el('i', { 'data-lucide': t.icon }), SFD.el('span', {}, t.label), SFD.el('span', { class: 'tl-time' }, SFD.fmt.time(e.ts))));
    });
    const p = permission();
    SFD.setText(SFD.$('#notif-perm-text'),
      p === 'unsupported' ? 'Browser ini tidak mendukung notifikasi.'
        : p === 'denied' ? 'Notifikasi diblokir. Ubah lewat pengaturan situs di browser.'
          : prefs().notify && p === 'granted' ? 'Notifikasi browser aktif (hanya saat aplikasi terbuka).' : 'Notifikasi browser belum aktif.');
    const permBtn = SFD.$('#btn-notif-perm');
    permBtn.hidden = p === 'unsupported' || p === 'denied' || (prefs().notify && p === 'granted');
    const s = SFD.$('#btn-sound');
    s.setAttribute('aria-pressed', String(prefs().sound));
    const icon = s.querySelector('svg, i');
    if (icon) icon.replaceWith(SFD.el('i', { 'data-lucide': prefs().sound ? 'volume-2' : 'volume-x' }));
    SFD.icons();
  }
  function togglePanel(open) {
    open = open === undefined ? panel.hidden : open;
    panel.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open) { dot.hidden = true; renderPanel(); }
  }
  function initPanel() {
    panel = SFD.$('#notif-panel'); btn = SFD.$('#btn-notif'); list = SFD.$('#notif-list'); dot = SFD.$('#notif-dot');
    btn.addEventListener('click', function (e) { e.stopPropagation(); togglePanel(); });
    panel.addEventListener('click', function (e) { e.stopPropagation(); });
    document.addEventListener('click', function () { if (!panel.hidden) togglePanel(false); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !panel.hidden) { togglePanel(false); btn.focus(); } });
    SFD.$('#btn-notif-perm').addEventListener('click', function () { setNotify(true).then(renderPanel); });
    SFD.$('#btn-sound').addEventListener('click', function () { setSound(!prefs().sound); renderPanel(); });
    bus.on('log', function () { if (panel.hidden) dot.hidden = false; else renderPanel(); });
    bus.on('mode', function () { dot.hidden = true; });
  }

  function init() {
    ['pointerdown', 'keydown'].forEach(function (ev) { document.addEventListener(ev, function () { if (prefs().sound) ensure(); }, { passive: true }); });
    bus.on('state', function (s) { setAlarm(s.level === 'fire' ? 'fire' : s.level === 'gas' ? 'gas' : 'none'); });
    initPanel();
  }

  SFD.notify = {
    init: init, event: event, mute: mute, setNotify: setNotify, setSound: setSound, test: test, permission: permission,
    getAlarm: function () { return { level: level, muted: muted, playing: level !== 'none' && !muted && prefs().sound }; }
  };
})();
