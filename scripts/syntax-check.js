'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const files = ['electron/main.js', 'electron/preload.js', 'web/app.js'];
let failed = false;

for (const relative of files) {
  try {
    new Function(read(relative));
    console.log('OK JavaScript:', relative);
  } catch (error) {
    failed = true;
    console.error('FAIL JavaScript:', relative, error.message);
  }
}

const app = read('web/app.js');
const html = read('web/index.html');
const preload = read('electron/preload.js');
const mapMatch = app.match(/const map = \{\s*dashboard\s*:[\s\S]*?\};/);
if (!mapMatch) {
  failed = true;
  console.error('FAIL: page renderer map was not found.');
} else {
  const renderers = new Map();
  for (const match of mapMatch[1].matchAll(/([A-Za-z0-9_]+)\s*:\s*(render[A-Za-z0-9_]+)/g)) {
    renderers.set(match[1], match[2]);
  }
  const pages = [...html.matchAll(/data-page="([^"]+)"/g)].map(match => match[1]);
  const duplicates = pages.filter((page, index) => pages.indexOf(page) !== index);
  if (duplicates.length) {
    failed = true;
    console.error('FAIL duplicate navigation pages:', [...new Set(duplicates)].join(', '));
  }
  for (const page of pages) {
    const renderer = renderers.get(page);
    if (!renderer) {
      failed = true;
      console.error('FAIL missing renderer mapping:', page);
    } else if (!new RegExp('function\\s+' + renderer + '\\s*\\(').test(app)) {
      failed = true;
      console.error('FAIL renderer function is missing:', page, renderer);
    } else {
      console.log('OK page:', page, '->', renderer);
    }
  }
}

const exposed = new Set([...preload.matchAll(/^\s{2}([A-Za-z0-9_]+):\s*\(/gm)].map(match => match[1]));
const used = new Set([...app.matchAll(/window\.sufra\.([A-Za-z0-9_]+)/g)].map(match => match[1]));
for (const api of used) {
  if (!exposed.has(api)) {
    failed = true;
    console.error('FAIL preload API is not exposed:', api);
  }
}
if (failed) process.exit(1);
console.log('PASS: JavaScript syntax, page navigation, and preload API checks.');
