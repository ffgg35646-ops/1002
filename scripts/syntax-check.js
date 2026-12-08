'use strict';
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const files = ['electron/main.js', 'electron/preload.js', 'web/app.js', 'remote-control/server.js', 'remote-control/owner-main.js', 'remote-control/owner-preload.js', 'remote-control-vercel/api/index.js'];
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
const ownerStartHtml = read('remote-control/owner-start.html');
for (const [index, match] of [...ownerStartHtml.matchAll(/<script>([\s\S]*?)<\/script>/gi)].entries()) {
  try {
    new Function(match[1]);
    console.log('OK JavaScript: remote-control/owner-start.html inline script', index + 1);
  } catch (error) {
    failed = true;
    console.error('FAIL JavaScript: remote-control/owner-start.html inline script', error.message);
  }
}
const controlHtml = read('remote-control/control.html');
const vercelControlHtml = read('remote-control-vercel/control.html');
for (const [index, match] of [...vercelControlHtml.matchAll(/<script>([\\s\\S]*?)<\\/script>/gi)].entries()) {
  try {
    new Function(match[1]);
    console.log('OK JavaScript: remote-control-vercel/control.html inline script', index + 1);
  } catch (error) {
    failed = true;
    console.error('FAIL JavaScript: remote-control-vercel/control.html inline script', error.message);
  }
}
for (const [index, match] of [...controlHtml.matchAll(/<script>([\s\S]*?)<\/script>/gi)].entries()) {
  try {
    new Function(match[1]);
    console.log('OK JavaScript: remote-control/control.html inline script', index + 1);
  } catch (error) {
    failed = true;
    console.error('FAIL JavaScript: remote-control/control.html inline script', error.message);
  }
}
const preload = read('electron/preload.js');
const renderFunctionStart = app.indexOf('async function render()');
const dispatchStart = renderFunctionStart >= 0 ? app.indexOf('const map = {', renderFunctionStart) : -1;
const dispatchEnd = dispatchStart >= 0 ? app.indexOf('};', dispatchStart) : -1;
const mapSource = dispatchStart >= 0 && dispatchEnd > dispatchStart ? app.slice(dispatchStart, dispatchEnd + 2) : '';
if (!mapSource) {
  failed = true;
  console.error('FAIL: page renderer map was not found.');
} else {
  const renderers = new Map();
  for (const match of mapSource.matchAll(/([A-Za-z0-9_]+)\s*:\s*(render[A-Za-z0-9_]+)/g)) {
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

const exposeBody = preload.match(/exposeInMainWorld\('sufra',\s*\{([\s\S]*?)\}\);/);
const exposed = new Set(exposeBody ? [...exposeBody[1].matchAll(/([A-Za-z0-9_]+)\s*:/g)].map(match => match[1]) : []);
const used = new Set([...app.matchAll(/window\.sufra\.([A-Za-z0-9_]+)/g)].map(match => match[1]));
for (const api of used) {
  if (!exposed.has(api)) {
    failed = true;
    console.error('FAIL preload API is not exposed:', api);
  }
}
if (failed) process.exit(1);
console.log('PASS: JavaScript syntax, page navigation, and preload API checks.');
