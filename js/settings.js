/* =========================================================
   settings.js - halaman Pengaturan.

   Keamanan token: input bertipe password, tidak pernah ditulis ke
   console atau log, hanya disimpan di LocalStorage perangkat ini.
   ========================================================= */
(function () {
  'use strict';
  const SFD = window.SFD, C = SFD.CONFIG, bus = SFD.bus, $ = SFD.$;
  let ui = {};

  function fillForm() {
    const c = SFD.storage.getConfig();
    ui.connection.value = c.connection;
    ui.token.value = c.token;
    ui.proxy.value = c.proxyUrl;
    ui.server.value = c.server;
    ui.interval.value = c.interval;
    toggleGroups();
  }

  function toggleGroups() {
    const proxy = ui.connection.value === 'proxy';
    $('#grp-token').hidden = proxy;
    $('#grp-server').hidden = proxy;
    $('#grp-proxy').hidden = !proxy;
  }

  function readForm() {
    return {
      connection: ui.connection.value === 'proxy' ? 'proxy' : 'direct',
      token: ui.token.value.trim(),
      server: ui.server.value,
      interval: Number(ui.interval.value),
      proxyUrl: ui.proxy.value.trim()
    };
  }

  // Mengembalikan pesan error, atau '' jika valid.
  function validate(c) {
    if (!Number.isInteger(c.interval) || c.interval < 1 || c.interval > 60) return 'Interval polling harus bilangan bulat 1 sampai 60 detik.';
    if (c.connection === 'direct') {
      if (!c.token) return 'Auth Token wajib diisi. Salin dari Blynk Console: Devices, pilih perangkat, Device Info.';
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(c.token)) return 'Format token tidak valid. Token hanya berisi huruf, angka, garis bawah, dan tanda hubung.';
      if (C.SERVERS.indexOf(c.server) < 0) return 'Server tidak dikenal.';
    } else {
      let u;
      try { u = new URL(c.proxyUrl); } catch (e) { return 'URL proxy tidak valid.'; }
      const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
      if (u.protocol !== 'https:' && !(u.protocol === 'http:' && local)) return 'URL proxy harus memakai https (http hanya untuk localhost).';
      if (u.search || u.hash) return 'URL proxy tidak boleh berisi query atau fragment.';
    }
    return '';
  }

  function showError(msg) {
    ui.error.hidden = !msg;
    ui.error.textContent = msg || '';
  }
  function showResult(ok, text) {
    ui.result.hidden = false;
    ui.result.className = 'result ' + (ok ? 'result--ok' : 'result--err');
    ui.result.textContent = text;
  }

  function onSave(e) {
    e.preventDefault();
    const c = readForm();
    const err = validate(c);
    showError(err);
    if (err) return;
    SFD.storage.saveConfig(c);
    SFD.blynk.resetCapabilities();
    ui.result.hidden = true;
    SFD.toast('Konfigurasi disimpan.', 'success');
    if (SFD.state.data.mode === 'real') SFD.blynk.restart();
  }

  async function onTest() {
    const c = readForm();
    const err = validate(c);
    showError(err);
    if (err) return;
    ui.test.classList.add('is-loading'); ui.test.disabled = true;
    ui.result.hidden = true;
    const r = await SFD.blynk.test(c);
    ui.test.classList.remove('is-loading'); ui.test.disabled = false;
    if (!r.ok) return showResult(false, 'Gagal: ' + r.error.message);
    const v = r.values;
    showResult(true, 'Berhasil terhubung. ESP32: ' + (r.hardware ? 'Online' : 'Offline (nilai di bawah adalah data lama)') +
      '. Latensi ' + r.latency + ' ms. Terbaca: gas = ' + (v.gas == null ? '--' : SFD.fmt.num(v.gas)) +
      ', api = ' + (v.flame == null ? '--' : v.flame) + ', pompa = ' + (v.pump == null ? '--' : v.pump) +
      ', alarm gas = ' + (v.gasAlarm == null ? '--' : v.gasAlarm) + '.');
  }

  async function onClear() {
    const ok = await SFD.confirm({
      title: 'Hapus konfigurasi?', confirmText: 'Hapus', danger: true,
      message: 'Token, server, dan interval yang tersimpan di browser ini akan dihapus. Riwayat aktivitas tidak ikut terhapus.'
    });
    if (!ok) return;
    SFD.storage.clearConfig();
    SFD.blynk.resetCapabilities();
    fillForm(); showError(''); ui.result.hidden = true;
    SFD.toast('Konfigurasi dihapus.', 'success');
    if (SFD.state.data.mode === 'real') SFD.blynk.restart();
  }

  function syncPrefs() {
    const p = SFD.storage.getPrefs();
    const perm = SFD.notify.permission();
    ui.sound.checked = !!p.sound;
    ui.notify.checked = !!p.notify && perm === 'granted';
    SFD.setText(ui.perm, perm === 'unsupported' ? 'Browser tidak mendukung notifikasi.'
      : perm === 'denied' ? 'Diblokir di browser. Ubah lewat pengaturan situs.'
        : perm === 'granted' ? 'Izin diberikan.' : 'Izin akan diminta saat diaktifkan.');
    ui.notify.disabled = perm === 'unsupported' || perm === 'denied';
  }

  function syncMode() {
    const demo = SFD.state.data.mode === 'demo';
    SFD.setText(ui.modeBadge, demo ? 'MODE DEMO' : 'Perangkat nyata');
    ui.modeBadge.className = 'badge' + (demo ? ' badge--demo' : ' badge--ok');
    ui.demoBtn.textContent = demo ? 'Kembali ke perangkat nyata' : 'Aktifkan Mode Demo';
  }

  function init() {
    ui = {
      form: $('#settings-form'), connection: $('#set-connection'), token: $('#set-token'), proxy: $('#set-proxy'),
      server: $('#set-server'), interval: $('#set-interval'), error: $('#set-error'), result: $('#test-result'),
      test: $('#btn-test'), tokenToggle: $('#btn-token-toggle'),
      modeBadge: $('#mode-badge'), demoBtn: $('#btn-demo-toggle'),
      sound: $('#set-sound'), notify: $('#set-notify'), perm: $('#notify-perm')
    };
    C.SERVERS.forEach(function (s) { ui.server.append(SFD.el('option', { value: s }, s)); });

    ui.connection.addEventListener('change', toggleGroups);
    ui.form.addEventListener('submit', onSave);
    ui.test.addEventListener('click', onTest);
    $('#btn-clear-config').addEventListener('click', onClear);
    ui.tokenToggle.addEventListener('click', function () {
      const show = ui.token.type === 'password';
      ui.token.type = show ? 'text' : 'password';
      ui.tokenToggle.setAttribute('aria-pressed', String(show));
      SFD.setIcon(ui.tokenToggle, show ? 'eye-off' : 'eye');
    });

    ui.demoBtn.addEventListener('click', function () {
      SFD.state.setMode(SFD.state.data.mode === 'demo' ? 'real' : 'demo');
    });
    ui.sound.addEventListener('change', function () { SFD.notify.setSound(ui.sound.checked); });
    ui.notify.addEventListener('change', async function () { await SFD.notify.setNotify(ui.notify.checked); syncPrefs(); });
    $('#btn-test-sound').addEventListener('click', function () { SFD.notify.test(); });

    bus.on('prefs', syncPrefs);
    bus.on('mode', syncMode);
    fillForm(); syncPrefs(); syncMode();
  }

  SFD.settings = { init: init };
})();
