/* =========================================================
   history.js - log aktivitas (LocalStorage) + halaman Riwayat.

   Entri log memuat field "src" ('real' atau 'demo'). Halaman
   Riwayat hanya menampilkan entri sesuai mode aktif, sehingga
   simulasi tidak pernah bercampur dengan data perangkat nyata.
   ========================================================= */
(function () {
  'use strict';
  const SFD = window.SFD, C = SFD.CONFIG, bus = SFD.bus;

  const TYPES = {
    fire_on:        { group: 'api',       icon: 'flame',          sev: 'danger',  label: 'Api terdeteksi' },
    fire_off:       { group: 'api',       icon: 'shield-check',   sev: 'success', label: 'Api tidak terdeteksi' },
    gas_over:       { group: 'gas',       icon: 'triangle-alert', sev: 'warning', label: 'Gas melewati ambang' },
    gas_alarm_on:   { group: 'gas',       icon: 'siren',          sev: 'warning', label: 'Alarm gas aktif' },
    gas_alarm_off:  { group: 'gas',       icon: 'shield-check',   sev: 'success', label: 'Alarm gas nonaktif' },
    pump_on:        { group: 'pompa',     icon: 'droplets',       sev: 'info',    label: 'Pompa ON' },
    pump_off:       { group: 'pompa',     icon: 'droplets',       sev: 'info',    label: 'Pompa OFF' },
    device_online:  { group: 'perangkat', icon: 'wifi',           sev: 'success', label: 'Perangkat online' },
    device_offline: { group: 'perangkat', icon: 'wifi-off',       sev: 'danger',  label: 'Perangkat offline' },
    cmd_ok:         { group: 'perintah',  icon: 'circle-check',   sev: 'success', label: 'Perintah manual berhasil' },
    cmd_fail:       { group: 'perintah',  icon: 'circle-x',       sev: 'danger',  label: 'Perintah manual gagal' }
  };
  const TOAST_TYPE = { danger: 'danger', warning: 'warning', success: 'success', info: 'info' };

  let ui = {};

  function all() { return SFD.storage.get('log', []); }

  function add(entry) {
    const t = TYPES[entry.type];
    if (!t) return null;
    const e = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      ts: Date.now(),
      src: SFD.state.data.mode,
      type: entry.type,
      detail: String(entry.detail || '').slice(0, 240)
    };
    const list = all();
    list.unshift(e);
    if (list.length > C.LOG_MAX) list.length = C.LOG_MAX;
    SFD.storage.set('log', list);
    bus.emit('log', e);
    SFD.toast(t.label + (e.detail ? ': ' + e.detail : ''), TOAST_TYPE[t.sev], t.sev === 'info' ? 2800 : 4500);
    return e;
  }

  function forMode(mode) { return all().filter(function (e) { return e.src === mode; }); }
  function recent(n) { return forMode(SFD.state.data.mode).slice(0, n); }

  /* ---------- Render ---------- */
  function render() {
    if (!ui.list) return;
    const mode = SFD.state.data.mode;
    const q = ui.search.value.trim().toLowerCase();
    const group = ui.filter.value;
    const base = forMode(mode);
    const rows = base.filter(function (e) {
      const t = TYPES[e.type];
      if (!t) return false;
      if (group !== 'all' && t.group !== group) return false;
      if (q && (t.label + ' ' + e.detail).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });

    SFD.setText(ui.scope, mode === 'demo'
      ? 'Menampilkan riwayat simulasi (Mode Demo). Riwayat perangkat nyata tidak ditampilkan di sini.'
      : 'Menampilkan kejadian dari perangkat nyata yang tercatat di browser ini.');
    SFD.setText(ui.count, rows.length + ' kejadian' + (rows.length !== base.length ? ' (dari ' + base.length + ' total)' : ''));
    ui.clear.lastChild.textContent = ' Hapus riwayat ' + (mode === 'demo' ? 'demo' : 'perangkat');
    ui.clear.disabled = base.length === 0;

    ui.list.replaceChildren();
    rows.forEach(function (e, i) {
      const t = TYPES[e.type];
      const li = SFD.el('li', { class: 'tl-item', 'data-sev': t.sev, style: 'animation-delay:' + Math.min(i, 12) * 25 + 'ms' },
        SFD.el('div', { class: 'tl-dot' }, SFD.el('i', { 'data-lucide': t.icon })),
        SFD.el('div', { class: 'tl-body' },
          SFD.el('div', { class: 'tl-title' }, t.label, e.src === 'demo' ? SFD.el('span', { class: 'badge badge--demo' }, 'DEMO') : null),
          e.detail ? SFD.el('div', { class: 'tl-detail' }, e.detail) : null,
          SFD.el('div', { class: 'tl-time' }, SFD.fmt.time(e.ts) + ' · ' + SFD.fmt.date(e.ts))));
      ui.list.append(li);
    });

    const empty = rows.length === 0;
    ui.empty.hidden = !empty;
    ui.emptyText.textContent = base.length === 0 ? 'Belum ada kejadian tercatat.' : 'Tidak ada kejadian yang cocok dengan filter atau pencarian.';
    SFD.icons();
  }

  async function clearLog() {
    const mode = SFD.state.data.mode;
    const n = forMode(mode).length;
    if (!n) return;
    const ok = await SFD.confirm({
      title: 'Hapus riwayat?',
      message: n + ' kejadian ' + (mode === 'demo' ? 'simulasi' : 'perangkat') + ' akan dihapus permanen dari browser ini.',
      confirmText: 'Hapus', danger: true
    });
    if (!ok) return;
    SFD.storage.set('log', all().filter(function (e) { return e.src !== mode; }));
    render();
    SFD.toast('Riwayat dihapus.', 'success');
    bus.emit('log');
  }

  function init() {
    ui = {
      list: SFD.$('#log-list'), search: SFD.$('#log-search'), filter: SFD.$('#log-filter'), count: SFD.$('#log-count'),
      clear: SFD.$('#btn-log-clear'), empty: SFD.$('#log-empty'), emptyText: SFD.$('#log-empty-text'), scope: SFD.$('#log-scope')
    };
    ui.search.addEventListener('input', render);
    ui.filter.addEventListener('change', render);
    ui.clear.addEventListener('click', clearLog);
    bus.on('log', render);
    bus.on('mode', render);
    render();
  }

  SFD.history = { init: init, add: add, recent: recent, TYPES: TYPES, render: render };
})();
