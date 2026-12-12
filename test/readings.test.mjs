import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ArgdownApplication, ParserPlugin, DataPlugin, ModelPlugin } from '@argdown/core';
import { makeIndex, splitPassage, findReadings, rankFragment, exportArgdown } from '../src/search.js';

const read = (name) => JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url)));
const catalog = read('catalog'),
  debates = read('debates');
const lookup = Object.fromEntries(
  Object.entries(catalog).map(([k, items]) => [k, new Map(items.map((item) => [item.id, item]))]),
);
const index = makeIndex(catalog, debates);
const first = (text) => rankFragment(splitPassage(text)[0], index);

test('each author, work, primary locator and comparative reference resolves', () => {
  for (const [type, items] of Object.entries(catalog)) assert.equal(lookup[type].size, items.length);
  for (const author of catalog.people) {
    assert(catalog.books.some((b) => b.author === author.id));
    assert(catalog.views.some((v) => v.author === author.id));
    assert.match(author.reference, /^https:\/\//);
  }
  for (const book of catalog.books) {
    assert(lookup.people.has(book.author));
    assert(catalog.views.some((v) => v.book === book.id));
    assert(book.first && book.ask && book.source && /^https:\/\//.test(book.url));
  }
  for (const view of catalog.views) {
    assert.equal(lookup.books.get(view.book)?.author, view.author);
    assert(view.reason && view.limit && view.passage);
  }
  assert.equal(new Set(debates.map((d) => d.id)).size, debates.length);
  for (const topic of debates) {
    assert.equal(topic.positions.length, 2);
    for (const position of topic.positions) {
      const edges = [...position.support, ...position.oppose];
      assert(edges.length > 0);
      for (const edge of edges) assert(lookup.views.has(edge.view) && edge.why && edge.part);
    }
  }
});
test('all authored statements and paraphrases retrieve their own reading and direction', () => {
  for (const topic of debates)
    for (const [side, p] of topic.positions.entries()) {
      for (const s of [p.claim, ...p.phrases]) {
        const hit = first(s);
        assert.deepEqual([hit?.kind, hit?.item.id, hit?.side], ['topic', topic.id, side], s);
      }
    }
});
test('new wording, denial, attribution, uncertainty, and unrelated input are distinguished', () => {
  for (const [s, id, side] of [
    ['人之初，性本善。', 'nature', 0],
    ['我不认为人性本善。', 'nature', 1],
    ['有人说人性本善，但我不同意。', 'nature', 1],
    ['知识不仅来自经验，还需要理性。', 'knowledge', 1],
    ['一个举动对不对，关键看最后能让多少人过得更好。', 'ethics', 0],
    ['规则记得再熟，也不等于真的会用。', 'learning', 1],
    ['知识都来自经验吗？', 'knowledge', null],
    ['人性', 'nature', null],
    ['哲学家如何看待自由？', 'freedom', null],
    ['目的正当就能不择手段。', 'ends', 0],
  ]) {
    const hit = first(s);
    assert.deepEqual([hit?.item.id, hit?.side], [id, side], s);
  }
  assert(first('有人说人性本善。').segment.reported);
  assert.equal(first('穆勒').items[0].item.id, 'mill');
  assert.equal(first('梦的解析').items[0].item.id, 'dreams');
  assert.equal(first('茶水已经凉了，我今天带了一把蓝伞。'), null);
});
test('multiple sentences, a long passage and an interrupted search preserve their intended scope', async () => {
  const passage = '我认为知识来自经验，但是我不认为命运早就写好了。';
  const a = await findReadings(passage, index);
  assert.deepEqual(
    a.hits.map((h) => [h.item.id, h.side]),
    [
      ['knowledge', 0],
      ['freedom', 0],
    ],
  );
  assert(a.hits.every((h) => passage.includes(h.segment.text)));
  const long = '春天来了天气很好'.repeat(260) + '人性本善。';
  assert((await findReadings(long, index)).hits.some((h) => h.item?.id === 'nature' && h.side === 0));
  assert.equal(await findReadings('人性本善。', index, () => false), null);
});
test('official Argdown parser preserves every exported support and attack edge', () => {
  const parser = new ArgdownApplication();
  parser.addPlugin(new ParserPlugin(), 'parse');
  parser.addPlugin(new DataPlugin(), 'model');
  parser.addPlugin(new ModelPlugin(), 'model');
  for (const topic of debates)
    for (const p of topic.positions) {
      const input = exportArgdown(p.claim, p.support, p.oppose, lookup);
      const model = parser.run({ process: ['parse', 'model'], input, logLevel: 'error' });
      assert.equal(model.lexerErrors?.length ?? 0, 0, topic.id);
      assert.equal(model.parserErrors?.length ?? 0, 0, topic.id);
      assert.deepEqual(Object.keys(model.statements), ['待议主张']);
      assert.equal(model.relations.filter((r) => r.relationType === 'support').length, p.support.length);
      assert.equal(model.relations.filter((r) => r.relationType === 'attack').length, p.oppose.length);
      assert(model.relations.every((r) => r.to.title === '待议主张'));
    }
});
