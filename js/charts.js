/* =========================================================
   charts.js - grafik nilai gas (Chart.js).
   Garis referensi ambang digambar sebagai dataset datar, jadi
   tidak butuh plugin tambahan.
   ========================================================= */
(function () {
  'use strict';
  const SFD = window.SFD, C = SFD.CONFIG;
  let chart = null;

  const css = function (name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); };

  function applyTheme() {
    if (!chart) return;
    const accent = css('--accent') || '#1B6F80';
    const muted = css('--muted') || '#5B7080';
    const border = css('--border') || 'rgba(0,0,0,.1)';
    const ds = chart.data.datasets;
    ds[0].borderColor = accent;
    ds[0].backgroundColor = /^#[0-9a-f]{6}$/i.test(accent) ? accent + '24' : 'rgba(27,111,128,.14)';
    const o = chart.options;
    o.scales.x.ticks.color = muted;
    o.scales.y.ticks.color = muted;
    o.scales.y.grid.color = border;
    o.plugins.legend.labels.color = muted;
    chart.update('none');
  }

  function init() {
    const canvas = SFD.$('#gas-chart');
    if (!canvas) return;
    if (!window.Chart) { SFD.$('#chart-fallback').hidden = false; return; }
    const line = function (label, color) {
      return { label: label, data: [], borderColor: color, backgroundColor: color, borderDash: [6, 4], borderWidth: 1.5, pointRadius: 0, pointHoverRadius: 0, fill: false };
    };
    chart = new window.Chart(canvas, {
      type: 'line',
      data: {
        labels: [],
        datasets: [
          { label: 'Nilai gas MQ-2', data: [], borderWidth: 2.5, tension: 0.3, fill: true, pointRadius: 0, pointHoverRadius: 5 },
          line('Waspada (' + C.GAS_WASPADA + ')', '#F2A93B'),
          line('Alarm (' + C.GAS_ALARM + ')', '#E74C3C')
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: SFD.reducedMotion() ? false : { duration: 350, easing: 'easeOutCubic' },
        interaction: { mode: 'index', intersect: false },
        scales: {
          x: { grid: { display: false }, ticks: { maxTicksLimit: 6, maxRotation: 0 } },
          y: { min: 0, max: C.GAS_MAX, grid: {}, ticks: { maxTicksLimit: 6 }, title: { display: false } }
        },
        plugins: {
          legend: { position: 'bottom', labels: { usePointStyle: true, pointStyle: 'rectRounded', boxWidth: 10, boxHeight: 10 } },
          tooltip: { callbacks: { label: function (ctx) { return ' ' + ctx.dataset.label + ': ' + SFD.fmt.num(ctx.parsed.y); } } }
        }
      }
    });
    applyTheme();
    SFD.bus.on('theme', applyTheme);
  }

  function render(buf) {
    if (!chart) return;
    chart.data.labels = buf.map(function (p) { return SFD.fmt.time(p.t); });
    chart.data.datasets[0].data = buf.map(function (p) { return p.gas; });
    chart.data.datasets[1].data = buf.map(function () { return C.GAS_WASPADA; });
    chart.data.datasets[2].data = buf.map(function () { return C.GAS_ALARM; });
    chart.update();
  }

  SFD.charts = {
    init: init, render: render,
    resize: function () { if (chart) chart.resize(); },
    available: function () { return !!chart; }
  };
})();
