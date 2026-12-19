import test from 'node:test';
import { createHash } from 'node:crypto';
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
  assert.equal(catalog.people.filter((p) => !catalog.books.some((b) => b.author === p.id)).length, 12);
  for (const author of catalog.people) {
    assert(
      author.question && author.name && author.intro && author.start && author.group && author.school,
    );
    assert(catalog.views.filter((v) => v.author === author.id).length >= 5, author.id);
    assert.match(author.reference, /^https:\/\//);
  }
  for (const book of catalog.books) {
    assert(lookup.people.has(book.author));
    assert(catalog.views.some((v) => v.book === book.id));
    if (book.coauthor) assert(lookup.people.has(book.coauthor));
    if (book.first || book.ask) assert(book.first && book.ask);
    assert(book.title && book.intro && book.source && /^https:\/\//.test(book.url));
  }
  for (const view of catalog.views) {
    assert(lookup.people.has(view.author));
    if (view.book) {
      const book = lookup.books.get(view.book);
      assert(book && [book.author, book.coauthor].includes(view.author), view.id);
    } else assert(view.passage, view.id);
    assert(view.title && view.claim && view.reason && view.claim !== view.reason, view.id);
    if (view.limit) assert(view.passage && view.book);
  }
  assert.equal(new Set(debates.map((d) => d.id)).size, debates.length);
  for (const topic of debates) {
    assert.equal(topic.positions.length, 2);
    for (const position of topic.positions) {
      const edges = [...position.support, ...position.oppose];
      assert(edges.length > 0);
      assert.equal(new Set(edges.map((e) => e.view)).size, edges.length);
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
    ['我不认为机器能思考。', 'machines', 1],
    ['智能机器能够真正理解语言吗？', 'machines', null],
    ['服从不等于忠诚。', 'recognition', 1],
    ['不能说一切都是最好的安排。', 'evil', 1],
    ['美德就是知识。', 'virtue', 0],
    ['贫富差距应该有利于最穷的人。', 'justice', 0],
  ]) {
    const hit = first(s);
    assert.deepEqual([hit?.item.id, hit?.side], [id, side], s);
  }
  assert(first('有人说人性本善。').segment.reported);
  assert.equal(first('穆勒').items[0].item.id, 'mill');
  assert.equal(first('梦的解析').items[0].item.id, 'dreams');
  assert.equal(first('我今天有点恶心。'), null);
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

test('the pinned Philosophy Web names, titles, ideas and relationships are represented in full', () => {
  const upstream = (items, id) =>
    items
      .filter((item) => item.author === id && Number.isInteger(item.sourceIndex))
      .sort((a, b) => a.sourceIndex - b.sourceIndex)
      .map((item, i) => {
        assert.equal(item.sourceIndex, i, item.id);
        return item.original;
      });
  const entries = catalog.people.map((p) => [
    p.id,
    upstream(catalog.books, p.id),
    upstream(catalog.views, p.id),
  ]);
  const digest = (rows) => createHash('sha256').update(JSON.stringify(rows)).digest('hex');
  // JSON.stringify(P.map(p=>[p.id,p.books.map(b=>b[0]),p.ideas])) and JSON.stringify(E)
  // in MichaelMillerman/philosophyweb data.js, commit 0ac88a2d3d4e27857c56c7545f6648a5930ab794.
  assert.equal(digest(entries), 'd392a8128d6596073a3e63cb92011d6f6422e794736b01393b518d3dbc64b642');
  assert.equal(entries.length, 234);
  assert.equal(
    entries.reduce((n, p) => n + p[1].length, 0),
    420,
  );
  assert.equal(
    entries.reduce((n, p) => n + p[2].length, 0),
    757,
  );
  assert.equal(catalog.books.length, 422);
  assert.equal(catalog.views.length, 1253);
  assert.equal(catalog.books.filter((b) => b.first && b.ask).length, 35);
  assert.equal(catalog.views.filter((v) => v.limit).length, 50);
  const connections = read('connections');
  assert.equal(digest(connections), '745c51fe41e0dba1dd1c5a68cf289072e7527c3340a0edf960889e08ea543d8e');
  assert.equal(connections.length, 478);
  for (const [a, b, type] of connections) {
    assert(lookup.people.has(a) && lookup.people.has(b) && a !== b);
    assert(['i', 'c', 'r'].includes(type));
  }
  assert.equal(new Set(connections.flatMap(([a, b]) => [a, b])).size, 234);
});

test('all Chinese titles, names and full claims survive punctuation when pasted into the reader', async () => {
  for (const [kind, items] of [
    ['person', catalog.people],
    ['book', catalog.books],
    ['view', catalog.views],
  ]) {
    for (const row of items) {
      const name = row.name || row.title;
      const { hits } = await findReadings(name, index);
      assert.equal(hits.length, 1, name);
      const matches = hits[0].items ?? hits[0].resources?.items ?? [];
      assert(
        matches.some((m) => m.kind === kind && m.item.id === row.id),
        name,
      );
    }
  }
  for (const v of catalog.views) {
    const { hits } = await findReadings(v.claim, index);
    assert.deepEqual(
      hits.map((h) => [h.kind, h.item?.id, h.reverse]),
      [['view', v.id, false]],
      v.claim,
    );
  }
  for (const [input, id] of [
    ['Hegel', 'hegel'],
    ['罗尔斯', 'rawls'],
    ['道', 'laozi-v1'],
    ['Existence precedes essence', 'sartre-v1'],
    ['The Second Sex', 'second-sex'],
    ['《孟子》', 'mencius-book'],
  ]) {
    assert.equal(first(input).items[0].item.id, id);
  }
});

test('the new readings cover every author, with source locations and working comparison links', () => {
  const additions = catalog.views.filter((v) => v.edition === 3);
  assert.equal(additions.length, 372);
  assert.equal(new Set(additions.map((v) => v.author)).size, catalog.people.length);
  assert.equal(new Set(catalog.views.map((v) => v.author + '/' + v.title)).size, catalog.views.length);
  assert.equal(debates.length, 61);
  for (const v of additions) {
    assert(v.passage.trim(), v.id);
    if (v.reading) {
      assert.equal(new URL(v.reading.url).protocol, 'https:');
      assert(v.reading.label && v.ask.endsWith('？'));
    }
  }
  const subjects = new Set(
    debates.flatMap((t) => t.positions.flatMap((p) => [...p.support, ...p.oppose].map((e) => e.view))),
  );
  assert.equal(additions.filter((v) => subjects.has(v.id)).length, 41);
  assert.equal(subjects.size, 180);
  const latest = catalog.views.filter((v) => v.edition === 4);
  assert.equal(latest.length, 5);
  assert(latest.every((v) => subjects.has(v.id) && v.book && v.passage && v.ask));
});

test('short concepts match a named author without making arbitrary text into a claim', async () => {
  for (const [query, id] of [
    ['弗洛伊德的移情', 'freud-transference'],
    ['什么是弗洛伊德的口误？', 'freud-slip'],
    ['拉康 小客体a', 'lacan-object-a'],
    ['萨特的自在与自为', 'sartre-being'],
    ['庄子的梦蝶与物化', 'zhuangzi-v3'],
    ['王阳明的事上磨炼', 'wang-study-1'],
    ['恩格斯的《共产党宣言》', 'marx-b3'],
  ]) {
    const { hits } = await findReadings(query, index);
    assert.equal(hits[0]?.items?.[0].item.id, id, query);
  }
  for (const [text, id, side] of [
    ['我不认为严格照章办事就公平。', 'law', 1],
    ['专家不能替所有人做决定。', 'judgment', 1],
    ['惩罚是为了防止再犯。', 'penalty', 0],
    ['我不赞成艺术就是传达感情。', 'art', 1],
    ['被迫同意不算自愿。', 'pressure', 1],
    ['人为什么得到了还是不满足？', 'satisfaction', null],
    ['什么是情绪？', 'affect', null],
  ]) {
    const hit = first(text);
    assert.deepEqual([hit?.item?.id, hit?.side], [id, side], text);
  }
});

test('one narrative yields separate issues, precise source spans, and a separate empirical claim', async () => {
  const text = [
    '收入越多，他越想赚更多钱，却把伴侣的美貌当成了自己的资产。',
    '有人说心动不过是脑内的化学反应。恋爱是荷尔蒙在起作用。',
    '择偶也可以从繁殖后代来解释。报告说这种反应平均持续1.75年。',
    '激情退去后，两人仍愿意照顾彼此。她把仅有的救生衣留给了同伴。',
  ].join('');
  const { hits, facts, distinct } = await findReadings(text, index);
  assert.equal(distinct, 7);
  assert.deepEqual(
    hits.map((h) => [h.item.id, h.side]),
    [
      ['satisfaction', 1],
      ['possession', 0],
      ['embodiment', 0],
      ['evolution', 0],
      ['lasting-love', 1],
      ['sacrifice', 0],
    ],
  );
  assert.equal(hits[2].evidence.length, 2);
  assert(hits[2].evidence[0].reported);
  assert(!hits[2].evidence[1].reported);
  assert.deepEqual(facts, ['报告说这种反应平均持续1.75年。']);
  for (const hit of hits) {
    const pos = hit.item.positions[hit.side];
    assert(pos.support.length && pos.oppose.length);
    for (const source of hit.evidence) {
      assert(text.includes(source.text));
      assert(source.clues.every((word) => source.text.toLowerCase().includes(word.toLowerCase())));
    }
  }
  const separate = await findReadings('调查报告显示，热恋期间多巴胺的浓度高峰持续1.5年。', index);
  assert.equal(separate.facts.length, 1);
  assert.equal(separate.hits.length, 0);
});

test('context spans adjacent sentences, but stops at a paragraph break and preserves contrary voices', async () => {
  const a = '他赚到了第一笔钱。',
    b = '可是很快就想赚更多。';
  const { hits } = await findReadings(a + b, index);
  assert.equal(hits[0].connected, true);
  assert.equal(hits[0].segment.text, a + b);
  assert.equal(hits[0].item.id, 'satisfaction');
  assert.equal((await findReadings(a + '\n\n' + b, index)).hits.length, 0);
  const other = await findReadings('有些人说爱情就是荷尔蒙，但我认为恋爱不仅是激素。', index);
  assert.deepEqual(
    other.hits.map((h) => [h.side, h.segment.reported]),
    [
      [0, true],
      [1, false],
    ],
  );
  const nested = await findReadings('人性本善，知识完全来自经验，服从不等于忠诚。', index);
  assert.deepEqual(
    nested.hits.map((h) => h.item.id),
    ['nature', 'knowledge', 'recognition'],
  );
  const twoReadings = await findReadings(
    '她舍身救人有两种解释，1是基因传递带来的倾向 2是内心的责任压过求生本能。',
    index,
  );
  const aid = twoReadings.hits.find((h) => h.item.id === 'sacrifice');
  assert(aid.evidence.some((e) => e.text.includes('责任压过求生本能')));
  assert(twoReadings.hits.some((h) => h.item.id === 'evolution'));
});

test('narrative patterns handle colloquial claims, negations and questions across domains', async () => {
  for (const [text, id, side] of [
    ['我不觉得恋爱只是身体的反应。', 'embodiment', 1],
    ['喜欢一个人就应该尊重她自己的选择。', 'possession', 1],
    ['有人说爱情只是荷尔蒙，我不这么认为。', 'embodiment', 1],
    ['心动只不过是神经递质的作用。', 'embodiment', 0],
    ['热情慢慢冷却，不代表不爱了。', 'lasting-love', 1],
    ['爱真的能够战胜求生的本能吗？', 'sacrifice', null],
    ['基因延续与救人的动机有什么关系？', 'evolution', null],
    ['捐款也是为了让自己心安。', 'altruism', 0],
    ['原生家庭就能决定一个人的未来吗？', 'freedom', null],
    ['平时再听话也不代表打心里认同。', 'recognition', 1],
    ['这台机器会说话也不代表真的理解。', 'machines', 1],
    ['她知道这么做是错的，还是忍不住做了。', 'virtue', 1],
  ]) {
    const { hits } = await findReadings(text, index);
    assert.deepEqual(
      hits.map((h) => [h.item?.id, h.side]),
      [[id, side]],
      text,
    );
  }
});

test('the whole library provides reading suggestions without manufacturing a stance', async () => {
  for (const [text, id] of [
    ['她的小说来自自己的私人幻想。', 'freud-study-1'],
    ['这段录音说的是知识和权力之间的关系。', 'foucault-v1'],
    ['把人只当作完成目标的工具，忽略了对方自主决定的权利。', 'kant-study-1'],
  ]) {
    const { hits } = await findReadings(text, index);
    assert(hits[0].related);
    assert.equal(hits[0].kind, 'resources');
    assert.equal(hits[0].items[0].item.id, id);
    assert.equal(hits[0].side, undefined);
  }
  const unrelated =
    '今天买了两把蓝伞，我顺路去取快递，然后和同事吃饭。\n我在计划明年去哪旅行，想选个能和朋友一起愉快度假的地方。';
  assert.equal((await findReadings(unrelated, index)).hits.length, 0);
  let checks = 0;
  assert.equal(await findReadings(unrelated.repeat(50), index, () => ++checks < 18), null);
});

test('all stored debate phrases remain unambiguous through the full passage pipeline', async () => {
  for (const topic of debates)
    for (const [side, pos] of topic.positions.entries())
      for (const text of [pos.claim, ...pos.phrases]) {
        const { hits } = await findReadings(text, index);
        assert.deepEqual(
          hits.map((h) => [h.item?.id, h.side]),
          [[topic.id, side]],
          text,
        );
      }
});
