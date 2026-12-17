// Menyalin file statis ke folder www/ (dipakai Capacitor sebagai webDir).
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const out = path.join(root, 'www');
const items = ['index.html', 'manifest.json', 'service-worker.js', 'css', 'js', 'assets'];

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
items.forEach(function (name) {
  fs.cpSync(path.join(root, name), path.join(out, name), { recursive: true });
});
console.log('Selesai: ' + items.length + ' item disalin ke www/');
