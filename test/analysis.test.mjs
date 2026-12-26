import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeReader } from '../src/interpret.js';
import { makeIndex, findReadings } from '../src/search.js';
import { mapArgument } from '../src/argument.js';
import { comparisonsFor } from '../src/questions.js';

const read = (file) =>
  JSON.parse(readFileSync(new URL('../data/' + file + '.json', import.meta.url), 'utf-8'));
const c = read('catalog'),
  topics = read('debates'),
  passages = read('passages');
const index = makeIndex(c, topics);
const reader = makeReader(index, c, topics, passages);

test('the compact embedding bank covers all positions and every library view', () => {
  const data = read('semantic');
  assert.deepEqual(data.ids, [
    ...c.views.map((v) => v.id),
    ...topics.flatMap((t) => t.positions.map((_, i) => t.id + '/' + i)),
  ]);
  assert.equal(new Set([...data.ids, ...data.words]).size, data.ids.length + data.words.length);
  assert.equal(
    Buffer.from(data.vectors, 'base64').length,
    data.dims * (data.words.length + data.ids.length),
  );
  assert(data.words.length > 10000);
  assert.equal(comparisonsFor(topics.map((t) => t.id)).length, 15);
  const byId = new Map(c.views.map((v) => [v.id, v]));
  assert.equal(passages.length, 41);
  for (const p of passages) {
    assert(byId.get(p.view)?.book, p.view);
    assert(p.source && p.quote && p.note && p.edition);
    assert.equal(new URL(p.url).protocol, 'https:');
  }
});

test('semantic retrieval works even without an indexed literal, and separates question and stance', async () => {
  const query = '生命的终点令人畏惧。';
  assert.equal((await findReadings(query, index)).hits.length, 0);
  const hit = (await reader.analyze(query)).hits[0];
  assert.equal(hit.item.id, 'death');
  assert.equal(hit.side, null);
  assert(hit.semantic);
  const alt = '涨薪之后很快又觉得空虚，盼着下一次升职。';
  const h = (await reader.analyze(alt)).hits[0];
  assert.deepEqual([h.item.id, h.side, h.semantic], ['satisfaction', 1, true]);
  const semantic = reader.search(alt);
  assert(semantic.views.slice(0, 3).some((v) => v.item.id === 'schopenhauer-v2'));
  assert(semantic.sources.some((v) => v.item.view === 'schopenhauer-v2'));
  for (const q of [
    '涨薪之后很快又觉得空虚，盼着下一次升职吗？',
    '有人说生命的终点令人畏惧。',
    '机器人会写诗，真的明白自己在说什么吗？',
  ]) {
    const r = await reader.analyze(q);
    assert(r.hits.length);
    assert(
      r.hits.every((m) => m.side == null),
      q,
    );
  }
  for (const q of [
    '我喜欢夏天。',
    '他在发言稿中有过类似的表达。今天有空，我打算去书店。谢谢你分享这段文字。',
    '星期三买了几把蓝色的雨伞。',
    '天气很好，下午出门跑步。',
  ]) {
    assert.equal((await reader.analyze(q)).hits.length, 0, q);
  }
});

test('logic links preserve character offsets, conditions, objections, attribution and paragraph breaks', () => {
  const s =
    '因为证据不够，所以我保留意见。然而另一个人主张立刻表决。\n他说：“人数是2.5万，足够了吗？”\n只有休息充分才能专心工作。';
  const { nodes, edges, checks } = mapArgument(s);
  assert.deepEqual(
    nodes.map((n) => n.role),
    ['premise', 'conclusion', 'objection', 'attribution', 'attribution', 'condition', 'conclusion'],
  );
  assert.deepEqual(
    edges.map((e) => e.kind),
    ['support', 'challenge', 'report', 'condition'],
  );
  assert(edges.every((e) => nodes[e.from].paragraph === nodes[e.to].paragraph));
  for (const n of nodes) assert.equal(s.slice(n.start, n.end), n.text);
  for (const item of checks) assert.equal(s.slice(item.start, item.end), item.text);
  assert(checks.some((item) => item.label === '必要条件' && item.note.includes('休息充分')));
  const t = mapArgument('只有见过现场，才有资格回答。只要见过现场，就一定能回答。');
  assert.deepEqual(
    t.checks.map((x) => x.label),
    ['必要条件', '充分条件'],
  );
  assert.deepEqual(mapArgument('他去上学。\n所以这里很安静。').edges, []);
  assert.equal(mapArgument('我保留判断，因为信息不全。').edges[0].from, 1);
  assert.equal(
    mapArgument('她的困难有两个原因，1是资金不足 2是时间不够。').edges.filter(
      (e) => e.kind === 'explain',
    ).length,
    2,
  );
});

test('argument checks retain evidence and separate empirical claims from conclusions', async () => {
  const report = await reader.analyze('平均每人读了2.5本书，所以多数人恰好读了两本。');
  assert.equal(report.hits.length, 0);
  assert.equal(report.facts.length, 1);
  assert.deepEqual(
    report.graph.checks.map((c) => c.label),
    ['平均数与多数'],
  );
  const d = await reader.analyze(
    '只要遵守规章，就一定能解决所有争议。善意的谎言可以接受。自由意志是幻觉。',
  );
  assert(d.graph.nodes.some((n) => n.role === 'condition'));
  assert(d.graph.nodes.some((n) => n.matches.some((i) => d.hits[i].item?.id === 'honesty')));
  assert(d.hits.some((m) => m.item?.id === 'will' && m.side === 1));
  const r = await reader.analyze('有人说人天生善良，我反对这个看法。');
  assert.equal(r.hits[0].side, 1);
  assert.equal(r.graph.edges[0].kind, 'challenge');
});
test('text analysis can be interrupted without replacing the next report', async () => {
  let calls = 0;
  const r = await reader.analyze('生命的终点令人畏惧。'.repeat(36), () => ++calls < 40);
  assert.equal(r, null);
  const q = await reader.analyze('善意的谎言是否应该被允许？');
  assert.deepEqual(
    q.hits.map((m) => [m.item.id, m.side]),
    [['honesty', null]],
  );
});

test('all curated directions survive complete argument and semantic processing', async () => {
  for (const t of topics)
    for (const [i, pos] of t.positions.entries()) {
      for (const s of [pos.claim, ...pos.phrases]) {
        const report = await reader.analyze(s);
        assert.deepEqual(
          report.hits.map((h) => [h.item?.id, h.side]),
          [[t.id, i]],
          s,
        );
      }
    }
});

test('ordinary phrasing distinguishes both readings of the eight new questions without forcing a side', async () => {
  const cases = [
    ['teach-virtue', '讲清善的理由有助于学生学会判断。', '光靠讲道理教不出美德。'],
    ['guilt', '内疚提醒我回头看看自己的做法。', '就算我感到愧疚，也不代表我做错了。'],
    ['devotion', '愿意为对方付出时间，能体现对他的关心。', '付出得越多不代表爱得越深。'],
    ['wealth', '赚的钱够用就好。', '钱越多，人就越想赚更多的钱。'],
    ['forgiveness', '宽恕可以打破相互报复的循环。', '即使原谅了对方，我仍然可以要求赔偿。'],
    ['jealousy', '他吃醋可能是害怕失去这段关系。', '吃醋的程度不能证明爱有多深。'],
    ['choice', '面对两难，应该先看能否成为普遍规则。', '两种责任冲突时，抽象原则无法替我作决定。'],
    ['solitude', '一个人能独处，才有能力与别人亲近。', '一段感情得靠长期相处来培养。'],
  ];
  for (const [topic, ...examples] of cases) {
    for (const [side, phrase] of examples.entries()) {
      const hit = (await reader.analyze(phrase)).hits.find((h) => h.item?.id === topic);
      assert.equal(hit?.side, side, phrase);
    }
  }
  const report = await reader.analyze(
    '为爱付出得越多，爱就越深。感到内疚就说明我做错了。嫉妒是爱的证明。',
  );
  assert.deepEqual(
    report.hits.map((h) => [h.item?.id, h.side]),
    [
      ['devotion', null],
      ['guilt', null],
      ['jealousy', null],
    ],
  );
});
