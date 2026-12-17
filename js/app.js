/* =========================================================
   app.js - shell aplikasi: navigasi, tema, header, drawer,
   banner, animasi masuk, PWA (install + service worker).
   Dijalankan terakhir; menginisialisasi semua modul.
   ========================================================= */
(function () {
  'use strict';
  const SFD = window.SFD, C = SFD.CONFIG, bus = SFD.bus, $ = SFD.$, $$ = SFD.$$;

  const NAV = [
    { id: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard' },
    { id: 'monitoring', label: 'Monitoring', icon: 'chart-line' },
    { id: 'kontrol', label: 'Kontrol', icon: 'sliders-horizontal' },
    { id: 'riwayat', label: 'Riwayat', icon: 'history' },
    { id: 'pengaturan', label: 'Pengaturan', icon: 'settings' },
    { id: 'tentang', label: 'Tentang', icon: 'info' }
  ];
  const BOTTOM = ['dashboard', 'monitoring', 'kontrol', 'riwayat'];

  /* ---------- Navigasi ---------- */
  function navLink(n, cls) {
    return SFD.el('a', { class: cls, href: '#/' + n.id, 'data-nav': n.id }, SFD.el('i', { 'data-lucide': n.icon }), SFD.el('span', {}, n.label));
  }
  function renderNav() {
    NAV.forEach(function (n) {
      $('#nav-desktop').append(navLink(n, 'nav__link'));
      $('#nav-drawer').append(navLink(n, 'nav__link'));
    });
    NAV.filter(function (n) { return BOTTOM.indexOf(n.id) >= 0; }).forEach(function (n) { $('#nav-bottom').append(navLink(n, '')); });
    $('#nav-bottom').append(SFD.el('button', { type: 'button', id: 'btn-menu', 'aria-label': 'Buka menu' }, SFD.el('i', { 'data-lucide': 'menu' }), SFD.el('span', {}, 'Menu')));
  }

  function currentPage() {
    const id = location.hash.replace(/^#\/?/, '') || 'dashboard';
    return NAV.some(function (n) { return n.id === id; }) ? id : 'dashboard';
  }
  let firstRoute = true;
  function route() {
    const id = currentPage();
    $$('.page').forEach(function (p) { p.classList.toggle('active', p.dataset.page === id); });
    $$('[data-nav]').forEach(function (a) {
      if (a.dataset.nav === id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    const label = NAV.find(function (n) { return n.id === id; }).label;
    SFD.setText($('#page-title'), label);
    document.title = label + ' · Smart Fire Detector';
    closeDrawer();
    if (!firstRoute) {
      window.scrollTo({ top: 0, behavior: SFD.reducedMotion() ? 'auto' : 'smooth' });
      $('#main').focus({ preventScroll: true });
    }
    firstRoute = false;
    bus.emit('page', id);
  }

  /* ---------- Drawer (mobile) ---------- */
  function openDrawer() {
    $('#drawer').classList.add('open'); $('#drawer').setAttribute('aria-hidden', 'false');
    $('#drawer-overlay').classList.add('show');
    $('#btn-drawer-close').focus();
  }
  function closeDrawer() {
    $('#drawer').classList.remove('open'); $('#drawer').setAttribute('aria-hidden', 'true');
    $('#drawer-overlay').classList.remove('show');
  }
  function initDrawer() {
    $('#btn-menu').addEventListener('click', openDrawer);
    $('#btn-drawer-close').addEventListener('click', closeDrawer);
    $('#drawer-overlay').addEventListener('click', closeDrawer);
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDrawer(); });
  }

  /* ---------- Tema ---------- */
  function setTheme(t, animate) {
    const html = document.documentElement;
    if (animate && !SFD.reducedMotion()) {
      html.classList.add('theme-anim');
      setTimeout(function () { html.classList.remove('theme-anim'); }, 350);
    }
    html.setAttribute('data-theme', t);
    SFD.storage.setPref('theme', t);
    const meta = $('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#152B37' : '#1B6F80');
    SFD.setIcon($('#btn-theme'), t === 'dark' ? 'sun' : 'moon');
    bus.emit('theme', t);
  }
  function initTheme() {
    const cur = document.documentElement.getAttribute('data-theme') || 'light';
    setTheme(cur, false);
    $('#btn-theme').addEventListener('click', function () {
      setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', true);
    });
  }

  /* ---------- Header: jam, status koneksi, banner ---------- */
  function renderClock(now) {
    SFD.setText($('#clock-time'), SFD.fmt.time(now));
    SFD.setText($('#clock-date'), SFD.fmt.dateLong(now));
  }
  function renderPill(s) {
    const pill = $('#conn-pill');
    let state = 'connecting', text = 'Menyambung…';
    if (s.mode === 'demo') { state = 'demo'; text = 'Mode Demo'; }
    else if (s.level === 'offline') { state = 'offline'; text = 'Perangkat offline'; }
    else if (s.error && s.error.code === 'config') { state = 'idle'; text = 'Belum dikonfigurasi'; }
    else if (s.error && (s.stale || !s.at)) { state = 'error'; text = 'Gangguan koneksi'; }
    else if (s.at && !s.stale && s.online) { state = 'online'; text = 'Online'; }
    else if (s.at && s.stale) { state = 'error'; text = 'Data kedaluwarsa'; }
    pill.dataset.state = state;
    SFD.setText($('#conn-text'), text);
  }
  function renderMode(mode) {
    $('#demo-banner').hidden = mode !== 'demo';
    document.body.classList.toggle('is-demo', mode === 'demo');
  }
  function renderNet() {
    const b = $('#net-banner');
    const off = navigator.onLine === false;
    b.hidden = !off;
    if (off) {
      const at = SFD.state.data.at;
      b.textContent = 'Tidak ada koneksi internet.' + (at ? ' Menampilkan data terakhir yang diperbarui pukul ' + SFD.fmt.time(at) + '.' : '');
    }
  }
  function initNet() {
    window.addEventListener('offline', renderNet);
    window.addEventListener('online', function () {
      renderNet();
      SFD.toast('Koneksi internet kembali. Menyinkronkan ulang data…', 'success');
    });
    bus.on('state', function () { if (navigator.onLine === false) renderNet(); });
    renderNet();
  }

  /* ---------- Scroll to top, ripple, reveal ---------- */
  function initScrollTop() {
    const b = $('#scroll-top');
    window.addEventListener('scroll', function () { b.classList.toggle('show', window.scrollY > 400); }, { passive: true });
    b.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: SFD.reducedMotion() ? 'auto' : 'smooth' }); });
  }
  function initRipple() {
    document.addEventListener('pointerdown', function (e) {
      const b = e.target.closest && e.target.closest('.btn');
      if (!b || b.disabled || SFD.reducedMotion()) return;
      const r = b.getBoundingClientRect();
      const size = Math.max(r.width, r.height);
      const dot = SFD.el('span', { class: 'ripple', style: 'width:' + size + 'px;height:' + size + 'px;left:' + (e.clientX - r.left - size / 2) + 'px;top:' + (e.clientY - r.top - size / 2) + 'px' });
      b.append(dot);
      setTimeout(function () { dot.remove(); }, 520);
    }, { passive: true });
  }
  function initReveal() {
    const els = $$('.reveal');
    if (!('IntersectionObserver' in window) || SFD.reducedMotion()) { els.forEach(function (e) { e.classList.add('in'); }); return; }
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { threshold: 0.08, rootMargin: '0px 0px -20px 0px' });
    els.forEach(function (e) { io.observe(e); });
  }

  /* ---------- PWA ---------- */
  let deferredInstall = null;
  const standalone = function () { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; };
  function renderInstall() {
    $$('[data-install]').forEach(function (b) { b.hidden = !deferredInstall; });
    SFD.setText($('#install-hint'), standalone() ? 'Aplikasi sedang berjalan sebagai aplikasi terpasang.'
      : deferredInstall ? 'Aplikasi dapat dipasang di perangkat ini.'
        : 'Jika tombol install tidak muncul, buka menu browser lalu pilih "Tambahkan ke layar utama".');
  }
  function initInstall() {
    window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; renderInstall(); });
    window.addEventListener('appinstalled', function () { deferredInstall = null; renderInstall(); SFD.toast('Aplikasi berhasil dipasang.', 'success'); });
    $$('[data-install]').forEach(function (b) {
      b.addEventListener('click', async function () {
        if (!deferredInstall) return;
        deferredInstall.prompt();
        try { await deferredInstall.userChoice; } catch (e) { /* abaikan */ }
        deferredInstall = null; renderInstall();
      });
    });
    renderInstall();
  }
  function registerSW() {
    const secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (!('serviceWorker' in navigator) || !secure) return;
    navigator.serviceWorker.register('service-worker.js').catch(function () { /* PWA opsional */ });
  }

  /* ---------- Halaman Tentang ---------- */
  function renderAbout() {
    const tb = $('#about-pins');
    C.PIN_INFO.forEach(function (p) { tb.append(SFD.el('tr', {}, SFD.el('td', {}, SFD.el('code', {}, p.pin)), SFD.el('td', {}, p.fn), SFD.el('td', {}, p.op))); });
    $$('[data-version]').forEach(function (e) { e.textContent = C.VERSION; });
  }

  /* ---------- Boot ---------- */
  function init() {
    renderNav(); renderAbout();
    initTheme(); initDrawer(); initScrollTop(); initInstall(); initNet(); initRipple();

    SFD.notify.init(); SFD.history.init(); SFD.charts.init(); SFD.monitoring.init(); SFD.maket.init();
    SFD.dashboard.init(); SFD.controls.init(); SFD.settings.init();

    bus.on('state', renderPill);
    bus.on('mode', renderMode);
    bus.on('tick', renderClock);
    renderClock(Date.now());
    $('#btn-exit-demo').addEventListener('click', function () { SFD.state.setMode('real'); });

    window.addEventListener('hashchange', route);
    route();
    initReveal();
    SFD.icons();
    SFD.state.init();
    registerSW();
  }

  document.addEventListener('DOMContentLoaded', init);
})();
