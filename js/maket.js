/* =========================================================
   maket.js - arsitektur 3D isometrik interaktif (CSS 3D).
   Kamera: putar (drag/keyboard), zoom (tombol, pinch, Ctrl+roda),
   preset sudut, inersia, terbang ke komponen, mode tur, layer.
   Hanya MEMBACA SFD.state; tidak mengirim perintah ke perangkat.
   Satu-satunya "aksi" adalah Simulasi alur, aktif hanya di Mode Demo.

   Renderer: model Blender (assets/models/maket.glb) lewat js/maket-gl.js.
   Bila WebGL/GLB gagal, tampil pesan error dan adegan CSS 3D lama
   (build/box/bill di bawah) dipakai sebagai cadangan, bukan halaman kosong.
   ========================================================= */
(function () {
  'use strict';
  const SFD = window.SFD, bus = SFD.bus, $ = SFD.$;

  /* ---------- Konfigurasi komponen (satu tempat untuk diubah) ---------- */
  const PARTS = {
    gas: { name: 'Sensor gas MQ-2', fn: 'Mengukur konsentrasi gas/asap di dalam rumah kayu.', pin: 'GPIO34 (ADC)', ds: 'V1 nilai gas, V4 alarm gas', at: [121, 228, 60], gz: 5.5, gv: { rot: 6, tilt: 48 },
      tour: 'Sensor MQ-2 berada di rumah kayu. Nilainya 0 sampai 4095; alarm gas ditentukan firmware ESP32 (V4).' },
    flame: { name: 'Sensor api', fn: 'Mendeteksi nyala api di dekat tiang. Aktif saat LOW.', pin: 'GPIO26', ds: 'V2 status api', at: [358, 212, 130], gz: 4, gv: { rot: 0, tilt: 32 },
      tour: 'Modul sensor api biru di ujung tiang putih. Saat api terdeteksi (V2 = 1) status berubah menjadi BAHAYA API.' },
    buzzer: { name: 'Buzzer', fn: 'Alarm suara saat ada api atau gas berbahaya.', pin: 'GPIO27', ds: 'V5 (opsional, belum ada di firmware)', at: [435, 155, 22], gz: 5, gv: { rot: -20, tilt: 38 },
      tour: 'Buzzer dikendalikan ESP32. Tampilan ini hanya indikasi mengikuti level gas/api, bukan status buzzer sebenarnya.' },
    lcd: { name: 'LCD 16x2', fn: 'Menampilkan nilai gas dan status di maket.', pin: 'I2C SDA 21, SCL 22', ds: 'Tidak ada (lokal)', at: [255, 15, 50], gz: 4, gv: { rot: 0, tilt: 34 },
      tour: 'LCD menempel di dinding belakang. Teks di tampilan ini hanya cerminan nilai gas dan status dari dashboard.' },
    pump: { name: 'Pompa air', fn: 'Menyemprotkan air saat api terdeteksi, lewat relay.', pin: 'GPIO25 (relay, aktif LOW)', ds: 'V0 perintah manual, V3 status pompa', at: [442, 274, 30], gz: 3.4, gv: { rot: 20, tilt: 40 },
      tour: 'Pompa mengalirkan air lewat selang ke tiang. Otomatis menyala 2 detik setelah api; maksimal 30 detik lalu jeda 10 detik.' }
  };
  const TOUR = ['gas', 'flame', 'buzzer', 'lcd', 'pump'];
  const PRESETS = { top: { rot: 0, tilt: 80 }, iso: { rot: 35, tilt: 58 }, front: { rot: 0, tilt: 68 } };
  const LIM = { tiltMin: 12, tiltMax: 85, zoomMin: 0.6, zoomMax: 2.4 };   // zoomMax naik ke 10 saat renderer GL aktif
  const HOME = { rot: -32, tilt: 32, zoom: .9 };

  const views = [];   // {scene, world, mini}
  let main = null;    // view utama
  let cam = Object.assign({ px: 0, py: 0, tgt: null }, HOME);   // tgt = titik pandang GL [x,y,z] atau null
  let focusId = null, tourIdx = -1, vals = {}, simTimer = null;
  let cur = null;     // world yang sedang dibangun
  let raf = 0, vx = 0; // inersia putar
  let gl = null, glMini = null, engine = 'css'; // renderer aktif: 'gl' (model Blender) atau 'css' (cadangan)

  /* ---------- Pembuat kubus ---------- */
  function face(cls, css) { const f = document.createElement('i'); f.className = 'f ' + cls; Object.assign(f.style, css); return f; }
  function box(o, mini) {
    const b = document.createElement('div');
    b.className = 'box' + (o.cls ? ' ' + o.cls : '');
    if (o.id) b.dataset.part = o.id;
    b.style.cssText = 'left:' + o.x + 'px;top:' + o.y + 'px;width:' + o.w + 'px;height:' + o.d + 'px;--c:' + o.c + ';transform:translateZ(' + (o.z || 0) + 'px);';
    if (o.shadow !== false) b.append(face('sh', { left: '-6px', top: '-6px', width: (o.w + 22) + 'px', height: (o.d + 22) + 'px' }));
    b.append(face('top', { width: o.w + 'px', height: o.d + 'px', transform: 'translateZ(' + o.h + 'px)' }));
    b.append(face('s-back', { width: o.w + 'px', height: o.h + 'px', transform: 'rotateX(90deg)' }));
    const fr = face('s-front', { top: o.d + 'px', width: o.w + 'px', height: o.h + 'px', transform: 'rotateX(90deg)' });
    if (o.front && !mini) { const t = document.createElement('span'); t.className = 'ftxt'; t.id = o.front; fr.append(t); }
    b.append(fr);
    b.append(face('s-left', { width: o.d + 'px', height: o.h + 'px', transform: 'rotateZ(90deg) rotateX(90deg)' }));
    b.append(face('s-right', { left: o.w + 'px', width: o.d + 'px', height: o.h + 'px', transform: 'rotateZ(90deg) rotateX(90deg)' }));
    cur.append(b);
    return b;
  }
  function bill(o) {
    const w = document.createElement('div');
    w.className = 'bill ' + (o.cls || '');
    w.style.cssText = 'left:' + o.x + 'px;top:' + o.y + 'px;transform:translateZ(' + (o.z || 0) + 'px);';
    const i = document.createElement('div');
    i.className = 'bill__in';
    if (o.html) i.innerHTML = o.html; // markup statis buatan sendiri
    if (o.style) i.style.cssText = o.style;
    if (o.id) w.dataset.part = o.id;
    w.append(i);
    cur.append(w);
    return w;
  }
  function tag(x, y, z, id, text) {
    const t = bill({ x: x, y: y, z: z, cls: 'tag', id: id });
    t.firstChild.append(Object.assign(document.createElement('span'), { className: 'tag__dot' }),
      Object.assign(document.createElement('b'), { textContent: text }),
      Object.assign(document.createElement('em'), { id: 'mk-v-' + id, textContent: '--' }));
    return t;
  }
  function plant(x, y, r) { bill({ x: x, y: y, z: 12, cls: 'plant', style: 'width:' + r * 2 + 'px;height:' + r * 2 + 'px' }); }

  const FLAME = '<svg viewBox="0 0 40 56" aria-hidden="true"><path d="M20 2c3 12 16 18 16 34a16 16 0 0 1-32 0c0-9 5-13 8-19 2 5 4 7 6 7-1-8 0-15 2-22z" fill="#F2A93B"/><path d="M20 24c2 8 9 11 9 20a9 9 0 0 1-18 0c0-6 5-9 9-20z" fill="#E74C3C"/><path d="M20 38c1 5 4 6 4 10a4 4 0 0 1-8 0c0-4 3-5 4-10z" fill="#FFE9A8"/></svg>';

  function build(world, mini) {
    cur = world; world.textContent = '';
    const B = function (o) { return box(o, mini); };
    B({ id: 'base', x: 0, y: 0, w: 520, d: 340, h: 12, c: '#F4F1EA' });
    B({ x: 24, y: 24, w: 170, d: 120, h: 2, z: 12, c: '#E4D8C4', cls: 'pebble', shadow: false });
    B({ x: 330, y: 24, w: 166, d: 96, h: 2, z: 12, c: '#E4D8C4', cls: 'pebble', shadow: false });
    B({ x: 0, y: 0, w: 520, d: 12, h: 58, z: 12, c: '#FFFFFF' });
    // gerigi pagar belakang
    for (let i = 0; i < 13; i++) B({ x: 6 + i * 40, y: 0, w: 22, d: 12, h: 10, z: 70, c: '#FFFFFF', shadow: false });
    B({ x: 0, y: 12, w: 12, d: 328, h: 34, z: 12, c: '#FFFFFF' });
    B({ x: 508, y: 12, w: 12, d: 328, h: 34, z: 12, c: '#FFFFFF' });
    B({ id: 'lcd', x: 190, y: 12, w: 130, d: 6, h: 30, z: 36, c: '#1D4E89', front: 'mk-lcd', shadow: false });
    B({ id: 'gas', x: 56, y: 176, w: 130, d: 104, h: 78, z: 12, c: '#DDBD8C', cls: 'wood' });
    // atap bertingkat (menyerupai atap segi lima maket)
    B({ x: 62, y: 182, w: 118, d: 92, h: 6, z: 90, c: '#C9A36E', shadow: false, cls: 'roof' });
    B({ x: 78, y: 194, w: 86, d: 68, h: 8, z: 96, c: '#D6B07A', shadow: false, cls: 'roof' });
    B({ x: 104, y: 214, w: 22, d: 22, h: 12, z: 104, c: '#2B2F36', shadow: false, cls: 'mq' });
    B({ x: 104, y: 214, w: 22, d: 22, h: 12, z: 16, c: '#2B2F36', shadow: false, cls: 'inner' });
    B({ x: 352, y: 214, w: 12, d: 12, h: 118, z: 12, c: '#FFFFFF' });
    B({ id: 'flame', x: 340, y: 208, w: 36, d: 8, h: 20, z: 122, c: '#2F6FE0', cls: 'sensor' });
    B({ id: 'pump', x: 404, y: 236, w: 76, d: 76, h: 34, z: 12, c: '#E9EEF1', cls: 'pump' });
    // selang melengkung dari pompa ke tiang
    B({ x: 364, y: 258, w: 40, d: 5, h: 5, z: 14, c: '#CFE3EC', shadow: false, cls: 'hose' });
    B({ x: 366, y: 258, w: 5, d: 5, h: 30, z: 14, c: '#CFE3EC', shadow: false, cls: 'hose' });
    B({ id: 'buzzer', x: 420, y: 140, w: 30, d: 30, h: 22, z: 12, c: '#25282E', cls: 'buzzer' });

    plant(34, 40, 18); plant(120, 110, 22); plant(170, 60, 16); plant(470, 50, 20); plant(430, 100, 14);
    plant(240, 300, 24); plant(300, 230, 18); plant(40, 310, 16); plant(210, 120, 12); plant(500, 300, 12);

    bill({ x: 358, y: 224, z: 150, cls: 'fx fx-fire', html: FLAME });
    bill({ x: 121, y: 225, z: 112, cls: 'fx fx-smoke', html: '<s></s><s></s><s></s>' });
    bill({ x: 358, y: 224, z: 126, cls: 'fx fx-water', html: '<s></s><s></s><s></s><s></s><s></s><s></s>' });
    bill({ x: 435, y: 155, z: 36, cls: 'fx fx-alarm', html: '<s></s><s></s>' });

    if (!mini) {
      tag(121, 225, 150, 'gas', PARTS.gas.name);
      tag(358, 224, 190, 'flame', PARTS.flame.name);
      tag(442, 274, 76, 'pump', PARTS.pump.name);
      tag(435, 155, 76, 'buzzer', PARTS.buzzer.name);
      tag(255, 15, 96, 'lcd', PARTS.lcd.name);
    }
  }

  /* ---------- Kamera ---------- */
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function stopInertia() { cancelAnimationFrame(raf); raf = 0; vx = 0; main.world.classList.remove('is-drag'); main.scene.classList.remove('is-drag'); }
  function applyCam() {
    if (gl) { gl.setCam(cam); return; }
    const w = main.world;
    w.style.setProperty('--rot', Math.round(cam.rot * 10) / 10 + 'deg');
    w.style.setProperty('--tilt', cam.tilt + 'deg');
    w.style.setProperty('--zoom', cam.zoom);
    w.style.setProperty('--px', cam.px + 'px');
    w.style.setProperty('--py', cam.py + 'px');
  }
  function setCam(c, opts) {
    stopInertia();
    if (c.rot != null) cam.rot = c.rot;
    if (c.tilt != null) cam.tilt = clamp(c.tilt, LIM.tiltMin, LIM.tiltMax);
    if (c.zoom != null) cam.zoom = clamp(c.zoom, LIM.zoomMin, LIM.zoomMax);
    if (c.px != null) cam.px = c.px;
    if (c.py != null) cam.py = c.py;
    if (!(opts && opts.keepPan) && c.px == null && cam.zoom <= 1.001) { cam.px = 0; cam.py = 0; cam.tgt = null; }
    applyCam();
  }
  function baseScale() { return parseFloat(getComputedStyle(main.world.parentNode).getPropertyValue('--s')) || 1; }
  function panFor(id, rot, tilt, zoom) {
    const a = PARTS[id].at, dx = a[0] - 260, dy = a[1] - 170, z = a[2];
    const r = rot * Math.PI / 180, t = tilt * Math.PI / 180, s = baseScale() * zoom;
    const x1 = dx * Math.cos(r) - dy * Math.sin(r), y1 = dx * Math.sin(r) + dy * Math.cos(r);
    return { px: Math.round(-s * x1), py: Math.round(-s * (y1 * Math.cos(t) - z * Math.sin(t))) };
  }
  function flyTo(id, zoom) {
    stopInertia();
    if (gl) {   // GL: pindah titik pandang ke jangkar komponen, zoom cukup dekat untuk melihat detail/interior
      const a = gl.anchor(id), v = PARTS[id].gv || {};
      cam.tgt = a; cam.zoom = (PARTS[id].gz || 4) * .6;
      if (v.rot != null) cam.rot = v.rot;
      if (v.tilt != null) cam.tilt = v.tilt;
      applyCam(); return;
    }
    const z = zoom || 1.7, p = panFor(id, cam.rot, cam.tilt, z);
    cam.zoom = z; cam.px = p.px; cam.py = p.py; applyCam();
  }
  function home() { stopInertia(); focusId && select(null, true); cam.px = 0; cam.py = 0; cam.tgt = null; setCam(HOME); }

  /* ---------- Render dari state ---------- */
  const LEVEL_TXT = { safe: 'Aman', gas: 'Peringatan gas', fire: 'BAHAYA API', offline: 'Perangkat offline', nodata: 'Data tidak tersedia' };
  function put(id, text) { const e = document.getElementById(id); if (e) SFD.setText(e, text); }

  function render(s) {
    if (!main) return;
    const live = s.level !== 'offline' && s.level !== 'nodata';
    const v = s.values, dash = '--';
    const gasTxt = !live || v.gas == null ? dash : String(v.gas);
    vals = {
      gas: gasTxt,
      flame: !live || v.flame == null ? dash : v.flame === 1 ? 'Api!' : 'Tidak ada',
      pump: !live || v.pump == null ? dash : v.pump === 1 ? 'ON' : 'OFF',
      buzzer: !live ? dash : (s.level === 'fire' || s.level === 'gas') ? 'Aktif' : 'Diam',
      lcd: live ? 'Gas ' + gasTxt : dash
    };
    const glState = { level: s.level, pump: live && v.pump === 1, alarm: live && (s.level === 'fire' || s.level === 'gas') };
    gl && gl.setState(glState); glMini && glMini.setState(glState);
    views.forEach(function (vw) {
      const sc = vw.scene;
      sc.dataset.level = s.level; sc.dataset.mode = s.mode;
      sc.dataset.pump = String(live && v.pump === 1);
      sc.dataset.alarm = String(live && (s.level === 'fire' || s.level === 'gas'));
    });
    SFD.setText($('#mk-level'), LEVEL_TXT[s.level] || '--');
    $('#mk-demo').hidden = s.mode !== 'demo';
    $('#mk-off').hidden = live;
    SFD.setText($('#mk-off-msg'), s.level === 'offline'
      ? 'ESP32 tidak terhubung ke Blynk. Kondisi maket tidak dapat dipastikan.'
      : 'Belum ada data yang valid. Kondisi maket tidak ditampilkan.');
    Object.keys(vals).forEach(function (k) { put('mk-v-' + k, vals[k]); put('mk-l-' + k, vals[k]); });
    const lcdTxt = live ? 'Gas:' + gasTxt + ' ' + (v.flame === 1 ? 'API!' : v.gasAlarm === 1 ? 'GAS!' : 'AMAN') : '----';
    put('mk-lcd', lcdTxt);
    gl && gl.setLcd(lcdTxt); glMini && glMini.setLcd(lcdTxt);
    $('#mk-list').dataset.stale = String(!!s.stale);
    const sim = $('#mk-sim');
    sim.disabled = s.mode !== 'demo';
    sim.title = s.mode === 'demo' ? 'Jalankan simulasi alur api -> alarm -> pompa' : 'Hanya tersedia di Mode Demo';
    if (s.mode !== 'demo' && simTimer) stopSim();
    put('mk-d-val', focusId ? vals[focusId] : '--');
    // ringkasan mini di dashboard
    put('mk-mini-level', LEVEL_TXT[s.level] || '--');
  }

  /* ---------- Fokus, detail, tooltip ---------- */
  function select(id, silent) {
    focusId = id && focusId === id && !silent ? null : id;
    main.scene.dataset.focus = focusId || '';
    gl && gl.setFocus(focusId);
    main.scene.querySelectorAll('[data-part]').forEach(function (e) { e.classList.toggle('is-focus', !!focusId && e.dataset.part === focusId); });
    document.querySelectorAll('#mk-list [data-focus]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.focus === focusId)); });
    const d = $('#mk-detail');
    d.hidden = !focusId;
    if (focusId) {
      const p = PARTS[focusId];
      SFD.setText($('#mk-d-name'), p.name); SFD.setText($('#mk-d-fn'), p.fn);
      SFD.setText($('#mk-d-pin'), p.pin); SFD.setText($('#mk-d-ds'), p.ds);
      SFD.setText($('#mk-d-val'), vals[focusId] || '--');
      if (!silent) flyTo(focusId);
    } else if (!silent) { cam.px = 0; cam.py = 0; cam.tgt = null; setCam({ rot: HOME.rot, tilt: HOME.tilt, zoom: HOME.zoom }); }
  }
  function showTip(e, id) {
    const t = $('#mk-tip'), p = PARTS[id];
    if (!p) { t.hidden = true; return; }
    SFD.setText(t, p.name + ' · ' + (vals[id] || '--') + ' — ' + p.fn);
    const r = main.scene.getBoundingClientRect();
    t.style.left = clamp(e.clientX - r.left + 14, 8, r.width - 250) + 'px';
    t.style.top = clamp(e.clientY - r.top + 14, 8, r.height - 70) + 'px';
    t.hidden = false;
  }

  /* ---------- Tur ---------- */
  function tourShow(i) {
    tourIdx = i;
    const box_ = $('#mk-tour');
    box_.hidden = i < 0;
    $('#mk-tour-btn').setAttribute('aria-pressed', String(i >= 0));
    if (i < 0) { select(null, true); home(); return; }
    const id = TOUR[i];
    select(id, true);
    SFD.setText($('#mk-tour-step'), 'Langkah ' + (i + 1) + ' dari ' + TOUR.length);
    SFD.setText($('#mk-tour-title'), PARTS[id].name);
    SFD.setText($('#mk-tour-text'), PARTS[id].tour);
    $('#mk-tour-prev').disabled = i === 0;
    SFD.setText($('#mk-tour-next'), i === TOUR.length - 1 ? 'Selesai' : 'Lanjut');
    flyTo(id, 1.9);
  }

  /* ---------- Simulasi alur (Mode Demo saja) ---------- */
  function stopSim() { clearTimeout(simTimer); simTimer = null; SFD.setText($('#mk-sim'), 'Simulasi alur'); }
  function startSim() {
    if (SFD.state.data.mode !== 'demo') return;
    if (simTimer) { stopSim(); return; }
    SFD.setText($('#mk-sim'), 'Hentikan simulasi');
    SFD.demo.setScenario('api');
    simTimer = setTimeout(function () { SFD.demo.setScenario('pulih'); simTimer = setTimeout(stopSim, 6000); }, 9000);
  }

  /* ---------- Input ---------- */
  function bindInput() {
    const sc = main.scene, ptrs = new Map();
    let moved = 0, pinch0 = 0, z0 = 1, lastT = 0;
    const reduce = SFD.reducedMotion;

    function drag(on) { main.world.classList.toggle('is-drag', on); sc.classList.toggle('is-drag', on); }
    function inertia() {
      if (Math.abs(vx) < 0.02) { drag(false); return; }
      cam.rot += vx; vx *= 0.93; applyCam(); raf = requestAnimationFrame(inertia);
    }
    sc.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button,a')) return;
      cancelAnimationFrame(raf);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, pan: !!gl && (e.button === 2 || e.shiftKey) });
      moved = 0; vx = 0; lastT = e.timeStamp;
      if (ptrs.size === 2) { const a = Array.from(ptrs.values()); pinch0 = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y); z0 = cam.zoom; }
    });
    window.addEventListener('pointermove', function (e) {
      const p = ptrs.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX; p.y = e.clientY;
      if (ptrs.size === 2) {
        const a = Array.from(ptrs.values()), d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y);
        if (pinch0) { setCam({ zoom: z0 * d / pinch0 }, { keepPan: true }); drag(true); }
        moved += 10; return;
      }
      moved += Math.abs(dx) + Math.abs(dy);
      if (moved > 6 && p.pan) { drag(true); cam.tgt = gl.pan(dx, dy, cam.tgt); applyCam(); return; }   // geser titik pandang (GL)
      if (moved > 6) {
        drag(true);
        cam.rot += dx * 0.4; cam.tilt = clamp(cam.tilt - dy * 0.25, LIM.tiltMin, LIM.tiltMax);
        vx = dx * 0.4 * (16 / Math.max(8, e.timeStamp - lastT)); lastT = e.timeStamp;
        applyCam();
      }
    });
    function up(e) {
      if (!ptrs.delete(e.pointerId)) return;
      if (ptrs.size === 0) {
        if (moved > 6 && !reduce() && Math.abs(vx) > 0.3) { vx = clamp(vx, -6, 6); raf = requestAnimationFrame(inertia); } else drag(false);
      }
    }
    window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);

    sc.addEventListener('click', function (e) {
      if (moved > 6) { moved = 0; return; }
      const id = partAt(e);
      if (id && id !== 'base') select(id);
    });
    sc.addEventListener('contextmenu', function (e) { if (gl) e.preventDefault(); });
    sc.addEventListener('dblclick', function () { tourIdx >= 0 ? tourShow(-1) : home(); });
    sc.addEventListener('wheel', function (e) {
      if (!e.ctrlKey) return; // gulir halaman tetap normal
      e.preventDefault(); setCam({ zoom: cam.zoom * (e.deltaY < 0 ? 1.1 : 0.9) }, { keepPan: true });
    }, { passive: false });
    // komponen di bawah kursor: label DOM, atau raycast ke model GL
    function partAt(e) {
      const p = e.target.closest('[data-part]');
      return p ? p.dataset.part : (gl && e.target === gl.canvas ? gl.pick(e.clientX, e.clientY) : null);
    }
    let hoverT = 0;
    sc.addEventListener('pointerover', function (e) {
      if (e.pointerType !== 'mouse') return;
      showTip(e, partAt(e));
    });
    sc.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      if (gl) {   // raycast dibatasi ~16x/detik
        if (e.timeStamp - hoverT < 60) return;
        hoverT = e.timeStamp;
        const id = ptrs.size ? null : partAt(e);
        showTip(e, id); sc.style.cursor = id ? 'pointer' : '';
        return;
      }
      if ($('#mk-tip').hidden) return;
      const p = e.target.closest('[data-part]');
      if (p && !ptrs.size) showTip(e, p.dataset.part); else $('#mk-tip').hidden = true;
    });
    sc.addEventListener('pointerleave', function () { $('#mk-tip').hidden = true; });

    sc.addEventListener('keydown', function (e) {
      const k = e.key, map = {
        ArrowLeft: function () { setCam({ rot: cam.rot - 15 }, { keepPan: true }); },
        ArrowRight: function () { setCam({ rot: cam.rot + 15 }, { keepPan: true }); },
        ArrowUp: function () { setCam({ tilt: cam.tilt + 5 }, { keepPan: true }); },
        ArrowDown: function () { setCam({ tilt: cam.tilt - 5 }, { keepPan: true }); },
        '+': function () { setCam({ zoom: cam.zoom * 1.2 }, { keepPan: true }); },
        '=': function () { setCam({ zoom: cam.zoom * 1.2 }, { keepPan: true }); },
        '-': function () { setCam({ zoom: cam.zoom / 1.2 }, { keepPan: true }); },
        '0': home, Escape: function () { tourIdx >= 0 ? tourShow(-1) : (focusId && select(null)); }
      };
      if (map[k]) { e.preventDefault(); map[k](); }
    });
  }

  function init() {
    const world = $('#mk-world'), scene = $('#mk-scene');
    if (!world || !scene) return;
    main = { scene: scene, world: world }; views.push(main);
    applyCam();

    // tombol kamera
    $('#mk-left').addEventListener('click', function () { setCam({ rot: cam.rot - 30 }, { keepPan: true }); });
    $('#mk-right').addEventListener('click', function () { setCam({ rot: cam.rot + 30 }, { keepPan: true }); });
    $('#mk-zin').addEventListener('click', function () { setCam({ zoom: cam.zoom * 1.25 }, { keepPan: true }); });
    $('#mk-zout').addEventListener('click', function () { setCam({ zoom: cam.zoom / 1.25 }, { keepPan: true }); });
    $('#mk-reset').addEventListener('click', function () { tourIdx >= 0 && tourShow(-1); home(); });
    document.querySelectorAll('[data-preset]').forEach(function (b) {
      b.addEventListener('click', function () { const p = PRESETS[b.dataset.preset]; select(null, true); cam.px = 0; cam.py = 0; setCam({ rot: p.rot, tilt: p.tilt, zoom: 1 }); });
    });
    // daftar komponen + detail
    document.querySelectorAll('#mk-list [data-focus]').forEach(function (b) { b.addEventListener('click', function () { select(b.dataset.focus); }); });
    $('#mk-d-close').addEventListener('click', function () { select(null); });
    // layer
    [['mk-ly-label', 'labels'], ['mk-ly-fx', 'fx'], ['mk-ly-xray', 'xray']].forEach(function (a) {
      const c = document.getElementById(a[0]);
      c.addEventListener('change', function () {
        main.scene.dataset[a[1]] = c.checked ? 'on' : 'off';
        if (gl && a[1] !== 'labels') { const l = {}; l[a[1]] = c.checked; gl.setLayers(l); }
      });
    });
    // tur + simulasi
    $('#mk-tour-btn').addEventListener('click', function () { tourIdx >= 0 ? tourShow(-1) : tourShow(0); });
    $('#mk-tour-prev').addEventListener('click', function () { tourShow(Math.max(0, tourIdx - 1)); });
    $('#mk-tour-next').addEventListener('click', function () { tourIdx >= TOUR.length - 1 ? tourShow(-1) : tourShow(tourIdx + 1); });
    $('#mk-tour-stop').addEventListener('click', function () { tourShow(-1); });
    $('#mk-sim').addEventListener('click', startSim);
    bindInput();

    // mini-view di Dashboard
    const mw = $('#mk-mini-world'), ms = $('#mk-mini');
    if (mw && ms) { miniEl = { scene: ms, world: mw, mini: true }; views.push(miniEl); ms.addEventListener('click', function () { location.hash = '#/maket'; }); }
    $('#mk-retry').addEventListener('click', function () { startRenderer(); });

    // jeda animasi saat tab tidak terlihat; adegan mini hanya jalan di Dashboard
    document.addEventListener('visibilitychange', function () { document.body.classList.toggle('mk-paused', document.hidden); });

    bus.on('state', render);
    bus.on('mode', function () { if (simTimer) stopSim(); });
    render(SFD.state.data);
    startRenderer();
  }

  /* ---------- Pemilihan renderer: model Blender (GL) atau cadangan CSS 3D ---------- */
  let miniEl = null;
  const ERR_HINT = {
    webgl: 'Peramban atau perangkat tidak mendukung WebGL. Aktifkan akselerasi perangkat keras, atau pakai peramban lain.',
    script: 'File pustaka 3D tidak terunduh. Periksa koneksi lalu coba lagi.',
    model: 'File model 3D tidak terunduh atau rusak. Periksa koneksi lalu coba lagi.'
  };
  function startRenderer() {
    const load = $('#mk-load'), err = $('#mk-err');
    err.hidden = true; load.hidden = false;
    SFD.setText(load, 'Memuat model 3D...');
    if (gl) { gl.dispose(); gl = null; }
    if (glMini) { glMini.dispose(); glMini = null; }
    main.world.textContent = ''; if (miniEl) miniEl.world.textContent = '';
    LIM.zoomMax = 2.4; main.scene.dataset.engine = 'loading';
    SFD.maketGL.createView(main.world, {}).then(function (v) {
      gl = v; engine = 'gl'; LIM.zoomMax = 10;
      main.scene.dataset.engine = 'gl';
      gl.addLabels(PARTS);
      load.hidden = true;
      cam = Object.assign({ px: 0, py: 0, tgt: null }, HOME); gl.setCam(cam, true);
      render(SFD.state.data);
      if (miniEl) {
        SFD.maketGL.createView(miniEl.world, { mini: true }).then(function (m) {
          glMini = m; miniEl.scene.dataset.engine = 'gl'; m.setCam({ rot: 35, tilt: 52, zoom: 1.05, tgt: null }, true); render(SFD.state.data);
        }).catch(function () { legacyMini(); });
      }
    }).catch(function (e) {
      if (!e.code && window.console) console.error('[maket] renderer GL gagal:', e);
      engine = 'css'; gl = null; LIM.zoomMax = 2.4;
      main.scene.dataset.engine = 'css';
      build(main.world, false); legacyMini(); applyCam();
      load.hidden = true;
      SFD.setText($('#mk-err-msg'), (e.message || 'Kesalahan tidak dikenal.') + ' ' + (ERR_HINT[e.code] || 'Menampilkan tampilan sederhana (CSS 3D).') + ' Tampilan sederhana ditampilkan sebagai cadangan.');
      err.hidden = false;
      render(SFD.state.data);
    });
  }
  function legacyMini() { if (miniEl) { miniEl.scene.dataset.engine = 'css'; build(miniEl.world, true); } }

  // info(): snapshot baca-saja untuk tes/debug; tidak mengubah apa pun.
  SFD.maket = {
    init: init,
    info: function () {
      return { engine: engine, cam: Object.assign({}, cam), focus: focusId, tour: tourIdx, sim: !!simTimer,
        project: function (id) { return gl ? gl.project(id) : null; } };
    }
  };
})();
