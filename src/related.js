// Fallback for narratives outside a curated debate. Retrieve passages from
// the whole library, without inferring agreement from shared vocabulary.
const stop = new Set(
  '一个 个人 一种 自己 自身 我们 他们 他人 他能 别人 有些 有人 有的 这个 这些 那个 那些 这样 那样 时候 时间 认为 觉得 以为 可能 可以 不能 应该 需要 还是 就是 只是 不是 其实 没有 如果 所以 怎么 到底 不过 虽然 已经 但是 而且 而是 之后 之前 开始 不同 一样 事情 方式 过程 行为 问题 甚至 因为 知道 比如 今天 明天 后来 现在 出来 看到 一直 一起 朋友 地方 总是 想要 才能 真正 类似 中有 称为 来说 当然 仍然 因此 必须 是否 往往 如此 一定 容易 最后 常常 有过 大多 平均 所有 例如 这样 以为 人们'.split(
    ' ',
  ),
);

// Everyday wording may differ from the author's terminology. These bridges
// are used for related reading only, never to pick a side of a debate.
const concepts = [
  '作家 小说家 诗人 艺术家 创作者',
  '作品 创作 写作 小说 文学作品',
  '当成 当作 当做 视作 视为 看作',
  '工具 手段 利用',
  '自主 自决 独立决定 自主选择',
  '知识 学问 学识 认知',
  '解释 说明 讲清楚',
  '权力 统治 支配 掌权',
  '同情 共情 怜悯 恻隐',
  '劳动 工作 做工 打工',
  '劳动者 工人 员工 打工人',
  '占有 拥有 独占 据为己有 占为己有',
  '哀悼 丧亲 失去亲人 悼念 丧失亲人',
  '死亡 去世 过世 离世 离开人世',
  '痛苦 苦难 苦痛 受苦',
  '友谊 友情 友爱',
  '童年 儿时 小时候 幼年',
  '幸福 快乐 愉快 愉悦',
  '道德 伦理 道义',
  '经验 经历 体验 亲身体验',
  '回忆 记忆 记得',
  '选择 抉择 决定',
  '感受 情绪 感情 情感',
  '财富 金钱 财产 钱财',
].map((line) => line.split(' '));
const variants = new Map(concepts.flatMap((group) => group.map((word) => [word, group])));
const segmenter =
  typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh', { granularity: 'word' });

function* words(value) {
  for (const match of value.matchAll(/[\p{Script=Han}]{2,}|[a-z]{3,}/gu)) {
    const text = match[0];
    if (/^[a-z]/u.test(text)) {
      yield [text, match.index];
      continue;
    }
    for (let i = 0; i + 1 < text.length; i++) {
      const word = text.slice(i, i + 2);
      if (!stop.has(word) && !/[的了着得过吗呢将把和被在也到就很但都从让]/u.test(word))
        yield [word, match.index + i];
    }
  }
}

export function buildRelatedIndex(views) {
  const postings = new Map();
  for (const view of views) {
    const seen = new Set();
    for (const [text, boost] of [
      [[view.title, ...(view.aliases ?? [])].join(' '), 1.35],
      [view.claim, 1],
      [view.reason, 0.68],
    ]) {
      for (const [word] of words(text.toLowerCase())) {
        if (seen.has(word)) continue;
        seen.add(word);
        if (!postings.has(word)) postings.set(word, []);
        postings.get(word).push({ view, boost });
      }
    }
  }
  const index = new Map();
  for (const [word, rows] of postings) {
    const idf = Math.log((views.length + 1) / (rows.length + 1));
    if (idf > 3 || variants.has(word)) index.set(word, { idf, rows });
  }
  return index;
}

export function relatedViews(text, index) {
  const scores = new Map();
  const seen = new Set();
  const lower = text.toLowerCase();
  const query = [];
  if (segmenter) {
    for (const { segment, index } of segmenter.segment(lower))
      for (const [word, i] of words(segment)) query.push([word, index + i]);
  } else query.push(...words(lower));
  for (const word of variants.keys()) {
    if (word.length <= 2) continue;
    const at = text.indexOf(word);
    if (at >= 0) query.push([word, at]);
  }
  query.sort(([a, i], [b, j]) => i - j || b.length - a.length);
  for (const [word, offset] of query) {
    const group = variants.get(word) ?? [word];
    if (seen.has(group[0])) continue;
    seen.add(group[0]);
    for (const term of new Set([word, ...group])) {
      const posting = index.get(term);
      if (!posting) continue;
      for (const { view, boost } of posting.rows) {
        if (!scores.has(view))
          scores.set(view, { score: 0, core: 0, clues: [], end: -1, literal: false });
        const row = scores.get(view);
        // Three adjacent characters must not count as two independent clues.
        if (offset < row.end) continue;
        const direct = term === word;
        row.score += posting.idf * boost * (direct ? 1 : 0.72);
        if (direct && boost > 1) row.score += 1;
        if (direct && offset === row.end && view.claim.includes(row.clues.at(-1) + word))
          row.score += 2.5;
        row.literal ||= direct;
        if (boost >= 1) row.core++;
        row.clues.push(word);
        row.end = offset + word.length;
      }
    }
  }
  const matches = [];
  for (const [item, row] of scores) {
    if (row.literal && row.core && row.clues.length >= 2 && row.score >= (row.core >= 2 ? 9.8 : 12))
      matches.push({ item, kind: 'view', score: row.score, clues: row.clues });
  }
  matches.sort((a, b) => b.score - a.score);
  return matches.slice(0, 3).filter((m) => m.score >= matches[0].score * 0.72);
}
