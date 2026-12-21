import { comparisonsFor } from './questions.js';
export function workbench({
  reader,
  lookup,
  state,
  h,
  link,
  ext,
  viewCitation,
  passages,
  journal,
  resultLabel,
}) {
  const quotes = new Map(passages.map((x) => [x.view, x]));
  const author = (v) => lookup.people.get(v.author).name;
  const clip = (s, max = 65) => (s.length > max ? s.slice(0, max) + '…' : s);
  function passage(item, compact = false) {
    const v = lookup.views.get(item.view);
    const body =
      '<p lang="' +
      (item.edition === '古籍选句' ? 'zh-Hant' : 'en') +
      '" class="source-quotation">' +
      h(item.quote) +
      '</p>' +
      '<p class="source-note"><b>导读</b> ' +
      h(item.note) +
      '</p><div class="source-row">' +
      ext(item.url, '查看版本') +
      link('view', v.id, '阅读观点') +
      (v.book ? link('book', v.book, '打开书目') : '') +
      '</div>';
    return compact
      ? '<details class="source-clip"><summary>' +
          h(item.edition) +
          ' · ' +
          h(item.source) +
          '</summary>' +
          body +
          '</details>'
      : '<article class="source-paper"><p class="category">' +
          h(item.edition) +
          ' · ' +
          link('thinker', v.author, author(v)) +
          '</p><h3>' +
          h(item.source) +
          '</h3>' +
          body +
          '</article>';
  }
  function citation(v) {
    return quotes.has(v.id) ? passage(quotes.get(v.id), true) : '';
  }
  function byBook(book) {
    const items = passages.filter((x) => lookup.views.get(x.view).book === book.id);
    return items.length
      ? '<section class="book-quotes"><h2>核对原典</h2>' +
          items.map((x) => passage(x, true)).join('') +
          '</section>'
      : '';
  }
  function searchResults(query, full = false) {
    if (!query.trim()) return '';
    const r = reader.explore(query.slice(0, 400));
    const near = r.topics.filter((t) => t.score >= 0.395 && t.score > r.topics[0].score * 0.69);
    const views = r.views
      .filter((v) => v.score >= 0.385 && v.score > r.views[0].score * 0.72)
      .slice(0, full ? 5 : 3);
    const originals = r.sources
      .filter((v) => v.score > 0.385 && v.score > r.sources[0].score * 0.76)
      .slice(0, full ? 4 : 2);
    const direct = passages.filter((p) => {
      const v = lookup.views.get(p.view);
      return [p.quote, p.source, p.note, author(v), v.title].some((f) =>
        f.toLowerCase().includes(query.trim().toLowerCase()),
      );
    });
    const hits = Array.from(new Set([...direct, ...originals.map((o) => o.item)])).slice(
      0,
      full ? 8 : 2,
    );
    if (!near.length && !views.length && !hits.length)
      return '<p class="small-note">没有找到足够相近的材料。试着写出要检验的判断，或换一个含义更明确的词。</p>';
    return (
      '<p class="small-note">语义相近只说明值得一起读。打开议题后，再比较支持、反对与限定理由。</p>' +
      (near.length
        ? '<div class="near-debates">' +
          near
            .map((m) =>
              m.side == null
                ? link('topic', m.item.id, m.item.question, 'mini-debate')
                : '<a class="mini-debate" href="#/topic/' +
                  encodeURIComponent(m.item.id) +
                  '/' +
                  m.side +
                  '">' +
                  h(m.item.question) +
                  '</a>',
            )
            .join('') +
          '</div>'
        : '') +
      (views.length
        ? '<div class="near-grid">' +
          views
            .map(
              ({ item: v }) =>
                '<article><h3>' +
                link('view', v.id, author(v) + ' · ' + v.title) +
                '</h3><p>' +
                h(v.claim) +
                '</p><p class="small-note">' +
                h(viewCitation(v)) +
                '</p></article>',
            )
            .join('') +
          '</div>'
        : '') +
      (hits.length
        ? '<div class="search-quotes"><h3>相关选段</h3>' +
          hits.map((x) => passage(x, true)).join('') +
          '</div>'
        : '')
    );
  }
  function suggestions(s, open = false) {
    return (
      '<details class="semantic-block" ' +
      (open ? 'open' : '') +
      '><summary>按语义查找观点与原典</summary>' +
      searchResults(s) +
      '<div class="source-row">' +
      link('topics', null, '换一句检索') +
      link('passages', null, '浏览全部选段') +
      '</div></details>'
    );
  }
  function sourcesPage() {
    return (
      '<section class="list-page"><div class="page-heading"><p class="overline">' +
      passages.length +
      ' 则选段</p><h1>原典选读</h1>' +
      '<p class="intro">对照古籍、英文原文与历史英译。中文导读概括阅读线索，完整语境请查阅相应版本。</p></div>' +
      searchBox() +
      '<div class="quote-grid">' +
      passages.map((p) => passage(p)).join('') +
      '</div></section>'
    );
  }
  function searchBox() {
    return (
      '<section class="search-desk"><form id="meaning-search"><label for="meaning-query">语义检索</label><div><input id="meaning-query" required type="search" maxlength="400" value="' +
      h(state.query) +
      '" placeholder="例如，我为什么害怕生命终结？"><button class="button primary">检索</button></div></form>' +
      '<p class="small-note">用日常语言找相关议题、观点和原典选段。 <button type="button" class="text-link" data-search-corpus="search">用这句话检索 14.5 万段语料</button></p>' +
      '<div id="meaning-results" aria-live="polite">' +
      searchResults(state.query, true) +
      '</div></section>'
    );
  }
  function logicSummary(report) {
    const { nodes, edges, checks } = report.graph;
    const issues = new Map(report.hits.map((h, i) => [h.kind === 'topic' ? h.item.id : null, i]));
    const prompts = comparisonsFor(issues.keys())
      .map(
        ([a, b, q]) =>
          '<article><h3>' +
          h(q) +
          '</h3><div class="near-debates">' +
          [a, b]
            .map(
              (t) =>
                '<button class="mini-debate" data-pair-reading="' +
                issues.get(t) +
                '">' +
                h(lookup.topics.get(t).question) +
                '</button>',
            )
            .join('') +
          '</div></article>',
      )
      .join('');
    return (
      '<div class="route-summary">' +
      link('logic', null, '逻辑审查', 'route-link') +
      '<span>' +
      nodes.length +
      ' 个分句 · ' +
      edges.length +
      ' 处论证关系 · ' +
      checks.length +
      ' 项检查</span>' +
      link('topics', null, '另查观点与原典') +
      '</div>' +
      (prompts
        ? '<details class="assumption together"><summary>把不同观点放在一起看</summary>' +
          prompts +
          '</details>'
        : '')
    );
  }
  function audit(hit) {
    const checks = (hit.audit ?? []).filter(
      (c) => c.kind !== 'evidence' && c.note !== hit.check?.note,
    );
    return checks.length
      ? '<details class="assumption"><summary>可能的隐含前提 · ' +
          h(checks[0].label) +
          '</summary>' +
          checks.map((c) => '<p>' + h(c.note) + '</p>').join('') +
          '</details>'
      : '';
  }
  function logicNav(report) {
    const { nodes, checks } = report.graph;
    return (
      '<div class="logic-outline"><h2>原文分句</h2><ol>' +
      nodes
        .map(
          (n) =>
            '<li><button data-node="' +
            n.id +
            '" aria-pressed="' +
            (state.node === n.id) +
            '"><span class="node-kicker">' +
            (n.id + 1) +
            '　' +
            h(n.label) +
            '</span><span>' +
            h(clip(n.text, 85)) +
            '</span></button></li>',
        )
        .join('') +
      '</ol></div>' +
      (checks.length
        ? '<section class="checks"><h2>需要再想一步</h2>' +
          checks
            .map(
              (c) =>
                '<button data-node="' +
                c.ids.at(-1) +
                '"><span>' +
                h(c.kind === 'evidence' ? '待核实' : '推理检查') +
                ' · ' +
                h(c.label) +
                '</span>' +
                h(clip(c.text, 55)) +
                '</button>',
            )
            .join('') +
          '</section>'
        : '')
    );
  }
  function logicDetail(report) {
    const { nodes, checks, edges } = report.graph;
    const n = nodes[state.node] ?? nodes[0];
    if (!n) return '';
    const adjacent = edges.filter((e) => e.from === n.id || e.to === n.id);
    const related = new Set([n.id, ...adjacent.flatMap((e) => [e.from, e.to])]);
    const reasons = checks.filter((c) => c.ids.includes(n.id));
    const matches = [...new Set([...related].flatMap((i) => nodes[i].matches))];
    const nodeLink = (i) =>
      '<button data-node="' +
      i +
      '" class="mini-node" aria-pressed="' +
      (n.id === i) +
      '"><b>' +
      (i + 1) +
      ' · ' +
      h(nodes[i].label) +
      '</b>' +
      h(clip(nodes[i].text, 95)) +
      '</button>';
    return (
      '<article class="logic-paper" tabindex="-1"><p class="category">分句 ' +
      (n.id + 1) +
      ' · ' +
      h(n.label) +
      '</p><h2>' +
      h(n.text) +
      '</h2>' +
      (adjacent.length
        ? '<div class="connections">' +
          adjacent
            .map(
              (e) =>
                '<div class="connection">' +
                nodeLink(e.from) +
                '<span>' +
                h(e.label) +
                '</span>' +
                nodeLink(e.to) +
                '</div>',
            )
            .join('') +
          '</div>'
        : '<p class="small-note">这个分句没有明确指向其他句子的论证标记，可以单独检查。</p>') +
      reasons
        .map(
          (c) =>
            '<section class="logic-check ' +
            c.kind +
            '"><h3>' +
            h(c.kind === 'evidence' ? '需要核实' : '检验隐含前提') +
            ' · ' +
            h(c.label) +
            '</h3><p>' +
            h(c.note) +
            '</p></section>',
        )
        .join('') +
      (matches.length
        ? '<h3>在哲学中继续追问</h3><div class="near-debates">' +
          matches
            .map(
              (i) =>
                '<button class="mini-debate" data-return-reading="' +
                i +
                '">' +
                h(resultLabel(report.hits[i])) +
                '</button>',
            )
            .join('') +
          '</div>'
        : '') +
      suggestions(reasons[0]?.text ?? n.text, !matches.length) +
      journal.form({ claim: clip(n.text, 495) }) +
      '<div class="reading-steps"><button data-node="' +
      (n.id - 1) +
      '" ' +
      (n.id === 0 ? 'disabled' : '') +
      '>上一句</button><span>' +
      (n.id + 1) +
      ' / ' +
      nodes.length +
      '</span><button data-node="' +
      (n.id + 1) +
      '" ' +
      (n.id === nodes.length - 1 ? 'disabled' : '') +
      '>下一句</button></div>' +
      '</article>'
    );
  }
  function logicPage(report) {
    const { nodes, edges, checks } = report.graph;
    return (
      '<section class="list-page reasoning-page"><div class="page-heading"><p class="overline">' +
      nodes.length +
      ' 个分句 · ' +
      edges.length +
      ' 处关系 · ' +
      checks.length +
      ' 项检查</p><h1>逻辑审查</h1>' +
      '<p class="intro">选择一个分句，查看它支持或质疑什么。角色由上下文与连接词推测，隐含前提是供你检验的假设。</p></div>' +
      '<div class="logic-commands"><button class="outline" data-back-to-text>返回文本对读</button>' +
      '<button class="outline" data-edit-passage>修改原文</button><button class="outline" data-logic-export>导出审查报告</button></div>' +
      (nodes.length
        ? '<div class="logic-layout"><aside>' +
          logicNav(report) +
          '</aside><div id="logic-detail">' +
          logicDetail(report) +
          '</div></div>'
        : '<p>尚无可以检查的句子。</p>') +
      '</section>'
    );
  }
  function exportLogic(report) {
    const { nodes, edges, checks } = report.graph;
    return [
      '哲思图谱 · 逻辑审查',
      '分句角色与推理关系是本机推测，供核对。',
      '',
      ...nodes.map((n) => n.id + 1 + ' · ' + n.label + '　' + n.text),
      '',
      '论证关系',
      ...edges.map((e) => '第 ' + (e.from + 1) + ' 句 ' + e.label + ' 第 ' + (e.to + 1) + ' 句'),
      '',
      '推理与证据',
      ...checks.map((c) => '〔' + c.label + '〕' + c.text + '\n' + c.note),
      '',
      '对读问题',
      ...report.hits.map((m) => resultLabel(m) + '\n' + m.segment.text),
    ].join('\n');
  }
  return {
    passage,
    citation,
    byBook,
    searchResults,
    suggestions,
    searchBox,
    sourcesPage,
    logicSummary,
    audit,
    logicDetail,
    logicPage,
    exportLogic,
  };
}
