/**
 * Proxy serverless kecil untuk Blynk (contoh untuk Vercel, Node 18+).
 *
 * Cara pakai di Vercel:
 *   1. Salin file ini menjadi  api/blynk.js  di proyek yang di-deploy.
 *   2. Atur Environment Variables di dashboard Vercel:
 *        BLYNK_TOKEN      = auth token perangkat (RAHASIA, hanya di server)
 *        BLYNK_SERVER     = blynk.cloud  atau  sgp1.blynk.cloud  (opsional)
 *        ALLOWED_ORIGINS  = https://situs-kamu.vercel.app,http://localhost:8080
 *   3. Di halaman Pengaturan aplikasi pilih "Lewat proxy serverless" dan isi
 *        https://situs-kamu.vercel.app/api/blynk
 *
 * Yang diteruskan (tidak ada endpoint bebas):
 *   GET  ?action=hw                     -> isHardwareConnected
 *   GET  ?action=get&pins=v0,v1,...     -> baca pin v0..v5
 *   POST ?action=set  {"pin":"v0","value":1}  -> tulis HANYA v0 atau v5, nilai 0/1
 *
 * Batasan: pemeriksaan Origin hanya melindungi dari browser situs lain.
 * Klien non-browser (curl) dapat memalsukan header Origin. Proxy ini tidak
 * punya autentikasi pengguna atau rate limit. Untuk penggunaan di luar
 * pembelajaran, tambahkan autentikasi dan pembatasan laju.
 */
const READ_PINS = ['v0', 'v1', 'v2', 'v3', 'v4', 'v5'];
const WRITE_PINS = ['v0', 'v5'];
const SERVERS = ['blynk.cloud', 'sgp1.blynk.cloud'];

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  const origins = (process.env.ALLOWED_ORIGINS || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  const origin = req.headers.origin;
  const sameOrigin = req.headers['sec-fetch-site'] === 'same-origin';
  const allowed = (origin && origins.indexOf(origin) >= 0) || sameOrigin;

  if (origin && origins.indexOf(origin) >= 0) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (req.method === 'OPTIONS') return res.status(allowed ? 204 : 403).end();
  if (!allowed) return res.status(403).json({ error: 'Origin tidak diizinkan' });

  const token = process.env.BLYNK_TOKEN;
  const server = process.env.BLYNK_SERVER || 'blynk.cloud';
  if (!token || SERVERS.indexOf(server) < 0) return res.status(500).json({ error: 'Proxy belum dikonfigurasi' });

  const base = 'https://' + server + '/external/api/';
  const tok = 'token=' + encodeURIComponent(token);
  const query = req.query || Object.fromEntries(new URL(req.url, 'http://x').searchParams);
  const action = query.action;
  let url;

  if (req.method === 'GET' && action === 'hw') {
    url = base + 'isHardwareConnected?' + tok;
  } else if (req.method === 'GET' && action === 'get') {
    const pins = String(query.pins || READ_PINS.join(',')).split(',').map(function (p) { return p.trim().toLowerCase(); });
    if (!pins.length || pins.some(function (p) { return READ_PINS.indexOf(p) < 0; })) return res.status(400).json({ error: 'Pin tidak diizinkan' });
    url = base + 'get?' + tok + '&' + pins.join('&');
  } else if (req.method === 'POST' && action === 'set') {
    const body = typeof req.body === 'string' ? safeJson(req.body) : (req.body || {});
    const pin = String(body.pin || '').toLowerCase();
    const value = Number(body.value);
    if (WRITE_PINS.indexOf(pin) < 0) return res.status(400).json({ error: 'Pin tidak diizinkan untuk ditulis' });
    if (value !== 0 && value !== 1) return res.status(400).json({ error: 'Nilai harus 0 atau 1' });
    url = base + 'update?' + tok + '&' + pin + '=' + value;
  } else {
    return res.status(400).json({ error: 'Aksi tidak dikenal' });
  }

  try {
    const upstream = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const text = await upstream.text();
    res.status(upstream.status);
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'text/plain; charset=utf-8');
    return res.send(text);
  } catch (e) {
    return res.status(502).json({ error: 'Gagal menghubungi Blynk' });
  }
};

function safeJson(s) { try { return JSON.parse(s); } catch (e) { return {}; } }
