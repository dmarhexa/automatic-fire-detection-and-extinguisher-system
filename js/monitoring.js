/* =========================================================
   monitoring.js - gauge gas, statistik 5 menit, tabel datastream,
   dan buffer data untuk grafik.
   ========================================================= */
(function () {
  'use strict';
  const SFD = window.SFD, C = SFD.CONFIG, bus = SFD.bus;
  let buf = [];
  let ui = {};
  const cells = {};

  const ZONE_LABEL = { ok: 'Normal', warn: 'Zona waspada', alarm: 'Di atas ambang alarm' };

  function placeTick(el, value) {
    const a = Math.PI * (1 - value / C.GAS_MAX);
    const pt = function (r) { return [100 + r * Math.cos(a), 100 - r * Math.sin(a)]; };
    const p1 = pt(66), p2 = pt(95);
    el.setAttribute('x1', p1[0].toFixed(2)); el.setAttribute('y1', p1[1].toFixed(2));
    el.setAttribute('x2', p2[0].toFixed(2)); el.setAttribute('y2', p2[1].toFixed(2));
  }

  function renderGauge(s) {
    const v = s.values.gas;
    const hasData = v != null;
    const pct = hasData ? SFD.clamp((v / C.GAS_MAX) * 100, 0, 100) : 0;
    ui.val.setAttribute('stroke-dasharray', pct.toFixed(2) + ' 100');
    ui.val.style.opacity = hasData ? 1 : 0;
    const zone = !hasData ? 'ok' : v >= C.GAS_ALARM ? 'alarm' : v >= C.GAS_WASPADA ? 'warn' : 'ok';
    ui.gauge.dataset.zone = zone;
    SFD.animateNumber(ui.num, hasData ? v : null);
    SFD.setText(ui.pct, hasData ? pct.toFixed(1).replace('.', ',') + ' % dari skala' : '--');
    SFD.setText(ui.zone, hasData ? ZONE_LABEL[zone] : '--');
    const a = s.values.gasAlarm;
    ui.alarm.replaceChildren(a == null ? '--' : SFD.el('span', { class: 'badge ' + (a === 1 ? 'badge--warn' : 'badge--ok') }, a === 1 ? 'Aktif' : 'Nonaktif'));
    SFD.$('#gas-card').classList.toggle('is-stale', s.stale && !!s.at);
  }

  function renderStats() {
    if (!buf.length) { ['max', 'min', 'last', 'avg'].forEach(function (k) { SFD.setText(ui['stat-' + k], '--'); }); return; }
    const vals = buf.map(function (p) { return p.gas; });
    SFD.setText(ui['stat-max'], SFD.fmt.num(Math.max.apply(null, vals)));
    SFD.setText(ui['stat-min'], SFD.fmt.num(Math.min.apply(null, vals)));
    SFD.setText(ui['stat-last'], SFD.fmt.num(vals[vals.length - 1]));
    SFD.setText(ui['stat-avg'], SFD.fmt.num(vals.reduce(function (a, b) { return a + b; }, 0) / vals.length));
  }

  function renderTable(s) {
    C.PIN_INFO.forEach(function (p) {
      const v = s.values[p.key];
      let text = v == null ? '--' : String(v);
      if (p.key === 'gas' && v != null) text = SFD.fmt.num(v);
      if (p.key === 'buzzerCmd' && v == null && s.mode === 'real' && !SFD.blynk.supportsBuzzer()) text = 'tidak tersedia';
      SFD.setText(cells[p.key], text);
    });
    SFD.$('#raw-body').closest('.card').classList.toggle('is-stale', s.stale && !!s.at);
  }

  function renderChart() {
    ui.empty.hidden = buf.length > 0;
    SFD.charts.render(buf);
    renderStats();
  }

  function onReading(r) {
    if (r.source !== SFD.state.data.mode) return;
    if (!r.online || r.values.gas == null) return;
    buf.push({ t: r.at, gas: r.values.gas });
    const cutoff = Date.now() - C.CHART_WINDOW_MS;
    while (buf.length && buf[0].t < cutoff) buf.shift();
    renderChart();
  }

  function init() {
    ui = {
      gauge: SFD.$('#gauge'), val: SFD.$('#gauge-val'), num: SFD.$('#gauge-num'), pct: SFD.$('#gauge-pct'),
      zone: SFD.$('#gauge-zone'), alarm: SFD.$('#gauge-alarm'), empty: SFD.$('#chart-empty'), mode: SFD.$('#chart-mode')
    };
    ['max', 'min', 'last', 'avg'].forEach(function (k) { ui['stat-' + k] = SFD.$('#stat-' + k); });

    placeTick(SFD.$('#tick-warn'), C.GAS_WASPADA);
    placeTick(SFD.$('#tick-alarm'), C.GAS_ALARM);
    SFD.$$('[data-thr]').forEach(function (el) {
      const k = el.dataset.thr;
      el.textContent = k === 'warn' ? C.GAS_WASPADA : k === 'alarm' ? C.GAS_ALARM : C.GAS_ALARM - 1;
    });

    const tbody = SFD.$('#raw-body');
    C.PIN_INFO.forEach(function (p) {
      cells[p.key] = SFD.el('td', { class: 'num' }, '--');
      tbody.append(SFD.el('tr', {}, SFD.el('td', {}, SFD.el('code', {}, p.pin)), SFD.el('td', {}, p.fn), cells[p.key]));
    });

    bus.on('reading', onReading);
    bus.on('state', function (s) {
      renderGauge(s); renderTable(s);
      SFD.setText(ui.mode, s.mode === 'demo' ? 'Simulasi' : 'Perangkat nyata');
    });
    bus.on('mode', function () { buf = []; renderChart(); });
    bus.on('page', function (id) { if (id === 'monitoring') SFD.charts.resize(); });
    renderChart();
  }

  SFD.monitoring = { init: init };
})();
