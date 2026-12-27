// Text matching deduplicates identical sentences. Map its evidence back to
// every occurrence, without attributing a cross-sentence inference to a copy
// of just one half of the inference.
export function makeSourceMap(text, report) {
  const places = report.places.map((p) => ({ ...p, readings: new Set() }));
  const copies = new Map();
  const events = new Map();
  const byHit = report.hits.map(() => []);
  function edge(pos, tag, delta) {
    if (!events.has(pos)) events.set(pos, []);
    events.get(pos).push([tag, delta]);
  }
  function add(start, end, tag) {
    if (start < 0 || end <= start || end > text.length) return;
    edge(start, tag, 1);
    edge(end, tag, -1);
  }
  for (const place of places) {
    if (place.fact !== undefined) add(place.start, place.end, -1 - place.fact);
    if (place.origin === place.start) continue;
    if (!copies.has(place.origin)) copies.set(place.origin, []);
    copies.get(place.origin).push(place);
  }
  // Earliest sentence whose end is past the character under consideration.
  function firstAt(pos) {
    let lo = 0,
      hi = places.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (places[mid].end <= pos) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  report.hits.forEach((hit, i) => {
    for (const s of hit.evidence ?? [hit.segment]) {
      const start = s.start ?? text.indexOf(s.text),
        end = start + s.text.length;
      if (start < 0 || !s.text || !text.startsWith(s.text, start)) continue;
      add(start, end, i);
      const first = firstAt(start);
      for (let j = first; j < places.length && places[j].start < end; j++) {
        const place = places[j];
        if (place.end <= start) continue;
        place.readings.add(i);
        if (place.start <= start && place.end >= end) {
          for (const copy of copies.get(place.start) ?? []) {
            const offset = copy.start - place.start;
            add(start + offset, end + offset, i);
            copy.readings.add(i);
          }
        }
      }
    }
  });
  const active = new Map(),
    runs = [];
  let prev = 0;
  function append(end) {
    if (prev >= end) return;
    const matches = [...active.keys()];
    const content = text.slice(prev, end);
    const place = places[firstAt(prev)];
    const run = { text: content, start: prev, matches, place };
    if (content.trim()) for (const n of matches) if (n >= 0) byHit[n].push(run);
    runs.push(run);
  }
  for (const pos of [...events.keys()].sort((a, b) => a - b)) {
    append(pos);
    for (const [tag, delta] of events.get(pos)) {
      const n = (active.get(tag) ?? 0) + delta;
      if (!n) active.delete(tag);
      else active.set(tag, n);
    }
    prev = pos;
  }
  append(text.length);
  return { runs, byHit };
}

export function activeRun(source, selected, offset) {
  const choices = source.byHit[selected] ?? [];
  return choices.find((r) => r.start === offset) ?? choices[0];
}

export function nearbyReadings({ source, selected, offset, label, h }) {
  const current = activeRun(source, selected, offset);
  if (!current) return '';
  const siblings = new Set([
    ...(current.place?.readings ?? []),
    ...current.matches.filter((i) => i >= 0),
  ]);
  const fact = current.matches.find((i) => i < 0);
  const alternatives = [...siblings]
    .filter((i) => i !== selected)
    .map((i) => {
      const other =
        source.byHit[i].find((r) => r === current) ??
        source.byHit[i].find((r) => r.place === current.place);
      if (!other) return '';
      return `<button type="button" data-peer="${i}" data-offset="${other.start}">${i + 1} · ${h(label(i))}</button>`;
    })
    .join('');
  if (!alternatives && fact === undefined) return '';
  return `<div class="other-readings">${alternatives ? '<b>同一句还可以读</b>' + alternatives : ''}${fact !== undefined ? `<button type="button" class="check-inline" data-fact="${-1 - fact}" data-offset="${current.start}">核实这句的经验依据 →</button>` : ''}</div>`;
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

export function originalPane({ sourceMap, report, selected, h, label, outline, mode }) {
  const multiple = report.hits.length > 1;
  const { runs } = sourceMap;
  const hasFact = report.facts.length > 0;
  const source = runs
    .map((run) => {
      if (!run.text.trim()) return h(run.text);
      const owners = run.matches.filter((i) => i >= 0);
      const fact = run.matches.find((i) => i < 0);
      const attrs = `role="button" tabindex="0" data-offset="${run.start}"`;
      if (!owners.length) {
        return fact === undefined
          ? h(run.text)
          : `<span class="source-fact" ${attrs} data-fact="${-1 - fact}" title="查看核实提示">${h(run.text)}</span>`;
      }
      const active = owners.includes(selected);
      const n = active ? selected : owners[0];
      const hint =
        owners.map((i) => i + 1 + ' · ' + label(i)).join(' / ') +
        (fact === undefined ? '' : ' · 有待核实的说法');
      return `<span class="source-hit${fact === undefined ? '' : ' source-check'}" ${attrs} data-span="${n}" aria-pressed="${active}" aria-controls="reading-detail" title="${h(hint)}">${h(run.text)}</span>`;
    })
    .join('');
  return `<aside class="source-panel" aria-label="原文与线索">
    <div class="source-head"><div role="group" aria-label="原文显示方式">
      <button type="button" data-pane="source" aria-pressed="${mode === 'source'}">原文</button>
      ${multiple ? `<button type="button" data-pane="list" aria-pressed="${mode === 'list'}">线索 · ${report.hits.length}</button>` : ''}
      </div><button type="button" data-act="focus-input" class="text-link">编辑原文</button>
    </div>
    <div id="source-panel-text" ${mode !== 'source' ? 'hidden' : ''}>
      <p class="source-legend">选中标注文字，查看对应理由。${hasFact ? '棕色虚线标出待核实的说法。' : ''}</p>
      <div class="source-text">${source}</div>
    </div>
    ${multiple ? `<div id="source-panel-list" ${mode !== 'list' ? 'hidden' : ''}>${outline}</div>` : ''}
  </aside>`;
}

export function revealSelection(offset) {
  const panel = document.querySelector('.source-panel');
  if (!panel) return;
  const container = panel.querySelector(
    '#source-panel-text:not([hidden]) .source-text,#source-panel-list:not([hidden]) .reading-map',
  );
  const item =
    (Number.isInteger(offset) &&
      container?.querySelector('[data-offset="' + offset + '"][aria-pressed=true]')) ||
    container?.querySelector('[aria-pressed="true"]');
  if (!item) return;
  const box = container.getBoundingClientRect(),
    pos = item.getBoundingClientRect();
  if (pos.top < box.top || pos.bottom > box.bottom)
    container.scrollTop += pos.top - box.top - box.height * 0.24;
}
