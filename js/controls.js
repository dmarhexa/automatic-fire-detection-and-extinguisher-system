/* =========================================================
   controls.js - kontrol manual pompa (V0) dan buzzer (V5).

   Prinsip:
   - Tombol ditekan != perintah berhasil. Setelah mengirim, status
     aktual dibaca ulang dari perangkat (V3 untuk pompa, V5 untuk buzzer).
   - Perintah manual tidak mengubah logika otomatis ESP32.
   - Dinonaktifkan saat data tidak tersedia, agar hasil bisa dipastikan.
   ========================================================= */
(function () {
  'use strict';
  const SFD = window.SFD, bus = SFD.bus, $ = SFD.$;
  const busy = { pump: false, buzzer: false };
  let ui = {};

  const COPY = {
    pump: {
      confirm: 'Pompa air akan menyala (maksimal 30 detik, lalu istirahat 10 detik). Pastikan area aman dan pompa terisi air.',
      title: 'Nyalakan pompa?', pin: 'v0'
    },
    buzzer: {
      confirm: 'Buzzer akan berbunyi sampai dimatikan atau 60 detik berlalu.',
      title: 'Nyalakan buzzer?', pin: 'v5'
    }
  };

  function canControl(s) {
    if (s.mode === 'demo') return s.online !== false;
    return !s.stale && s.online === true && SFD.blynk.isConfigured();
  }
  function hint(s) {
    if (s.mode === 'demo') return s.online === false ? 'Perangkat demo sedang offline. Pilih skenario lain di Dashboard.' : 'Mode Demo: perintah hanya memengaruhi simulasi.';
    if (!SFD.blynk.isConfigured()) return 'Token belum diisi. Buka Pengaturan atau gunakan Mode Demo.';
    if (s.stale || s.online == null) return 'Data perangkat tidak tersedia. Kontrol dinonaktifkan agar hasil perintah dapat dipastikan.';
    if (s.online === false) return 'Perangkat offline. Kontrol dinonaktifkan.';
    return '';
  }

  function render() {
    const s = SFD.state.data, v = s.values;
    const can = canControl(s);
    const buzzerOk = s.mode === 'demo' || SFD.blynk.supportsBuzzer();

    SFD.setText(ui.pumpState, v.pump == null ? '--' : v.pump === 1 ? 'ON' : 'OFF');
    SFD.setText(ui.pumpCmd, v.pumpCmd == null ? '--' : v.pumpCmd === 1 ? 'ON (1)' : 'OFF (0)');
    SFD.setText(ui.buzzerState, v.buzzerCmd == null ? (buzzerOk ? '--' : 'tidak tersedia') : v.buzzerCmd === 1 ? 'ON' : 'OFF');

    ui.pumpOn.disabled = ui.pumpOff.disabled = busy.pump || !can;
    ui.buzzerOn.disabled = ui.buzzerOff.disabled = busy.buzzer || !can || !buzzerOk;
    ui.pumpOn.classList.toggle('is-current', v.pump === 1);
    ui.pumpOff.classList.toggle('is-current', v.pump === 0);
    ui.buzzerOn.classList.toggle('is-current', v.buzzerCmd === 1);
    ui.buzzerOff.classList.toggle('is-current', v.buzzerCmd === 0);

    const h = hint(s);
    ui.hint.hidden = !h;
    SFD.setText(ui.hint, h);
    SFD.setText(ui.buzzerHint, buzzerOk ? '' : 'Datastream V5 belum dibuat di template Blynk.');
    SFD.$$('[data-demo-badge]').forEach(function (b) { b.hidden = s.mode !== 'demo'; });
  }

  function waitFor(pred, ms) {
    const real = SFD.state.data.mode === 'real';
    const end = Date.now() + ms;
    let n = 0;
    return (async function () {
      while (Date.now() < end) {
        if (pred()) return true;
        if (real && n++ % 3 === 0) SFD.blynk.pollNow();
        await SFD.sleep(500);
      }
      return pred();
    })();
  }

  function send(kind, on) {
    if (SFD.state.data.mode === 'demo') return SFD.demo.command(kind, on);
    return SFD.blynk.write(COPY[kind].pin, on ? 1 : 0);
  }

  async function run(kind, on, btn) {
    if (busy[kind]) return;
    let s = SFD.state.data;
    if (!canControl(s)) return;
    if (on) {
      const ok = await SFD.confirm({
        title: COPY[kind].title,
        message: (s.mode === 'demo' ? '[Simulasi] ' : '') + COPY[kind].confirm,
        confirmText: 'Nyalakan', danger: true
      });
      if (!ok) return;
    }
    const name = kind === 'pump' ? 'Pompa' : 'Buzzer';
    busy[kind] = true; btn.classList.add('is-loading'); render();
    try {
      await send(kind, on);
      const want = on ? 1 : 0;
      if (kind === 'pump') {
        const ok = await waitFor(function () { return SFD.state.data.values.pump === want; }, 6000);
        const d = SFD.state.data.values;
        if (ok) {
          SFD.history.add({ type: 'cmd_ok', detail: on ? 'Pompa dinyalakan manual, dikonfirmasi status V3.' : 'Pompa dimatikan, dikonfirmasi status V3.' });
        } else if (!on && d.flame === 1) {
          SFD.history.add({ type: 'cmd_ok', detail: 'Perintah OFF terkirim, tetapi pompa tetap menyala karena sistem otomatis (api terdeteksi).' });
        } else {
          SFD.history.add({ type: 'cmd_fail', detail: on
            ? 'Perintah ON terkirim, tetapi pompa belum menyala dalam 6 detik. ESP32 mungkin sedang istirahat atau offline.'
            : 'Perintah OFF terkirim, tetapi status pompa masih ON.' });
        }
      } else {
        const ok = await waitFor(function () { return SFD.state.data.values.buzzerCmd === want; }, 5000);
        SFD.history.add(ok
          ? { type: 'cmd_ok', detail: 'Buzzer manual ' + (on ? 'diaktifkan' : 'dimatikan') + ' (V5 = ' + want + ').' }
          : { type: 'cmd_fail', detail: 'Perintah buzzer terkirim, tetapi status V5 belum berubah.' });
      }
    } catch (e) {
      SFD.history.add({ type: 'cmd_fail', detail: name + ': ' + (e && e.message ? e.message : 'perintah gagal dikirim.') });
    } finally {
      busy[kind] = false; btn.classList.remove('is-loading'); render();
    }
  }

  function init() {
    ui = {
      pumpState: $('#pump-ctl-state'), pumpCmd: $('#pump-ctl-cmd'), buzzerState: $('#buzzer-ctl-state'),
      pumpOn: $('#btn-pump-on'), pumpOff: $('#btn-pump-off'), buzzerOn: $('#btn-buzzer-on'), buzzerOff: $('#btn-buzzer-off'),
      hint: $('#ctl-hint'), buzzerHint: $('#buzzer-ctl-hint')
    };
    ui.pumpOn.addEventListener('click', function () { run('pump', true, ui.pumpOn); });
    ui.pumpOff.addEventListener('click', function () { run('pump', false, ui.pumpOff); });
    ui.buzzerOn.addEventListener('click', function () { run('buzzer', true, ui.buzzerOn); });
    ui.buzzerOff.addEventListener('click', function () { run('buzzer', false, ui.buzzerOff); });
    bus.on('state', render);
    render();
  }

  SFD.controls = { init: init };
})();
