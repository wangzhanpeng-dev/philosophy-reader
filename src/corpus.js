import { comparison } from './comparison.js';
import { highlight, readingEvidence, neighbor, sourceTerms, termLabel } from './source-terms.js';
import { isPassage } from './entry.js';
import { localizeSources, pairChinese, excerptTranslator } from './corpus-chinese.js';
import { chineseResults } from './chinese-results.js';
import { providers, quickQuery, rankCorpus, snapshot } from './corpus-index.js';
import {
  openIndex,
  openExcerpts,
  loadModel,
  attachFiles,
  needsFiles,
  embedded,
} from './corpus-assets.js';
import { weightsUrl } from './corpus-encoder.js';

const cnExamples = ['爱是占有吗？', '《爱的艺术》', '无知之幕', '人有自由意志吗？'];
const examples = ['人有自由意志吗？', '爱情是占有吗？', '美德可以教吗？', 'What is knowledge?'];
const number = (n) => n.toLocaleString('en-US');
const perPage = 8;
const isWiki = (source) => source === 'wikipedia' || source === 'wikisource';
const isRestricted = (source) => source === 'sep' || source === 'iep';
const byline = (doc) => doc.author + (doc.translator ? ' · ' + doc.translator + ' 译' : '');
const range = (p) => '文本块 ' + (p.first + 1) + (p.first === p.last ? '' : '–' + (p.last + 1));
const title = (p) => [p.doc.title, ...p.parts].join(' / ');

export function corpusPage({
  bookmark,
  h,
  link,
  ext,
  reader,
  catalog,
  debates,
  main,
  downloadText,
  state,
  lookup,
  topicsFor,
  topicItems,
  latestCount,
  analyzeText,
}) {
  const s = {
    pool: [],
    lens: 'all',
    narrow: '',
    feedback: new Map(),
    glosses: [],
    mode: 'ideas',
    get browse() {
      return this.mode === 'catalog';
    },
    get chinese() {
      return this.mode === 'ideas';
    },
    found: null,
    query: '',
    filter: '',
    source: '',
    doc: -1,
    seed: null,
    page: 0,
    rows: [],
    busy: '',
    error: '',
    message: '',
    caption: '',
    hints: [],
    searched: false,
    modelLabel: '',
    modelError: '',
  };
  const translator = excerptTranslator();
  let paired = new Map(),
    activeViews = [];
  let index,
    excerpts,
    model,
    modelLoad,
    localText,
    original,
    ticket = 0,
    pending = false;
  const get = (id) => document.getElementById(id);
  const btn = (op, label, cls = 'text-link') =>
    `<button type="button" class="${cls}" data-library="${op}">${h(label)}</button>`;
  const renderChinese = chineseResults({ bookmark, h, link, lookup, topicsFor, btn, perPage });
  // Navigation state lives only in this page. Save the result list before
  // replacing a book or a question with the text of an individual claim.
  let savedIdeas, returnPoint;
  function capture() {
    const expanded = Array.from(main.querySelectorAll('.cn-view details')).map((d) => d.open);
    return { scroll: window.scrollY, expanded };
  }
  function restore(point) {
    if (!point) return;
    main.querySelectorAll('.cn-view details').forEach((d, i) => (d.open = !!point.expanded[i]));
    window.scrollTo(0, point.scroll);
  }
  function saveIdeas() {
    if (!s.chinese) return;
    savedIdeas = s.searched
      ? { query: s.query, found: s.found, page: s.page, point: capture() }
      : null;
  }
  function goBack() {
    const previous = savedIdeas;
    if (!previous) return;
    savedIdeas = null;
    reset();
    Object.assign(s, {
      mode: 'ideas',
      query: previous.query,
      found: previous.found,
      page: previous.page,
      searched: true,
      doc: -1,
      source: '',
      topics: [],
    });
    updateForm();
    paint();
    restore(previous.point);
    get('corpus-results')?.focus({ preventScroll: true });
  }
  main.addEventListener('click', (e) => {
    if (e.target.closest('.corpus a[href^="#/"]')) returnPoint = capture();
  });
  function returnLink() {
    return returnPoint
      ? link(
          'corpus',
          null,
          '← 返回检索结果' + (s.page ? ' · 第 ' + (s.page + 1) + ' 页' : ''),
          'text-link back-result',
        )
      : '';
  }
  function open(text, mode = 'ideas') {
    savedIdeas = returnPoint = null;
    const value = text.trim();
    Object.assign(s, {
      mode: mode === 'passages' ? 'passages' : 'ideas',
      found: null,
      filter: '',
      glosses: [],
      pool: [],
      feedback: new Map(),
      topics: [],
      hints: [],
      query: value,
      source: '',
      doc: -1,
      page: 0,
      seed: null,
      rows: [],
      searched: false,
      busy: '',
      error: '',
      message: '',
    });
    ticket++;
    pending = !!value;
    location.hash = '#/corpus';
  }
  function modes() {
    return `<div class="corpus-modes">
    <button type="button" data-library="ideas" aria-pressed="${s.chinese}">中文观点</button>
    <button type="button" data-library="passages" aria-pressed="${s.mode === 'passages'}">原文段落</button>
    <button type="button" data-library="catalog" aria-pressed="${s.browse}">来源目录</button></div>`;
  }
  function modelControls() {
    if (model) return `<b>原句检索已启用</b>　多语模型在本机运行。${btn('quick', '改用快速检索')}`;
    if (modelLoad) return `<span role="status">${h(s.modelLabel)}</span> ${btn('stop', '取消')}`;
    return `<details ${s.modelError ? 'open' : ''}><summary>快速检索 · 启用多语原句检索</summary>
      <p>快速检索先找相近的中文观点或英文关键词，再用向量查找段落。若想直接检索自己的措辞，可启用 Jina 多语模型。</p>
      <p>从 Hugging Face 获取约 138 MB 模型，另需 5.6 MB 运行文件。模型仅限非商业使用。下载时不会发送问题，原句在本机编码。</p>
      <div class="source-row">${btn('model', '下载并启用', 'outline')}${btn('local-model', '选择本机模型文件')}${ext(weightsUrl, '单独下载权重')}</div>
      <input hidden type="file" id="corpus-model"><p class="corpus-error" role="status">${h(s.modelError)}</p>
      </details>`;
  }
  function options() {
    return Object.entries({ '': '全部来源', ...providers })
      .map(([k, v]) => `<option value="${k}"${k === s.source ? ' selected' : ''}>${v}</option>`)
      .join('');
  }
  function panel() {
    const doc = index?.docs[s.doc];
    const qs = s.chinese ? cnExamples : examples;
    const placeholder = s.chinese
      ? '输入问题、哲学家或书名，例如“人为什么有了钱还想要更多？”'
      : '输入一句话或一个哲学问题，查找讨论它的英文段落';
    return `<form id="corpus-form">
      <div class="corpus-tools">${modes()}${s.chinese ? `<span class="cn-count">${number(catalog.views.length)} 条观点 · ${debates.length} 个辩题</span>` : `<select id="corpus-provider" aria-label="筛选语料来源">${options()}</select>`}</div>
      ${
        s.browse
          ? `<label class="sr-only" for="corpus-query">中英文标题或作者</label><input id="corpus-query" type="search" placeholder="查中英文书名、作者或主题，如柏拉图、自由意志" value="${h(s.filter)}">`
          : `${doc ? `<div class="corpus-scope">在《${h(doc.zhTitle || doc.title)}》的 ${number(doc.size)} 段中检索　${btn('reset', '取消限定')}</div>` : ''}
        <label class="sr-only" for="corpus-query">要检索的问题或原句</label><textarea id="corpus-query" rows="2" placeholder="${placeholder}">${h(s.query)}</textarea>`
      }
      <div class="corpus-submit"><div>${s.browse ? '目录含 6,586 个来源，其中 5 项仅有书目信息。' : qs.map((q, i) => btn('eg-' + i, q, 'corpus-eg')).join('')}</div>
        <button class="button primary" type="submit">${s.browse ? '查目录' : s.chinese ? '查观点' : '检索段落'}</button></div>
    </form>
    ${savedIdeas && !s.chinese ? `<div class="return-cn">${btn('back-cn', '← 返回中文观点 · 第 ' + (savedIdeas.page + 1) + ' 页')}<span>${h(savedIdeas.query.slice(0, 68))}</span></div>` : ''}
    <div id="corpus-model-controls"  ${s.mode !== 'passages' ? 'hidden' : ''}>${s.mode === 'passages' ? modelControls() : ''}</div>`;
  }
  function page() {
    return `<section class="list-page corpus">
    <div class="page-heading corpus-heading"><div>
    <p class="overline">PHILOSOPHICAL SEARCH</p><h1>语料检索</h1>
    <p class="intro">输入问题查观点，粘贴多句文字自动逐句分析。</p></div>
    <div class="corpus-stats"><div><strong>145,574</strong>文本段落</div><div><strong>6,586</strong>来源目录</div></div></div>
    ${state.report ? `<button class="text-link back-result" data-back-to-text>回到我的分析</button>` : ''}
    <div class="corpus-panel">${panel()}</div>
    <p class="small-note" id="cn-privacy" ${s.chinese ? '' : 'hidden'}>中文观点可离线检索。按回车查询，Shift + 回车换行。输入只在本机处理。</p>
    <div class="corpus-privacy" ${s.chinese ? 'hidden' : ''}><p>${embedded('index.bin') ? '已内嵌全库索引和摘录。' : '首次检索约 20.8 MB，英文摘录另需约 7 MB。'}输入只在本机处理。</p>
    <details ${needsFiles() ? 'open' : ''}><summary>本地文件</summary>
    <p>直接打开仓库的 HTML 时，在此选取 dist/corpus 内的 index.bin、excerpts.bin 和 encoder.bin。整合离线版已内嵌这些文件。</p>
    <input id="corpus-pack" type="file" multiple accept=".bin" aria-label="本机索引文件">
    <p>如已合法持有同版本的 text.bin，可在本机按段核对全文，关闭网页后自动解除关联。</p>
    <input id="corpus-text" type="file" accept=".bin" aria-label="本机原文文件">
    <p id="corpus-file-status" role="status">${localText ? '本机原文已连接。' : ''}</p></details></div>
    <div id="corpus-results" tabindex="-1" aria-label="语料检索结果">${results()}</div>
    <div class="corpus-about"><h2>关于这套语料</h2>
    <p>索引来自 ${ext('https://github.com/gustavecortal/philosophical-search', 'Gustave Cortal · Philosophical Search')}，版本 ${snapshot}。6,581 个来源有段落，另有 5 个维基条目只收录在目录中。结果按术语、语义和关键词相关性排序，最多显示 120 段，默认跳过同一来源内重叠的段落。文本块编号沿用建库次序，从 1 开始显示，不能代替页码。</p>
    <p>斯坦福哲学百科与互联网哲学百科仅提供出处、章节与索引词，正文请到原站阅读。维基百科与维基文库摘录按 ${ext('https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 4.0')} 分享，已截短并整理空白。Standard Ebooks 与古登堡计划收录的版本在美国属公有领域。</p>
    <p>原句模型为 ${ext('https://huggingface.co/jinaai/jina-embeddings-v5-text-nano-retrieval', 'Jina AI · v5 nano retrieval')}，依 ${ext('https://creativecommons.org/licenses/by-nc/4.0/', 'CC BY-NC 4.0')} 使用。${link('passages', null, '阅读中文导读与精选原文')}</p></div>
    </section>`;
  }
  function highlightTerm(text) {
    return highlight(text, s.glosses, h);
  }

  // Show what the current reader can actually check. The unordered term index
  // and a document title must never be presented as quotations from the text.
  function evidence(p) {
    const restricted = isRestricted(p.doc.source);
    const text = !restricted && excerpts?.[p.row];
    const zh = text && translator.get(p.row);
    const hits = readingEvidence(p, text, s.glosses);
    const matched = hits
      .slice(0, 4)
      .map(
        (hit) =>
          `<span>${hit.field} · ${hit.zh ? h(hit.zh) + ' ' : ''}<span lang="en">${h(hit.sample)}</span></span>`,
      )
      .join('');
    const title = text ? '英文摘录' : restricted ? '章节与索引' : '暂缺摘录';
    const info =
      matched ||
      (!s.glosses.length
        ? s.seed != null
          ? '按段落相似度推荐'
          : ''
        : '当前可见内容中未找到对应原词');
    const words = p.terms.filter((word) => termLabel(word));
    const guide = words
      .filter((word) => !hits.some((t) => t.sample.toLowerCase() === word))
      .slice(0, 4);
    const prompts = hits.find((x) => x.prompt)?.prompt;
    return `<div class="src-evidence">
      <div class="src-label"><b class="${text ? '' : 'src-meta'}">${title}</b>${info}</div>
      ${text ? `<blockquote lang="en">${highlightTerm(text)}</blockquote><div class="cn-translation" role="status">${zh ? '本机试译 · ' + h(zh) : ''}</div>` : ''}
      ${restricted ? `<p class="corpus-terms">索引词　<span lang="en">${p.terms.map(highlightTerm).join(' · ')}</span></p><p class="src-note">此来源仅有索引。需前往原站核对正文和作者立场。</p>` : ''}
      ${guide.length ? `<div class="src-terms">索引词参考　${guide.map((word) => `<span>${h(termLabel(word))} · ${h(word)}</span>`).join('')}</div>` : ''}
      ${prompts ? `<p class="src-guidance"><b>阅读提示</b>　${h(prompts)}</p>` : ''}
      </div>`;
  }
  function rowTools(p, inContext = false) {
    const text = !isRestricted(p.doc.source) && excerpts?.[p.row];
    const zh = text && translator.get(p.row);
    const wiki = isWiki(p.doc.source);
    const url = p.url;
    const history =
      p.doc.source === 'wikipedia'
        ? 'https://en.wikipedia.org/w/index.php?title=' +
          encodeURIComponent(p.doc.title) +
          '&action=history'
        : url.split('#')[0] + '?action=history';
    return `<div class="source-row">
      ${ext(url, p.parts.length ? '前往原文章节' : '打开来源')}
      ${!inContext && p.doc.size > 1 ? btn('context-' + p.row, '读前后文') : ''}
      ${btn('cite-' + p.row, '复制本段出处')}
      ${text && !zh && translator.supported() ? btn('translate-' + p.row, '翻译摘录') : ''}
      ${inContext ? '' : btn('like-' + p.row, '找相似段落')}
      ${!inContext && p.doc.size && s.doc !== p.doc.number ? btn('doc-' + p.doc.number, '在此来源中查找') : ''}
      ${localText ? btn('text-' + p.row, '展开本机原文') : ''}
      </div>
      <div class="src-copy" role="status"></div>
      <div class="src-local"></div>
      ${wiki && text ? `<p class="corpus-credits">${providers[p.doc.source]}贡献者 · 节选　${ext(history, '修订记录')} · ${ext('https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 4.0')}</p>` : ''}`;
  }

  function sourcePath(p) {
    return p?.parts.length
      ? `<p class="corpus-path" lang="en">${p.parts.map(highlightTerm).join('　›　')}</p>`
      : '';
  }

  // A role may be stated only for an editorial view explicitly linked to
  // a debate. We don't assign a polarity to the retrieved English excerpt.
  function chineseCompanion(view) {
    if (!view) return '';
    const author = lookup.people.get(view.author);
    const related = s.topics?.map(({ item: t }) => comparison(t, view.id)).find(Boolean);
    const ref = lookup.books.get(view.book);
    return `<aside class="cn-companion">
      <span>中文对读 · ${link('thinker', author.id, author.name)}${ref ? ' · ' + link('book', ref.id, '《' + ref.title + '》') : ''}</span>
      <p>${h(view.claim)}</p>
      ${
        related
          ? `<details class="src-reason">
        <summary>这条中文观点如何参与辩论？</summary>
        <p>待检验的主张　${h(related.position.claim)}</p>
        <p><b>${h(related.role)}</b>　${h(related.own.why)}</p>
        <p class="src-note">这个判断只针对中文观点，英文来源的立场需单独核对。</p>
        <a class="text-link" href="${h(related.href)}">对照支持与质疑 →</a></details>`
          : ''
      }
      ${link('view', view.id, view.title + ' →')}</aside>`;
  }

  function card(doc, i, p) {
    const url = p?.url ?? doc.url;
    const source = providers[doc.source];
    const pairedView = p && paired.get(p.row);
    const mark = p && s.feedback.get(p.row);
    return `<article class="corpus-card" ${p ? 'data-source-anchor="' + p.row + '"' : ''}>
      <div class="corpus-n">${String(i + 1).padStart(2, '0')}</div><div>
      <div class="category">${source} <span>·</span> ${p ? '<span class="src-block">' + range(p) + '</span>' : doc.size ? number(doc.size) + ' 段' : '仅目录'}</div>
      <h3><a rel="noreferrer noopener" target="_blank" href="${h(url)}">${doc.zhTitle ? `<span class="zh-title">${h(doc.zhTitle)}</span> ` : ''}<span lang="en">${p ? highlightTerm(doc.title) : h(doc.title)}</span></a></h3>
      <p class="corpus-author">${doc.zhAuthor ? h(doc.zhAuthor) + ' · ' : ''}<span lang="en">${p ? highlightTerm(byline(doc)) : h(byline(doc))}</span></p>
      ${
        p
          ? `<div class="src-primary" data-row-id="${p.row}">${sourcePath(p)}
      ${evidence(p)}
      ${chineseCompanion(pairedView)}
      ${rowTools(p)}
      ${
        s.pool.length
          ? `<div class="src-feedback" role="group" aria-label="标记本段与问题的关联">本次检索
        <button type="button" class="text-link" data-library="useful-${p.row}" aria-pressed="${mark === 'useful'}">有帮助</button>
        <button type="button" class="text-link" data-library="skip-${p.row}" aria-pressed="${mark === 'skip'}">不相关</button>
      </div>`
          : ''
      }</div><div class="src-neighbor" tabindex="-1" hidden></div>`
          : `<div class="source-row">${ext(url, '打开来源')}${doc.size ? btn('doc-' + doc.number, '在此来源中查找') : ''}</div>`
      }
      </div></article>`;
  }

  function showContext(card, row) {
    const anchor = Number(card.dataset.sourceAnchor);
    const p = neighbor(index, anchor, row - anchor);
    if (!p) return;
    const sheet = card.querySelector('.src-neighbor');
    card.querySelector('.src-block').textContent = range(p);
    card.querySelector('h3 a').href = p.url;
    const pos = p.row - p.doc.start;
    const word = p.row === anchor ? '命中段' : p.row < anchor ? '上文' : '下文';
    const jump = (to, label, enabled) =>
      `<button type="button" data-library="context-${to}" ${enabled ? '' : 'disabled'}>${label}</button>`;
    card.querySelector('.src-primary').hidden = true;
    sheet.hidden = false;
    sheet.innerHTML = `<div data-row-id="${row}"><div class="src-toolrow"><b>${word} · 第 ${pos + 1} / ${p.doc.size} 段</b>${btn('closecontext', '收起上下文')}</div>
      <div class="src-context-actions">${jump(row - 1, '← 上一段', pos > 0)}${jump(anchor, '回到命中段', row !== anchor)}${jump(row + 1, '下一段 →', pos + 1 < p.doc.size)}</div>
      <div class="src-note">${range(p)} · 按本来源的建库顺序排列，相邻内容可能有重叠。</div>
      ${sourcePath(p)}${evidence(p)}${rowTools(p, true)}</div>`;
    sheet.focus({ preventScroll: true });
    sheet.scrollIntoView({ block: 'nearest' });
  }

  function lens() {
    if (!s.pool.length || s.browse || s.chinese) return '';
    const gloss = s.glosses
      .filter((g) => g.zh)
      .map(
        (g) =>
          `<span class="src-key">${h(g.zh)} · <span lang="en">${h(g.variants[0])}</span></span>`,
      )
      .join('　');
    const filters = [
      ['all', '全部'],
      ['read', '有摘录'],
      ['useful', '有帮助'],
      ['skip', '不相关'],
    ];
    return `<section class="src-lens" aria-label="筛选当前检索结果">
     ${gloss ? `<p><b>术语对照</b>　${gloss}</p>` : ''}
     <p class="small-note">标记显示可见材料中出现的原词。术语或语义相近不能证明作者赞同，中文对读与原文可能出自不同作者。</p>
     <div class="src-toolrow"><div class="src-options" role="group" aria-label="筛选结果">${filters.map(([id, label]) => `<button type="button" data-library="lens-${id}" aria-pressed="${s.lens === id}">${label}</button>`).join('')}</div>
     <label class="src-filter">筛选<input type="search" id="source-filter" value="${h(s.narrow)}" placeholder="作者、书名或章节"></label></div>
     <small class="src-count">当前显示 ${s.rows.length} / ${s.pool.length} 段 · 标记仅在本机本次检索有效</small>
     </section>`;
  }

  function filterPool() {
    const needle = s.narrow
      .toLowerCase()
      .normalize('NFKC')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
      .split(/\s+/u);
    s.rows = s.pool.filter((p) => {
      if (s.lens === 'read' && isRestricted(p.doc.source)) return false;
      if (['useful', 'skip'].includes(s.lens) && s.feedback.get(p.row) !== s.lens) return false;
      const fields =
        p.doc.search +
        ' ' +
        p.doc.zhSearch +
        ' ' +
        p.parts
          .join(' ')
          .toLowerCase()
          .normalize('NFKC')
          .replace(/[^\p{L}\p{N}]+/gu, ' ');
      return needle.every((t) => fields.includes(t));
    });
    s.page = 0;
  }
  function results() {
    if (s.busy) return `<div class="corpus-notice" role="status">${h(s.busy)}</div>`;
    if (s.error) return `<p class="corpus-error" role="alert">${h(s.error)}</p>`;
    if (!s.searched) {
      if (!s.chinese || s.query.trim()) return '';
      const featured = [
        'wealth',
        'guilt',
        'devotion',
        'teach-virtue',
        'forgiveness',
        'jealousy',
        'solitude',
        'choice',
      ].map((id) => lookup.topics.get(id));
      return `<section class="cn-latest"><div class="corpus-summary"><h2>从一个问题读起</h2>
      ${link('ideas', 'latest', '最新一辑 · ' + latestCount + ' 条观点 →', 'text-link')}</div>
      ${topicItems(featured)}</section>`;
    }
    if (s.chinese) return renderChinese(s, pager);
    if (!index) return '';
    const n = s.rows.length;
    if (!s.browse)
      paired = pairChinese(
        index,
        s.rows.slice(s.page * perPage, (s.page + 1) * perPage),
        activeViews,
        lookup.books,
      );
    const start = s.page * perPage;
    const docMode = s.doc >= 0 && !s.query.trim() && s.seed === null;
    const hint = s.browse
      ? '来源目录'
      : s.seed !== null
        ? '与「' + title(index.passage(s.seed)) + '」相似的其他来源'
        : s.caption;
    const labels = s.hints.length ? '　·　' + s.hints.join(' / ') : '';
    return `<div class="corpus-summary"><div><h2>${s.browse ? number(n) + ' 个来源' : docMode ? '按原文顺序阅读' : '相关段落'}</h2>
      <p>${h(hint + labels)}${s.seed !== null ? '　' + btn('original', '回到原检索') : ''}</p></div>
      ${!s.browse && n ? btn('download', '导出本页出处', 'outline') : ''}</div>
      ${lens()}
      ${docMode ? '<p class="small-note">全文索引按来源顺序排列，英文摘录只显示每段的一部分。</p>' : ''}
      ${s.topics?.length ? '<div class="source-row corpus-related"><b>比较正反观点</b>' + s.topics.map(({ item: t }) => link('topic', t.id, t.question)).join('') + '</div>' : ''}
      ${!s.browse && n && translator.supported() ? '<p class="small-note">可用浏览器在本机翻译英文摘录。首次使用可能需要下载语言包，译文仅供参考。</p>' : ''}
      ${s.message ? `<p class="small-note">${h(s.message)} ${s.message.includes('暂不可用') ? btn('retry', '重试加载摘录') : ''}</p>` : ''}
      ${!n ? `<div role="status" class="corpus-notice">${s.pool.length ? '没有符合筛选的段落。' + btn('unfilter', '显示全部') : s.browse ? '当前来源下没有符合条件的标题或作者。部分标题暂只收录英文，可换用英文或取消筛选。' : model ? '没有相关结果，请换个问法或取消筛选。' : '没有找到可靠的检索线索。可换用英文术语、在来源目录查找，或' + btn('explain', '启用多语原句检索') + '。'}</div>` : ''}
      <div class="corpus-list">${s.rows
        .slice(start, start + perPage)
        .map((row, i) => (s.browse ? card(row, start + i) : card(row.doc, start + i, row)))
        .join('')}</div>
      ${pager(n)}`;
  }
  function pager(n) {
    return n > perPage
      ? `<div class="corpus-pages">${s.page ? btn('prev', '上一页') : ''}<span>第 ${s.page + 1} / ${Math.ceil(n / perPage)} 页</span>${(s.page + 1) * perPage < n ? btn('next', '下一页') : ''}</div>`
      : '';
  }

  function paint(move = false) {
    const dest = get('corpus-results');
    if (!dest) return;
    const field = get('source-filter');
    const caret =
      field && field === document.activeElement ? [field.selectionStart, field.selectionEnd] : null;
    dest.innerHTML = results();
    if (caret && get('source-filter')) {
      get('source-filter').focus({ preventScroll: true });
      get('source-filter').setSelectionRange(...caret);
    }
    if (move) {
      dest.focus({ preventScroll: true });
      dest.scrollIntoView({ block: 'start' });
    }
  }
  function updateForm() {
    const el = main.querySelector('.corpus-panel');
    if (el) {
      el.innerHTML = panel();
      get('cn-privacy').hidden = !s.chinese;
      main.querySelector('.corpus-privacy').hidden = s.chinese;
    }
  }
  function reset() {
    ticket++;
    Object.assign(s, {
      busy: '',
      error: '',
      searched: false,
      rows: [],
      page: 0,
      seed: null,
      message: '',
      hints: [],
      pool: [],
      glosses: [],
      feedback: new Map(),
    });
  }
  function catalogRows() {
    const q = s.filter
      .trim()
      .toLowerCase()
      .normalize('NFKC')
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim();
    const terms = q.split(/\s+/u);
    return index.docs.filter(
      (d) =>
        (!s.source || s.source === d.source) &&
        terms.every((t) => d.search.includes(t) || d.zhSearch.includes(t)),
    );
  }
  async function snippets(id, move) {
    if (
      !s.browse &&
      !excerpts &&
      s.rows
        .slice(s.page * perPage, (s.page + 1) * perPage)
        .some((p) => !isRestricted(p.doc.source))
    ) {
      s.message = '正在载入英文摘录…';
      paint(move);
      try {
        excerpts = await openExcerpts();
        if (id === ticket) s.message = '';
      } catch {
        if (id === ticket) s.message = '英文摘录暂不可用，仍可打开原站。';
      }
      if (id === ticket) paint();
    } else paint(move);
  }
  async function run(move = false, page = 0, restoreLens = null) {
    const id = ++ticket;
    const text = s.query.trim();
    s.page = 0;
    Object.assign(s, { pool: [], glosses: [], lens: 'all', narrow: '', feedback: new Map() });
    s.hints = [];
    s.topics = [];
    activeViews = [];
    s.message = '';
    s.error = '';
    s.rows = [];
    s.searched = false;
    if (!s.browse && s.seed === null && s.doc < 0 && !text) {
      s.busy = '';
      s.error = '请先输入问题，或选取一句示例。';
      paint();
      get('corpus-query')?.focus();
      return;
    }
    if (!s.browse && s.seed === null && text.length > 1200) {
      s.busy = '';
      s.error = '请先在「文本对读」分句，或选取不超过 1,200 字的片段。';
      paint();
      return;
    }
    if (s.chinese) {
      s.busy = '';
      s.found = reader.chinese(text);
      s.searched = true;
      paint(move);
      return;
    }
    const progress = (label) => {
      if (id === ticket) {
        s.busy = label;
        paint();
      }
    };
    progress(index ? '正在检索…' : '正在载入语料索引…');
    try {
      if (!index) {
        index = await openIndex((p) => progress('正在载入语料索引 ' + p + '%'));
        localizeSources(index, catalog);
      }
      if (id !== ticket) return;
      if (s.browse) {
        s.rows = catalogRows();
      } else if (s.doc >= 0 && !text && s.seed === null) {
        const d = index.docs[s.doc];
        s.caption = d.zhTitle || d.title;
        s.rows = Array.from({ length: d.size }, (_, i) => index.passage(d.start + i));
      } else {
        progress('正在比较段落向量…');
        await new Promise((r) => setTimeout(r, 0));
        if (id !== ticket) return;
        let q;
        if (s.seed !== null) {
          q = { vector: index.like(s.seed), exclude: index.docAt(s.seed).number };
        } else if (model) {
          s.caption = '多语原句检索';
          q = { query: text, vector: await model(text) };
        } else {
          const quick = quickQuery(index, text, reader, catalog, debates);
          s.hints = quick.hints;
          s.caption = s.hints.length
            ? '快速检索依据'
            : quick.vector || /[a-z]{3}/i.test(text)
              ? '英文关键词与相似段落'
              : '快速检索';
          q = { ...quick, query: text };
        }
        if (id !== ticket) return;
        s.glosses = s.seed === null ? (q.glosses ?? sourceTerms(text)) : [];
        if (q.direct) s.caption = '按中英术语检索';
        s.pool = rankCorpus(index, { ...q, source: s.source, document: s.doc, glosses: s.glosses });
        if (restoreLens) Object.assign(s, restoreLens);
        filterPool();
        const cn = s.seed === null && !q.direct ? reader.chinese(text) : null;
        activeViews = cn?.views ?? [];
        s.topics = (cn?.topics ?? []).slice(0, 2);
      }
      if (page * perPage < s.rows.length) s.page = page;
      s.searched = true;
    } catch (error) {
      if (id !== ticket) return;
      s.error = /[\u4e00-\u9fff]/u.test(error.message)
        ? error.message
        : '语料加载或检索失败。请检查连接，使用支持解压与 WebAssembly 的新版浏览器，或打开整合离线版。';
    }
    if (id !== ticket) return;
    s.busy = '';
    await snippets(id, move);
  }
  function mount() {
    if (pending) {
      pending = false;
      run();
    }
    if (returnPoint) {
      restore(returnPoint);
      returnPoint = null;
      return true;
    }
    return false;
  }
  function switchPanel(mode, doc = -1) {
    reset();
    s.mode = mode;
    s.doc = doc;
    updateForm();
    paint();
    if (s.browse || doc >= 0 || s.query.trim()) run();
    get('corpus-query')?.focus({ preventScroll: true });
  }
  function refreshModel() {
    const el = get('corpus-model-controls');
    if (el) el.innerHTML = modelControls();
  }
  let installed;
  async function enable(file) {
    if (modelLoad) return;
    const controller = new AbortController();
    modelLoad = controller;
    s.modelError = '';
    const progress = (label) => {
      if (controller.signal.aborted) return;
      s.modelLabel = label;
      refreshModel();
    };
    progress('正在加载原句模型…');
    try {
      installed ??= await loadModel(file, progress, controller.signal);
      if (controller.signal.aborted) return;
      model = installed;
      if (get('corpus-form') && s.mode === 'passages' && s.query.trim()) {
        s.seed = null;
        run();
      }
    } catch (error) {
      if (!controller.signal.aborted)
        s.modelError = /[\u4e00-\u9fff]/u.test(error.message)
          ? error.message
          : '原句模型无法启动。可选择已下载的权重文件，或继续使用快速检索。';
    } finally {
      modelLoad = null;
      refreshModel();
    }
  }
  async function toggleText(row, el) {
    if (!el || !localText) return;
    if (el.textContent) {
      el.textContent = '';
      return;
    }
    const p = index.passage(row);
    try {
      const obj = JSON.parse(await localText.slice(p.offset, p.stop).text());
      if (
        typeof obj.text !== 'string' ||
        JSON.stringify(obj.section ?? []) !== JSON.stringify(p.parts)
      )
        throw new Error();
      const paragraph = document.createElement('blockquote');
      paragraph.lang = 'en';
      paragraph.textContent = obj.text;
      el.replaceChildren(paragraph);
    } catch {
      el.textContent = '无法读取该段，请核对本机语料版本。';
    }
  }
  function citation(p) {
    return [
      [p.doc.zhTitle, p.doc.zhAuthor].filter(Boolean).join(' · '),
      byline(p.doc),
      title(p),
      providers[p.doc.source] + ' · ' + range(p),
      p.url,
      'Philosophical Search ' + snapshot + ' · ' + p.doc.id + ' · #' + (p.row + 1),
    ]
      .filter(Boolean)
      .join('\n');
  }
  async function copyCitation(row, el) {
    const value = citation(index.passage(row));
    try {
      await navigator.clipboard.writeText(value);
      el.textContent = '已复制作者、标题、文本块号、来源链接及索引编号。';
    } catch {
      el.innerHTML =
        '<label>请手动复制本段出处<textarea rows="5" class="src-fallback" readonly></textarea></label>';
      const box = el.querySelector('textarea');
      box.value = value;
      box.focus();
      box.select();
    }
  }
  function exportPage() {
    const rows = s.rows.slice(s.page * perPage, (s.page + 1) * perPage);
    downloadText('哲学语料出处.txt', rows.map(citation).join('\n\n'));
  }
  main.addEventListener('keydown', (event) => {
    if (
      event.target.id === 'corpus-query' &&
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.isComposing
    ) {
      event.preventDefault();
      get('corpus-form').requestSubmit();
    }
  });
  main.addEventListener('submit', (event) => {
    if (event.target.id !== 'corpus-form') return;
    event.preventDefault();
    s[s.browse ? 'filter' : 'query'] = get('corpus-query').value;
    s.seed = null;
    if (s.chinese && s.query.trim() && isPassage(s.query)) {
      analyzeText(s.query);
      return;
    }
    run();
  });
  main.addEventListener('input', (event) => {
    if (event.target.id === 'source-filter') {
      if (event.isComposing) return;
      s.narrow = event.target.value;
      filterPool();
      snippets(++ticket, false);
      return;
    }
    if (event.target.id !== 'corpus-query') return;
    s[s.browse ? 'filter' : 'query'] = event.target.value;
    if (s.browse && index) run();
    else if (!s.browse) {
      reset();
      paint();
    }
  });
  main.addEventListener('change', async (event) => {
    const el = event.target;
    if (el.id === 'corpus-provider') {
      s.source = el.value;
      s.doc = -1;
      updateForm();
      if (s.browse || s.query.trim() || s.seed !== null) run();
      else {
        reset();
        paint();
      }
    } else if (el.id === 'corpus-pack' && el.files.length) {
      attachFiles(el.files);
      get('corpus-file-status').textContent = needsFiles()
        ? '请选择对应版本的 index.bin。'
        : '已选择本机索引。';
      if (s.browse || s.query.trim()) run();
    } else if (el.id === 'corpus-model' && el.files[0]) {
      enable(el.files[0]);
    } else if (el.id === 'corpus-text' && el.files[0]) {
      localText = el.files[0].size === 328427105 ? el.files[0] : null;
      get('corpus-file-status').textContent = localText
        ? '本机原文已连接。'
        : '请选择版本 ' + snapshot + ' 的 text.bin。';
      paint();
    }
  });
  main.addEventListener('click', (event) => {
    const button = event.target.closest('[data-library]');
    if (!button) return;
    const op = button.dataset.library;
    const id = Number(op.split('-')[1]);
    if (op.startsWith('lens-') || op === 'unfilter') {
      if (op === 'unfilter') s.narrow = '';
      s.lens = op === 'unfilter' ? 'all' : op.slice(5);
      filterPool();
      snippets(++ticket, false);
      get('corpus-results')
        ?.querySelector('[data-library="lens-' + s.lens + '"]')
        ?.focus({ preventScroll: true });
      return;
    }
    if (op.startsWith('context-')) {
      showContext(button.closest('.corpus-card'), id);
      return;
    }
    if (op === 'closecontext') {
      const card = button.closest('.corpus-card');
      const sheet = card.querySelector('.src-neighbor');
      const p = index.passage(Number(card.dataset.sourceAnchor));
      card.querySelector('.src-primary').hidden = false;
      card.querySelector('.src-block').textContent = range(p);
      card.querySelector('h3 a').href = p.url;
      sheet.hidden = true;
      sheet.replaceChildren();
      card.querySelector('[data-library^="context-"]').focus({ preventScroll: true });
      card.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (op.startsWith('cite-')) {
      copyCitation(id, button.closest('[data-row-id]').querySelector('.src-copy'));
      return;
    }
    if (op.startsWith('useful-') || op.startsWith('skip-')) {
      const mark = op.split('-')[0];
      if (s.feedback.get(id) === mark) s.feedback.delete(id);
      else s.feedback.set(id, mark);
      if (s.lens === 'useful' || s.lens === 'skip') {
        const page = s.page;
        filterPool();
        if (page * perPage < s.rows.length) s.page = page;
        snippets(++ticket, false);
      } else {
        for (const el of button.parentElement.querySelectorAll('button'))
          el.setAttribute(
            'aria-pressed',
            String(el.dataset.library.split('-')[0] === s.feedback.get(id)),
          );
      }
      return;
    }
    if (op === 'back-cn' || (op === 'ideas' && savedIdeas)) return goBack();
    if (['ideas', 'catalog', 'passages'].includes(op)) {
      if (s.mode === op) return;
      if (s.chinese) {
        saveIdeas();
        s.source = '';
      }
      switchPanel(op);
    }
    if (op.startsWith('lookup-')) {
      saveIdeas();
      s.query = lookup.views.get(op.slice(7)).claim;
      s.source = '';
      switchPanel('passages');
      get('corpus-form').scrollIntoView({ block: 'start' });
    }
    if (op === 'reset') switchPanel('passages');
    if (op.startsWith('doc-')) {
      s.source = '';
      if (s.browse) s.query = '';
      switchPanel('passages', id);
      get('corpus-form')?.scrollIntoView({ block: 'start' });
    }
    if (op.startsWith('eg-')) {
      s.query = (s.chinese ? cnExamples : examples)[id];
      s.seed = null;
      updateForm();
      run();
    }
    if (op.startsWith('like-')) {
      if (s.seed === null)
        original = {
          doc: s.doc,
          source: s.source,
          page: s.page,
          lens: { narrow: s.narrow, lens: s.lens, feedback: s.feedback },
        };
      s.doc = -1;
      s.source = '';
      s.seed = id;
      updateForm();
      run(true);
    }
    if (op === 'original') {
      s.seed = null;
      s.doc = original.doc;
      s.source = original.source;
      updateForm();
      run(true, original.page, original.lens);
    }
    if (op === 'explain') {
      const box = get('corpus-model-controls').querySelector('details');
      if (box) {
        box.open = true;
        box.querySelector('summary').focus();
      }
    }
    if (op === 'prev' || op === 'next') {
      s.page += op === 'next' ? 1 : -1;
      s.message = '';
      if (s.chinese) paint(true);
      else snippets(++ticket, true);
    }
    if (op === 'download') exportPage();
    if (op === 'retry') snippets(++ticket, false);
    if (op === 'model') enable();
    if (op === 'stop') {
      modelLoad?.abort();
      s.modelLabel = '正在取消…';
      refreshModel();
    }
    if (op === 'local-model') get('corpus-model').click();
    if (op === 'quick') {
      model = null;
      refreshModel();
      if (!s.browse && s.query.trim()) {
        s.seed = null;
        run();
      }
    }
    if (op.startsWith('translate-')) {
      const status = button.closest('[data-row-id]').querySelector('.cn-translation');
      button.disabled = true;
      status.textContent = '准备在本机翻译…';
      translator
        .translate(id, excerpts[id])
        .then((zh) => {
          status.textContent = '本机试译 · ' + zh;
          button.remove();
        })
        .catch(() => {
          status.textContent = '当前浏览器无法完成本机翻译。可切换到中文观点继续阅读。';
          button.disabled = false;
        });
    }
    if (op.startsWith('text-'))
      toggleText(id, button.closest('[data-row-id]').querySelector('.src-local'));
  });
  return {
    page,
    mount,
    open,
    returnLink,
    leave() {
      returnPoint = null;
    },
  };
}
