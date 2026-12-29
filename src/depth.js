import { examine } from './claims.js';
import { evidenceCheck, reasoningFor } from './reasoning.js';
import { comparisonsFor } from './questions.js';

// Only infer the closest thesis for a small number of well-defined patterns.
// Never infer that an objection to A is an endorsement of unrelated B.
const directions = {
  effort: [
    /只要.{0,6}努力.{0,8}(?:就能|就会|成功|有收获)|努力.{0,4}(?:必然|一定).{0,4}成功/,
    /努力.{0,6}(?:未必|未见得|不保证|不一定|不代表|不能保证).{0,6}成功/,
  ],
  partnership: [
    /(?:婚姻|结婚|择偶).{0,8}(?:考虑|看重|权衡|在意).{0,6}(?:钱|收入|物质|经济)/,
    /婚姻.{0,5}(?:不能|不该|不只是|不是).{0,10}(?:钱|买卖|交易|交换)/,
  ],
  embodiment: [
    /(?:荷尔蒙|激素|多巴胺).{0,8}(?:影响|参与|引发).{0,6}(?:恋爱|心动|爱情)/,
    /(?:爱情|恋爱).{0,6}(?:不只是|不单是|不等于|并非只是).{0,5}(?:激素|多巴胺|荷尔蒙)/,
  ],
  ethics: [
    /(?:道德|对错|正当).{0,8}(?:取决于|只看|只由).{0,5}(?:后果|结果)/,
    /(?:结果|后果).{0,6}(?:不足以|不能).{0,6}(?:正当|对错|道德)/,
  ],
  honesty: [
    /(?:救人|保护他人|避免伤害).{0,8}(?:可以|允许)说谎/,
    /说谎.{0,5}(?:永远|始终|总是|绝对).{0,5}(?:错|不对|不应该)/,
  ],
};
export function refineDirection(hit) {
  if (hit.kind !== 'topic' || hit.segment.question) return;
  const s = hit.segment.text;
  if (
    /(?:没|并没|从来没)有人(?:说|认为|主张)|谁也没有说|没有证据(?:表明|证明)|不能断定|无法确定|尚无定论|说不准|不能确定|有待证实|是否属实|并不完全(?:同意|认同|赞成)|持保留意见|未必(?:就)?(?:是)?本[善恶]|(?:据说|听说).{0,12}未必/u.test(
      s,
    )
  ) {
    hit.side = null;
    hit.unsure = true;
    return;
  }
  if (hit.side != null || hit.segment.reported || hit.segment.reverse) return;
  const patterns = directions[hit.item.id];
  if (!patterns) return;
  const [a, b] = patterns.map((re) => re.test(s));
  if (a !== b && (!a || !/(?:不|并非|未必|难以|何必)/u.test(s))) hit.side = a ? 0 : 1;
}
const revisions = {
  effort: '练习可能增加成功的机会。资源、时机与他人的决定也会影响结果。',
  partnership: '选择伴侣时，人们可能权衡情感与经济条件。还需要考察承诺、自由和责任各自的分量。',
  'self-happiness': '了解自己可以帮助人作出更合适的选择。能否获得幸福，还取决于实际处境。',
  'knowing-love': '自我认识可能帮助人更好地去爱。在关系中，人也可能逐渐认识自己。',
  embodiment: '生理反应可以解释一部分恋爱体验。承诺的形成与维持需要另行说明。',
  possession: '迷恋有时伴随占有欲。是否尊重对方的选择，还要看具体行为。',
  recognition: '在给定的压力下可以观察到服从。是否真心认同，还需看允许拒绝时的选择。',
  'lasting-love': '激情可能随时间变化。仅凭这种变化还不能判断一段关系将持续多久。',
  sincerity: '措辞可以表达意愿。长期的可靠性还需对照后续行动。',
  preparation: '事先说明期待可以减少某些冲突，也要为未预见的变化留下协商的余地。',
  traits: '这次观察可以作为线索，还需检查此人在不同情境下的持续表现。',
  analogy: '两种偏好是否相关，需分别观察，并排除环境与经历所带来的差异。',
  'body-judgment': '身体状态可能影响决策。判断影响的大小和群体差异需要独立证据。',
  evolution: '演化视角可以说明某些行为的长期后果。行动者眼前的理由仍需单独考察。',
  sacrifice: '冒险相救可能出于关切、义务或即时反应。需要更多情境才能判断行动者的动机。',
  altruism: '帮助别人可能也让自己感到快乐。得到好处并不能说明这是唯一目的。',
  honesty: '说谎会影响信任。处于危险中的例外情形需要单独论证。',
  ethics: '后果是评估行动时可以考虑的一项因素，还需要说明应如何处理权利和义务。',
};
const inferences = {
  sufficient: ['条件足以保证结果', '还有没有其他必要条件会落空？'],
  necessary: ['没有这个条件就没有结果', '可否找到另一条实现途径？'],
  definition: ['这一定义能够覆盖所有相关情形', '有没有仍属于同一概念，却不符合定义的例子？'],
  cause: ['排除了其他共同原因和反向因果', '先后发生的两件事也可能有共同原因，怎样区分？'],
  generalization: ['已观察的例子能代表讨论中的群体', '有没有系统性地漏掉某一类人？'],
  explanation: ['这项迹象能区别几种可能的解释', '还有什么原因能产生相同的迹象？'],
  value: ['从事实到行动建议有一条可辩护的价值原则', '这条原则也适用于利益相反的人吗？'],
};
const strong = /充分保证|还原判断|全称判断|必要条件/;
export function gapOf(lens, topic, side) {
  const claim = topic?.positions[side]?.claim;
  if (!claim) return '';
  if (lens.speaker === '作者反对')
    return '作者反对引述的说法。请逐项核对所选主张，反对一句话并不表示接受另一套解释。';
  if (lens.speaker === '作者存疑' || lens.tone === '否定或保留')
    return '原句带有限定。请区分否定必然性、否定某种解释和否定事实本身。';
  if (lens.speaker === '提问，未表态') return '你正在检验一种可能的回答，提问者没有表明态度。';
  if (
    strong.test(lens.tone) &&
    !lens.speaker &&
    !/一切|全都|所有|足以保证|必须|任何|永远|全部|完全由|一定会/.test(claim)
  )
    return (
      '原句的「' +
      lens.marker +
      '」比下方主张更强。支持这条主张的理由能否再走一步，支持原句的全部范围？'
    );
  if (lens.tone === '倾向判断' && /一切|所有|必然|完全|任何/.test(claim))
    return '原句仅表达一种倾向，所选主张的覆盖范围更大。';
  return '';
}
export function breakDown(report, text, choiceAt) {
  const { nodes, edges } = report.graph;
  const refs = report.hits.map(() => []);
  const incoming = new Map();
  for (const e of edges) {
    if (!['support', 'condition', 'challenge', 'contrast', 'explain', 'qualify'].includes(e.kind))
      continue;
    for (const id of [e.from, e.to]) {
      if (!incoming.has(id)) incoming.set(id, []);
      incoming.get(id).push(e);
    }
  }
  for (const n of nodes) for (const i of n.matches ?? []) refs[i]?.push(n);
  return refs.map((matches, i) => {
    const { hit, topic, side } = choiceAt(i),
      lens = examine(hit, text, topic);
    const links = [...new Set(matches.flatMap((n) => incoming.get(n.id) ?? []))].filter(
      (e) => nodes[e.to].paragraph === nodes[e.from].paragraph,
    );
    const chains = links.filter(
      (e) =>
        ['condition', 'support'].includes(e.kind) &&
        !['question', 'attribution', 'objection'].includes(nodes[e.from].role),
    );
    const move = reasoningFor(lens.raw);
    const caution = hit.check || evidenceCheck(lens.raw);
    const idea = inferences[move?.id];
    const question = hit.segment.question || hit.unsure;
    const revision =
      !question &&
      !lens.speaker &&
      !hit.segment.reverse &&
      lens.tone !== '否定或保留' &&
      (strong.test(lens.tone) || caution || move?.id === 'generalization') &&
      side === 0
        ? revisions[topic?.id]
        : null;
    return {
      i,
      topic,
      side,
      lens,
      chains: chains.map((e) => ({ from: nodes[e.from], to: nodes[e.to], kind: e.kind })),
      caution,
      gap: gapOf(lens, topic, side),
      kind: move?.label || lens.tone,
      revision,
      paragraph: matches[0]?.paragraph,
      assumption: question ? '' : lens.premise || (idea ? idea[0] + '。' : ''),
      ask: lens.ask || idea?.[1] || move?.question || topic?.focus || '',
      unsure: hit.unsure,
    };
  });
}

export function createDepth({ h, state, choiceAt, labelAt }) {
  const all = () => breakDown(state.report, state.input, choiceAt);
  function page() {
    const rows = all(),
      issues = new Map(rows.filter((r) => r.topic).map((r) => [r.topic.id, r.i]));
    const pairs = comparisonsFor([...issues.keys()]);
    const index = (i) => String(i + 1).padStart(2, '0');
    const title = (i) => h(labelAt(i));
    const jump = (i) =>
      `<button class="text-link" type="button" data-depth-jump="${i}">${index(i)}　${title(i)}</button>`;
    return `<section class="decomposition" aria-label="论证拆解"><header><div><p class="overline">论证拆解　/　${rows.length} 条线索</p><h2>原句能推出什么？</h2></div><a class="text-link" href="#/logic">查看分句关系 →</a></header>
  <p class="small-note">按原文顺序梳理。前提和改写是供你检验的假设，保留原句供核对。</p>
  <div class="decomp-layout"><aside><label>跳到线索<select data-depth-select>${rows.map((r) => `<option value="${r.i}">${index(r.i)} · ${title(r.i)}</option>`).join('')}</select></label>
  <div class="decomp-toc">${rows.map((r) => jump(r.i)).join('')}</div>
  ${pairs.length ? `<details open><summary>跨句追问 · ${pairs.length}</summary>${pairs.map(([a, b, q]) => `<div><p>${h(q)}</p>${jump(issues.get(a))}${jump(issues.get(b))}</div>`).join('')}</details>` : ''}</aside>
  <div>${rows
    .map(
      ({
        i,
        topic,
        side,
        lens: l,
        chains,
        caution,
        gap,
        kind,
        revision,
        assumption,
        ask,
        unsure,
      }) => `<article data-depth-card="${i}" tabindex="-1">
    <p class="category">${index(i)}　${h([l.speaker, kind, caution ? '待核实' : ''].filter(Boolean).join(' · ') || '原句')}</p>
    <h3>${title(i)}</h3>
    <blockquote>${h(l.raw)}${l.reply && !l.raw.includes(l.reply) ? ' ' + h(l.reply) : ''}</blockquote>
    ${chains.map(({ from, to, kind }) => `<div class="decomp-chain"><div><b>${kind === 'condition' ? '条件' : '依据'}</b>${h(from.text)}</div><span aria-hidden="true">→</span><div><b>推论</b>${h(to.text)}</div></div>`).join('')}
    ${caution ? `<p class="decomp-warn"><b>${h(caution.label)}</b>　${h(caution.note)}</p>` : ''}
    ${unsure ? '<p>原句有明确保留，暂不推定立场。</p>' : ''}
    ${gap ? `<p class="decomp-warn">${h(gap)}</p>` : ''}
    ${assumption ? `<p><b>可能的前提</b>　${h(assumption)}</p>` : ''}
    ${ask ? `<p><b>检验问题</b>　${h(ask)}</p>` : ''}
    ${revision ? `<details><summary>比较一种更谨慎的写法</summary><p>${h(revision)}</p></details>` : ''}
    ${topic?.positions[side] ? `<p class="small-note">对读主张　${h(topic.positions[side].claim)}</p>` : ''}
    <div class="flow"><button class="outline" data-open-reading="${i}">${topic ? (side == null ? '选择主张' : '对读双方理由') : '查看这条线索'} →</button>
    <button class="text-link" data-depth-edit="${i}">定位到输入框</button></div>
  </article>`,
    )
    .join('')}</div></div></section>`;
  }
  function jump(id) {
    const el = document.querySelector('[data-depth-card="' + Number(id) + '"]');
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: 'start' });
    const s = document.querySelector('[data-depth-select]');
    if (s) s.value = id;
  }
  function exportText() {
    const lines = ['', '论证拆解 · 以下为待检验的解读'];
    for (const r of all()) {
      if (!r.chains.length && !r.gap && !r.assumption && !r.ask && !r.revision) continue;
      lines.push('', r.i + 1 + '　' + labelAt(r.i));
      for (const c of r.chains) lines.push(c.from.text + ' → ' + c.to.text);
      for (const [title, v] of [
        ['范围', r.gap],
        ['可能的前提', r.assumption],
        ['检验问题', r.ask],
        ['改写示例', r.revision],
      ])
        if (v) lines.push(title + '　' + v);
    }
    return lines.join('\n');
  }
  return { page, jump, exportText };
}
