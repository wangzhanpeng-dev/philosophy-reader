import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash, webcrypto } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { JSDOM } from 'jsdom';
import { makeIndex } from '../src/search.js';
import { makeReader } from '../src/interpret.js';
import { localizeSources } from '../src/corpus-chinese.js';
import { unpackIndex, quickQuery, rankCorpus } from '../src/corpus-index.js';
import {
  sourceTerms,
  termCount,
  highlight,
  readingEvidence,
  neighbor,
} from '../src/source-terms.js';

const read = (name) => readFileSync(new URL('../' + name, import.meta.url));
const data = (name) => JSON.parse(read('data/' + name + '.json'));
const index = await unpackIndex(read('dist/corpus/index.bin'));
const catalog = data('catalog'),
  debates = data('debates');
const reader = makeReader(makeIndex(catalog, debates), catalog, debates, data('passages'));
localizeSources(index, catalog);
const h = (text) =>
  String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

test('Chinese glosses retain negation, avoid overlapping matches and never join index keywords to simulate an excerpt', () => {
  assert(termCount >= 280);
  for (const [query, expected] of [
    ['公民不服从', '公民不服从'],
    ['不相容论', '不相容论'],
    ['自由意志', '自由意志'],
    ['what is free will?', '自由意志'],
    ['prisoner’s dilemma', '囚徒困境'],
  ]) {
    assert.deepEqual(
      sourceTerms(query).map((t) => t.zh),
      [expected],
    );
  }
  const terms = sourceTerms('自由意志'),
    title = { doc: { title: 'Free will', author: 'test' }, parts: [], terms: ['free', 'will'] };
  assert.equal(readingEvidence(title, undefined, terms)[0].field, '标题');
  assert.deepEqual(
    readingEvidence({ ...title, doc: { title: 'Will', author: 'Anon' } }, 'Freely willing', terms),
    [],
  );
  assert.equal(readingEvidence(title, 'Freedom and FREE-WILL', terms)[0].field, '摘录');
  assert.match(highlight('free will <img>', terms, h), /<mark[^>]*>free will<\/mark> &lt;img&gt;/);
  assert(!highlight('incompatibilism', sourceTerms('相容论'), h).includes('<mark'));
});

test('precise terms recover named works instead of semantically distant partial anchors', () => {
  for (const [query, title] of [
    ['不相容论', /^Incompatibilism$/i],
    ['公民不服从', /^Civil Disobedience/i],
    ['什么是语用学？', /^Pragmatics/i],
    ['囚徒困境', /Prisoner.s Dilemma/i],
    ['认识不正义', /^Epistemic Injustice$/i],
    ['泛心论', /^Panpsychism$/i],
    ['他心问题', /Other Minds/i],
    ['意志薄弱', /Weakness of Will|Akrasia/i],
    ['宿命论', /^Fatalism$/i],
  ]) {
    const q = quickQuery(index, query, reader, catalog, debates);
    const hits = rankCorpus(index, { query, ...q, limit: 8 });
    assert(
      hits.slice(0, 3).some((p) => title.test(p.doc.title)),
      query + ' ' + hits.slice(0, 3).map((p) => p.doc.title),
    );
    assert(hits.find((p) => title.test(p.doc.title)).doc.zhTitle);
  }
});

test('adjacent readings never cross document boundaries, even for one-row works', () => {
  const docs = index.docs.filter((d) => d.size > 0);
  for (const d of docs) {
    assert.equal(neighbor(index, d.start, -1), null);
    assert.equal(neighbor(index, d.start, d.size), null);
    assert.equal(neighbor(index, d.start + d.size - 1, -d.size), null);
    assert.equal(neighbor(index, d.start, d.size - 1).doc, d);
  }
});

async function until(fn) {
  for (let n = 0; n < 700; n++) {
    if (fn()) return;
    await pause(30);
  }
  assert.fail(String(fn));
}
test('direct passage entry, context, feedback, filters and copying a source keep the query local', async (t) => {
  // Build only the component in memory, with real local assets and no network.
  const assets = {},
    calls = [],
    copies = [];
  for (const n of ['index.bin', 'excerpts.bin']) {
    const bytes = read('dist/corpus/' + n);
    assets[n] = [bytes.length, createHash('sha256').update(bytes).digest('hex')];
  }
  const bundle = await build({
    absWorkingDir: fileURLToPath(new URL('../', import.meta.url)),
    entryPoints: ['src/corpus.js'],
    bundle: true,
    format: 'iife',
    globalName: 'Corpus',
    write: false,
    define: { 'import.meta.url': 'document.baseURI', __CORPUS_FILES__: JSON.stringify(assets) },
    logLevel: 'silent',
  });
  const dom = new JSDOM('<main></main>', {
    url: 'https://atlas.test/#/concepts',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const w = dom.window;
  t.after(() => w.close());
  const q = (s) => w.document.querySelector(s),
    main = q('main');
  Object.assign(w, {
    Blob,
    Response,
    TextEncoder,
    TextDecoder,
    DecompressionStream,
    structuredClone,
    fetch: async (path) => {
      assert.match(path, /^\.\/corpus\/(index|excerpts)\.bin$/);
      calls.push(path);
      return new Response(read('dist/' + path));
    },
  });
  Object.defineProperty(w.crypto, 'subtle', { value: webcrypto.subtle });
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.navigator.clipboard = { writeText: async (text) => copies.push(text) };
  w.eval(bundle.outputFiles[0].text);
  const lookup = Object.fromEntries(
    Object.entries(catalog).map(([key, rows]) => [key, new Map(rows.map((r) => [r.id, r]))]),
  );
  const page = w.Corpus.corpusPage({
    main,
    h,
    reader,
    lookup,
    catalog,
    debates,
    state: {},
    link: () => '',
    ext: () => '',
  });
  page.open('人有自由意志吗？', 'passages');
  main.innerHTML = page.page();
  page.mount();
  await until(() => q('.corpus-credits'));
  const selected = q('blockquote mark').closest('.corpus-card'),
    sub = (s) => selected.querySelector(s);
  const id = Number(selected.dataset.sourceAnchor);
  assert.match(q('.src-lens').textContent, /自由意志.*Free will/i);
  assert.match(sub('.src-label').textContent, /摘录/);
  sub('[data-library^="context-"]').click();
  const steps = () => sub('.src-neighbor .src-context-actions').querySelectorAll('button');
  const offset = steps()[2].disabled ? -1 : 1;
  steps()[offset + 1].click();
  assert.equal(Number(sub('.src-neighbor [data-row-id]').dataset.rowId), id + offset);
  sub('.src-neighbor [data-library^="cite-"]').click();
  assert(copies[0].endsWith('#' + (id + offset + 1)));
  assert(!copies[0].includes('人有自由意志吗'));
  steps()[1].click();
  assert.equal(Number(sub('.src-neighbor [data-row-id]').dataset.rowId), id);
  sub('[data-library="closecontext"]').click();
  assert(sub('.src-neighbor').hidden);
  w.navigator.clipboard = undefined;
  sub('[data-library^="cite-"]').click();
  await until(() => sub('.src-fallback'));
  assert(sub('.src-fallback').value.endsWith('#' + (id + 1)));
  sub('[data-library^="useful-"]').click();
  q('[data-library="lens-useful"]').click();
  assert.equal(main.querySelectorAll('.corpus-card').length, 1);
  q('[data-library="lens-read"]').click();
  assert(!q('.corpus-terms'));
  assert(q('.corpus-card blockquote'));
  const filter = q('#source-filter');
  filter.value = 'NOTAVALIDNAME';
  filter.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert(!q('.corpus-card'));
  q('[data-library="unfilter"]').click();
  assert(q('.corpus-card'));
  const select = q('#corpus-provider');
  select.value = 'sep';
  select.dispatchEvent(new w.Event('change', { bubbles: true }));
  await until(() => q('.corpus-terms'));
  q('[data-library^="context-"]').click();
  assert(!q('.corpus-card blockquote'));
  assert.match(q('.src-neighbor').textContent, /仅有索引/);
  assert.equal(w.localStorage.length, 0);
  assert.equal(w.location.hash, '#/corpus');
  assert.deepEqual(calls, ['./corpus/index.bin', './corpus/excerpts.bin']);
});
