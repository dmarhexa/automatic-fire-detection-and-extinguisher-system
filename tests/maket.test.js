/* Tes E2E Maket 3D (Playwright). Jalankan: npm run test:e2e
   Menyalakan server statis sendiri, memakai Chromium + WebGL software (SwiftShader),
   dan menyimpan screenshot ke tests/screenshots/. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const SHOTS = path.join(__dirname, 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.txt': 'text/plain' };

const server = http.createServer(function (req, res) {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end('nf'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});

const results = [];
async function test(name, fn) {
  if (process.env.ONLY && name.indexOf(process.env.ONLY) < 0) return;
  const t0 = Date.now();
  try { await fn(); results.push({ name, ok: true, ms: Date.now() - t0 }); console.log('  OK   ' + name); }
  catch (e) { results.push({ name, ok: false, err: e }); console.log('  GAGAL ' + name + '\n        ' + (e.message || e).split('\n')[0]); }
}
const info = (p) => p.evaluate(() => { const i = SFD.maket.info(); return { engine: i.engine, cam: i.cam, focus: i.focus, tour: i.tour, sim: i.sim }; });
const txt = (p, sel) => p.locator(sel).first().innerText();
const wait = (p, ms) => p.waitForTimeout(ms);

(async function main() {
  await new Promise((r) => server.listen(0, r));
  const base = 'http://localhost:' + server.address().port + '/index.html';
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

  async function open(opts, hash) {
    opts = opts || {};
    const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 800 }, deviceScaleFactor: 1, serviceWorkers: opts.sw ? 'allow' : 'block', hasTouch: !!opts.touch });
    const page = await ctx.newPage();
    page.errors = []; page.requests = [];
    page.on('pageerror', (e) => page.errors.push(e.message));
    page.on('request', (r) => page.requests.push(r.url()));
    if (opts.init) await page.addInitScript(opts.init);
    if (opts.route) await opts.route(page);
    await page.goto(base + (hash || '#/maket'));
    if (!opts.noWait) await page.waitForFunction(() => window.SFD && SFD.maket && SFD.maket.info().engine !== undefined && document.querySelector('#mk-scene').dataset.engine !== 'loading', null, { timeout: 30000 });
    return page;
  }
  const demo = async (p, sc) => { await p.evaluate((s) => { if (SFD.state.data.mode !== 'demo') SFD.state.setMode('demo'); SFD.demo.setScenario(s); }, sc || 'normal'); await wait(p, 1800); };
  const shot = (p, name, sel) => (sel ? p.locator(sel) : p).screenshot({ path: path.join(SHOTS, name + '.png') });

  console.log('Maket 3D - tes E2E');

  /* ---------- 1. Muat model ---------- */
  await test('model GLB dimuat, renderer GL aktif, tanpa error JS', async () => {
    const p = await open();
    assert.strictEqual((await info(p)).engine, 'gl');
    const box = await p.locator('#mk-world canvas.mk__canvas').boundingBox();
    assert.ok(box.width > 300 && box.height > 300, 'kanvas terlalu kecil');
    assert.ok(await p.locator('#mk-err').isHidden(), 'error state tidak boleh tampil');
    assert.ok(await p.locator('#mk-load').isHidden(), 'indikator muat harus hilang');
    assert.deepStrictEqual(p.errors, []);
    // kanvas tidak kosong: bandingkan dengan screenshot elemen kosong (ada banyak warna berbeda)
    const png = await p.locator('#mk-scene').screenshot();
    assert.ok(png.length > 40000, 'gambar kanvas tampak kosong (' + png.length + ' B)');
    await shot(p, '01-model-dimuat-tanpa-data', '#mk-scene');
    await p.context().close();
  });

  /* ---------- 2. Pembeda data: real/offline/nodata/demo ---------- */
  await test('status data dibedakan: tidak tersedia, demo, gas, api, offline', async () => {
    const p = await open();
    assert.strictEqual(await txt(p, '#mk-level'), 'Data tidak tersedia');
    assert.ok(await p.locator('#mk-off').isVisible());
    assert.strictEqual(await p.locator('#mk-scene').getAttribute('data-level'), 'nodata');
    await demo(p, 'normal');
    assert.strictEqual(await txt(p, '#mk-level'), 'Aman');
    assert.ok(await p.locator('#mk-demo').isVisible(), 'lencana Mode Demo harus tampil');
    assert.ok(await p.locator('#mk-off').isHidden());
    await shot(p, '02-demo-aman', '#mk-scene');
    await demo(p, 'gas-bahaya'); await wait(p, 2500);
    assert.strictEqual(await txt(p, '#mk-level'), 'Peringatan gas');
    assert.strictEqual(await p.locator('#mk-scene').getAttribute('data-alarm'), 'true');
    await shot(p, '03-demo-gas-asap', '#mk-scene');
    await demo(p, 'api'); await wait(p, 4500);
    assert.strictEqual(await txt(p, '#mk-level'), 'BAHAYA API');
    assert.strictEqual(await p.locator('#mk-scene').getAttribute('data-pump'), 'true');
    assert.strictEqual(await txt(p, '#mk-v-flame'), 'Api!');
    await shot(p, '04-demo-api-pompa', '#mk-scene');
    await demo(p, 'offline'); await wait(p, 2500);
    assert.strictEqual(await txt(p, '#mk-level'), 'Perangkat offline');
    assert.ok(await p.locator('#mk-off').isVisible());
    assert.strictEqual(await txt(p, '#mk-v-gas'), '--', 'nilai tidak boleh ditampilkan saat offline');
    await shot(p, '05-demo-offline', '#mk-scene');
    assert.deepStrictEqual(p.errors, []);
    await p.context().close();
  });

  /* ---------- 3. Kamera ---------- */
  await test('rotasi drag, tombol putar, zoom hingga 10x, reset', async () => {
    const p = await open(); await demo(p, 'normal');
    const a = await info(p);
    const b = await p.locator('#mk-scene').boundingBox();
    await p.mouse.move(b.x + 300, b.y + 250); await p.mouse.down(); await p.mouse.move(b.x + 400, b.y + 280, { steps: 6 }); await p.mouse.up();
    const c = await info(p);
    assert.ok(Math.abs(c.cam.rot - a.cam.rot) > 20, 'drag harus memutar kamera');
    await p.click('#mk-right'); assert.ok(Math.abs((await info(p)).cam.rot - c.cam.rot - 30) < 1, 'tombol putar kanan +30');
    for (let i = 0; i < 14; i++) await p.click('#mk-zin');
    assert.strictEqual((await info(p)).cam.zoom, 10, 'zoom maksimum GL = 10');
    for (let i = 0; i < 25; i++) await p.click('#mk-zout');
    assert.ok(Math.abs((await info(p)).cam.zoom - 0.6) < 0.01, 'zoom minimum 0.6');
    await p.click('#mk-reset');
    const r = await info(p); assert.strictEqual(r.cam.zoom, 1); assert.strictEqual(r.cam.rot, 35); assert.strictEqual(r.cam.tilt, 58);
    // keyboard
    await p.locator('#mk-scene').focus(); await p.keyboard.press('ArrowLeft'); assert.strictEqual((await info(p)).cam.rot, 20);
    await p.keyboard.press('+'); assert.ok((await info(p)).cam.zoom > 1.1); await p.keyboard.press('0'); assert.strictEqual((await info(p)).cam.zoom, 1);
    await p.context().close();
  });

  await test('preset kamera Atas / Isometrik / Depan', async () => {
    const p = await open();
    for (const [id, rot, tilt] of [['top', 0, 80], ['front', 0, 68], ['iso', 35, 58]]) {
      await p.click('[data-preset=' + id + ']'); const c = (await info(p)).cam;
      assert.strictEqual(c.rot, rot, id + ' rot'); assert.strictEqual(c.tilt, tilt, id + ' tilt');
    }
    await shot(p, '06-preset-isometrik', '#mk-scene');
    await p.context().close();
  });

  /* ---------- 4. Zoom interior + MQ-2 ---------- */
  await test('zoom ke interior: sensor MQ-2 terlihat, atap memudar otomatis', async () => {
    const p = await open(); await demo(p, 'normal');
    await p.click('#mk-list [data-focus=gas]'); await wait(p, 3000);
    const i = await info(p);
    assert.strictEqual(i.focus, 'gas'); assert.ok(i.cam.zoom >= 5, 'zoom dekat'); assert.ok(Array.isArray(i.cam.tgt), 'titik pandang harus pindah ke sensor');
    assert.ok(await p.locator('#mk-detail').isVisible());
    assert.strictEqual(await txt(p, '#mk-d-name'), 'Sensor gas MQ-2');
    assert.ok(/GPIO34/.test(await txt(p, '#mk-d-pin')));
    await shot(p, '07-zoom-interior-mq2', '#mk-scene');
    // bisa zoom lebih dekat lagi ke modul MQ-2
    for (let k = 0; k < 3; k++) await p.click('#mk-zin'); await wait(p, 1800);
    await shot(p, '08-zoom-dekat-mq2', '#mk-scene');
    assert.ok((await info(p)).cam.zoom > 9);
    await p.context().close();
  });

  /* ---------- 5. Pemilihan, tooltip, panel ---------- */
  await test('klik/hover model 3D memilih komponen, tooltip, panel detail', async () => {
    const p = await open(); await demo(p, 'normal');
    await p.uncheck('#mk-ly-label');        // pastikan yang diuji adalah raycast model, bukan label
    for (const [id, name] of [['pump', 'Pompa air'], ['buzzer', 'Buzzer'], ['lcd', 'LCD 16x2'], ['flame', 'Sensor api']]) {
      await p.click('#mk-reset');
      let pos = null;            // WebGL software lambat: tunggu kamera berhenti bergerak sebelum membidik
      for (let k = 0; k < 40; k++) {
        await wait(p, 400);
        const q = await p.evaluate((x) => SFD.maket.info().project(x), id);
        if (pos && Math.hypot(q.x - pos.x, q.y - pos.y) < 0.6) { pos = q; break; }
        pos = q;
      }
      await p.mouse.move(pos.x - 40, pos.y - 40); await p.mouse.move(pos.x, pos.y, { steps: 3 }); await wait(p, 250); await p.mouse.move(pos.x + 1, pos.y + 1); await wait(p, 200);
      if (id === 'pump') assert.ok(await p.locator('#mk-tip').isVisible(), 'tooltip tampil saat hover');
      assert.ok((await txt(p, '#mk-tip')).indexOf(name) === 0 || await p.locator('#mk-tip').isHidden(), 'tooltip memuat nama ' + name);
      await p.mouse.click(pos.x, pos.y); await wait(p, 600);
      const i = await info(p); assert.strictEqual(i.focus, id, 'klik kanvas harus memilih ' + id);
      assert.strictEqual(await txt(p, '#mk-d-name'), name);
    }
    await p.keyboard.press('Escape'); await wait(p, 300);
    assert.strictEqual((await info(p)).focus, null); assert.ok(await p.locator('#mk-detail').isHidden());
    await p.context().close();
  });

  await test('toggle layer: label, efek, X-ray', async () => {
    const p = await open(); await demo(p, 'api'); await wait(p, 3500);
    assert.ok(await p.locator('.tag3d:visible').count() >= 3, 'label tampil');
    await p.uncheck('#mk-ly-label'); assert.strictEqual(await p.locator('.tag3d:visible').count(), 0);
    await p.check('#mk-ly-label');
    const before = await p.locator('#mk-scene').screenshot();
    await p.uncheck('#mk-ly-fx'); await wait(p, 600);
    const noFx = await p.locator('#mk-scene').screenshot();
    assert.ok(!before.equals(noFx), 'mematikan efek mengubah gambar');
    await p.check('#mk-ly-fx');
    await p.check('#mk-ly-xray'); await wait(p, 1500);
    await shot(p, '09-xray', '#mk-scene');
    const xr = await p.locator('#mk-scene').screenshot(); assert.ok(!xr.equals(before), 'X-ray mengubah gambar');
    assert.strictEqual(await p.locator('#mk-scene').getAttribute('data-xray'), 'on');
    await p.context().close();
  });

  /* ---------- 6. Tur + simulasi ---------- */
  await test('mode tur 5 langkah', async () => {
    const p = await open(); await demo(p, 'normal');
    await p.click('#mk-tour-btn'); assert.ok(await p.locator('#mk-tour').isVisible());
    assert.strictEqual(await txt(p, '#mk-tour-step'), 'Langkah 1 dari 5'); assert.strictEqual(await txt(p, '#mk-tour-title'), 'Sensor gas MQ-2');
    assert.ok((await info(p)).cam.zoom >= 4, 'tur terbang ke komponen');
    await wait(p, 2500); await shot(p, '10-tur-langkah-1', '#mk-scene');
    for (let i = 2; i <= 5; i++) { await p.click('#mk-tour-next'); assert.strictEqual(await txt(p, '#mk-tour-step'), 'Langkah ' + i + ' dari 5'); }
    assert.strictEqual(await txt(p, '#mk-tour-next'), 'Selesai');
    await p.click('#mk-tour-next'); assert.ok(await p.locator('#mk-tour').isHidden()); assert.strictEqual((await info(p)).cam.zoom, 1);
    await p.context().close();
  });

  await test('simulasi alur: hanya Mode Demo, tidak mengirim ke Blynk', async () => {
    const p = await open();
    assert.ok(await p.locator('#mk-sim').isDisabled(), 'simulasi nonaktif di mode real');
    await demo(p, 'normal');
    assert.ok(await p.locator('#mk-sim').isEnabled());
    await p.click('#mk-sim'); await wait(p, 4500);
    assert.strictEqual(await txt(p, '#mk-level'), 'BAHAYA API'); assert.ok((await info(p)).sim);
    await p.click('#mk-sim'); assert.ok(!(await info(p)).sim);
    assert.ok(!p.requests.some((u) => /blynk\.(cloud|io)|\/api\/|[?&]token=/i.test(u)), 'tidak boleh ada request ke Blynk/API: ' + p.requests.filter((u) => /blynk\.(cloud|io)|\/api\/|[?&]token=/i.test(u)).join(','));
    await p.context().close();
  });

  /* ---------- 7. Mini-view dashboard ---------- */
  await test('mini-view dashboard memakai model GL dan membuka Maket', async () => {
    const p = await open({ noWait: true }, '#/dashboard');
    await p.waitForFunction(() => document.querySelector('#mk-mini') && document.querySelector('#mk-mini').dataset.engine === 'gl', null, { timeout: 30000 });
    await demo(p, 'normal');
    const box = await p.locator('#mk-mini-world canvas').boundingBox(); assert.ok(box.width > 150 && box.height > 100);
    await shot(p, '11-mini-dashboard', '.mk-mini');
    assert.strictEqual(await txt(p, '#mk-mini-level'), 'Aman');
    await p.context().close();
  });

  /* ---------- 8. Error state ---------- */
  await test('GLB gagal dimuat: error state informatif + cadangan CSS 3D, lalu Coba lagi', async () => {
    let block = true;
    const p = await open({ route: (pg) => pg.route('**/maket.glb', (r) => (block ? r.abort() : r.continue())) });
    assert.strictEqual((await info(p)).engine, 'css');
    assert.ok(await p.locator('#mk-err').isVisible(), 'pesan error harus tampil');
    const msg = await txt(p, '#mk-err-msg'); assert.ok(/Model|model/.test(msg) && /cadangan/.test(msg), msg);
    assert.ok(await p.locator('#mk-world .box').count() > 10, 'adegan CSS cadangan harus dibangun (bukan halaman kosong)');
    await shot(p, '12-error-glb-fallback', '#mk-scene');
    block = false; await p.click('#mk-retry');
    await p.waitForFunction(() => SFD.maket.info().engine === 'gl', null, { timeout: 30000 });
    assert.ok(await p.locator('#mk-err').isHidden());
    assert.ok(await p.locator('#mk-world canvas').count() === 1);
    await p.context().close();
  });

  await test('WebGL tidak tersedia: pesan jelas + cadangan CSS 3D', async () => {
    const p = await open({ init: () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t) { return /webgl/.test(t) ? null : g.apply(this, arguments); }; } });
    assert.strictEqual((await info(p)).engine, 'css');
    assert.ok(/WebGL/.test(await txt(p, '#mk-err-msg')));
    assert.ok(await p.locator('#mk-world .box').count() > 10);
    // fungsi lama tetap jalan di cadangan: zoom + pilih komponen
    await p.click('#mk-zin'); assert.ok((await info(p)).cam.zoom > 1);
    await p.click('#mk-list [data-focus=pump]'); assert.strictEqual((await info(p)).focus, 'pump');
    await p.context().close();
  });

  /* ---------- 9. Tema, mobile ---------- */
  await test('mode gelap', async () => {
    const p = await open(); await demo(p, 'normal');
    await p.click('#btn-theme'); await wait(p, 800);
    assert.strictEqual(await p.evaluate(() => document.documentElement.getAttribute('data-theme')), 'dark');
    await shot(p, '13-mode-gelap', '#mk-scene');
    await p.context().close();
  });

  await test('layar ponsel 390x844: tanpa scroll horizontal, kanvas dan label tampil', async () => {
    const p = await open({ viewport: { width: 390, height: 844 }, touch: true }); await demo(p, 'normal');
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); assert.ok(ov <= 1, 'overflow horizontal ' + ov);
    assert.strictEqual((await info(p)).engine, 'gl');
    await shot(p, '14-ponsel', '#mk-scene');
    await p.context().close();
  });

  /* ---------- 10. Sumber data + PWA ---------- */
  await test('integritas: maket tidak punya sumber data/perintah sendiri', async () => {
    for (const f of ['js/maket.js', 'js/maket-gl.js']) {
      const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
      assert.ok(!/SFD\.blynk|XMLHttpRequest|WebSocket|sendBeacon|setPref|localStorage|fetch\(/.test(src.replace(/\/\*[\s\S]*?\*\//g, '')), f + ' mengandung akses I/O terlarang');
      assert.ok(!/SFD\.controls|\.write\(|virtualWrite|update\?token/i.test(src), f + ' mengirim perintah?');
    }
    const src = fs.readFileSync(path.join(ROOT, 'js/maket.js'), 'utf8');
    assert.ok(/SFD\.state\.data/.test(src), 'harus membaca SFD.state.data');
  });

  await test('PWA: service worker v1.4.0 meng-cache model + pustaka 3D', async () => {
    const p = await open({ sw: true, noWait: true }, '#/maket');
    let urls = [];
    for (let i = 0; i < 60 && !urls.includes('/assets/models/maket.glb'); i++) {   // install SW berjalan async; polling
      await wait(p, 500);
      urls = await p.evaluate(async () => (await caches.keys()).indexOf('sfd-v1.4.0') < 0 ? [] : (await (await caches.open('sfd-v1.4.0')).keys()).map((r) => new URL(r.url).pathname));
    }
    for (const need of ['/assets/models/maket.glb', '/assets/vendor/three-sfd.min.js', '/js/maket-gl.js', '/js/maket.js']) assert.ok(urls.includes(need), 'cache tanpa ' + need);
    assert.ok(!(await p.evaluate(async () => (await caches.keys()).some((k) => k === 'sfd-v1.2.0'))));
    await p.context().close();
  });

  await browser.close(); server.close();
  const bad = results.filter((r) => !r.ok);
  console.log('\n' + (results.length - bad.length) + '/' + results.length + ' lulus');
  fs.writeFileSync(path.join(__dirname, 'hasil-tes.txt'), results.map((r) => (r.ok ? 'OK    ' : 'GAGAL ') + r.name + (r.ok ? '' : ' :: ' + r.err.message)).join('\n') + '\n');
  process.exit(bad.length ? 1 : 0);
})();
