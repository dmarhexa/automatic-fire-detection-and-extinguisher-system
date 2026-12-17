/* =========================================================
   demo.js - simulasi perangkat untuk presentasi.
   Tidak memakai token dan tidak mengirim request apa pun.
   Meniru perilaku ESP32: histeresis gas, pompa otomatis 2 detik
   setelah api, batas 30 detik + istirahat 10 detik, buzzer manual
   mati otomatis setelah 60 detik.
   ========================================================= */
(function () {
  'use strict';
  const SFD = window.SFD, C = SFD.CONFIG, bus = SFD.bus;

  const SCENARIOS = [
    { id: 'normal', label: 'Normal', desc: 'Gas rendah, tidak ada api, pompa mati.' },
    { id: 'gas-naik', label: 'Gas meningkat', desc: 'Nilai gas naik bertahap, belum mencapai alarm.' },
    { id: 'gas-bahaya', label: 'Gas berbahaya', desc: 'Nilai gas tinggi, alarm gas aktif.' },
    { id: 'api', label: 'Api terdeteksi', desc: 'Status bahaya api, pompa otomatis menyala 2 detik kemudian.' },
    { id: 'pulih', label: 'Pemulihan', desc: 'Api hilang, pompa mati, gas kembali normal.' },
    { id: 'offline', label: 'Offline', desc: 'Koneksi perangkat terputus.' }
  ];
  const TARGET = { normal: 150, 'gas-naik': 320, 'gas-bahaya': 650, api: 220, pulih: 150, offline: null };

  let timer = null, scenario = 'normal';
  let gas = 150, flame = 0, flameSince = 0, gasAlarm = 0, online = true;
  let pump = 0, pumpOnAt = 0, restUntil = 0, pumpCmd = 0, buzzerCmd = 0, buzzerOnAt = 0;

  const jitter = function (n) { return (Math.random() * 2 - 1) * n; };

  function step() {
    const now = Date.now();
    const target = TARGET[scenario];
    if (target !== null) {
      gas += (target - gas) * 0.28 + jitter(5);
      gas = SFD.clamp(Math.round(gas), 0, C.GAS_MAX);
      if (gas >= C.GAS_ALARM) gasAlarm = 1;
      else if (gas <= C.GAS_WASPADA) gasAlarm = 0;
    }

    // Pompa mengikuti logika ESP32
    const autoReq = flame === 1 && now - flameSince >= 2000;
    const req = autoReq || pumpCmd === 1;
    if (pump === 1) {
      if (!req) pump = 0;
      else if (now - pumpOnAt >= C.PUMP_MAX_MS) { pump = 0; restUntil = now + 10000; pumpCmd = 0; }
    } else if (req && now >= restUntil) { pump = 1; pumpOnAt = now; }

    if (buzzerCmd === 1 && now - buzzerOnAt >= C.BUZZER_MAX_MS) buzzerCmd = 0;

    bus.emit('poll', {
      source: 'demo', ok: true, at: now, online: online,
      latency: Math.round(18 + Math.random() * 30),
      values: { gas: gas, flame: flame, pump: pump, gasAlarm: gasAlarm, pumpCmd: pumpCmd, buzzerCmd: buzzerCmd }
    });
  }

  function setScenario(id) {
    if (!TARGET.hasOwnProperty(id)) return;
    scenario = id;
    online = id !== 'offline';
    const now = Date.now();
    if (id === 'api') { if (!flame) flameSince = now; flame = 1; }
    else if (id !== 'offline') { flame = 0; }
    bus.emit('demo-scenario', id);
    if (timer) step();
  }

  function start() {
    stop();
    scenario = 'normal'; gas = 150; flame = 0; gasAlarm = 0; online = true;
    pump = 0; pumpCmd = 0; buzzerCmd = 0; restUntil = 0;
    bus.emit('demo-scenario', scenario);
    step();
    timer = setInterval(step, 1000);
  }
  function stop() { if (timer) clearInterval(timer); timer = null; }

  // Perintah manual hanya memengaruhi simulasi
  function command(kind, on) {
    return new Promise(function (resolve, reject) {
      if (!online) return reject(new Error('Perangkat demo sedang offline.'));
      const v = on ? 1 : 0;
      if (kind === 'pump') pumpCmd = v;
      else if (kind === 'buzzer') { buzzerCmd = v; if (v) buzzerOnAt = Date.now(); }
      else return reject(new Error('Perintah tidak dikenal.'));
      step();
      resolve();
    });
  }

  SFD.demo = {
    SCENARIOS: SCENARIOS,
    start: start, stop: stop, setScenario: setScenario, command: command,
    getScenario: function () { return scenario; }
  };
})();
