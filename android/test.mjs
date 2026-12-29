// Exercise the actual packaged HTML and binary assets, with no HTTP fallback.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { setTimeout as pause } from 'node:timers/promises';
import { JSDOM, VirtualConsole } from 'jsdom';

const apk = process.argv[2] || fileURLToPath(new URL('./build/PhilosophyAtlas-v22.0.0.apk', import.meta.url));
const asset = name => execFileSync('unzip', ['-p', apk, 'assets/' + name], { maxBuffer: 64 << 20 });
const bins = new Map();
for (const file of ['index.bin', 'encoder.bin', 'excerpts.bin']) {
  const name = 'corpus/' + file;
  const packaged = asset(name);
  assert(packaged.equals(readFileSync(new URL('../dist/' + name, import.meta.url))), file);
  bins.set('/' + name, packaged);
}
const errors = [], downloads = [], calls = [];
const log = new VirtualConsole();
log.on('jsdomError', e => errors.push(e.message));
const { window: w } = new JSDOM(asset('index.html').toString(), {
  url: 'https://appassets.androidplatform.net/index.html',
  pretendToBeVisual: true, runScripts: 'dangerously', virtualConsole: log,
  beforeParse(view) {
    view.scrollTo = () => {};
    view.HTMLElement.prototype.scrollIntoView = () => {};
    Object.defineProperty(view.crypto, 'subtle', { value: webcrypto.subtle });
    Object.assign(view, {
      TextEncoder, TextDecoder, Blob, Response, DecompressionStream, structuredClone, atob,
      async fetch(path) {
        const url = new URL(path, view.location.href);
        calls.push(url.pathname);
        assert.equal(url.origin, view.location.origin);
        assert(bins.has(url.pathname), url.pathname);
        return new Response(bins.get(url.pathname));
      }
    });
  }
});
const q = s => w.document.querySelector(s);
const click = s => { assert(q(s), s); q(s).click(); };
const input = (s, value) => {
  q(s).value = value;
  q(s).dispatchEvent(new w.Event('input', { bubbles: true }));
};
const file = (s, value) => {
  const node = q(s);
  Object.defineProperty(node, 'files', { value: [value] });
  node.dispatchEvent(new w.Event('change', { bubbles: true }));
};
async function navigate(hash) {
  if (w.location.hash === hash) return;
  const done = new Promise(resolve => w.addEventListener('hashchange', resolve, { once: true }));
  w.location.hash = hash;
  await done;
}
async function until(fn) {
  const end = Date.now() + 45000;
  while (!fn() && Date.now() < end && !errors.length) await pause(25);
  assert.deepEqual(errors, []);
  assert(fn(), String(fn) + ' ' + (q('.corpus-error')?.textContent || ''));
}
try {
  assert.equal(w.document.querySelectorAll('nav a[data-tab] svg').length, 5);
  assert(q('.header-tools a[href="#/corpus"]'));
  const message = new w.Event('message');
  Object.assign(message, { data: 'atlas-export', ports: [{
    postMessage(data) { downloads.push(JSON.parse(data)); }
  }] });
  w.dispatchEvent(message);
  await navigate('#/compare');
  input('#passage', '人性本善。知识都来自经验吗？');
  q('#read-form').requestSubmit();
  await until(() => q('.lane.support'));
  assert.equal(q('#piece').options.length, 2);
  click('[data-mode="depth"]');
  assert.equal(q('[data-depth-select]').options.length, 2);
  click('[data-mode="overview"]');
  assert.match(q('[data-line="0"] .names-support').textContent, /孟子/);
  assert.match(q('[data-line="0"] .names-oppose').textContent, /荀子/);
  click('[data-download-report]');
  assert.match(downloads[0].name, /\.txt$/);
  assert.match(downloads[0].text, /知识都来自经验/);
  assert.equal(w.localStorage.length, 0);
  click('[data-open-reading="0"]');
  click('[data-act="export"]');
  assert.match(downloads[1].name, /\.argdown$/);
  click('.lane.support .bookmark');
  await navigate('#/journal/saved');
  click('[data-notes="export"]');
  assert.match(downloads[2].name, /\.json$/);
  assert.equal(JSON.parse(downloads[2].text).saved.length, 1);
  for (const {name} of downloads) assert.match(name, /^[\p{L}\p{N}_-]{1,100}\.(json|txt|argdown)$/u);
  click('.saved-item .bookmark');
  assert(!q('.saved-item'));
  file('#notes-file', new Blob([downloads[2].text]));
  await until(() => q('.saved-item'));
  console.log('OK: five tabs, multi-claim analysis, opposing positions, three export messages, bookmark restore');
  // Use only bundled pages and a synthetic position. A profile must never
  // render merely because a saved judgment exists.
  await navigate('#/concepts/desire');
  assert(q('.cp-map') && q('.cp-columns'));
  await navigate('#/systems/lacan');
  assert(q('.sy-source a'));
  await navigate('#/roundtable/sincerity/0');
  assert.match(q('main').textContent, /模拟/);
  assert.match(q('#rt-stage').textContent, /质疑/);
  click('[data-rt-step="3"]');
  assert(q('#rt-stage blockquote'));
  await navigate('#/topic/nature/1');
  const judgment = q('form[data-topic="nature"]');
  judgment.elements.position[1].click();
  judgment.requestSubmit();
  await navigate('#/profile');
  assert(!q('.growth'));
  click('[data-recall="profile"]');
  assert(q('.growth'));
  await navigate('#/guides/art-of-loving');
  click('#display-tools');
  click('[data-value="night"]');
  assert.equal(w.document.documentElement.dataset.theme, 'night');
  click('#rd-focus');
  assert(!q('#rd-exit').hidden);
  click('#rd-exit');
  assert.equal(w.localStorage.getItem('philosophy-atlas.resume.v1'), null);
  await navigate('#/profile');
  assert(!q('.growth'));
  console.log('OK: argument view, concept and thinker links, simulated debate, profile consent and reading mode');
  await navigate('#/corpus');
  input('#corpus-query', '人有自由意志吗？');
  q('#corpus-form').requestSubmit();
  await until(() => q('.cn-view'));
  assert.match(q('.cn-views').textContent, /自由/);
  assert.deepEqual(calls, []);
  click('[data-library="passages"]');
  await until(() => q('.corpus-card h3'));
  assert.match(q('.corpus-card h3').textContent, /free will/i);
  assert.deepEqual(calls, ['/corpus/index.bin', '/corpus/excerpts.bin']);
  assert(!q('[data-library="model"]'));
  assert.match(q('.src-lens').textContent, /自由意志.*Free will/i);
  click('[data-library^="context-"]');
  assert(q('.src-neighbor [data-row-id]'));
  click('[data-library="closecontext"]');
  console.log('OK: Chinese ideas, offline corpus search, binary parity');
  if (process.env.JINA_WEIGHTS) {
    input('#corpus-query', '美德可以教吗？');
    file('#corpus-model', new Blob([readFileSync(process.env.JINA_WEIGHTS)]));
    await until(() => q('.corpus-summary')?.textContent.includes('多语原句检索'));
    assert.match(q('.corpus-list').textContent, /Meno|Virtue/i);
    assert.equal(calls.at(-1), '/corpus/encoder.bin');
    console.log('OK: imported multilingual model, local inference');
  }
  assert.deepEqual(errors, []);
} finally { w.close(); }
