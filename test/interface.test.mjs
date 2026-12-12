import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';

const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
function open(hash = '#/compare') {
  const errors = [],
    downloads = [];
  const logger = new VirtualConsole();
  logger.on('jsdomError', (e) => errors.push(e.message));
  const dom = new JSDOM(html, {
    url: 'file:///philosophy-atlas.html' + hash,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: logger,
    beforeParse(w) {
      w.scrollTo = () => {};
      w.HTMLElement.prototype.scrollIntoView = () => {};
      w.URL.createObjectURL = (blob) => {
        downloads.push(blob);
        return 'blob:local-test';
      };
      w.URL.revokeObjectURL = () => {};
    },
  });
  const w = dom.window,
    d = w.document;
  d.addEventListener('click', (e) => {
    if (e.target.closest('a[download]')) e.preventDefault();
  });
  const q = (sel) => d.querySelector(sel);
  async function navigate(hash) {
    if (w.location.hash === hash) return;
    const done = new Promise((resolve) => w.addEventListener('hashchange', resolve, { once: true }));
    w.location.hash = hash;
    await done;
  }
  function fill(sel, value) {
    const node = q(sel);
    node.value = value;
    node.dispatchEvent(new w.Event('input', { bubbles: true }));
  }
  async function submit(value) {
    fill('#passage', value);
    q('#read-form').requestSubmit();
    const end = Date.now() + 3000;
    while (q('#read-form').hasAttribute('aria-busy') && Date.now() < end)
      await new Promise((r) => setTimeout(r, 10));
    assert(!q('#read-form').hasAttribute('aria-busy'));
  }
  return { w, d, q, errors, downloads, navigate, fill, submit };
}
test('offline interaction connects an input to reasons, a view, a book, and a downloadable map', async () => {
  const { q, w, d, navigate, errors, downloads, submit } = open();
  try {
    assert(q('.hero img').src.startsWith('data:image/webp;base64,'));
    assert(!q('script[src],link[rel="stylesheet"]'));
    await submit('人性本善。知识都来自经验吗？');
    assert.equal(q('#piece').options.length, 2);
    assert.match(q('.lane.support').textContent, /孟子/);
    assert.match(q('.lane.oppose').textContent, /荀子/);
    assert.match(q('.role').textContent, /支持前提/);
    q('[data-act=export]').click();
    assert.equal(downloads.length, 1);
    const book = q('.edge-source a').hash;
    await navigate(book);
    assert.match(q('h1').textContent, /孟子/);
    assert.match(q('.detail-block').textContent, /公孙丑上/);
    const view = q('.view-summary a').hash;
    await navigate(view);
    assert(q('.aside-panel a.ext').href.startsWith('https://'));
    await navigate('#/compare');
    assert.equal(q('#passage').value, '人性本善。知识都来自经验吗？');
    q('#piece').value = '1';
    q('#piece').dispatchEvent(new w.Event('change', { bubbles: true }));
    assert(!q('.lanes'));
    q('[data-side="0"]').click();
    assert.match(q('.lane.support').textContent, /休谟/);
    assert.match(q('.lane.oppose').textContent, /康德/);
    await submit('只要结果好手段就正当。');
    assert(q('.lane.support .lane-empty'));
    assert.match(q('.lane.oppose').textContent, /加缪/);
    await submit('<img src=x onerror=alert(1)> 人性本善。');
    assert(!q('#matches img'));
    assert(q('blockquote').textContent.includes('<img'));
    await submit('星期三买了几把蓝色的雨伞。');
    assert(q('.no-matches'));
    q('[data-act=clear]').click();
    assert.equal(q('#passage').value, '');
    assert(!q('.no-matches'));
    assert.equal(d.activeElement.id, 'passage');
    await submit('   ');
    assert.equal(q('#passage').getAttribute('aria-invalid'), 'true');
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});
test('people and books share canonical authors and aliases; topic and detail links work from a cold start', async () => {
  const { q, w, d, fill, navigate, errors } = open('#/thinkers');
  try {
    fill('#catalog-search', '穆勒');
    assert.equal(d.querySelectorAll('.catalog-card').length, 1);
    assert.match(q('.catalog-card h3').textContent, /密尔/);
    await navigate('#/thinker/mill');
    assert(q('.pairing a'));
    assert.match(q('.detail-layout').textContent, /论自由/);
    await navigate('#/books');
    fill('#catalog-search', '穆勒');
    assert.equal(d.querySelectorAll('.book-card').length, 2);
    q('[data-filter="进阶"]').click();
    assert.equal(d.querySelectorAll('.book-card').length, 1);
    assert.match(q('.book-card').textContent, /功利主义/);
    await navigate('#/topic/nature');
    assert(q('h1'));
    q('[data-side="1"]').click();
    assert.match(q('.lane.support').textContent, /荀子/);
    await navigate('#/view/repression');
    assert.match(q('h1').textContent, /无意识/);
    await navigate('#/book/does-not-exist');
    assert.match(q('h1').textContent, /找不到/);
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});
