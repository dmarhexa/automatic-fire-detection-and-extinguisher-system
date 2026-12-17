/* =========================================================
   state.js - satu sumber kebenaran untuk data perangkat.

   Menerima event "poll" dari blynk-api.js (mode real) atau
   demo.js (mode demo), lalu:
   - menggabungkan nilai terbaru,
   - menurunkan status keamanan (level) dan status data kedaluwarsa,
   - mendeteksi perubahan (edge) untuk log dan notifikasi.
   Modul UI cukup mendengarkan event "state" / "tick".
   ========================================================= */
(function () {
  'use strict';
  const SFD = window.SFD, C = SFD.CONFIG, bus = SFD.bus;

  const blank = function () { return { gas: null, flame: null, pump: null, gasAlarm: null, pumpCmd: null, buzzerCmd: null }; };
  const data = {
    mode: 'real',
    values: blank(),
    online: null,         // true/false dari isHardwareConnected, null = belum diketahui
    at: null,             // waktu pembacaan sukses terakhir
    latency: null,
    error: null,          // {code, message} bila polling gagal
    loading: false,
    firstDone: false,     // sudah ada hasil pertama (sukses/gagal)
    restored: false,      // nilai berasal dari penyimpanan lokal
    level: 'nodata',      // safe | gas | fire | offline | nodata
    stale: true,
    changed: { flame: null, pump: null, gasAlarm: null, buzzer: null }
  };
  let prev = null, prevOnline = null, lastPersist = 0, started = false;

  function staleMs() { return Math.max(8000, SFD.storage.getConfig().interval * 3000 + 4000); }

  function derive(now) {
    const stale = data.mode === 'demo' ? false : (!data.at || now - data.at > staleMs());
    const v = data.values;
    let level;
    if (data.mode === 'real' && (stale || data.online === null)) level = 'nodata';
    else if (data.online === false) level = 'offline';
    else if (v.flame === null || v.gasAlarm === null) level = 'nodata';
    else if (v.flame === 1) level = 'fire';
    else if (v.gasAlarm === 1) level = 'gas';
    else level = 'safe';
    return { level: level, stale: stale };
  }
  function refresh(now) {
    const d = derive(now || Date.now());
    const changed = d.level !== data.level || d.stale !== data.stale;
    data.level = d.level; data.stale = d.stale;
    return changed;
  }
  function emit() { bus.emit('state', data); }

  /* ---------- Deteksi perubahan -> log + notifikasi ---------- */
  function edges(v, online, at) {
    if (prevOnline !== null && online !== prevOnline) {
      if (online) {
        SFD.history.add({ type: 'device_online', detail: 'ESP32 terhubung ke Blynk.' });
      } else {
        SFD.history.add({ type: 'device_offline', detail: 'ESP32 tidak lagi terhubung ke Blynk.' });
        SFD.notify.event('offline', 'Perangkat offline', 'ESP32 tidak terhubung ke Blynk. Status keamanan tidak dapat dipastikan.');
      }
    }
    prevOnline = online;
    if (!online) return;   // nilai saat offline hanya sisa data lama, jangan dianggap kejadian

    const cur = {
      flame: v.flame === 1 ? 1 : 0, gasAlarm: v.gasAlarm === 1 ? 1 : 0, pump: v.pump === 1 ? 1 : 0,
      gasOver: v.gas != null && v.gas >= C.GAS_ALARM, buzzer: v.buzzerCmd === 1 ? 1 : 0
    };
    const p = prev || { flame: 0, gasAlarm: 0, pump: 0, gasOver: false, buzzer: cur.buzzer };

    if (cur.flame !== p.flame) {
      data.changed.flame = at;
      if (cur.flame) {
        SFD.history.add({ type: 'fire_on', detail: 'Sensor flame mendeteksi api (V2 = 1).' });
        SFD.notify.event('fire', 'BAHAYA: api terdeteksi', 'Sensor flame mendeteksi adanya api.');
      } else {
        SFD.history.add({ type: 'fire_off', detail: 'Sensor flame tidak lagi mendeteksi api.' });
      }
    }
    if (cur.gasOver && !p.gasOver) {
      SFD.history.add({ type: 'gas_over', detail: 'Nilai gas ' + SFD.fmt.num(v.gas) + ' melewati ambang ' + C.GAS_ALARM + '.' });
    }
    if (cur.gasAlarm !== p.gasAlarm) {
      data.changed.gasAlarm = at;
      if (cur.gasAlarm) {
        SFD.history.add({ type: 'gas_alarm_on', detail: 'ESP32 mengaktifkan alarm gas (V4 = 1).' });
        SFD.notify.event('gas', 'Peringatan gas', 'Konsentrasi gas melewati ambang batas.');
      } else {
        SFD.history.add({ type: 'gas_alarm_off', detail: 'Alarm gas dinonaktifkan oleh ESP32 (V4 = 0).' });
      }
    }
    if (cur.pump !== p.pump) {
      data.changed.pump = at;
      SFD.history.add({ type: cur.pump ? 'pump_on' : 'pump_off', detail: cur.pump ? 'Status pompa ON (V3 = 1).' : 'Status pompa OFF (V3 = 0).' });
    }
    if (cur.buzzer !== p.buzzer) data.changed.buzzer = at;
    prev = cur;
  }

  function persist() {
    if (data.mode !== 'real') return;
    const now = Date.now();
    if (now - lastPersist < 5000) return;
    lastPersist = now;
    // Hanya nilai sensor + waktu. Token tidak pernah disimpan di sini.
    SFD.storage.set('lastReading', { values: data.values, online: data.online, at: data.at, latency: data.latency });
  }

  /* ---------- Event dari sumber data ---------- */
  bus.on('poll', function (p) {
    if (p.source !== data.mode) return;   // abaikan sisa data dari sumber lain
    data.firstDone = true;
    if (p.ok) {
      Object.keys(p.values).forEach(function (k) { if (p.values[k] !== undefined) data.values[k] = p.values[k]; });
      // V5 tidak dibaca (datastream belum ada): buang nilai lama dari penyimpanan lokal.
      if (!('buzzerCmd' in p.values)) data.values.buzzerCmd = null;
      data.online = p.online; data.at = p.at; data.latency = p.latency;
      data.error = null; data.restored = false;
      edges(data.values, p.online, p.at);
      bus.emit('reading', { source: p.source, at: p.at, online: p.online, values: Object.assign({}, data.values) });
      persist();
    } else {
      data.error = p.error;
    }
    refresh();
    emit();
  });
  bus.on('loading', function (e) {
    if (e.source !== data.mode) return;
    data.loading = e.value;
    emit();
  });

  /* ---------- Mode ---------- */
  function reset() {
    data.values = blank(); data.online = null; data.at = null; data.latency = null; data.error = null;
    data.loading = false; data.firstDone = false; data.restored = false;
    data.changed = { flame: null, pump: null, gasAlarm: null, buzzer: null };
    prev = null; prevOnline = null;
  }

  function setMode(mode) {
    mode = mode === 'demo' ? 'demo' : 'real';
    if (started && mode === data.mode) return;
    started = true;
    SFD.blynk.stop();
    SFD.demo.stop();
    data.mode = mode;
    reset();
    SFD.storage.setPref('mode', mode);
    if (mode === 'real') {
      const last = SFD.storage.get('lastReading', null);
      if (last && last.at) {
        // Data lama ditampilkan dengan label waktu; status keamanan tetap "tidak tersedia".
        Object.assign(data.values, blank(), last.values || {});
        data.online = last.online; data.at = last.at; data.latency = last.latency;
        data.restored = true; data.firstDone = true;
      }
    }
    refresh();
    bus.emit('mode', mode);
    emit();
    if (mode === 'demo') SFD.demo.start(); else SFD.blynk.start();
  }

  function init() {
    setInterval(function () {
      const now = Date.now();
      if (refresh(now)) emit();
      bus.emit('tick', now);
    }, 1000);
    setMode(SFD.storage.getPrefs().mode);
  }

  SFD.state = { data: data, init: init, setMode: setMode, refresh: function () { refresh(); emit(); } };
})();
