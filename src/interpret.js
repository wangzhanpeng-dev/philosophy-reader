import {refineDirection} from './depth.js';
import { createChineseSearch } from './chinese.js';
import { findReadings, splitPassage, rankFragment } from './search.js';
import { makeSemanticIndex } from './semantic.js';
import { mapArgument } from './argument.js';
import { evidenceCheck } from './reasoning.js';

// Similar phrases may occur on opposite sides. Use directional evidence
// only on the retrieved topic, never to infer agreement by association.
const anchors = {
  satisfaction: [
    /节制|知足常乐|减少欲望|降低欲望|寡欲/u,
    /还想|又想|总想|盼着|不满足|空虚|不知足|厌倦|没完没了|下一个|更多/u,
  ],
  sincerity: [/承诺本身|承诺就是|说到做到/u, /言行不一|光说|没做到|要看行动|说得再好/u],
  authority: [
    /没有责任|不用负责|不必负责|无须负责/u,
    /也有责任|也要负责|也该负责|仍需负责|不能推卸/u,
  ],
  partnership: [
    /存款|盘算|算计|权衡|交易|交换|收入|财产|经济条件/u,
    /算不清|无法衡量|超越|不能用钱|不该算|无价/u,
  ],
  embodiment: [
    /化学反应|物质作用|归根结底|激素|荷尔蒙|生理反应/u,
    /不足以|无法解释|解释不了|超出|超越/u,
  ],
  machines: [
    /有了意识|拥有心智|也能思考|也有意识/u,
    /并不理解|证明不了|不意味着理解|只是模仿|不懂|不会理解/u,
  ],
  meaning: [/创造意义|自己赋予|自己创造|自己寻找/u, /毫无意义|活着没意思|并无意义/u],
  recognition: [/服从就是|服从意味着/u, /不能证明|不代表|并不等于|不等于|不意味着/u],
  'lasting-love': [
    /失去兴趣|分手|寻找新|就结束|不爱了/u,
    /依旧|长久|长久陪伴|还能继续|依然|爱还在/u,
  ],
};
function infer(candidate, segment) {
  const { item, affinity, score } = candidate;
  const s = segment.value;
  if (
    segment.question ||
    segment.reported ||
    segment.reverse ||
    /[?？]|[是能会该]否|或许|[不未没非无别莫]|但是|然而|还是|除非/u.test(s)
  )
    return null;
  const signals = anchors[item.id]?.map((re) => re.test(s));
  if (signals && signals[0] !== signals[1] && score > 0.58) return signals[0] ? 0 : 1;
  const side = affinity[0] > affinity[1] ? 0 : 1;
  // Require a decisive difference between position prototypes as well as
  // matching content words. No topic-level cosine score alone grants a side.
  const words = item.positions[side].phrases.concat(item.positions[side].claim);
  if (
    affinity[side] > 0.84 &&
    affinity[side] - affinity[1 - side] > 0.23 &&
    words.some((w) =>
      Array.from(s.matchAll(/(?=([\p{Script=Han}]{4}))/gu)).some((m) => w.includes(m[1])),
    )
  )
    return side;
  return null;
}
function strong(r) {
  const [a, b] = r.topics;
  return (
    a &&
    r.terms.length >= 2 &&
    (a.score >= 0.68 || (a.score >= 0.515 && a.score - (b?.score ?? 0) > 0.08))
  );
}
export function makeReader(index, catalog, debates, passages) {
  let semantic;
  function search(s, limit) {
    semantic ??= makeSemanticIndex(catalog.views, debates, passages);
    return semantic.search(s, limit);
  }
  async function analyze(text, current = () => true) {
    const report = await findReadings(text, index, current);
    if (!report || !current()) return null;
    const graph = mapArgument(text);
    const spans = [];
    const known = new Set();
    for (const h of report.hits) {
      refineDirection(h);
      if (h.kind === 'topic') known.add(h.item.id);
      const parts = h.evidence ?? [h.segment];
      for (const s of parts) {
        const start = s.start ?? text.indexOf(s.text);
        spans.push([start, start + s.text.length, h]);
      }
    }
    // Only fill uncovered statements. Maintain input order and keep weak
    // candidates available to inspect without inventing a new direct stance.
    const cache = new Set();
    const sentences = new Map();
    for (const node of graph.nodes) {
      if (!sentences.has(node.sentence)) sentences.set(node.sentence, []);
      sentences.get(node.sentence).push(node);
    }
    const byOffset = spans.slice().sort((a, b) => a[0] - b[0]);
    let first = 0,
      k = 0;
    for (const row of sentences.values()) {
      if (++k % 12 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
      if (!current()) return null;
      const start = row[0].start,
        end = row.at(-1).end;
      const s = text.slice(start, end);
      if (cache.has(s) || s.length > 240 || s.length < 4 || evidenceCheck(s)) continue;
      while (first < byOffset.length && byOffset[first][1] <= start) first++;
      const covered = [];
      for (let j = first; j < byOffset.length && byOffset[j][0] < end; j++)
        if (byOffset[j][1] > start) covered.push(byOffset[j][2]);
      if (
        covered.some(
          (h) =>
            h.certain ||
            h.kind === 'argument' ||
            h.kind === 'view' ||
            h.score >= 1 ||
            h.resources ||
            h.items?.some((e) => e.kind !== 'view'),
        )
      )
        continue;
      const explicit =
        row.some((n) =>
          ['claim', 'conclusion', 'question', 'definition', 'premise', 'objection'].includes(
            n.role,
          ),
        ) ||
        /(?:空虚|迷茫|宿命|孤独|欲望|痛苦|厌倦|热恋|开心|不公|生死|感情|困扰|害怕|自由|意义|幸福|不满足|无聊|加班|结婚|存款|婚姻|财富|明白|责任|善良|谎言|痛苦|孤单|快乐|亲密|隐私|欺骗|权利|命运|机遇|公平|道德|正义|信任|尊重|加薪|服从|创造|追求|本质|精神|自我|意识|永恒|自私|判断|体验|爱人|价值|证据)/u.test(
          s,
        );
      const r = search(s);
      cache.add(s);
      if (!explicit && !(r.topics[0]?.score > 0.63 && r.terms.length >= 2)) continue;
      const segment = splitPassage(s)[0];
      if (!segment) continue;
      Object.assign(segment, { text: s, start, end, clues: r.terms.filter((t) => t.length > 1) });
      segment.reported ||= row.some((n) => n.role === 'attribution');
      segment.question ||= row.some((n) => n.role === 'question');
      const best = r.topics[0];
      if (covered.length) {
        if (covered.length === 1 && best?.score > 0.63 && strong(r) && !known.has(best.item.id)) {
          const old = covered[0];
          if (
            old.kind === 'topic' &&
            old.side === null &&
            best.score > 0.7 &&
            old.item.id !== best.item.id &&
            old.evidence?.length === 1
          ) {
            old.alternatives = [
              { item: old.item },
              ...old.alternatives.filter((a) => a.item.id !== best.item.id),
            ];
            old.item = best.item;
            old.semantic = true;
            known.add(best.item.id);
          }
        }
        continue;
      }
      if (strong(r)) {
        if (known.has(best.item.id)) continue;
        const side = infer(best, segment);
        const hit = {
          kind: 'topic',
          item: best.item,
          segment,
          side,
          semantic: true,
          evidence: [segment],
          alternatives: r.topics.slice(1).filter((t) => t.score > 0.46),
        };
        refineDirection(hit);
        known.add(best.item.id);
        report.hits.push(hit);
        spans.push([start, end, hit]);
      } else if (r.terms.length >= 2 && r.views[0]?.score > 0.545) {
        const items = r.views
          .filter((v) => v.score > 0.46)
          .slice(0, 3)
          .map((v) => ({ ...v, kind: 'view' }));
        const hit = { kind: 'resources', items, segment, semantic: true };
        report.hits.push(hit);
        spans.push([start, end, hit]);
      }
    }
    const offsets = new Map();
    for (const [a, , h] of spans) if (!offsets.has(h)) offsets.set(h, a);
    report.hits.sort((a, b) => offsets.get(a) - offsets.get(b));
    const number = new Map(report.hits.map((h, i) => [h, i]));
    spans.sort((a, b) => a[0] - b[0]);
    let i = 0;
    for (const node of graph.nodes) {
      while (i < spans.length && spans[i][1] <= node.start) i++;
      node.matches = [];
      for (let j = i; j < spans.length && spans[j][0] < node.end; j++)
        if (spans[j][1] > node.start) node.matches.push(number.get(spans[j][2]));
      if (
        node.role === 'description' &&
        node.text.length >= 5 &&
        !/感谢|谢谢|比如|例如|的时候|做出|接下来|提醒|优化|两个人对|从前|登上/u.test(node.text) &&
        node.matches.some((x) => report.hits[x].kind === 'topic')
      ) {
        node.role = 'claim';
        node.label = '主张';
      }
    }
    // Constrain inferred premises to their own argument; the original text
    // and its offsets remain available separately in graph.nodes.
    for (const h of report.hits) {
      const start = offsets.get(h),
        end = start + h.segment.text.length;
      h.audit = graph.checks.filter((c) => c.start < end && c.end > start);
    }
    return { ...report, graph };
  }
  function explore(s, limit = 5) {
    const r = search(s, limit);
    const parts = splitPassage(s);
    const direct = parts.length === 1 && rankFragment(parts[0], index);
    if (direct?.kind === 'topic' && (direct.certain || direct.score > 0.85)) {
      const same = r.topics.find((t) => t.item === direct.item);
      r.topics = [
        { item: direct.item, score: 1, side: direct.side },
        ...r.topics.filter((t) => t !== same),
      ].slice(0, 3);
    } else if (direct?.kind === 'view' && direct.score > 1) {
      r.views = [
        { item: direct.item, score: 1 },
        ...r.views.filter((v) => v.item !== direct.item),
      ].slice(0, limit);
    }
    return r;
  }
  const chinese = createChineseSearch(index, catalog, debates, explore);
  return { search, analyze, explore, chinese };
}
