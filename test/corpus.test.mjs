import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { gunzipSync } from 'node:zlib';
import { setTimeout as pause } from 'node:timers/promises';
import { makeIndex } from '../src/search.js';
import { makeReader } from '../src/interpret.js';
import { unpackIndex, rankCorpus, quickQuery, count } from '../src/corpus-index.js';
import { unpackEncoder, weightsUrl } from '../src/corpus-encoder.js';

const file = (path) => readFileSync(new URL('../' + path, import.meta.url));
const asset = (name) => file('dist/corpus/' + name);
const read = (key) => JSON.parse(file('data/' + key + '.json'));
const catalog = read('catalog'),
  debates = read('debates');
const reader = makeReader(makeIndex(catalog, debates), catalog, debates, read('passages'));
const index = await unpackIndex(asset('index.bin'));

test('every indexed passage retains the original sign bits, provider, heading and byte range', () => {
  assert.equal(
    createHash('sha256').update(index.bits).digest('hex'),
    '927c6696888795ea1ec0f654532c3ae8308268071db68569a104a832e6194306',
  );
  assert.equal(index.vectors.size, 2200);
  assert.equal(index.docs.length, 6586);
  assert.equal(index.docs.filter((d) => d.size).length, 6581);
  const excerpts = JSON.parse(gunzipSync(asset('excerpts.bin')));
  assert.equal(Object.keys(excerpts).length, 64911);
  const n = {};
  let row = 0,
    offset = 0;
  for (const doc of index.docs) {
    assert(doc.url.startsWith('https://'));
    if (!doc.size) assert.equal(doc.source, 'wikipedia');
    n[doc.source] = (n[doc.source] ?? 0) + doc.size;
    for (let j = 0; j < doc.size; j++) {
      const p = index.passage(row);
      assert.equal(p.doc, doc);
      assert.equal(p.offset, offset);
      assert(p.first <= p.last && p.stop > offset && p.url.startsWith('https://'));
      assert.equal(Object.hasOwn(excerpts, row), !['iep', 'sep'].includes(doc.source));
      offset = p.stop;
      row++;
    }
  }
  assert.equal(row, count);
  assert.equal(offset, 328427105);
  assert.deepEqual(n, {
    sep: 58585,
    iep: 22078,
    wikipedia: 46946,
    standard_ebooks: 16754,
    gutenberg: 1136,
    wikisource: 75,
  });
});

test('Chinese anchors and English term feedback both retrieve across the complete vector space', () => {
  for (const [query, pattern] of [
    ['人有自由意志吗？', /free will/i],
    ['美德可以教吗？', /virtue|ethics|meno/i],
    ['爱情是占有吗？', /love/i],
    ['为什么我越得到自己想要的东西，就越觉得不满足？', /epicurus|principal doctrines|pleasure/i],
    ['Does the trolley problem require a utilitarian solution?', /trolley problem/i],
  ]) {
    const rows = rankCorpus(index, {
      query,
      ...quickQuery(index, query, reader, catalog, debates),
    });
    assert(
      rows.slice(0, 6).some((p) => pattern.test(p.doc.title)),
      query + ' ' + rows.slice(0, 6).map((p) => p.doc.title),
    );
    assert.equal(new Set(rows.slice(0, 8).map((p) => p.doc.id)).size, 8);
    assert(
      rows.every(
        (p, i) =>
          !rows.slice(0, i).some((r) => r.doc === p.doc && p.first <= r.last && p.last >= r.first),
      ),
    );
  }
  const q = quickQuery(index, '知识与经验', reader, catalog, debates);
  const sep = rankCorpus(index, { ...q, source: 'sep' });
  assert(sep.length && sep.every((p) => p.doc.source === 'sep'));
  const doc = sep[0].doc;
  const hits = rankCorpus(index, { ...q, document: doc.number });
  assert(hits.length && hits.every((p) => p.doc === doc));
  const related = rankCorpus(index, { vector: index.like(hits[0].row), exclude: doc.number });
  assert(related.length && related.every((p) => p.doc !== doc));
  assert.deepEqual(rankCorpus(index, quickQuery(index, '我饿了', reader, catalog, debates)), []);
});

test('web BPE preserves the pinned Jina token IDs, query prefix and EOS', async () => {
  const { tokenize } = await unpackEncoder(asset('encoder.bin'));
  assert.deepEqual(
    tokenize('美德可以教吗？'),
    [2929, 25, 105913, 101597, 74770, 100927, 103054, 11571, 128001],
  );
  assert.deepEqual(
    tokenize('Can virtue be taught?'),
    [2929, 25, 3053, 35460, 387, 15972, 30, 128001],
  );
  assert.deepEqual(
    tokenize("Je pense, donc je suis. 10875 I'd"),
    [2929, 25, 14465, 73953, 11, 39587, 4864, 36731, 13, 220, 6640, 2075, 358, 4265, 128001],
  );
});

async function until(condition) {
  for (let i = 0; i < 600; i++) {
    if (condition()) return;
    await pause(30);
  }
  assert.fail('Timed out waiting for ' + condition.toString());
}

test('built reader loads only fixed assets, keeps queries private and navigates from a reading to individual sources', async () => {
  const calls = [];
  let fail = true;
  const dom = new JSDOM(file('dist/index.html').toString(), {
    url: 'https://example.org/#/topics',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(w) {
      w.scrollTo = () => {};
      w.HTMLElement.prototype.scrollIntoView = () => {};
      Object.defineProperty(w.crypto, 'subtle', { value: webcrypto.subtle });
      Object.assign(w, {
        TextEncoder,
        TextDecoder,
        Blob,
        Response,
        DecompressionStream,
        structuredClone,
        fetch: async (url) => {
          calls.push(url);
          if (url === weightsUrl && process.env.JINA_WEIGHTS)
            return new Response(readFileSync(process.env.JINA_WEIGHTS));
          assert.match(url, /^\.\/corpus\/(?:index|excerpts|encoder)\.bin$/);
          if (fail) {
            fail = false;
            return new Response('truncated');
          }
          return new Response(asset(url.split('/').at(-1)));
        },
      });
    },
  });
  const w = dom.window,
    d = w.document,
    q = (s) => d.querySelector(s),
    click = (s) => q(s).click();
  const form = () => q('#corpus-form').requestSubmit();
  try {
    assert.equal(calls.length, 0);
    const input = '人有自由意志吗？';
    q('#meaning-query').value = input;
    click('[data-search-corpus="search"]');
    await until(() => q('#corpus-results [role=alert]'));
    assert.equal(w.location.hash, '#/corpus');
    assert.equal(q('#corpus-query').value, input);
    form();
    await until(() => q('.corpus-credits'));
    assert.match(q('.corpus-list').textContent, /Free will/i);
    assert.equal(d.querySelectorAll('.corpus-card').length, 8);
    assert(q('.corpus-card a').href.startsWith('https://'));
    assert.deepEqual(calls, ['./corpus/index.bin', './corpus/index.bin', './corpus/excerpts.bin']);
    const provider = q('#corpus-provider');
    provider.value = 'iep';
    provider.dispatchEvent(new w.Event('change', { bubbles: true }));
    await until(() => q('.corpus-terms'));
    assert(!q('.corpus-card blockquote'));
    assert(
      [...d.querySelectorAll('.corpus-card .category')].every((n) =>
        n.textContent.includes('互联网哲学百科'),
      ),
    );
    click('[data-library="next"]');
    assert.match(q('.corpus-pages').textContent, /第 2/);
    click('[data-library^="like-"]');
    await until(() => q('[data-library="original"]'));
    click('[data-library="catalog"]');
    await until(() => q('.corpus-summary'));
    assert.match(q('.corpus-summary').textContent, /6,586/);
    q('#corpus-query').value = 'Eros and Civilization';
    form();
    assert.match(q('.corpus-list').textContent, /仅目录/);
    q('#corpus-query').value = 'David Hume';
    form();
    click('[data-library^="doc-"]');
    assert(q('.corpus-scope'));
    assert.match(q('.corpus-summary').textContent, /原文顺序/);
    click('[data-library="reset"]');
    q('#corpus-query').value = '<img src=x> 人有自由意志吗？';
    form();
    await until(() => q('.corpus-list'));
    assert(!q('.corpus img'));
    assert.equal(w.localStorage.length, 0);
    if (process.env.JINA_WEIGHTS) {
      q('#corpus-query').value = '美德可以教吗？';
      q('#corpus-query').dispatchEvent(new w.Event('input', { bubbles: true }));
      click('[data-library="model"]');
      await until(() => q('.corpus-error') || q('.corpus-list'));
      assert(!q('.corpus-error'), q('.corpus-error')?.textContent);
      assert.match(q('.corpus-summary').textContent, /多语原句检索/);
      assert.match(q('.corpus-list').textContent, /Meno|Virtue/i);
    }
    w.location.hash = '#/compare';
    await until(() => q('[data-example="nature"]'));
    click('[data-example="nature"]');
    await until(() => q('[data-search-corpus="selected"]'));
    click('[data-search-corpus="selected"]');
    await until(() => q('.corpus-list'));
    assert.match(q('#corpus-query').value, /向善/);
    click('[data-back-to-text]');
    await until(() => q('#reading-detail'));
    assert(!calls.some((url) => url.includes('?')));
  } finally {
    w.close();
  }
});

test('file: reader accepts local packs and runs without network or a web origin', async () => {
  let requests = 0;
  const dom = new JSDOM(file('dist/index.html').toString(), {
    url: 'file:///philosophy-atlas.html#/corpus',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    beforeParse(w) {
      w.scrollTo = () => {};
      w.HTMLElement.prototype.scrollIntoView = () => {};
      Object.defineProperty(w.crypto, 'subtle', { value: webcrypto.subtle });
      Object.assign(w, {
        TextEncoder,
        TextDecoder,
        Blob,
        Response,
        DecompressionStream,
        structuredClone,
        fetch: async () => {
          requests++;
          throw new Error('offline');
        },
      });
    },
  });
  const w = dom.window,
    q = (s) => w.document.querySelector(s);
  function choose(selector, files) {
    const el = q(selector);
    Object.defineProperty(el, 'files', { value: files });
    el.dispatchEvent(new w.Event('change', { bubbles: true }));
  }
  try {
    choose(
      '#corpus-pack',
      ['index.bin', 'encoder.bin', 'excerpts.bin'].map((name) => new File([asset(name)], name)),
    );
    q('[data-library="eg-0"]').click();
    await until(() => q('.corpus-credits'));
    assert.match(q('.corpus-list').textContent, /free will/i);
    if (process.env.JINA_WEIGHTS) {
      q('#corpus-query').value = '美德可以教吗？';
      q('#corpus-query').dispatchEvent(new w.Event('input', { bubbles: true }));
      choose('#corpus-model', [
        new File([readFileSync(process.env.JINA_WEIGHTS)], 'model_q4.onnx_data'),
      ]);
      await until(() => q('.corpus-error:not(:empty)') || q('.corpus-list'));
      assert(!q('.corpus-error:not(:empty)'), q('.corpus-error')?.textContent);
      assert.match(q('.corpus-summary').textContent, /多语原句检索/);
      assert.match(q('.corpus-list').textContent, /Meno|Virtue/i);
    }
    assert.equal(requests, 0);
  } finally {
    w.close();
  }
});
