'use strict';
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const files = [
  'electron/main.js',
  'electron/preload.js',
  'web/app.js'
];
let failed = false;
for (const relative of files) {
  const file = path.join(root, relative);
  try {
    new Function(fs.readFileSync(file, 'utf8'));
    console.log('OK', relative);
  } catch (error) {
    failed = true;
    console.error('FAIL', relative, error.message);
  }
}
if (failed) process.exit(1);
console.log(`Checked ${files.length} JavaScript files.`);
