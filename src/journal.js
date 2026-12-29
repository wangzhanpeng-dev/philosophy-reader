import { readingRoute } from './reading-tools.js';
import { comparisonsFor } from './questions.js';
// Store only the deliberately chosen claim and the reader's own note.
// Full submissions, retrieval results and inferred positions are never logged.
const KEY = 'philosophy-atlas.journal.v1';
const options = ['赞同', '保留意见', '反对'];
export function createJournal({ h, link, lookup }) {
  let rows = [],
    persistent = false,
    problem = '';
  const valid = (r) =>
    r &&
    typeof r.id === 'string' &&
    /^[a-z0-9-]{1,64}$/.test(r.id) &&
    typeof r.note === 'string' &&
    r.note.length <= 2000 &&
    Number.isSafeInteger(r.at) &&
    r.at > 0 &&
    r.at < 8640000000000000 &&
    options.includes(r.position) &&
    (r.origin === undefined || (!r.topic && !r.view && readingRoute(r.origin))) &&
    (r.topic
      ? lookup.topics.has(r.topic) && [0, 1].includes(r.side)
      : r.view
        ? lookup.views.has(r.view)
        : typeof r.claim === 'string' && r.claim.trim() && r.claim.length <= 500);
  function parse(data) {
    const parsed = JSON.parse(data);
    if (parsed.version !== 1 || !Array.isArray(parsed.entries) || !parsed.entries.every(valid))
      throw new Error('无法识别这份备份，请使用本站导出的 JSON 文件。');
    return parsed.entries;
  }
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) rows = parse(raw);
    persistent = true;
  } catch {
    problem = '浏览器暂时无法读取本地记录。新笔记只在本页保留，关闭前请导出。';
  }
  const key = (r) => (r.topic ? 't/' + r.topic : r.view ? 'v/' + r.view : 'c/' + r.claim);
  const thesis = (r) =>
    r.topic
      ? lookup.topics.get(r.topic).positions[r.side].claim
      : r.view
        ? lookup.views.get(r.view).claim
        : r.claim;
  const serialize = () => JSON.stringify({ version: 1, entries: rows }, null, 2);
  function save(next) {
    rows = next;
    if (persistent) {
      try {
        window.localStorage.setItem(KEY, serialize());
      } catch {
        problem = '浏览器没有保存成功，当前变动只在本页有效，请导出备份。';
        persistent = false;
      }
    }
  }
  const title = (r) =>
    r.topic
      ? lookup.topics.get(r.topic).question
      : r.view
        ? lookup.views.get(r.view).title
        : r.claim;
  // Pending thoughts survive a switch between readings within this tab,
  // but never enter storage or a backup until the reader saves them.
  const drafts = new Map();
  const draftKey = (r) =>
    r.topic ? 'topic/' + r.topic + '/' + r.side : r.view ? 'view/' + r.view : null;
  function remember(f) {
    const id = draftKey(f.dataset);
    if (!id) return;
    const data = new FormData(f);
    const note = data.get('note'),
      position = data.get('position');
    if (note || position) drafts.set(id, { note, position });
    else drafts.delete(id);
  }
  function form(ref = {}) {
    const draft = drafts.get(draftKey(ref));
    const prior = rows.find((r) => key(r) === key(ref));
    const attrs = ref.topic
      ? ' data-topic="' + h(ref.topic) + '" data-side="' + ref.side + '"'
      : ref.view
        ? ' data-view="' + h(ref.view) + '"'
        : '';
    return (
      '<details class="write-note"' +
      (draft ? ' open' : '') +
      '><summary>记入我的思想</summary><form class="journal-form"' +
      attrs +
      '>' +
      (attrs
        ? '<p class="note-claim">' + h(thesis(ref)) + '</p>'
        : '<label>我想讨论的判断<input name="claim" maxlength="500" required value="' +
          h(ref.claim ?? '') +
          '"></label>') +
      (prior
        ? '<p class="earlier">上次对「' +
          h(thesis(prior)) +
          '」的态度是' +
          h(prior.position) +
          '。' +
          h(prior.note) +
          '</p>'
        : '') +
      '<fieldset><legend>我对这句话的态度</legend>' +
      options
        .map(
          (x) =>
            '<label><input type="radio" name="position" value="' +
            x +
            '" required' +
            (draft?.position === x ? ' checked' : '') +
            '> ' +
            x +
            '</label>',
        )
        .join('') +
      '</fieldset>' +
      '<label>理由或疑问（选填）<textarea rows="3" name="note" maxlength="2000" placeholder="哪一条理由使你坚持或改变判断？">' +
      h(draft?.note ?? '') +
      '</textarea></label>' +
      '<p class="small-note">' +
      h(problem || '仅在本浏览器保存这项判断、态度与笔记。不会自动保存整篇输入。') +
      '</p>' +
      '<div class="form-actions"><button class="button primary">保存这次思考</button><span role="status"></span></div></form></details>'
    );
  }
  function record(f) {
    const data = new FormData(f);
    const dest = f.dataset.topic
      ? { topic: f.dataset.topic, side: Number(f.dataset.side) }
      : f.dataset.view
        ? { view: f.dataset.view }
        : { claim: data.get('claim')?.trim() };
    const r = {
      ...dest,
      ...(f.dataset.origin ? { origin: f.dataset.origin } : {}),
      at: Date.now(),
      id: Date.now().toString(36) + '-' + Math.random().toString(36).slice(2),
      position: data.get('position'),
      note: data.get('note')?.trim() ?? '',
    };
    const status = f.querySelector('[role="status"]');
    if (!valid(r)) {
      status.textContent = '请填写判断并选择态度。';
      return false;
    }
    drafts.delete(draftKey(dest));
    save([r, ...rows]);
    status.innerHTML = h(problem || '已保存。') + ' ' + link('journal', null, '查看我的思想');
    f.reset();
    f.elements.note.value = '';
    f.elements.position.value = '';
    return true;
  }
  const topicLink = (r, label) =>
    '<a class="text-link" href="#/topic/' +
    encodeURIComponent(r.topic) +
    '/' +
    r.side +
    '">' +
    h(label) +
    '</a>';
  function page() {
    const groups = new Map();
    for (const r of rows) {
      const k = key(r);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
    const shifts = [...groups.values()].filter((items) =>
      items.some((r) => r.position !== items[0].position || r.side !== items[0].side),
    );
    const lens = new Map();
    for (const [k, items] of groups) {
      const current = items[0];
      const field = current.topic
        ? lookup.topics.get(current.topic).field
        : current.view
          ? lookup.people.get(lookup.views.get(current.view).author).group
          : '自由笔记';
      lens.set(field, (lens.get(field) || 0) + 1);
    }
    const compare = comparisonsFor(rows.map((r) => r.topic))
      .map(([a, b, q]) => {
        const texts = [a, b]
          .map((t) => {
            const r = groups.get('t/' + t)[0];
            return '<p><b>' + h(r.position) + '</b> ' + topicLink(r, thesis(r)) + '</p>';
          })
          .join('');
        return '<article><h3>' + h(q) + '</h3>' + texts + '</article>';
      })
      .join('');
    return (
      '<section class="list-page notebook" id="notebook" tabindex="-1"><div class="page-heading"><h2>我的思想</h2>' +
      '<p class="intro">为同一个问题留下不同时刻的回答。比较前后的理由，看看哪些前提变了。</p></div>' +
      form() +
      '<div class="journal-summary"><strong>' +
      rows.length +
      ' 篇记录</strong><span>' +
      groups.size +
      ' 个问题</span><span>' +
      shifts.length +
      ' 个问题有不同回答</span></div>' +
      (lens.size
        ? '<section class="lens"><h2>我常思考的问题</h2>' +
          [...lens]
            .sort((a, b) => b[1] - a[1])
            .map(
              ([label, n]) =>
                '<div><span>' +
                h(label) +
                '</span><meter min="0" max="' +
                groups.size +
                '" value="' +
                n +
                '"></meter><b>' +
                n +
                '</b></div>',
            )
            .join('') +
          '</section>'
        : '') +
      (compare
        ? '<section class="thought together"><h2>把两次思考放在一起</h2><p>这里并列的是相关问题的最近记录，可以回头检查两次判断的理由。</p>' +
          compare +
          '</section>'
        : '') +
      (groups.size
        ? [...groups.values()]
            .map((items) => {
              const r = items[0];
              const changed = shifts.includes(items);
              const thesisEntry = r.topic ? lookup.topics.get(r.topic).positions[r.side] : null;
              const other = thesisEntry
                ? r.position === '反对'
                  ? thesisEntry.support
                  : thesisEntry.oppose
                : [];
              const counter = other.find((e) => e.part !== '适用范围') ?? other[0];
              const v = counter && lookup.views.get(counter.view);
              const review = counter
                ? '<aside class="review-note"><h3>再考虑一条' +
                  (counter.part === '适用范围'
                    ? '范围限定'
                    : r.position === '反对'
                      ? '支持理由'
                      : '质疑') +
                  '</h3><p>' +
                  h(counter.why) +
                  '</p>' +
                  link('view', v.id, lookup.people.get(v.author).name + ' · ' + v.title) +
                  '</aside>'
                : '';
              const href = r.topic
                ? topicLink(r, '重读正反理由')
                : r.view
                  ? link('view', r.view, '重读哲学观点')
                  : '';
              return (
                '<article class="thought"><div class="thought-head"><h2>' +
                h(title(r)) +
                '</h2>' +
                href +
                '</div>' +
                (changed
                  ? '<p class="comparison">这个问题留下了不同回答。你改变了对原判断的态度，还是重新界定了问题？</p>'
                  : '') +
                items
                  .map(
                    (x) =>
                      '<div class="revision"><time datetime="' +
                      new Date(x.at).toISOString() +
                      '">' +
                      new Date(x.at).toLocaleString('zh-CN', { hour12: false }) +
                      '</time> <span class="role">' +
                      h(x.position) +
                      '</span><p class="annotated-quote">' +
                      h(thesis(x)) +
                      '</p>' +
                      (x.origin
                        ? '<a class="text-link" data-return-quote href="' +
                          h(x.origin) +
                          '">返回批注出处 →</a>'
                        : '') +
                      (x.note ? '<p class="own-note">' + h(x.note) + '</p>' : '') +
                      '<button type="button" data-remove="' +
                      x.id +
                      '" class="small-note">删除这条记录</button></div>',
                  )
                  .join('') +
                review +
                form(r) +
                '</article>'
              );
            })
            .join('')
        : '<div class="blank-state"><h2>从一次分歧开始</h2><p>读完一组正反理由，选「记入我的思想」，也可以在上方写下自己的判断。</p>' +
          link('topics', null, '选择一个问题') +
          '</div>') +
      '</section>'
    );
  }
  function merge(raw) {
    const entries = parse(raw);
    const ids = new Set(rows.map((r) => r.id));
    const added = [];
    for (const r of entries) {
      if (ids.has(r.id)) continue;
      ids.add(r.id);
      const ref = r.topic
        ? { topic: r.topic, side: r.side }
        : r.view
          ? { view: r.view }
          : { claim: r.claim, ...(r.origin ? { origin: r.origin } : {}) };
      added.push({ ...ref, id: r.id, at: r.at, position: r.position, note: r.note });
    }
    save([...added, ...rows].sort((a, b) => b.at - a.at));
    return added.length;
  }
  return {
    get size() {
      return rows.length;
    },
    get problem() {
      return problem;
    },
    form,
    remember,
    page,
    record,
    merge,
    serialize,
    remove: (id) => save(rows.filter((r) => r.id !== id)),
  };
}
