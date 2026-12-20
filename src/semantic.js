import model from '../data/semantic.json' with { type: 'json' };

// Topic examples guide retrieval only. They do not decide which side the
// reader holds. Negating a sentence can leave its vector almost unchanged.
const everyday = {
  satisfaction: [
    '涨薪升职之后依然空虚又渴望更多',
    '实现目标短暂开心后很快厌倦',
    '涨薪买房换车以后依然不知足',
    '赚够钱反倒空虚无聊想要更多',
    '得到了又厌倦总不满足',
  ],
  desire: ['攀比跟风，羡慕别人的生活', '为了得到旁人认可而追逐流行'],
  meaning: ['活着没意思，迷茫又找不到人生方向', '生活空虚，怎么活才有意义'],
  authority: ['上司命令隐瞒真相责任归谁', '老板让我照办，出了事谁背锅', '听从上司指令就不用负责'],
  knowledge: ['亲眼所见才算真知识'],
  happiness: ['活得开心就是好日子', '过得幸福还是追求快感', '物质条件改善却不觉得快乐幸福'],
  public: ['随大流，大多数人的意见就是对的'],
  watching: ['有摄像头就会守规矩'],
  freedom: ['身不由己，家庭出身决定人生', '困境里依然能自己做主'],
  will: ['命中注定由不得我选择', '我的决定是自由的吗'],
  death: ['害怕死亡怎样面对生命的终点'],
  mind: ['我对自己内心的念头一无所知'],
  labor: ['加班打工不能自己做主，工作像机器'],
  recognition: ['害怕惩罚才顺从，算真心认可吗'],
  machines: [
    '机器人写诗能明白诗的意思吗',
    '聊天机器人答得很好就有意识吗',
    '人工智能模仿语言能理解意思吗',
  ],
  justice: ['社会分配公平，贫富差距，帮助穷人'],
  ethics: ['行为对错要看带来好处还是伤害'],
  possession: ['恋爱中的控制欲和占有欲', '相爱就能独占伴侣吗'],
  partnership: ['结婚要考虑收入存款和感情'],
  embodiment: ['心动就是大脑分泌的化学物质'],
  'lasting-love': ['爱情的保鲜期是几年', '热恋变平淡就该分手吗', '恋人失去新鲜感不再心动'],
  'knowing-love': ['先弄懂自己才懂得关心爱人'],
  boundaries: ['情侣手机隐私与私人空间'],
  sincerity: ['嘴上说得好听，实际有没有做到'],
  altruism: ['帮助别人也是为了自己好'],
  sacrifice: ['宁愿丢掉性命也要救人'],
  continuity: ['失去记忆后我还是原来的我吗'],
  induction: ['以前没出过错，以后肯定也没问题'],
  traits: ['凭生活习惯判断性格'],
};
const stop = new Set(
  '越来越 反而 非常 更加 因为 所以 一定 归根结底 总是 其实 一个 一种 个人 一些 一样 一次 自己 我们 人们 他们 你们 别人 他人 这样 那样 事情 什么 怎么 到底 是否 为什么 可以 可能 必须 应该 认为 一定 所有 大家 只能 已经 能够 觉得 其实 比如 例如 因为 因此 然而 但是 所以 结果 不能 这个 那个 这些 那些 有人 没有 就是 还是 只是 不是 不会 有时 完全 需要 今天 昨天 明天 一直 时候 以后 之后 一般 只有 如果 也许 同样 通过 直接 即使 本来 真的 知道 怎样 如何 作为 看到 开始 现在 后来 来说 往往 很多 只能 那么 一切 问题 方法 不同 非常 真正 虽然 其他 可以 里面 一个 个人 认识到'.split(
    ' ',
  ),
);
const skip = new Set(
  '的一我你他她它们这那里下呢谁有对就是怎样么没有又已经在了着很并也于被应该能才或者一种可能做大家还有要而都所与最比时把首先不如因那过然后再等想得到乎看出的话需要问什么人会多少好更上个为之从其到使只中当让能否将每属于但和那来例如有些向为何某此的太自己去没该某以为何可若无对仍和也即却吗成当能在得前再与',
);
const D = model.dims;
const scale = (v, k) => {
  for (let j = 0; j < D; j++) v[j] *= k;
  return v;
};
function dot(x, y) {
  let n = 0;
  for (let j = 0; j < D; j++) n += x[j] * y[j];
  return n;
}
function unit(vec) {
  return scale(vec, 1 / (Math.sqrt(dot(vec, vec)) || 1));
}
function add(vec, row, k) {
  if (row) for (let j = 0; j < D; j++) vec[j] += row[j] * k;
  return vec;
}
const zero = () => new Float32Array(D);
let vectors;
function unpack() {
  if (vectors) return vectors;
  const bytes = atob(model.vectors);
  const expected = model.words.length + model.ids.length;
  if (bytes.length !== expected * D) throw new Error('向量索引不完整');
  const bank = new Float32Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) bank[i] = (bytes.charCodeAt(i) << 24) >> 24;
  const rows = Array.from({ length: expected }, (_, i) => unit(bank.subarray(i * D, (i + 1) * D)));
  vectors = new Map([...model.words, ...model.ids].map((s, i) => [s, rows[i]]));
  return vectors;
}
function tokenize(value, table) {
  const parts = new Map();
  for (const [run] of value.matchAll(/[\p{Script=Han}]+/gu)) {
    for (let i = 0; i < run.length; ) {
      let n = Math.min(6, run.length - i);
      while (n > 1 && !table.has(run.slice(i, i + n)) && !stop.has(run.slice(i, i + n))) n--;
      const key = run.slice(i, i + n);
      i += n;
      if (!table.has(key) || stop.has(key) || (n === 1 && skip.has(key))) continue;
      parts.set(key, n === 1 ? 0.37 : Math.min(1.4, 1 + (n - 2) * 0.18));
    }
  }
  return parts;
}

export function makeSemanticIndex(views, topics, passages = []) {
  const table = unpack();
  const tokens = (s) => tokenize(s, table);
  const count = new Map();
  const documents = views.map((item) => {
    const headline = tokens([item.title, ...(item.aliases ?? [])].join(' '));
    const claim = tokens(item.claim);
    const reason = tokens(item.reason);
    for (const key of new Set([...headline.keys(), ...claim.keys(), ...reason.keys()]))
      count.set(key, (count.get(key) ?? 0) + 1);
    return { item, headline, claim, reason };
  });
  function embed(bag) {
    const v = zero();
    for (const [w, weight] of bag)
      add(v, table.get(w), weight / Math.sqrt(1 + (count.get(w) ?? 0) / 38));
    return unit(v);
  }
  const encode = (s) => embed(tokens(s));
  function compose(entries) {
    const v = zero();
    for (const [repr, weight] of entries) add(v, repr, weight);
    return unit(v);
  }
  const library = documents.map(({ item, headline, claim, reason }) => ({
    item,
    vec: compose([
      [embed(headline), 0.64],
      [embed(claim), 1],
      [embed(reason), 0.43],
      [table.get(item.id), 0.88],
    ]),
  }));
  const byId = new Map(library.map((r) => [r.item.id, r.vec]));
  const originals = passages.map((item) => ({
    item,
    vec: compose([
      [encode(item.note), 1],
      [byId.get(item.view), 0.65],
    ]),
  }));
  const questions = topics.map((item) => {
    const phrases = [
      item.question,
      ...item.positions.flatMap((p) => [p.claim, ...p.phrases]),
      ...(everyday[item.id] ?? []),
    ];
    const rows = phrases.map(encode);
    const sides = item.positions.map((p) => [p.claim, ...p.phrases].map(encode));
    const focus = compose([
      [rows[0], 2],
      [table.get(item.id + '/0'), 1.6],
      [table.get(item.id + '/1'), 1.6],
      ...rows.slice(1).map((v) => [v, 0.65]),
    ]);
    return { item, rows, focus, sides };
  });
  function search(s, limit = 5) {
    const terms = tokens(s);
    if (!terms.size) return { topics: [], views: [], sources: [], terms: [] };
    const vector = embed(terms);
    const rank = (rows) =>
      rows
        .map(({ item, vec }) => ({
          item,
          score: dot(vector, vec) + (cited.has(item.view ?? item.id) ? 0.16 : 0),
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
    const ranked = questions
      .map(({ item, focus, rows, sides }) => {
        let best = 0;
        for (const v of rows) best = Math.max(best, dot(vector, v));
        return { item, score: 0.58 * best + 0.42 * dot(vector, focus), sides };
      })
      .sort((a, b) => b.score - a.score);
    const topics = ranked.slice(0, 3).map(({ item, score, sides }) => ({
      item,
      score,
      affinity: sides.map((rows) => Math.max(...rows.map((v) => dot(v, vector)))),
    }));
    // When the topic is clear, use the curated references as a bounded
    // relevance boost. Both sides of the debate receive exactly the same boost.
    const cited = new Set();
    if (topics[0]?.score >= 0.51)
      for (const p of topics[0].item.positions)
        for (const e of [...p.support, ...p.oppose]) cited.add(e.view);
    return { topics, views: rank(library), sources: rank(originals), terms: [...terms.keys()] };
  }
  return { search, size: library.length };
}
