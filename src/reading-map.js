// Preserve the exact input. A single sentence can be evidence for multiple
// questions, and separate sentences can lead to the same argument.
export function intervals(text, report) {
  const events = new Map();
  function edge(pos, tag, shift) {
    if (!events.has(pos)) events.set(pos, []);
    events.get(pos).push([tag, shift]);
  }
  function range(start, phrase, tag) {
    if (start < 0 || !phrase || !text.startsWith(phrase, start)) return;
    edge(start, tag, 1);
    edge(start + phrase.length, tag, -1);
  }
  const facts = new Set(report.facts);
  report.hits.forEach((hit, i) => {
    for (const s of hit.evidence ?? [hit.segment]) {
      const pos = s.start ?? text.indexOf(s.text);
      range(pos, s.text, i);
      facts.delete(s.text);
    }
  });
  for (const phrase of facts) range(text.indexOf(phrase), phrase, -1);
  const active = new Map(),
    runs = [];
  let prev = 0;
  for (const pos of [...events.keys()].sort((a, b) => a - b)) {
    if (prev < pos) runs.push({ text: text.slice(prev, pos), matches: [...active.keys()] });
    for (const [tag, delta] of events.get(pos)) {
      const n = (active.get(tag) ?? 0) + delta;
      if (!n) active.delete(tag);
      else active.set(tag, n);
    }
    prev = pos;
  }
  if (prev < text.length) runs.push({ text: text.slice(prev), matches: [] });
  return runs;
}

export function classify(hit) {
  if (hit.check) return '经验事实 · 待核实';
  if (hit.kind === 'argument') return '逻辑推断';
  if (hit.segment.question) return '原文提问';
  if (hit.segment.reported) return '转述观点';
  if (hit.kind === 'resources') return '相关资料';
  if (/应当|应该|值得|不该|道德|正当|有义务|很重要|有权利|才公平|是好是坏/u.test(hit.segment.text))
    return '价值判断';
  if (hit.reasoning) return '逻辑推断';
  return '哲学判断';
}

export function originalPane({ text, report, selected, h, label, outline, mode }) {
  const multiple = report.hits.length > 1;
  const runs = intervals(text, report);
  const hasFact = runs.some((run) => run.matches.includes(-1) && run.matches.length === 1);
  const source = runs
    .map((run) => {
      const owners = run.matches.filter((n) => n >= 0);
      if (!owners.length) {
        return run.matches.includes(-1)
          ? `<span class="source-fact" role="button" tabindex="0" data-fact title="查看核实提示">${h(run.text)}</span>`
          : h(run.text);
      }
      const active = owners.includes(selected);
      const n = active ? selected : owners[0];
      const hint = owners.map((i) => i + 1 + ' · ' + label(report.hits[i])).join(' / ');
      return `<span class="source-hit" role="button" tabindex="0" data-span="${n}" aria-pressed="${active}" aria-controls="reading-detail" title="${h(hint)}">${h(run.text)}</span>`;
    })
    .join('');
  return `<aside class="source-panel" aria-label="原文与线索">
    <div class="source-head"><div role="group" aria-label="原文显示方式">
      <button type="button" data-pane="source" aria-pressed="${mode === 'source'}">原文</button>
      ${multiple ? `<button type="button" data-pane="list" aria-pressed="${mode === 'list'}">线索 · ${report.hits.length}</button>` : ''}
      </div><button type="button" data-act="focus-input" class="text-link">编辑原文</button>
    </div>
    <div id="source-panel-text" ${mode !== 'source' ? 'hidden' : ''}>
      <p class="source-legend">选中标注文字，查看对应理由。${hasFact ? '棕色标注需核实。' : ''}</p>
      <div class="source-text">${source}</div>
    </div>
    ${multiple ? `<div id="source-panel-list" ${mode !== 'list' ? 'hidden' : ''}>${outline}</div>` : ''}
  </aside>`;
}

export function revealSelection() {
  const panel = document.querySelector('.source-panel');
  if (!panel) return;
  const container = panel.querySelector(
    '#source-panel-text:not([hidden]) .source-text,#source-panel-list:not([hidden]) .reading-map',
  );
  const item = container?.querySelector('[aria-pressed="true"]');
  if (!item) return;
  const box = container.getBoundingClientRect(),
    pos = item.getBoundingClientRect();
  if (pos.top < box.top || pos.bottom > box.bottom)
    container.scrollTop += pos.top - box.top - box.height * 0.24;
}
