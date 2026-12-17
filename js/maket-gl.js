/* =========================================================
   maket-gl.js - renderer WebGL untuk Maket 3D (model Blender .glb).
   Hanya adaptor tampilan: dipanggil oleh maket.js, yang tetap memegang
   kamera, input, panel, tur, dan simulasi. Modul ini TIDAK membaca
   perangkat dan TIDAK mengirim perintah; ia hanya menerima status
   tampilan (level, pompa, alarm) dari maket.js yang membaca SFD.state.

   Model: assets/models/maket.glb (dibuat oleh blender/build_maket.py).
   Pustaka: assets/vendor/three-sfd.min.js (three.js, dimuat saat dibutuhkan).
   Kegagalan apa pun ditolak sebagai Error dengan properti `code`:
   'webgl' | 'script' | 'model' supaya maket.js menampilkan pesan yang jelas.
   ========================================================= */
(function () {
  'use strict';
  const SFD = window.SFD;
  const LIB = 'assets/vendor/three-sfd.min.js';
  const MODEL = 'assets/models/maket.glb';
  const FOCUS_ADD = [0.14, 0.07, 0.0];
  const HOUSE = [1.15, -0.75];            // pusat rumah (x, z) dalam koordinat three (Y-up)
  const DEF_TGT = [0, 0.25, 0];
  let T = null, loading = null;

  function fail(code, msg, cause) { const e = new Error(msg); e.code = code; e.cause = cause; return e; }

  function hasWebGL() {
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (_) { return false; }
  }
  function loadScript(src) {
    return new Promise(function (res, rej) {
      const s = document.createElement('script');
      s.src = src; s.onload = res;
      s.onerror = function () { rej(fail('script', 'Pustaka 3D (' + src + ') tidak dapat dimuat.')); };
      document.head.append(s);
    });
  }

  /* Muat pustaka + model sekali; hasil di-cache. progress(0..1) opsional. */
  function load(progress) {
    if (loading) return loading;
    loading = (function () {
      if (!hasWebGL()) return Promise.reject(fail('webgl', 'Peramban ini tidak mendukung WebGL.'));
      return (window.SFDTHREE ? Promise.resolve() : loadScript(LIB)).then(function () {
        T = window.SFDTHREE;
        return new Promise(function (res, rej) {
          new T.GLTFLoader().load(MODEL, res, function (e) { if (progress && e.total) progress(e.loaded / e.total); },
            function (err) { rej(fail('model', 'Model ' + MODEL + ' gagal dimuat atau rusak' + (err && err.message ? ' (' + err.message + ')' : '') + '.', err)); });
        });
      });
    })();
    loading.catch(function () { loading = null; });   // boleh dicoba ulang
    return loading;
  }

  /* ---------- tekstur canvas kecil untuk efek ---------- */
  function canvasTex(w, h, draw) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
  }
  function radial(stops) {
    return canvasTex(64, 64, function (g) {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      stops.forEach(function (s) { r.addColorStop(s[0], s[1]); });
      g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    });
  }
  function flameTex() {
    return canvasTex(96, 128, function (g) {
      function drop(cx, top, bot, w, col) {
        g.fillStyle = col; g.beginPath(); g.moveTo(cx, top);
        g.bezierCurveTo(cx + w * 0.2, top + (bot - top) * 0.35, cx + w, top + (bot - top) * 0.45, cx + w, bot - w * 0.9);
        g.arc(cx, bot - w * 0.9, w, 0, Math.PI, false);
        g.bezierCurveTo(cx - w, top + (bot - top) * 0.45, cx - w * 0.2, top + (bot - top) * 0.35, cx, top); g.fill();
      }
      g.shadowColor = 'rgba(255,140,30,.8)'; g.shadowBlur = 10;
      drop(48, 6, 122, 38, '#F2A93B'); g.shadowBlur = 0;
      drop(48, 38, 122, 26, '#E74C3C'); drop(48, 70, 122, 13, '#FFE9A8');
    });
  }
  function ringTex() {
    return canvasTex(128, 128, function (g) {
      g.strokeStyle = '#E5484D'; g.lineWidth = 8; g.beginPath(); g.arc(64, 64, 54, 0, 6.2832); g.stroke();
    });
  }

  /* ================================================================
     createView(host, opts) -> view
     host : elemen tempat <canvas> dipasang. opts.mini : tampilan ringkas dashboard.
     ================================================================ */
  function createView(host, opts) {
    opts = opts || {};
    const mini = !!opts.mini;
    return load().then(function (gltf) { return build(gltf, host, mini, opts); });
  }

  function build(gltf, host, mini, opts) {
    const reduce = SFD.reducedMotion;
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'default' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mini ? 1.5 : 2));
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.78;
    renderer.setClearColor(0x000000, 0);
    if (!mini) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap; }
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const canvas = renderer.domElement;
    canvas.className = 'mk__canvas';
    canvas.setAttribute('aria-hidden', 'true');
    host.textContent = '';
    host.append(canvas);

    const scene = new T.Scene();
    const pm = new T.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new T.RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.5;
    scene.add(new T.HemisphereLight(0xffffff, 0xcdbfa6, 0.45));
    const sun = new T.DirectionalLight(0xfff3e0, 1.45);
    sun.position.set(4, 7.5, 5);
    if (!mini) {
      sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
      Object.assign(sun.shadow.camera, { left: -4.2, right: 4.2, top: 4.2, bottom: -4.2, near: 1, far: 20 });
      sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
    }
    scene.add(sun);
    const warm = new T.PointLight(0xffe2b0, 0.9, 3.2, 1.4);
    warm.position.set(HOUSE[0], 0.75, HOUSE[1] + 0.25);
    scene.add(warm);

    /* ---------- model (klon per tampilan supaya material tidak dibagi) ---------- */
    const root = gltf.scene.clone(true);
    scene.add(root);
    const meshes = [], byPart = {}, shell = [], anchors = {};
    let lcdMesh = null;
    root.traverse(function (o) {
      if (/^(anchor|fx)_/.test(o.name)) { const p = new T.Vector3(); o.getWorldPosition(p); anchors[o.name] = p; }
    });
    root.updateMatrixWorld(true);
    Object.keys(anchors).forEach(function (k) { const o = root.getObjectByName(k); o.getWorldPosition(anchors[k]); });
    (function walk(o, part, isShell, core) {
      if (o.userData && o.userData.part) { part = o.userData.part; if (/^part_/.test(o.name)) core = true; }
      if (o.name === 'grp_roof' || o.name === 'grp_walls') isShell = true;
      if (o.isMesh) {
        o.material = o.material.clone();
        const m = o.material;
        ['map', 'normalMap', 'emissiveMap'].forEach(function (k) { if (m[k]) m[k].anisotropy = aniso; });
        m.userData.baseEm = m.emissive ? m.emissive.clone() : new T.Color(0);
        m.userData.baseOpacity = m.opacity;
        if (/^M_(glass|hose|water)/.test(m.name)) { m.transparent = true; m.depthWrite = false; }
        o.userData.part = part; o.userData.shell = isShell; o.userData.core = !!core;
        o.castShadow = !mini && !m.transparent; o.receiveShadow = !mini;
        meshes.push(o);
        if (part) (byPart[part] = byPart[part] || []).push(o);
        if (isShell) shell.push(o);
        if (o.name === 'LCD_Screen') lcdMesh = o;
      }
      o.children.forEach(function (c) { walk(c, part, isShell, core); });
    })(root, null, false, false);

    /* ---------- LCD ---------- */
    const lcdCanvas = document.createElement('canvas'); lcdCanvas.width = 320; lcdCanvas.height = 96;
    const lcdTex = new T.CanvasTexture(lcdCanvas); lcdTex.colorSpace = T.SRGBColorSpace; lcdTex.flipY = false;
    let lcdText = null;
    function setLcd(text) {
      if (text === lcdText) return; lcdText = text;
      const g = lcdCanvas.getContext('2d');
      g.fillStyle = '#1f6fd6'; g.fillRect(0, 0, 320, 96);
      g.fillStyle = '#DDF0FF'; g.font = '700 38px ui-monospace, Menlo, Consolas, monospace'; g.textBaseline = 'middle';
      g.fillText(String(text).slice(0, 16), 14, 50);
      lcdTex.needsUpdate = true; dirty = true;
    }
    if (lcdMesh) {
      lcdMesh.material = new T.MeshStandardMaterial({ map: lcdTex, emissiveMap: lcdTex, emissive: 0xffffff, emissiveIntensity: 0.85, roughness: 0.3 });
      lcdMesh.material.userData = { baseEm: new T.Color(0xffffff), baseOpacity: 1 };
    }

    /* ---------- efek ---------- */
    const fxRoot = new T.Group(); scene.add(fxRoot);
    const tex = { flame: flameTex(), ring: ringTex(),
      smoke: radial([[0, 'rgba(120,126,134,.85)'], [0.6, 'rgba(120,126,134,.35)'], [1, 'rgba(120,126,134,0)']]),
      drop: radial([[0, 'rgba(120,200,255,1)'], [0.55, 'rgba(60,150,230,.85)'], [1, 'rgba(60,150,230,0)']]) };
    function sprite(map, w, h, extra) {
      const s = new T.Sprite(new T.SpriteMaterial(Object.assign({ map: map, transparent: true, depthWrite: false }, extra || {})));
      s.scale.set(w, h, 1); s.visible = false; fxRoot.add(s); return s;
    }
    const A = function (n) { return (anchors[n] || new T.Vector3()).clone(); };
    const pFire = A('fx_fire'), pSmIn = A('fx_smoke_in'), pSmOut = A('fx_smoke_out'), pWater = A('fx_water'), pAlarm = A('fx_alarm');
    const flames = [0, 1, 2].map(function (i) { const s = sprite(tex.flame, 0.34 - i * 0.07, 0.6 - i * 0.1); s.center.set(0.5, 0); return s; });
    const fireLight = new T.PointLight(0xff7a2a, 0, 2.4, 1.8); fireLight.position.copy(pFire).add(new T.Vector3(0, 0.35, 0)); scene.add(fireLight);
    const smokeIn = [], smokeOut = [], drops = [], rings = [];
    for (let i = 0; i < 8; i++) smokeIn.push(sprite(tex.smoke, 0.3, 0.3));
    for (let i = 0; i < 9; i++) smokeOut.push(sprite(tex.smoke, 0.4, 0.4));
    for (let i = 0; i < 40; i++) drops.push(sprite(tex.drop, 0.05, 0.05));
    for (let i = 0; i < 2; i++) rings.push(sprite(tex.ring, 0.2, 0.2));
    const alarmLight = new T.PointLight(0xff2a2a, 0, 1.6, 2); alarmLight.position.copy(pAlarm); scene.add(alarmLight);

    /* ---------- estado tampilan ---------- */
    const st = { level: 'nodata', pump: false, alarm: false, fx: true, xray: false };
    const goal = { rot: 35, tilt: 58, zoom: 1, tgt: new T.Vector3().fromArray(DEF_TGT) };
    const cur = { rot: 35, tilt: 58, zoom: 1, tgt: goal.tgt.clone() };
    let roofA = 1, wallA = 1, fitD = 8, focus = null, dirty = true, snap = true, w = 1, h = 1;
    const cam = new T.PerspectiveCamera(32, 1, 0.03, 60);
    const labels = {};

    function resize() {
      const r = host.getBoundingClientRect();
      w = Math.max(1, Math.round(r.width)); h = Math.max(1, Math.round(r.height));
      renderer.setSize(w, h, false);
      canvas.style.width = '100%'; canvas.style.height = '100%';
      cam.aspect = w / h; cam.updateProjectionMatrix();
      const vf = cam.fov * Math.PI / 180, hf = 2 * Math.atan(Math.tan(vf / 2) * cam.aspect);
      fitD = 3.3 / Math.sin(Math.min(vf, hf) / 2);
      dirty = true;
    }
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
    ro ? ro.observe(host) : window.addEventListener('resize', resize);
    resize();

    function applyShell(arr, a, ghost) {
      arr.forEach(function (o) {
        const m = o.material, op = m.userData.baseOpacity * a, tr = a < 0.995 || m.userData.baseOpacity < 1;
        if (m.opacity !== op || m.transparent !== tr) { m.opacity = op; m.transparent = tr; m.depthWrite = a > 0.5 && m.userData.baseOpacity >= 1; m.needsUpdate = true; }
        o.userData.ghost = ghost;
      });
    }
    const roofMeshes = shell.filter(function (o) { for (let p = o; p; p = p.parent) if (p.name === 'grp_roof') return true; return false; });
    const wallMeshes = shell.filter(function (o) { return roofMeshes.indexOf(o) < 0; });

    const sph = new T.Vector3();
    function updateCamera(dt) {
      const k = snap ? 1 : 1 - Math.exp(-dt * 10), kz = snap ? 1 : 1 - Math.exp(-dt * 7);
      cur.rot += (goal.rot - cur.rot) * k; cur.tilt += (goal.tilt - cur.tilt) * k;
      cur.zoom += (goal.zoom - cur.zoom) * kz; cur.tgt.lerp(goal.tgt, kz);
      const az = cur.rot * Math.PI / 180, el = cur.tilt * Math.PI / 180, d = fitD / cur.zoom;
      sph.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(d);
      cam.position.copy(cur.tgt).add(sph);
      cam.lookAt(cur.tgt);
      cam.updateMatrixWorld();
      // atap & dinding memudar: X-ray, atau zoom dekat ke rumah
      const near = cur.zoom > 2.2 && Math.hypot(cur.tgt.x - HOUSE[0], cur.tgt.z - HOUSE[1]) < 1.5;
      const rg = st.xray ? 0.14 : near ? 0.08 : 1, wg = st.xray ? 0.2 : 1;
      roofA += (rg - roofA) * (snap ? 1 : 0.18); wallA += (wg - wallA) * (snap ? 1 : 0.18);
      applyShell(roofMeshes, roofA, roofA < 0.5); applyShell(wallMeshes, wallA, wallA < 0.5);
      snap = false;
    }

    /* ---------- animasi efek ---------- */
    function fx(t) {
      const lvl = st.level, on = st.fx, still = reduce();
      const fire = on && lvl === 'fire', gas = on && (lvl === 'gas' || lvl === 'fire');
      const tt = still ? 0.37 : t;
      flames.forEach(function (s, i) {
        s.visible = fire; if (!fire) return;
        const f = 1 + 0.12 * Math.sin(tt * (11 + i * 3) + i) + 0.06 * Math.sin(tt * 23 + i * 2);
        s.position.copy(pFire).add(new T.Vector3((i - 1) * 0.03, 0, (i - 1) * 0.02));
        s.scale.set((0.46 - i * 0.09) * (2 - f), (0.8 - i * 0.13) * f, 1);
        s.material.rotation = 0.06 * Math.sin(tt * 9 + i);
      });
      fireLight.intensity = fire ? 1.6 + 0.4 * Math.sin(tt * 17) : 0;
      function plume(arr, base, rise, life, spread, size) {
        arr.forEach(function (s, i) {
          s.visible = gas; if (!gas) return;
          const a = (tt / life + i / arr.length) % 1, e = Math.sin(a * Math.PI);
          s.position.set(base.x + Math.sin(i * 2.3 + a * 2) * spread * a, base.y + a * rise, base.z + Math.cos(i * 1.7 + a * 2) * spread * a);
          const sc = size * (0.5 + 1.8 * a); s.scale.set(sc, sc, 1); s.material.opacity = 0.75 * e;
        });
      }
      plume(smokeIn, pSmIn, 0.65, 3.2, 0.18, 0.28);
      plume(smokeOut, pSmOut, 0.9, 3.6, 0.3, 0.42);
      drops.forEach(function (s, i) {
        const water = on && st.pump; s.visible = water; if (!water) return;
        const G = 4.2, life = Math.sqrt(2 * pWater.y / G) * 1.05, a = ((tt / life) + i / drops.length) % 1, tm = a * life;
        const ang = i * 2.399, lat = 0.05 + 0.06 * ((i * 7) % 5) / 5;
        const y = Math.max(0.03, pWater.y - 0.2 * tm - 0.5 * G * tm * tm);
        s.position.set(pWater.x + Math.cos(ang) * lat * tm * 3, y, pWater.z + 0.08 + 0.2 * tm + Math.sin(ang) * lat * tm * 3);
        s.material.opacity = a > 0.92 ? (1 - a) / 0.08 : 0.9;
      });
      rings.forEach(function (s, i) {
        const al = on && st.alarm; s.visible = al; if (!al) return;
        const a = (tt / 1.2 + i * 0.5) % 1, sc = 0.15 + a * 0.85; s.position.copy(pAlarm); s.scale.set(sc, sc, 1); s.material.opacity = 0.9 * (1 - a);
      });
      alarmLight.intensity = on && st.alarm ? (Math.sin(tt * 12) > 0 ? 1.4 : 0.1) : 0;
    }

    /* ---------- label HTML (di atas kanvas) ---------- */
    const overlay = document.createElement('div'); overlay.className = 'mk__labels';
    function addLabels(parts) {
      if (mini) return;
      Object.keys(parts).forEach(function (id) {
        const t = document.createElement('div'); t.className = 'tag tag3d'; t.dataset.part = id; t.hidden = true;
        const dot = document.createElement('span'); dot.className = 'tag__dot';
        const b = document.createElement('b'); b.textContent = parts[id].name;
        const em = document.createElement('em'); em.id = 'mk-v-' + id; em.textContent = '--';
        t.append(dot, b, em); overlay.append(t); labels[id] = t;
      });
      host.parentNode.append(overlay);
    }
    const lv = new T.Vector3();
    function placeLabels() {
      Object.keys(labels).forEach(function (id) {
        const a = anchors['anchor_' + id]; if (!a) return;
        lv.copy(a); lv.y += id === 'flame' ? 0.3 : 0.28; lv.project(cam);
        const vis = lv.z < 1 && Math.abs(lv.x) < 1.2 && Math.abs(lv.y) < 1.2;
        labels[id].hidden = !vis;
        if (vis) labels[id].style.transform = 'translate(' + ((lv.x * 0.5 + 0.5) * w).toFixed(1) + 'px,' + ((-lv.y * 0.5 + 0.5) * h).toFixed(1) + 'px) translate(-50%,-100%)';
      });
    }

    /* ---------- loop ---------- */
    let raf = 0, alive = true, t0 = performance.now(), tl = t0;
    function visible() { return alive && !document.hidden && host.isConnected && host.getClientRects().length > 0; }
    function frame() {
      raf = requestAnimationFrame(frame);
      if (!visible()) return;
      const now = performance.now(), dt = Math.min(0.1, (now - tl) / 1000); tl = now;
      updateCamera(dt); fx((now - t0) / 1000); placeLabels();
      renderer.render(scene, cam);
    }
    function renderOnce() { updateCamera(0); fx(0.37); renderer.render(scene, cam); dirty = false; }
    if (mini) {
      // tampilan ringkas: gambar ulang hanya saat perlu (ukuran/status), bukan tiap frame
      const loop = function () { raf = requestAnimationFrame(loop); if (dirty && visible()) { snap = true; renderOnce(); } };
      loop();
    } else frame();

    const ray = new T.Raycaster(), ndc = new T.Vector2();
    const api = {
      engine: 'gl', mini: mini, canvas: canvas,
      addLabels: addLabels,
      setCam: function (c, immediate) {
        goal.rot = c.rot; goal.tilt = c.tilt; goal.zoom = c.zoom;
        if (c.tgt) goal.tgt.fromArray(c.tgt); else goal.tgt.fromArray(DEF_TGT);
        if (immediate) snap = true; dirty = true;
      },
      anchor: function (id) { const a = anchors['anchor_' + id]; return a ? [a.x, a.y, a.z] : null; },
      /* geser titik pandang di bidang layar (px layar -> unit model); mengembalikan [x,y,z] baru */
      pan: function (dx, dy, base) {
        const t = new T.Vector3().fromArray(base || DEF_TGT), d = fitD / goal.zoom;
        const sc = 2 * d * Math.tan(cam.fov * Math.PI / 360) / h;
        const right = new T.Vector3().setFromMatrixColumn(cam.matrixWorld, 0), up = new T.Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
        t.addScaledVector(right, -dx * sc).addScaledVector(up, dy * sc);
        t.x = Math.max(-3, Math.min(3, t.x)); t.z = Math.max(-2.2, Math.min(2.2, t.z)); t.y = Math.max(0, Math.min(2.6, t.y));
        return t.toArray();
      },
      setState: function (s) {
        const ch = s.level !== st.level || s.pump !== st.pump || s.alarm !== st.alarm;
        st.level = s.level; st.pump = !!s.pump; st.alarm = !!s.alarm;
        if (ch) { setBuzzerGlow(); dirty = true; }
      },
      setLayers: function (l) { if ('fx' in l) st.fx = !!l.fx; if ('xray' in l) st.xray = !!l.xray; dirty = true; },
      setLcd: setLcd,
      setFocus: function (id) {
        focus = id;
        meshes.forEach(function (o) {
          const m = o.material; if (!m.emissive || o === lcdMesh) return;
          m.emissive.copy(m.userData.baseEm);
          if (id && o.userData.part === id && o.userData.core) m.emissive.r += FOCUS_ADD[0], m.emissive.g += FOCUS_ADD[1], m.emissive.b += FOCUS_ADD[2];
        });
        dirty = true;
      },
      /* id komponen di bawah titik layar, atau null. Cangkang yang memudar tidak menghalangi. */
      pick: function (cx, cy) {
        const r = canvas.getBoundingClientRect();
        ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, cam);
        const hits = ray.intersectObjects(meshes, false);
        for (let i = 0; i < hits.length; i++) {
          const o = hits[i].object;
          if (o.userData.ghost || !o.visible || (o.material.transparent && /^M_(hose|water|glass)/.test(o.material.name) && false)) continue;
          return o.userData.part || null;
        }
        return null;
      },
      /* posisi layar (px klien) jangkar komponen; untuk tes dan debug */
      project: function (id) {
        const a = anchors['anchor_' + id]; if (!a) return null;
        const v = a.clone().project(cam), r = canvas.getBoundingClientRect();
        return { x: r.left + (v.x * 0.5 + 0.5) * r.width, y: r.top + (-v.y * 0.5 + 0.5) * r.height };
      },
      resize: resize,
      dispose: function () { alive = false; cancelAnimationFrame(raf); ro && ro.disconnect(); renderer.dispose(); overlay.remove(); canvas.remove(); }
    };
    function setBuzzerGlow() {
      (byPart.buzzer || []).forEach(function (o) {
        const m = o.material; if (!m.emissive) return;
        if (/black/i.test(m.name)) { m.userData.baseEm.setRGB(st.alarm ? 0.35 : 0, 0, 0); if (focus !== 'buzzer') m.emissive.copy(m.userData.baseEm); }
      });
    }
    return api;
  }

  SFD.maketGL = { load: load, createView: createView, hasWebGL: hasWebGL };
})();
