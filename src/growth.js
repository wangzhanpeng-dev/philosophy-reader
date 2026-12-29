import { comparisonsFor } from './questions.js';
import { comparison } from './comparison.js';
import { guideBookIds } from './guides.js';

// Only the exact same claim can count as a revision. The two positions in a
// debate may be compatible and each can have its own outstanding question.
export function growthHistory(rows, lookup) {
  const groups = new Map();
  const sorted = rows
    .filter((r) => r.topic || r.view)
    .map(({ at, position, topic, side, view }) =>
      topic ? { at, position, topic, side } : { at, position, view },
    )
    .sort((a, b) => b.at - a.at);
  for (const r of sorted) {
    const topic = r.topic && lookup.topics.get(r.topic);
    const view = r.view && lookup.views.get(r.view);
    const id = topic ? 'topic/' + topic.id : 'view/' + view.id;
    const path = topic ? id + '/' + r.side : id;
    const claim = topic ? topic.positions[r.side].claim : view.claim;
    if (!groups.has(id))
      groups.set(id, {
        id,
        title: topic?.question || lookup.people.get(view.author).name + ' · ' + view.title,
        records: [],
        byClaim: new Map(),
        changes: 0,
      });
    const group = groups.get(id);
    const record = { ...r, path, claim };
    group.records.push(record);
    if (!group.byClaim.has(path)) group.byClaim.set(path, record);
  }
  for (const group of groups.values()) {
    const previous = new Map();
    for (let i = group.records.length - 1; i >= 0; i--) {
      const r = group.records[i],
        before = previous.get(r.path);
      if (!before) r.label = i === group.records.length - 1 ? '首次记录' : '另一项主张';
      else if (before.position === r.position) r.label = '再次记录';
      else {
        r.label = before.position + ' → ' + r.position;
        r.changed = true;
        group.changes++;
      }
      previous.set(r.path, r);
    }
    group.pending = [...group.byClaim.values()].filter((r) => r.position === '保留意见');
  }
  return [...groups.values()];
}

const parallels = [
  ['freedom', 'freewill', '一个行动的原因都能被解释时，当事人还可能对回应方式负责吗？'],
  ['will', 'freewill', '不受外界强迫与不受先前原因决定，这两种自由可以分开吗？'],
  ['pressure', 'recognition', '如果眼前的人担心受惩罚，该怎样区分自由选择、服从和真正的赞同？'],
  ['knowledge', 'induction', '经验能告诉我们过去发生了什么。它凭什么还能告诉我们未来必然如何？'],
  ['belief', 'doubt', '如果必须在今天行动，暂时的怀疑会如何影响你的决定？'],
  ['science', 'induction', '一百次观察和一次反例各自能证明多少？两者需要同样严格地核查吗？'],
  ['belief', 'judgment', '自己无法核实全部证据时，信任专家还需要满足哪些条件？'],
  ['happiness', 'perfection', '如果能一直体验快乐，但无法真正完成计划，这算过得好吗？'],
  ['wealth', 'satisfaction', '有了钱仍然想要更多，来自欲望本身，还是周围不断变化的比较标准？'],
  ['longing', 'satisfaction', '下一次期待会不会同时带来新的动力与新的痛苦？'],
  ['meaning', 'death', '若生命有尽头，这会减少一段经历的价值，还是让某些选择更迫切？'],
  ['ethics', 'ends', '优先考虑后果，是否意味着任何手段都能用后果辩护？'],
  ['law', 'justice', '同一规则作用在起点不同的人身上，可能造成什么差距？'],
  ['self', 'continuity', '如果不存在永远不变的自我，过去作出的承诺为什么仍然有效？'],
  ['mind', 'altruism', '如果人会误解自己的动机，该怎样检验帮助别人是否完全出于自利？'],
  ['guilt', 'forgiveness', '一个人仍然感到内疚时，被别人原谅是否足以解除他的责任？'],
  ['devotion', 'solitude', '为了关系放弃独处，是否一定能让双方得到更好的照顾？'],
  ['jealousy', 'possession', '担心失去对方时，怎样区分对关系的珍视和限制对方选择的愿望？'],
  ['devotion', 'boundaries', '如果一个人自愿付出了很多，能否因此要求对方放弃自己的边界？'],
];

function connections(groups) {
  const ids = groups.map((g) => g.records[0].topic).filter(Boolean);
  const topics = new Set(ids);
  return comparisonsFor(ids).concat(parallels.filter(([a, b]) => topics.has(a) && topics.has(b)));
}

// Topic records look for a challenge to the chosen judgment. A view record
// only suggests where it has appeared, without guessing a position on a topic.
export function nextReading(r, lookup) {
  const topic = r.topic && lookup.topics.get(r.topic);
  if (topic) {
    const thesis = topic.positions[r.side];
    const lanes = {
      赞同: ['oppose'],
      反对: ['support'],
      保留意见: ['support', 'oppose'],
    }[r.position];
    const readings = lanes.flatMap((k) => {
      const edge = thesis[k].find((e) => e.part !== '适用范围');
      if (!edge) return [];
      return [
        {
          label: (k === 'oppose' ? '质疑' : '支持') + edge.part,
          view: lookup.views.get(edge.view),
          reason: edge.why,
          href: '#/' + r.path + '/' + edge.view,
        },
      ];
    });
    return { readings, round: '#/roundtable/' + r.topic + '/' + r.side, topic };
  }
  const v = lookup.views.get(r.view);
  const readings = [{ label: '原观点的理由', view: v, reason: v.reason, href: '#/' + r.path }];
  for (const debate of lookup.topics.values()) {
    const c = comparison(debate, v.id);
    if (!c?.response || c.own.part === '适用范围' || c.response.part === '适用范围') continue;
    readings.push({
      label: '同题对读',
      view: lookup.views.get(c.response.view),
      reason: c.response.why,
      href: '#/topic/' + debate.id + '/' + c.side + '/' + c.response.view,
    });
    return {
      readings,
      round: '#/roundtable/' + debate.id + '/' + c.side,
      topic: debate,
      claim: c.position.claim,
    };
  }
  return { readings, system: '#/systems/' + v.author };
}

const date = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const modes = [
  ['all', '全部'],
  ['pending', '待解'],
  ['changes', '有变化'],
];
const guides = new Set(guideBookIds);
const batch = 5;

export function initialGrowth() {
  return { mode: 'all', key: '', path: '', limit: batch };
}

export function renderGrowth(rows, lookup, h, state) {
  const all = growthHistory(rows, lookup);
  if (!all.length)
    return '<div class="studio-box growth"><h2>本次没有纳入记录</h2><p>在上方勾选希望回看的判断，即可重建时间线。</p></div>';
  const sections = {
    all,
    pending: all.filter((g) => g.pending.length),
    changes: all.filter((g) => g.changes),
  };
  if (!sections[state.mode]?.length) Object.assign(state, initialGrowth());
  const visible = sections[state.mode];
  const group = visible.find((g) => g.id === state.key) || visible[0];
  state.key = group.id;
  const choices = state.mode === 'pending' ? group.pending : [...group.byClaim.values()];
  const current = choices.find((r) => r.path === state.path) || choices[0];
  state.path = current.path;
  const link = (href, label) => `<a class="text-link" href="${h(href)}">${h(label)}</a>`;
  const claimLink = (r) => link('#/' + r.path, r.claim);
  const event = (r) => `<li class="growth-event" ${r.changed ? 'data-growth-changed' : ''}>
      <time datetime="${new Date(r.at).toISOString()}">${date.format(r.at)}</time>
      <b>${r.changed ? h(r.label) : h(r.position) + ' · ' + r.label}</b>
      <p>${claimLink(r)}</p>
   </li>`;
  const { readings, round, topic, claim, system } = nextReading(current, lookup);
  const reading = ({ label, view, reason, href }) => {
    const author = lookup.people.get(view.author);
    const book = lookup.books.get(view.book);
    const source = book
      ? link(
          (guides.has(book.id) ? '#/guides/' : '#/book/') + book.id,
          '《' + book.title + '》' + (guides.has(book.id) ? '精读' : ''),
        )
      : link('#/thinker/' + author.id, '人物与见证资料');
    return `<div class="growth-reading"><b>${h(label)}</b>　${link(href, author.name + ' · ' + view.title)}
      <p>${h(reason)}</p><small>${source} ${h(view.passage || '')}</small></div>`;
  };
  const explain = current.view
    ? '从你记录的观点出发，回读它的论证。'
    : {
        赞同: '你赞同这项主张。先试着回应一条质疑，看看原判断能保留到什么范围。',
        反对: '你反对这项主张。先读一条支持它的理由，再判断分歧在前提还是推论。',
        保留意见: '你还在权衡。比较这两条理由，想一想还需要什么证据才能作出判断。',
      }[current.position];
  const related = connections(all).map(([a, b, q]) => [
    all.find((g) => g.id === 'topic/' + a),
    all.find((g) => g.id === 'topic/' + b),
    q,
  ]);
  related.sort(
    ([a, b], [c, d]) => Number(c === group || d === group) - Number(a === group || b === group),
  );
  const prompts = related
    .map(
      ([a, b, q]) => `<details><summary>${h(q)}</summary>
     ${[a, b].map((g) => `<p>${h(g.records[0].position)}　${claimLink(g.records[0])}</p>`).join('')}
     ${[a, b]
       .filter((g) => g !== group)
       .map(
         (g) =>
           `<button type="button" class="text-link" data-growth-go="${h(g.id)}">回看「${h(g.title)}」↑</button>`,
       )
       .join('')}</details>`,
    )
    .join('');
  return `<div class="growth">
    <section class="studio-box growth-trace">
      <h2>我的判断怎样变化</h2>
      <p class="small-note">只比较对同一句话的态度。一个问题里可以有多项主张，最新态度仍是「保留意见」的会列为待解。</p>
      <div class="growth-modes" role="group" aria-label="按问题筛选">
      ${modes.map(([id, label]) => `<button type="button" data-growth-mode="${id}" aria-pressed="${id === state.mode}" ${sections[id].length ? '' : 'disabled'}>${label} <b>${sections[id].length}</b></button>`).join('')}
      </div>
      <label>选择要回看的问题
       <select id="growth-question">${visible.map((g) => `<option value="${h(g.id)}" ${g === group ? 'selected' : ''}>${h(g.title)} · ${g.records.length} 次</option>`).join('')}</select>
      </label>
      <h3>${h(group.title)}</h3>
      <small>${group.records.length} 次记录 · ${group.changes} 次态度变化 · ${group.pending.length} 项待解</small>
      <ol class="growth-track">${group.records.slice(0, state.limit).map(event).join('')}</ol>
      ${group.records.length > state.limit ? `<button type="button" class="text-link" data-growth-older>查看更早记录 · 另有 ${group.records.length - state.limit} 条</button>` : ''}
    </section>
    <section class="studio-box growth-path">
      <h2>下一步怎么读</h2>
      ${choices.length > 1 ? `<label>选择要重读的主张<select id="growth-claim">${choices.map((r) => `<option value="${h(r.path)}" ${current === r ? 'selected' : ''}>${h(r.claim)}</option>`).join('')}</select></label>` : ''}
      <p>${h(explain)}</p>
      <div class="growth-current"><small>${date.format(current.at)} · ${h(current.position)}</small><p>${h(current.claim)}</p></div>
      ${claim ? `<p class="small-note">以下辩题引用了这个观点。请另外判断是否同意「${h(claim)}」</p>` : ''}
      ${readings.map(reading).join('')}
      <p>${h(current.topic ? topic.focus : readings[0].view.ask || lookup.people.get(readings[0].view.author).question)}</p>
      <div class="flow">
        ${round ? link(round, '进入模拟圆桌 →') : link(system, '沿人物路径继续读 →')}
        ${link('#/' + current.path, '回到原句，重新表态 →')}
      </div>
      <small>在原句下选择「记入我的思想」可追加记录。离开后，本次画像和筛选都会清除。</small>
    </section>
    ${
      prompts
        ? `<section class="studio-box growth-pairs"><h2>放在一起，有没有张力？</h2>
     <p class="small-note">每组并列两道题里的最近一次记录。它们可能谈的是不同层面，请核对适用条件。</p>
     ${prompts}</section>`
        : ''
    }
    </div>`;
}
