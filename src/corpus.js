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

const examples = ['人有自由意志吗？', '爱情是占有吗？', '美德可以教吗？', 'What is knowledge?'];
const number = (n) => n.toLocaleString('en-US');
const perPage = 8;
const isWiki = (source) => source === 'wikipedia' || source === 'wikisource';
const isRestricted = (source) => source === 'sep' || source === 'iep';
const byline = (doc) => doc.author + (doc.translator ? ' · ' + doc.translator + ' 译' : '');
const range = (p) => '文本块 ' + (p.first + 1) + (p.first === p.last ? '' : '–' + (p.last + 1));
const title = (p) => [p.doc.title, ...p.parts].join(' / ');

export function corpusPage({ h, link, ext, reader, catalog, debates, main, downloadText, state }) {
  const s = {
    browse: false,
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
  function open(text) {
    const value = text.trim();
    Object.assign(s, {
      browse: false,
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
    <button type="button" data-library="passages" aria-pressed="${!s.browse}">找段落</button>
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
    return `<form id="corpus-form">
      <div class="corpus-tools">${modes()}<select id="corpus-provider" aria-label="筛选语料来源">${options()}</select></div>
      ${
        s.browse
          ? `<label class="sr-only" for="corpus-query">英文标题或作者</label><input id="corpus-query" type="search" placeholder="搜索英文标题或作者，如 John Stuart Mill" value="${h(s.filter)}">`
          : `${doc ? `<div class="corpus-scope">在《${h(doc.title)}》的 ${number(doc.size)} 段中检索　${btn('reset', '取消限定')}</div>` : ''}
        <label class="sr-only" for="corpus-query">要检索的问题或原句</label><textarea id="corpus-query" rows="2" placeholder="输入一句话或一个哲学问题，查找讨论它的英文段落">${h(s.query)}</textarea>`
      }
      <div class="corpus-submit"><div>${s.browse ? '目录含 6,586 个来源，其中 5 项仅有书目信息。' : examples.map((q, i) => btn('eg-' + i, q, 'corpus-eg')).join('')}</div>
        <button class="button primary" type="submit">${s.browse ? '查目录' : '检索段落'}</button></div>
    </form>
    <div id="corpus-model-controls" ${s.browse ? 'hidden' : ''}>${modelControls()}</div>`;
  }
  function page() {
    return `<section class="list-page corpus">
    <div class="page-heading corpus-heading"><div>
    <p class="overline">PHILOSOPHICAL SEARCH</p><h1>语料检索</h1>
    <p class="intro">从一句话出发，找到讨论同一问题的原典和百科条目。</p></div>
    <div class="corpus-stats"><div><strong>145,574</strong>文本段落</div><div><strong>6,586</strong>来源目录</div></div></div>
    ${state.report ? `<button class="text-link back-result" data-back-to-text>回到我的分析</button>` : ''}
    <div class="corpus-panel">${panel()}</div>
    <div class="corpus-privacy"><p>${embedded('index.bin') ? '已内嵌全库索引和摘录。' : '首次检索约 20.8 MB，英文摘录另需约 7 MB。'}输入只在本机处理。</p>
    <details ${needsFiles() ? 'open' : ''}><summary>本地文件</summary>
    <p>直接打开仓库的 HTML 时，在此选取 dist/corpus 内的 index.bin、excerpts.bin 和 encoder.bin。整合离线版已内嵌这些文件。</p>
    <input id="corpus-pack" type="file" multiple accept=".bin" aria-label="本机索引文件">
    <p>如已合法持有同版本的 text.bin，可在本机按段核对全文，关闭网页后自动解除关联。</p>
    <input id="corpus-text" type="file" accept=".bin" aria-label="本机原文文件">
    <p id="corpus-file-status" role="status">${localText ? '本机原文已连接。' : ''}</p></details></div>
    <div id="corpus-results" tabindex="-1" aria-label="语料检索结果">${results()}</div>
    <div class="corpus-about"><h2>关于这套语料</h2>
    <p>索引来自 ${ext('https://github.com/gustavecortal/philosophical-search', 'Gustave Cortal · Philosophical Search')}，版本 ${snapshot}。6,581 个来源有段落，另有 5 个维基条目只收录在目录中。结果按语义和关键词相关性排序，默认跳过同一来源内重叠的段落。文本块编号沿用建库次序，从 1 开始显示，不能代替页码。</p>
    <p>斯坦福哲学百科与互联网哲学百科仅提供出处、章节与索引词，正文请到原站阅读。维基百科与维基文库摘录按 ${ext('https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 4.0')} 分享，已截短并整理空白。Standard Ebooks 与古登堡计划收录的版本在美国属公有领域。</p>
    <p>原句模型为 ${ext('https://huggingface.co/jinaai/jina-embeddings-v5-text-nano-retrieval', 'Jina AI · v5 nano retrieval')}，依 ${ext('https://creativecommons.org/licenses/by-nc/4.0/', 'CC BY-NC 4.0')} 使用。${link('passages', null, '阅读中文导读与精选原文')}</p></div>
    </section>`;
  }
  function card(doc, i, p) {
    const url = p?.url ?? doc.url;
    const wiki = isWiki(doc.source);
    const history =
      doc.source === 'wikipedia'
        ? 'https://en.wikipedia.org/w/index.php?title=' +
          encodeURIComponent(doc.title) +
          '&action=history'
        : url.split('#')[0] + '?action=history';
    const source = providers[doc.source];
    const terms = p?.terms.slice(-6);
    const text = p && excerpts?.[p.row];
    return `<article class="corpus-card">
      <div class="corpus-n">${String(i + 1).padStart(2, '0')}</div><div>
      <div class="category">${source} <span>·</span> ${p ? range(p) : doc.size ? number(doc.size) + ' 段' : '仅目录'}</div>
      <h3 lang="en"><a rel="noreferrer noopener" target="_blank" href="${h(url)}">${h(doc.title)}</a></h3>
      <p class="corpus-author" lang="en">${h(byline(doc))}</p>
      ${p?.parts.length ? `<p class="corpus-path" lang="en">${h(p.parts.join('　›　'))}</p>` : ''}
      ${text ? `<blockquote lang="en">${h(text)}</blockquote>` : ''}
      ${p && isRestricted(doc.source) ? `<p class="corpus-terms">${terms.length ? '索引词　<span lang="en">' + h(terms.join(' · ')) + '</span>' : ''}</p>` : ''}
      <div class="source-row">
      ${ext(url, p?.parts.length ? '前往原文章节' : '打开来源')}
      ${p ? btn('like-' + p.row, '找相似段落') : ''}
      ${doc.size && s.doc !== doc.number ? btn('doc-' + doc.number, '在此来源中查找') : ''}
      ${p && localText ? btn('text-' + p.row, '展开本机原文') : ''}
      </div>
      ${p ? `<div id="local-${p.row}"></div>` : ''}
      ${wiki && text ? `<p class="corpus-credits">${source}贡献者 · 节选　${ext(history, '修订记录')} · ${ext('https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 4.0')}</p>` : ''}
      </div></article>`;
  }
  function results() {
    if (s.busy) return `<div class="corpus-notice" role="status">${h(s.busy)}</div>`;
    if (s.error) return `<p class="corpus-error" role="alert">${h(s.error)}</p>`;
    if (!index || !s.searched) return '';
    const n = s.rows.length;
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
      ${!s.browse && n ? '<p class="small-note">相关只表示讨论了相近的问题。请结合原文判断立场。' + (docMode ? '' : '首屏优先列出不同来源，最多展示 120 段。') + '</p>' : ''}
      ${s.topics?.length ? '<div class="source-row corpus-related"><b>比较正反观点</b>' + s.topics.map(({ item: t }) => link('topic', t.id, t.question)).join('') + '</div>' : ''}
      ${s.message ? `<p class="small-note">${h(s.message)} ${s.message.includes('暂不可用') ? btn('retry', '重试加载摘录') : ''}</p>` : ''}
      ${!n ? `<div role="status" class="corpus-notice">${s.browse ? '当前来源下没有符合条件的标题或作者。可以使用英文检索，或取消来源限制。' : model ? '没有相关结果，请换个问法或取消筛选。' : '没有找到可靠的检索线索。可换用英文术语、在来源目录查找，或' + btn('explain', '启用多语原句检索') + '。'}</div>` : ''}
      <div class="corpus-list">${s.rows
        .slice(start, start + perPage)
        .map((row, i) => (s.browse ? card(row, start + i) : card(row.doc, start + i, row)))
        .join('')}</div>
      ${n > perPage ? `<div class="corpus-pages">${s.page ? btn('prev', '上一页') : ''}<span>第 ${s.page + 1} / ${Math.ceil(n / perPage)} 页</span>${start + perPage < n ? btn('next', '下一页') : ''}</div>` : ''}`;
  }

  function paint(move = false) {
    const dest = get('corpus-results');
    if (!dest) return;
    dest.innerHTML = results();
    if (move) {
      dest.focus({ preventScroll: true });
      dest.scrollIntoView({ block: 'start' });
    }
  }
  function updateForm() {
    const el = main.querySelector('.corpus-panel');
    if (el) el.innerHTML = panel();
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
      (d) => (!s.source || s.source === d.source) && terms.every((t) => d.search.includes(t)),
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
  async function run(move = false, page = 0) {
    const id = ++ticket;
    const text = s.query.trim();
    s.page = 0;
    s.hints = [];
    s.topics = [];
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
    const progress = (label) => {
      if (id === ticket) {
        s.busy = label;
        paint();
      }
    };
    progress(index ? '正在检索…' : '正在载入语料索引…');
    try {
      index ??= await openIndex((p) => progress('正在载入语料索引 ' + p + '%'));
      if (id !== ticket) return;
      if (s.browse) {
        s.rows = catalogRows();
      } else if (s.doc >= 0 && !text && s.seed === null) {
        const d = index.docs[s.doc];
        s.caption = d.title;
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
        s.rows = rankCorpus(index, { ...q, source: s.source, document: s.doc });
        if (s.seed === null && /\p{Script=Han}/u.test(text)) {
          const near = q.topics ?? reader.explore(text).topics;
          s.topics = near
            .filter((t) => t.score >= 0.5 && t.score >= near[0].score * 0.8)
            .slice(0, 2);
        }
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
  }
  function switchPanel(browse, doc = -1) {
    reset();
    s.browse = browse;
    s.doc = doc;
    updateForm();
    paint();
    if (browse || doc >= 0 || s.query.trim()) run();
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
      if (get('corpus-form') && !s.browse && s.query.trim()) {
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
  async function toggleText(row) {
    const el = get('local-' + row);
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
  function exportPage() {
    const rows = s.rows.slice(s.page * perPage, (s.page + 1) * perPage);
    const entries = rows.map((p) =>
      [
        byline(p.doc),
        title(p),
        providers[p.doc.source] + ' · ' + range(p),
        p.url,
        'Philosophical Search ' + snapshot + ' · ' + p.doc.id + ' · #' + (p.row + 1),
      ].join('\n'),
    );
    downloadText('哲学语料出处.txt', entries.join('\n\n'));
  }
  main.addEventListener('submit', (event) => {
    if (event.target.id !== 'corpus-form') return;
    event.preventDefault();
    s[s.browse ? 'filter' : 'query'] = get('corpus-query').value;
    s.seed = null;
    run();
  });
  main.addEventListener('input', (event) => {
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
    if (op === 'catalog' || op === 'passages')
      switchPanel(op === 'catalog', op === 'passages' ? s.doc : -1);
    if (op === 'reset') switchPanel(false);
    if (op.startsWith('doc-')) {
      s.source = '';
      if (s.browse) s.query = '';
      switchPanel(false, id);
      get('corpus-form')?.scrollIntoView({ block: 'start' });
    }
    if (op.startsWith('eg-')) {
      s.query = examples[id];
      s.seed = null;
      updateForm();
      run();
    }
    if (op.startsWith('like-')) {
      if (s.seed === null) original = { doc: s.doc, source: s.source, page: s.page };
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
      run(true, original.page);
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
      snippets(++ticket, true);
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
    if (op.startsWith('text-')) toggleText(id);
  });
  return { page, mount, open };
}
