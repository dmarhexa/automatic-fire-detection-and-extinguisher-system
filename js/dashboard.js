/* =========================================================
   dashboard.js - kartu status keamanan, sensor api, pompa,
   alarm/buzzer, status perangkat, banner error, panel demo.
   Hanya membaca SFD.state, tidak mengambil keputusan keselamatan.
   ========================================================= */
(function () {
  'use strict';
  const SFD = window.SFD, bus = SFD.bus;
  const $ = SFD.$;
  let ui = {};
  let alarmInfo = { level: 'none', muted: false, playing: false, soundOn: true };

  const STATUS = {
    safe: { title: 'Kondisi Aman', desc: 'Tidak terdeteksi api maupun gas berbahaya' },
    gas: { title: 'Peringatan Gas', desc: 'Konsentrasi gas melewati ambang batas' },
    fire: { title: 'BAHAYA API TERDETEKSI', desc: 'Sensor mendeteksi adanya api' },
    offline: { title: 'PERANGKAT OFFLINE', desc: 'ESP32 tidak terhubung ke Blynk. Status keamanan tidak dapat dipastikan.' },
    nodata: { title: 'DATA TIDAK TERSEDIA', desc: '' }
  };

  function noDataReason(s) {
    if (s.mode === 'real' && !SFD.blynk.isConfigured()) return 'Token Blynk belum diisi. Buka Pengaturan, atau coba Mode Demo untuk presentasi.';
    if (s.error) return s.error.message;
    if (!s.firstDone) return 'Mengambil data perangkat…';
    if (s.at) return 'Data terakhir sudah kedaluwarsa (diperbarui ' + SFD.fmt.time(s.at) + '). Status aman tidak ditampilkan.';
    return 'Belum ada data dari perangkat.';
  }

  function changedText(ts) { return ts ? 'Berubah pukul ' + SFD.fmt.time(ts) : 'Belum ada perubahan sejak dibuka'; }

  function renderStatus(s) {
    const card = ui.status;
    card.dataset.level = s.level;
    $('#dash-body').classList.toggle('is-loading', !s.firstDone);
    const info = STATUS[s.level];
    SFD.setText(ui.title, info.title);
    SFD.setText(ui.desc, s.level === 'nodata' ? noDataReason(s) : info.desc);
    SFD.setText(ui.updated, s.at ? SFD.fmt.time(s.at) : '--');
    ui.mute.hidden = !(alarmInfo.level !== 'none' && !alarmInfo.muted && alarmInfo.soundOn);
    const needSetup = s.mode === 'real' && s.level === 'nodata' && !SFD.blynk.isConfigured();
    ui.ctaSettings.hidden = !needSetup;
    ui.ctaDemo.hidden = !needSetup;

    const showErr = s.mode === 'real' && s.error && s.error.code !== 'config';
    ui.alert.hidden = !showErr;
    if (showErr) {
      SFD.setText(ui.alertTitle, 'Gagal mengambil data perangkat');
      SFD.setText(ui.alertMsg, s.error.message + (s.at ? ' Data yang tampil adalah data lama (' + SFD.fmt.time(s.at) + ').' : ''));
    }
  }

  function renderCards(s) {
    const v = s.values;
    const stale = s.stale && !!s.at;
    ['flame', 'pump', 'alarm'].forEach(function (k) { $('#' + k + '-card').classList.toggle('is-stale', stale); });

    // Sensor api
    $('#flame-card').dataset.active = String(v.flame === 1);
    SFD.setText(ui.flameState, v.flame == null ? '--' : v.flame === 1 ? 'Api terdeteksi' : 'Tidak terdeteksi');
    SFD.setText(ui.flameChanged, changedText(s.changed.flame));

    // Pompa
    const on = v.pump === 1;
    $('#pump-card').dataset.active = String(on);
    SFD.setText(ui.pumpState, v.pump == null ? '--' : on ? 'ON' : 'OFF');
    let mode = '--', cls = 'badge';
    if (v.pump != null) {
      if (on) { mode = v.flame === 1 ? 'Otomatis (api terdeteksi)' : v.pumpCmd === 1 ? 'Manual (V0)' : 'Aktif'; cls = 'badge badge--ok'; }
      else mode = 'Siaga';
    }
    SFD.setText(ui.pumpMode, mode); ui.pumpMode.className = cls;
    SFD.setText(ui.pumpChanged, changedText(s.changed.pump));

    // Alarm gas + buzzer
    $('#alarm-card').dataset.active = String(v.gasAlarm === 1);
    SFD.setText(ui.alarmState, v.gasAlarm == null ? '--' : v.gasAlarm === 1 ? 'Alarm gas aktif' : 'Alarm gas nonaktif');
    const bz = v.buzzerCmd;
    SFD.setText(ui.buzzerState, bz != null ? (bz === 1 ? 'Aktif' : 'Nonaktif')
      : (s.mode === 'real' && !SFD.blynk.supportsBuzzer() ? 'tidak tersedia' : '--'));
    SFD.setText(ui.alarmChanged, changedText(s.changed.gasAlarm));

    // Perangkat
    const el = ui.devOnline;
    if (s.mode === 'demo') el.replaceChildren(SFD.el('span', { class: 'badge badge--demo' }, s.online === false ? 'Simulasi · offline' : 'Simulasi · online'));
    else if (s.online == null) el.textContent = '--';
    else el.replaceChildren(SFD.el('span', { class: 'badge ' + (s.online ? 'badge--ok' : 'badge--danger') }, s.online ? 'Online' : 'Offline'));

    let blynk = '--';
    if (s.mode === 'demo') blynk = 'Tidak dipakai (Mode Demo)';
    else if (s.error) blynk = s.at && !s.stale ? 'Gangguan sesaat' : 'Terputus';
    else if (s.at && !s.stale) blynk = 'Tersambung';
    else if (!s.firstDone && s.loading) blynk = 'Menyambung…';
    else if (s.stale && s.at) blynk = 'Data kedaluwarsa';
    SFD.setText(ui.devBlynk, blynk);
    SFD.setText(ui.devLatency, s.latency != null && !s.restored ? s.latency + ' ms' : '--');
    ui.spinner.hidden = !s.loading;
    renderAgo(s);
  }

  function renderAgo(s) {
    SFD.setText(ui.devUpdated, s.at ? SFD.fmt.time(s.at) + ' (' + SFD.fmt.ago(Date.now() - s.at) + ')' : '--');
  }

  function renderSound() {
    const a = alarmInfo;
    ui.bars.classList.toggle('on', a.playing);
    SFD.setText(ui.soundText, 'Suara alarm di browser: ' + (!a.soundOn ? 'dimatikan' : a.level === 'none' ? 'siaga' : a.muted ? 'dibisukan' : 'berbunyi'));
  }

  function buildDemoPanel() {
    const box = $('#demo-scenarios');
    SFD.demo.SCENARIOS.forEach(function (sc) {
      box.append(SFD.el('button', {
        class: 'btn btn--ghost', type: 'button', 'data-sc': sc.id, 'aria-pressed': 'false',
        onclick: function () { SFD.demo.setScenario(sc.id); }
      }, sc.label));
    });
    bus.on('demo-scenario', function (id) {
      SFD.$$('[data-sc]', box).forEach(function (b) {
        const cur = b.dataset.sc === id;
        b.classList.toggle('btn--ghost', !cur);
        b.setAttribute('aria-pressed', String(cur));
      });
      const sc = SFD.demo.SCENARIOS.find(function (x) { return x.id === id; });
      SFD.setText($('#demo-desc'), sc ? sc.desc : '');
    });
  }

  function init() {
    ui = {
      status: $('#status-card'), title: $('#status-title'), desc: $('#status-desc'), updated: $('#status-updated'),
      mute: $('#btn-mute'), ctaSettings: $('#cta-settings'), ctaDemo: $('#cta-demo'),
      alert: $('#dash-alert'), alertTitle: $('#dash-alert-title'), alertMsg: $('#dash-alert-msg'),
      flameState: $('#flame-state'), flameChanged: $('#flame-changed'),
      pumpState: $('#pump-state'), pumpMode: $('#pump-mode'), pumpChanged: $('#pump-changed'),
      alarmState: $('#alarm-state'), buzzerState: $('#buzzer-state'), alarmChanged: $('#alarm-changed'),
      bars: $('#sound-bars'), soundText: $('#sound-text'),
      devOnline: $('#dev-online'), devBlynk: $('#dev-blynk'), devUpdated: $('#dev-updated'), devLatency: $('#dev-latency'), spinner: $('#dev-spinner')
    };
    ui.mute.addEventListener('click', function () { SFD.notify.mute(); });
    ui.ctaDemo.addEventListener('click', function () { SFD.state.setMode('demo'); });
    $('#dash-retry').addEventListener('click', function () { SFD.blynk.pollNow(); });
    buildDemoPanel();

    bus.on('state', function (s) { renderStatus(s); renderCards(s); });
    bus.on('tick', function () { renderAgo(SFD.state.data); });
    bus.on('alarm', function (a) { alarmInfo = a; renderSound(); renderStatus(SFD.state.data); });
    bus.on('mode', function (m) { $('#demo-panel').hidden = m !== 'demo'; });
    $('#demo-panel').hidden = SFD.state.data.mode !== 'demo';
    renderStatus(SFD.state.data); renderCards(SFD.state.data); renderSound();
  }

  SFD.dashboard = { init: init };
})();
