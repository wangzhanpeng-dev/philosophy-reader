import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { gunzipSync } from 'node:zlib';
import { setTimeout as pause } from 'node:timers/promises';
import { localizeSources, pairChinese } from '../src/corpus-chinese.js';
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
  assert.equal(index.vectors.size, 2264);
  for (const v of catalog.views) assert(index.vectors.has('v:' + v.id), v.id);
  for (const b of catalog.books) assert(index.vectors.has('b:' + b.id), b.id);
  for (const t of debates)
    for (const suffix of ['', ':0', ':1'])
      assert(index.vectors.has('t:' + t.id + suffix), t.id + suffix);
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

test('Chinese lookup scopes by author and work, recognizes everyday questions, and abstains on unrelated input', () => {
  for (const q of ['《爱的艺术》', '弗洛姆的《爱的艺术》', '弗洛姆', 'The Art of Loving']) {
    const { views } = reader.chinese(q);
    assert.equal(views.length, 10, q);
    assert(views.every(({ item }) => item.author === 'fromm' && item.book === 'art-of-loving'));
  }
  for (const [q, id] of [
    ['无知之幕', 'rawls-v2'],
    ['罗尔斯 无知之幕', 'rawls-v2'],
    ['康德的自由意志', 'kant-causality'],
    ['人性本善', 'mencius-v1'],
    ['爱', 'fromm-practice'],
    ['爱情', 'fromm-beginning'],
  ])
    assert.equal(reader.chinese(q).views[0]?.item.id, id, q);
  for (const [q, id] of [
    ['为什么越有钱越贪心', 'wealth'],
    ['认识自己才能去爱', 'knowing-love'],
    ['为什么虐待会产生忠诚', 'recognition'],
    ['爱情是占有吗？', 'possession'],
    ['恋爱的多巴胺', 'embodiment'],
  ])
    assert.equal(reader.chinese(q).topics[0]?.item.id, id, q);
  for (const q of ['我饿了', '天气晴朗', '  ']) assert.deepEqual(reader.chinese(q).views, [], q);
});

test('Chinese names and quoted titles recover all authors and books, including namesakes and questions', () => {
  for (const p of catalog.people)
    assert(
      reader.chinese(p.name).views.some((v) => v.item.author === p.id),
      p.name,
    );
  for (const b of catalog.books)
    assert(
      reader.chinese('《' + b.title + '》').views.some((v) => v.item.book === b.id),
      b.title,
    );
  const zeno = catalog.views.find((v) => v.id === 'zeno-study-2');
  assert.equal(reader.chinese(zeno.claim).views[0].item.id, zeno.id);
  assert.equal(reader.chinese('《忏悔录》').works.length, 2);
  assert.equal(reader.chinese('托尔斯泰的《忏悔录》').work.id, 'tolstoy-b1');
  for (const title of [
    '柏拉图式的爱',
    '言语行为',
    '形而上学的界限',
    '例外状态与主权',
    '实用主义准则',
  ])
    assert.equal(reader.chinese(title).views[0]?.item.title, title);
});

test('the new readings can be retrieved individually and in debates with direct references', () => {
  const latest = catalog.views.filter((v) => v.edition === 6);
  const referenced = new Set(
    debates.flatMap((t) =>
      t.positions.flatMap((p) => [...p.support, ...p.oppose].map((e) => e.view)),
    ),
  );
  assert.equal(latest.length, 39);
  assert.equal(new Set(latest.map((v) => v.author)).size, 25);
  for (const v of latest) {
    assert(referenced.has(v.id) && v.passage && v.ask && v.limit && v.book, v.id);
    for (const q of [v.title, v.claim]) assert.equal(reader.chinese(q).views[0]?.item.id, v.id, q);
  }
  for (const t of debates.slice(-8))
    assert.equal(reader.chinese(t.question).topics[0]?.item.id, t.id);
});

test('source aliases cover the 115 primary works and pair readings by passage without duplicates', () => {
  localizeSources(index, catalog);
  const works = index.docs.filter((d) =>
    ['standard_ebooks', 'gutenberg', 'wikisource'].includes(d.source),
  );
  assert.equal(works.length, 115);
  assert(works.every((d) => d.zhTitle && d.zhAuthor));
  const query = '美德可以教吗？';
  const rows = rankCorpus(index, {
    query,
    ...quickQuery(index, query, reader, catalog, debates),
  }).slice(0, 8);
  const meno = rows.find((p) => p.doc.title === 'Meno');
  assert.equal(meno.doc.zhTitle, '美诺篇');
  assert.equal(meno.doc.zhAuthor, '柏拉图');
  const books = new Map(catalog.books.map((b) => [b.id, b]));
  const related = pairChinese(index, rows, reader.chinese(query).views, books);
  assert.equal(related.get(meno.row)?.id, 'plato-meno');
  assert.equal(new Set(related.values()).size, related.size);
  assert.equal(pairChinese(index, rows, [], books).size, 0);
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
  const calls = [],
    translations = [];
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
        Translator: {
          create: async ({ sourceLanguage, targetLanguage }) => {
            assert.equal(sourceLanguage, 'en');
            assert.equal(targetLanguage, 'zh');
            return {
              translate: async (excerpt) => {
                translations.push(excerpt);
                return '本地译文 <img src=x>';
              },
            };
          },
        },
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
    await until(() => q('.cn-view'));
    assert.equal(calls.length, 0);
    assert.match(q('.cn-views').textContent, /自由/);
    click('[data-library="passages"]');
    await until(() => q('#corpus-results [role=alert]'));
    assert.equal(w.location.hash, '#/corpus');
    assert.equal(q('#corpus-query').value, input);
    form();
    await until(() => q('.corpus-credits'));
    assert.match(q('.corpus-list').textContent, /Free will/i);
    assert.equal(d.querySelectorAll('.corpus-card').length, 8);
    assert(q('.corpus-card a').href.startsWith('https://'));
    assert.deepEqual(calls, ['./corpus/index.bin', './corpus/index.bin', './corpus/excerpts.bin']);
    assert(q('.cn-companion a[href^="#/view/"]'));
    const translate = q('[data-library^="translate-"]');
    const card = translate.closest('article');
    assert.equal(translations.length, 0);
    translate.click();
    await until(() => card.querySelector('.cn-translation').textContent.includes('本机试译'));
    assert.deepEqual(translations, [card.querySelector('blockquote').textContent]);
    assert(!card.querySelector('img'));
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
    q('#corpus-query').value = '柏拉图 美诺篇';
    form();
    assert.match(q('.corpus-card h3').textContent, /美诺篇.*Meno/);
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
    await until(() => q('.cn-view'));
    assert.match(q('.cn-views').textContent, /孟子/);
    click('[data-library="passages"]');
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
    assert(q('.cn-latest a[href="#/ideas/latest"]'));
    q('#corpus-query').value = '《忏悔录》';
    q('#corpus-form').requestSubmit();
    assert(q('.cn-also a[href="#/book/augustine-b1"]'));
    assert(q('.cn-also a[href="#/book/tolstoy-b1"]'));
    q('[data-library="eg-1"]').click();
    assert.match(q('.corpus-summary').textContent, /爱的艺术.*10 条观点/);
    assert.equal(w.document.querySelectorAll('.cn-view').length, 8);
    q('[data-library="next"]').click();
    assert.equal(w.document.querySelectorAll('.cn-view').length, 2);
    assert(q('.cn-view details'));
    q('[data-library="prev"]').click();
    assert.equal(requests, 0);
    choose(
      '#corpus-pack',
      ['index.bin', 'encoder.bin', 'excerpts.bin'].map((name) => new File([asset(name)], name)),
    );
    q('[data-library="eg-3"]').click();
    assert(q('.cn-view'));
    q('[data-library="passages"]').click();
    await until(() => q('.corpus-credits'));
    assert.match(q('.corpus-list').textContent, /free will/i);
    assert(!q('[data-library^="translate-"]'));
    q('[data-library="ideas"]').click();
    assert(q('.cn-pair a[href="#/topic/freewill/0"]'));
    assert(q('.cn-pair a[href="#/topic/freewill/1"]'));
    const claim = q('.cn-claim').textContent;
    q('[data-library^="lookup-"]').click();
    await until(() => q('.corpus-list'));
    assert.equal(q('#corpus-query').value, claim);
    q('[data-library="ideas"]').click();
    assert(q('.cn-pair a[href="#/topic/freewill/0"]'));
    q('[data-library="eg-1"]').click();
    const bookQuery = q('#corpus-query').value;
    q('[data-library="next"]').click();
    const second = q('.cn-title').hash;
    q('.cn-view details').open = true;
    q('[data-library^="lookup-"]').click();
    await until(() => q('.corpus-list'));
    q('[data-library="back-cn"]').click();
    assert.equal(q('#corpus-query').value, bookQuery);
    assert.equal(q('.cn-title').hash, second);
    assert(q('.cn-view details').open);
    assert.equal(w.document.querySelectorAll('.cn-view').length, 2);
    q('[data-library^="lookup-"]').click();
    await until(() => q('.corpus-list'));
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
