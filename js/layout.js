/* Dashboard layar penuh: maket 3D di kiri, kontrol dan komponen di kanan. */
(function () {
  const q = s => document.querySelector(s);
  const el = (tag, cls, html) => { const e = document.createElement(tag); e.className = cls || ''; e.innerHTML = html || ''; return e; };
  const page = q('#page-dashboard'), old = q('#dash-body'), view = q('#mk-scene').parentNode, list = q('#mk-list');
  const home = el('div', 'fd'), stage = el('div', 'fd__stage'), side = el('aside', 'fd__side');

  stage.append(view,
    el('div', 'fd__brand', '<img src="assets/icons/favicon.svg" alt="" width="52" height="52"><div><h1>Fire Detection</h1><p>System monitoring</p><span class="fd__online" id="fd-online">Menyambung…</span></div>'),
    el('div', 'fd__info', '<div class="fd__glass"><small>Gas 5 menit terakhir</small><svg id="fd-spark" viewBox="0 0 120 36" aria-hidden="true"><polyline/></svg></div><div class="fd__glass" id="fd-status"><small>Status</small><b>--</b></div>'),
    el('a', 'fd__glass fd__setting', '<b>Setting</b><span>Threshold, koneksi, dan Blynk</span>'),
    el('button', 'fd__glass fd__full', '⛶'));
  stage.querySelector('.fd__setting').href = '#/pengaturan';
  const full = stage.querySelector('.fd__full'); full.type = 'button'; full.setAttribute('aria-label', 'Layar penuh');
  full.onclick = () => document.fullscreenElement ? document.exitFullscreen() : stage.requestFullscreen && stage.requestFullscreen();

  const mode = el('div', 'fd__glass fd__mode', '<span>Mode:</span><button type="button" data-t="dark">☾ Gelap</button><button type="button" data-t="light">☀ Terang</button>');
  mode.onclick = e => { const t = e.target.dataset.t; if (t && document.documentElement.dataset.theme !== t) q('#btn-theme').click(); };

  const ctl = el('section', 'fd__glass', '<h2>Kontrol manual</h2>');
  [['buzzer', 'Buzzer', 'Buzzer switch'], ['pump', 'Pompa', 'Pompa air']].forEach(c => {
    const row = el('div', 'fd__row', '<div><b>' + c[1] + '</b><small>' + c[2] + '</small></div>'), sw = el('div', 'fd__switch');
    sw.append(q('#btn-' + c[0] + '-off'), q('#btn-' + c[0] + '-on'));
    row.append(sw); ctl.append(row);
  });
  ctl.append(q('#ctl-hint'));

  const info = el('section', 'fd__glass', '<h2>Keterangan komponen</h2>');
  const rows = [['esp', '▣', 'ESP32 DevKit'], ['gas', '⚙', 'Sensor MQ2 (asap/gas)'], ['flame', '🔥', 'Flame sensor (api)'], ['pump', '🚰', 'Mini pump DC'], ['buzzer', '🔔', 'Buzzer alarm'], ['lcd', '🖥', 'LCD 16x2 I2C'], ['relay', '🔌', 'Modul relay']];
  rows.forEach(r => info.append(el('div', 'fd__part', '<i aria-hidden="true">' + r[1] + '</i><div><b>' + r[2] + '</b><small id="fd-' + r[0] + '">--</small></div>')));

  const nav = el('nav', 'fd__nav', '<a href="#/monitoring">Monitoring</a><a href="#/riwayat">Riwayat</a><a href="#/tentang">Tentang</a>');
  const btn = el('button', 'fd__glass', 'Tampilkan fitur sebelumnya'); btn.type = 'button';
  side.append(mode, ctl, info, btn, nav);

  const box = el('div', 'slider', '<button type="button" class="btn" aria-label="Geser ke kiri">&#8249;</button><button type="button" class="btn" aria-label="Geser ke kanan">&#8250;</button>');
  const track = el('div', 'slider__track'); box.hidden = true;
  old.querySelectorAll('article.card').forEach(c => { c.classList.remove('reveal'); track.append(c); });
  box.insertBefore(track, box.lastElementChild); old.remove(); track.id = 'dash-body';
  btn.onclick = () => { box.hidden = !box.hidden; btn.textContent = box.hidden ? 'Tampilkan fitur sebelumnya' : 'Sembunyikan fitur sebelumnya'; if (!box.hidden) box.scrollIntoView({ behavior: 'smooth' }); };
  box.firstElementChild.onclick = () => track.scrollBy({ left: -340, behavior: 'smooth' });
  box.lastElementChild.onclick = () => track.scrollBy({ left: 340, behavior: 'smooth' });

  home.append(stage, side);
  list.hidden = true; q('.mk-mini').remove(); q('#page-dashboard .page-head').remove();
  page.append(home, list, box);

  /* Teks status hanya mencerminkan data; tanpa data tampil "--". */
  const hist = [], pick = (v, a, b) => v === 1 ? a : v === 0 ? b : '--';
  window.SFD.bus.on('state', s => {
    const v = s.values, ok = s.level !== 'nodata' && s.level !== 'offline';
    const set = (id, t) => { q('#fd-' + id).textContent = t; };
    const on = s.mode === 'demo' ? 'Mode demo' : ok ? 'System online' : s.online === false ? 'System offline' : 'Belum terhubung';
    set('online', on); q('#fd-online').dataset.ok = ok;
    q('#fd-status').dataset.level = s.level;
    q('#fd-status b').textContent = { safe: 'AMAN', gas: 'BAHAYA GAS', fire: 'BAHAYA API', offline: 'OFFLINE' }[s.level] || '--';
    set('esp', ok ? 'Terhubung' : s.online === false ? 'Terputus' : '--');
    set('gas', ok && v.gas !== null ? v.gas + ' dari 4095' : '--');
    set('flame', ok ? pick(v.flame, 'Api terdeteksi', 'Tidak terdeteksi') : '--');
    set('pump', ok ? pick(v.pump, 'Aktif', 'Nonaktif') : '--');
    set('buzzer', ok ? pick(v.buzzerCmd, 'Aktif (manual)', 'Manual nonaktif') : '--');
    set('lcd', 'Menampilkan status di maket'); set('relay', 'Saklar pompa (GPIO25)');
    if (ok && v.gas !== null) { hist.push(v.gas); if (hist.length > 100) hist.shift();
      q('#fd-spark polyline').setAttribute('points', hist.map((g, i) => (i * 120 / Math.max(1, hist.length - 1)) + ',' + (34 - g / 4095 * 32)).join(' ')); }
  });
})();
/* Baris komponen di panel kanan juga memicu zoom; ditekan lagi untuk kembali. */
['gas', 'flame', 'pump', 'buzzer', 'lcd'].forEach(id => {
  const row = document.querySelector('#fd-' + id).closest('.fd__part');
  const zoom = () => document.querySelector('#mk-list [data-focus="' + id + '"]').click();
  row.tabIndex = 0; row.setAttribute('role', 'button'); row.classList.add('fd__part--zoom');
  row.addEventListener('click', zoom);
  row.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); zoom(); } });
});
