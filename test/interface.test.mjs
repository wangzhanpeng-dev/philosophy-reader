import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';

const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
function open(hash = '#/compare', base = 'file:///philosophy-atlas.html') {
  const errors = [],
    downloads = [];
  const logger = new VirtualConsole();
  logger.on('jsdomError', (e) => errors.push(e.message));
  const dom = new JSDOM(html, {
    url: base + hash,
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: logger,
    beforeParse(w) {
      w.scrollTo = () => {};
      w.HTMLElement.prototype.scrollIntoView = () => {};
      w.URL.createObjectURL = (blob) => {
        downloads.push(blob);
        return 'blob:local-test';
      };
      w.URL.revokeObjectURL = () => {};
    },
  });
  const w = dom.window,
    d = w.document;
  d.addEventListener('click', (e) => {
    if (e.target.closest('a[download]')) e.preventDefault();
  });
  const q = (sel) => d.querySelector(sel);
  async function navigate(hash) {
    if (w.location.hash === hash) return;
    const done = new Promise((resolve) =>
      w.addEventListener('hashchange', resolve, { once: true }),
    );
    w.location.hash = hash;
    await done;
  }
  function fill(sel, value) {
    const node = q(sel);
    node.value = value;
    node.dispatchEvent(new w.Event('input', { bubbles: true }));
  }
  async function submit(value) {
    fill('#passage', value);
    q('#read-form').requestSubmit();
    const end = Date.now() + 3000;
    while (q('#read-form')?.hasAttribute('aria-busy') && Date.now() < end)
      await new Promise((r) => setTimeout(r, 10));
    assert(!q('#read-form')?.hasAttribute('aria-busy'));
  }
  return { w, d, q, errors, downloads, navigate, fill, submit };
}
test('offline interaction connects an input to reasons, a view, a book, and a downloadable map', async () => {
  const { q, w, d, navigate, errors, downloads, submit } = open();
  try {
    assert(q('.hero img').src.startsWith('data:image/webp;base64,'));
    assert(!q('script[src],link[rel="stylesheet"]'));
    await submit('人性本善。知识都来自经验吗？');
    assert.equal(q('#piece').options.length, 2);
    assert.match(q('.lane.support').textContent, /孟子/);
    assert.match(q('.lane.oppose').textContent, /荀子/);
    assert.match(q('.role').textContent, /支持前提/);
    q('[data-act=export]').click();
    assert.equal(downloads.length, 1);
    const book = q('.edge-source a').hash;
    await navigate(book);
    assert.match(q('h1').textContent, /孟子/);
    assert.match(q('.detail-block').textContent, /公孙丑上/);
    const view = q('.view-summary a').hash;
    await navigate(view);
    assert(q('.aside-panel a.ext').href.startsWith('https://'));
    await navigate('#/compare');
    assert.equal(q('#passage').value, '人性本善。知识都来自经验吗？');
    q('#piece').value = '1';
    q('#piece').dispatchEvent(new w.Event('change', { bubbles: true }));
    assert(!q('.lanes'));
    q('[data-side="0"]').click();
    assert.match(q('.lane.support').textContent, /休谟/);
    assert.match(q('.lane.oppose').textContent, /康德/);
    await submit('只要结果好手段就正当。');
    assert(q('.lane.support .edge'));
    assert.match(q('.lane.oppose').textContent, /加缪/);
    await submit('<img src=x onerror=alert(1)> 人性本善。');
    assert(!q('#matches img'));
    assert(q('blockquote').textContent.includes('<img'));
    await submit('星期三买了几把蓝色的雨伞。');
    assert(q('.no-matches'));
    q('[data-act=clear]').click();
    assert.equal(q('#passage').value, '');
    assert(!q('.no-matches'));
    assert.equal(d.activeElement.id, 'passage');
    await submit('   ');
    assert.equal(q('#passage').getAttribute('aria-invalid'), 'true');
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});
test('people and books share canonical authors and aliases; topic and detail links work from a cold start', async () => {
  const { q, w, d, fill, navigate, errors } = open('#/thinkers');
  try {
    fill('#catalog-search', '穆勒');
    assert.equal(d.querySelectorAll('.catalog-card').length, 1);
    assert.match(q('.catalog-card h3').textContent, /密尔/);
    await navigate('#/thinker/mill');
    assert(q('.pairing a'));
    assert.match(q('.detail-layout').textContent, /论自由/);
    await navigate('#/books');
    fill('#catalog-search', '穆勒');
    assert.equal(d.querySelectorAll('.book-card').length, 4);
    q('[data-filter="进阶"]').click();
    assert.equal(d.querySelectorAll('.book-card').length, 1);
    assert.match(q('.book-card').textContent, /功利主义/);
    await navigate('#/topic/nature');
    assert(q('h1'));
    q('[data-side="1"]').click();
    assert.match(q('.lane.support').textContent, /荀子/);
    await navigate('#/view/repression');
    assert.match(q('h1').textContent, /无意识/);
    await navigate('#/book/does-not-exist');
    assert.match(q('h1').textContent, /找不到/);
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});
test('the expanded directory keeps filters and pages, and connects a view to both sides of a dispute', async () => {
  const { q, w, d, navigate, fill, errors, submit } = open('#/ideas');
  try {
    assert.equal(q('nav [aria-current=page]').dataset.tab, 'atlas');
    assert.match(q('#list-count').textContent, /1300 条观点/);
    assert.equal(d.querySelectorAll('.idea-card').length, 24);
    assert.equal(q('#catalog-group').options.length, 15);
    assert.match(q('#philosophy-web-license').textContent, /Copyright \(c\) 2026 Jakub/);
    q('.pager button:last-child').click();
    assert.match(q('#list-count').textContent, /25–48/);
    const secondPage = q('.idea-card h3 a').hash;
    await navigate(secondPage);
    assert(q('.detail-block'));
    await navigate('#/ideas');
    assert.equal(q('.idea-card h3 a').hash, secondPage);
    q('#catalog-group').value = '亚洲思想';
    q('#catalog-group').dispatchEvent(new w.Event('change', { bubbles: true }));
    fill('#catalog-search', '知行合一');
    assert.equal(q('.idea-card h3 a').hash, '#/view/wang-v1');
    q('[data-filter="有同题对读"]').click();
    assert.match(q('.idea-card').textContent, /王阳明/);
    fill('#catalog-search', '无知之幕');
    assert(q('.empty'));
    q('[data-act="reset-list"]').click();
    assert.equal(q('#catalog-group').value, '');
    fill('#catalog-search', '无知之幕');
    await navigate(q('.idea-card h3 a').hash);
    assert.match(q('h1').textContent, /无知之幕/);
    assert.equal(q('.aside-panel .person-link').hash, '#/book/rawls-b1');
    await navigate(q('.topic-list a').hash);
    assert.match(q('.lane.support').textContent, /罗尔斯/);
    assert.match(q('.lane.oppose').textContent, /诺齐克/);
    q('[data-side="1"]').click();
    assert.match(q('.lane.support').textContent, /诺齐克/);
    await navigate('#/compare');
    assert.match(q('.hero-meta').textContent, /235 位思想家.*1300 条观点.*424 条书目/);
    await submit('服从不等于忠诚。');
    assert.match(q('.lane.support').textContent, /黑格尔/);
    assert.match(q('.lane.qualify').textContent, /韩非/);
    assert.match(q('.lane.oppose').textContent, /齐泽克/);
    await submit('Existence precedes essence');
    assert.equal(q('.resource-list a').hash, '#/view/sartre-v1');
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});

test('oral traditions, works with coauthors and supplementary book readings have usable links', async () => {
  const { w, q, d, errors, navigate, fill, submit, downloads } = open('#/thinker/socrates');
  try {
    assert.equal(d.querySelectorAll('.view-summary').length, 5);
    assert.match(q('.start-reading').textContent, /柏拉图/);
    assert.equal(q('.book-card'), null);
    assert(q('.network a'));
    await navigate('#/view/socrates-v2');
    assert.match(q('.aside-panel').textContent, /普罗泰戈拉篇/);
    assert(!q('.aside-panel .person-link'));
    await navigate('#/thinker/engels');
    assert(q('a[href="#/book/marx-b3"]'));
    await navigate('#/book/marx-b3');
    assert.equal(d.querySelectorAll('.byline a').length, 2);
    assert.match(q('.byline').textContent, /恩格斯/);
    await navigate('#/books');
    fill('#catalog-search', '局外人');
    assert(q('a[href="#/book/camus-b1"]'));
    await navigate('#/book/camus-b1');
    await navigate(q('.view-summary a').hash);
    assert.match(q('.detail-title').textContent, /局外人/);
    await navigate('#/compare');
    await submit('美德就是知识。');
    assert.match(q('.lane.support').textContent, /苏格拉底/);
    assert.match(q('.lane.support .edge-source').textContent, /普罗泰戈拉篇/);
    q('[data-act=export]').click();
    assert.equal(downloads.length, 1);
    await submit('《谁之正义？何种合理性？》');
    assert.equal(q('.resource-list a').hash, '#/book/macintyre-b2');
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});

test('recent views open by hash, survive detail navigation and lead to direct sources and debates', async () => {
  const { q, d, w, fill, navigate, submit, errors } = open('#/ideas/new');
  try {
    assert.match(q('#list-count').textContent, /424 条观点/);
    assert.equal(q('[data-filter="历次新增"]').getAttribute('aria-pressed'), 'true');
    fill('#catalog-search', '弗洛伊德 移情');
    const card = q('.idea-card a[href="#/view/freud-transference"]');
    assert(card);
    await navigate(card.hash);
    assert.match(q('.detail-layout').textContent, /想一想/);
    assert(q('.aside-panel a[href$="#LECTURE_27"]'));
    assert.equal(q('.crumb a').hash, '#/ideas/new');
    await navigate(q('.crumb a').hash);
    assert.equal(q('#catalog-search').value, '弗洛伊德 移情');
    fill('#catalog-search', '');
    q('[data-filter="全部"]').click();
    assert.match(q('#list-count').textContent, /1300 条观点/);
    assert.equal(w.location.hash, '#/ideas');
    q('[data-filter="有同题对读"]').click();
    const topics = JSON.parse(readFileSync(new URL('../data/debates.json', import.meta.url)));
    const linked = new Set(
      topics.flatMap((t) =>
        t.positions.flatMap((p) => [...p.support, ...p.oppose].map((e) => e.view)),
      ),
    );
    assert(q('#list-count').textContent.includes(linked.size + ' 条观点'));
    assert.equal(w.location.hash, '#/ideas/paired');
    q('[data-filter="历次新增"]').click();
    assert.equal(w.location.hash, '#/ideas/new');
    q('[data-filter="最新一辑"]').click();
    assert.equal(w.location.hash, '#/ideas/latest');
    assert.match(q('#list-count').textContent, /39 条观点/);
    assert(q('.idea-card a[href="#/view/fromm-beginning"]'));
    await navigate('#/thinker/lacan');
    assert.equal(d.querySelectorAll('.view-summary').length, 10);
    assert.equal(d.querySelectorAll('.new-label').length, 6);
    await navigate('#/compare');
    await submit('拉康的客体小a');
    assert.equal(q('.resource-list a').hash, '#/view/lacan-object-a');
    assert.match(q('.analysis .focus').textContent, /欲望/);
    assert.equal(q('.topic-list a').hash, '#/topic/satisfaction');
    await navigate(q('.topic-list a').hash);
    assert.match(q('.lane.support').textContent, /伊壁鸠鲁/);
    assert.match(q('.lane.qualify').textContent, /拉康/);
    assert.match(q('.lane.oppose').textContent, /卢梭/);
    q('[data-side="1"]').click();
    assert.match(q('.lane.support').textContent, /拉康/);
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});

test('a multi-issue report is navigable, quotes repeated evidence safely and separates data from arguments', async () => {
  const { w, d, q, submit, errors, navigate, downloads } = open();
  try {
    const text =
      '他有了很多钱，却还想拥有更多。她把恋人当成自己的财产。<img src=x onerror=alert(1)>恋爱是荷尔蒙在起作用。心动只不过是脑内的化学反应。调查显示，这种感觉平均持续1.75年。爱可以压过求生本能。';
    await submit(text);
    assert.equal(d.querySelectorAll('[data-reading]').length, 4);
    assert.equal(q('#piece').options.length, 4);
    assert.match(q('.fact-note').textContent, /1\.75年/);
    q('.fact-note').open = true;
    assert(!q('#matches img'));
    assert.match(q('.lane.support').textContent, /亚里士多德/);
    q('[data-reading="2"]').click();
    assert(!q('#matches img'));
    assert.equal(q('#piece').value, '2');
    assert(q('.fact-note').open);
    assert.equal(q('[aria-pressed=true][data-reading]').dataset.reading, '2');
    assert.equal(d.querySelectorAll('.excerpt blockquote').length, 2);
    assert(q('.excerpt mark'));
    for (const e of d.querySelectorAll('.excerpt blockquote')) assert(text.includes(e.textContent));
    assert.match(q('.lane.support').textContent, /塞尔/);
    assert.match(q('.lane.qualify').textContent, /雅斯贝尔斯/);
    q('[data-side="1"]').click();
    q('[data-reading="3"]').click();
    assert.match(q('.lane.support').textContent, /孟子/);
    assert.match(q('.lane.qualify').textContent, /弗洛伊德/);
    q('[data-act=export]').click();
    assert.equal(downloads.length, 1);
    await navigate(q('.lane.support .cover-link').hash);
    await navigate('#/compare');
    assert.equal(q('#passage').value, text);
    assert.equal(q('#piece').value, '3');
    q('[data-reading="2"]').click();
    assert.equal(q('[data-side="1"]').getAttribute('aria-pressed'), 'true');
    await submit('一个作家把自己私人的幻想改写成了一部小说。');
    assert(q('.related-readings'));
    assert(!q('.lanes'));
    assert(q('a[href="#/view/freud-study-1"]'));
    q('[data-example=passage]').click();
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(d.querySelectorAll('[data-reading]').length, 4);
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});
test('citations, reading checks, adjacent navigation and evidence warnings work offline', async () => {
  const { q, d, w, submit, navigate, errors } = open();
  try {
    await submit(
      '弗罗姆在《爱的艺术》中提到，先了解自己，才能去爱人。了解自己就一定能找到幸福。老年人选择商品时更容易受到情绪影响。有调查说新鲜感平均持续8个月，因此多数感情都在第二年结束。',
    );
    assert.equal(q('#piece').options.length, 4);
    assert.match(q('.reasoning-note').textContent, /必要条件/);
    assert.match(q('.mentioned-books').textContent, /核实/);
    assert(q('[data-step="-1"]').disabled);
    await navigate(q('.mentioned-books a[href^="#/book/"]').hash);
    assert.equal(q('h1').textContent, '《爱的艺术》');
    await navigate('#/thinker/fromm');
    assert.equal(d.querySelectorAll('.view-summary').length, 10);
    assert(q('a[href="#/book/art-of-loving"]'));
    assert(!q('.network'));
    await navigate('#/compare');
    q('[data-step="1"]').click();
    assert.match(q('.reasoning-note').textContent, /充分条件/);
    q('[data-step="1"]').click();
    assert.match(q('.caution').textContent, /群体差异/);
    q('[data-step="1"]').click();
    assert.match(q('.caution').textContent, /平均值不能/);
    assert(q('[data-step="1"]').disabled);
    assert.equal(d.querySelectorAll('.fact-note blockquote').length, 2);
    q('[data-step="-1"]').click();
    assert.equal(q('#piece').value, '2');
    await submit('只要增设自行车道，通勤就会更快。');
    assert(q('.method-limit'));
    assert(!q('.lanes'));
    assert(!q('[data-act=export]'));
    assert(q('.analysis article a[href^="#/view/"]'));
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});

test('a standalone file can browse original material, run a new query and follow an argument back to the result', async () => {
  const { w, d, q, navigate, submit, errors, downloads, fill } = open('#/logic');
  try {
    await submit('只要多读两遍，就一定能理解。人性本善。');
    assert(q('.connection'));
    assert.match(q('.logic-check').textContent, /充分条件/);
    q('[data-logic-export]').click();
    assert.equal(downloads.length, 1);
    q('.logic-outline [data-node="2"]').click();
    assert.match(q('#logic-detail h2').textContent, /人性本善/);
    const done = new Promise((resolve) =>
      w.addEventListener('hashchange', resolve, { once: true }),
    );
    q('[data-return-reading]').click();
    await done;
    assert.match(q('.lane.support').textContent, /孟子/);
    assert.match(q('.lane.support .source-quotation').textContent, /孺子/);
    await navigate('#/passages');
    assert.equal(d.querySelectorAll('.source-paper').length, 41);
    fill('#meaning-query', '生命的终点令人畏惧');
    q('#meaning-search').requestSubmit();
    assert(q('#meaning-results a[href="#/topic/death"]'));
    await navigate('#/topics');
    fill('#meaning-query', '涨薪之后很快又觉得空虚，盼着下一次升职。');
    q('#meaning-search').requestSubmit();
    assert(q('#meaning-results a[href="#/view/schopenhauer-v2"]'));
    await navigate('#/topic/satisfaction');
    assert(q('.lane.qualify .source-clip'));
    assert(q('.journal-form'));
    assert.match(q('.journal-form').textContent, /只在本页/);
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});

test('local journal is opt-in, retains revisions, escapes text, exports and deletes individually', async () => {
  const { w, d, q, navigate, submit, errors, downloads } = open(
    '#/compare',
    'https://atlas.example/',
  );
  try {
    await submit('人性本善。这一小段私人的文字不应该被记录。');
    assert.equal(w.localStorage.length, 0);
    function note(position, message) {
      const f = q('.journal-form');
      f.querySelector('[value="' + position + '"]').checked = true;
      f.querySelector('textarea').value = message;
      f.requestSubmit();
    }
    note('赞同', '第一稿 <img src="bad" onerror="alert()">');
    assert.equal(w.localStorage.length, 1);
    const key = w.localStorage.key(0);
    assert(!w.localStorage.getItem(key).includes('一小段私人'));
    q('[data-side="1"]').click();
    note('保留意见', '仍不确定');
    await navigate('#/journal');
    assert.equal(d.querySelectorAll('.revision').length, 2);
    assert.match(q('.comparison').textContent, /不同回答/);
    assert.match(q('.thought').textContent, /<img/);
    assert(!q('.thought img'));
    assert(q('.thought-head a').hash.endsWith('/1'));
    q('[data-notes="export"]').click();
    assert.equal(downloads.length, 1);
    q('[data-remove]').click();
    q('[data-keep-note]').click();
    assert.equal(d.querySelectorAll('.revision').length, 2);
    q('[data-remove]').click();
    q('[data-confirm]').click();
    assert.equal(d.querySelectorAll('.revision').length, 1);
    assert.equal(JSON.parse(w.localStorage.getItem(key)).entries.length, 1);
    await navigate('#/topic/embodiment');
    note('赞同', '见生理层面');
    await navigate('#/topic/sacrifice');
    note('保留意见', '这里还要讨论动机');
    await navigate('#/journal');
    assert.match(q('.together').textContent, /冒险救人/);
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});

test('journal restores only valid records, imports once, and never runs note markup', async () => {
  const { w, d, q, errors } = open('#/journal', 'https://atlas.example/');
  try {
    const input = {
      version: 1,
      entries: [
        {
          id: 'memo-1',
          at: Date.now(),
          topic: 'honesty',
          side: 1,
          position: '反对',
          note: '<script>broken=true</script>',
        },
      ],
    };
    async function restore(data) {
      const field = q('#notes-file');
      Object.defineProperty(field, 'files', {
        configurable: true,
        value: [{ size: data.length, text: async () => data }],
      });
      field.dispatchEvent(new w.Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 5));
    }
    await restore(JSON.stringify(input));
    assert.equal(d.querySelectorAll('.revision').length, 1);
    assert(q('.review-note .text-link'));
    assert(!q('.revision script'));
    assert(!w.broken);
    await restore(JSON.stringify(input));
    assert.equal(d.querySelectorAll('.revision').length, 1);
    input.entries[0].topic = 'missing';
    await restore(JSON.stringify(input));
    assert.match(q('#notes-message').textContent, /无法导入/);
    assert.equal(d.querySelectorAll('.revision').length, 1);
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});

async function waitForPage(ready) {
  const end = Date.now() + 4000;
  while (!ready() && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
  assert(ready(), 'expected the requested page or result to render');
}

test('one entry opens people, books or a question and points at the selected reason', async () => {
  const { w, d, q, fill, navigate, errors } = open('', 'https://atlas.example/');
  try {
    assert.equal(d.querySelectorAll('nav [data-tab]').length, 5);
    assert.equal(q('[data-tab][aria-current=page]').dataset.tab, 'explore');
    q('#read-form').requestSubmit();
    assert.equal(q('#passage').getAttribute('aria-invalid'), 'true');
    for (const [term, target] of [
      ['弗洛伊德', '#/thinker/freud'],
      ['爱的艺术', '#/book/art-of-loving'],
      ['《爱的艺术》', '#/book/art-of-loving'],
    ]) {
      fill('#passage', term);
      q('#read-form').requestSubmit();
      await waitForPage(() => q('.detail-title'));
      assert.equal(w.location.hash, target);
      await navigate('#/explore');
    }
    q('[data-try="爱是占有吗？"]').click();
    await waitForPage(() => q('.cn-views'));
    assert.equal(w.location.hash, '#/corpus');
    const reason = q('[data-cn="kant-study-1"] .source-row a[href^="#/topic/"]');
    assert.equal(reason.hash, '#/topic/possession/1/kant-study-1');
    const originalY = 438;
    let restored;
    w.scrollY = originalY;
    w.scrollTo = (_, y) => {
      restored = y;
    };
    reason.click();
    await waitForPage(() => q('.edge-selected'));
    assert.equal(q('.edge-selected').dataset.edgeView, 'kant-study-1');
    assert.equal(q('[data-side="1"]').getAttribute('aria-pressed'), 'true');
    assert.equal(d.activeElement, q('.edge-selected'));
    q('.chosen-nav a[href="#/corpus"]').click();
    await waitForPage(() => q('.cn-views'));
    assert.equal(restored, originalY);
    assert.equal(q('#corpus-query').value, '爱是占有吗？');
    q('[data-cn="kant-study-1"] .cn-title').click();
    await waitForPage(() => q('.reading-example'));
    assert(q('.reading-example a[href^="#/topic/"][href$="/kant-study-1"]'));
    await navigate('#/explore');
    fill('#passage', '《忏悔录》');
    q('#read-form').requestSubmit();
    await waitForPage(() => q('.cn-also'));
    assert(q('a[href="#/book/augustine-b1"]'));
    assert(q('a[href="#/book/tolstoy-b1"]'));
    assert.equal(w.localStorage.length, 0);
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});

test('long paragraphs keep exact evidence and the selected reading while browsing other subjects', async () => {
  const { w, q, d, navigate, fill, errors } = open('#/explore', 'https://atlas.example/');
  try {
    const input =
      '他有了很多钱，却还想拥有更多。她把恋人当成自己的财产。\n\n<img src=x onerror=alert(1)>恋爱是荷尔蒙在起作用。心动只不过是脑内的化学反应。调查显示，这种感觉平均持续1.75年。爱可以压过求生本能。';
    fill('#passage', input);
    q('#read-form').requestSubmit();
    await waitForPage(() => q('.source-text'));
    assert.equal(w.location.hash, '#/compare');
    assert.equal(q('.source-text').textContent, input);
    assert(!q('.source-text img'));
    assert.equal(q('#piece').options.length, 4);
    assert.equal(q('[data-span][aria-pressed=true]').dataset.span, '0');
    q('[data-span="2"]').dispatchEvent(
      new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
    assert.equal(q('#piece').value, '2');
    assert.equal(d.querySelectorAll('[data-span="2"][aria-pressed=true]').length, 2);
    assert.match(q('.lane.support').textContent, /塞尔/);
    q('[data-pane=list]').click();
    assert(q('#source-panel-text').hidden);
    assert(!q('#source-panel-list').hidden);
    q('[data-reading="3"]').click();
    q('[data-pane=source]').click();
    assert.equal(q('[data-span][aria-pressed=true]').dataset.span, '3');
    assert.match(q('.lane.support').textContent, /孟子/);
    q('.source-fact').click();
    assert(q('.fact-note').open);
    assert.match(q('.fact-note').textContent, /1\.75年/);
    await navigate('#/explore');
    fill('#passage', '萨特');
    q('#read-form').requestSubmit();
    await waitForPage(() => q('.detail-title'));
    await navigate('#/compare');
    assert.equal(q('#piece').value, '3');
    assert.equal(q('.source-text').textContent, input);
    await navigate('#/corpus');
    const another = '人性本善。知识都来自经验吗？';
    fill('#corpus-query', another);
    q('#corpus-form').requestSubmit();
    await waitForPage(() => q('.source-text'));
    assert.equal(q('.source-text').textContent, another);
    assert.equal(q('#piece').options.length, 2);
    assert.equal(w.localStorage.length, 0);
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});

test('every debate link names a position containing the selected view and keeps the current question when applicable', () => {
  const { w, d, q, fill, errors } = open('#/corpus');
  const topics = JSON.parse(readFileSync(new URL('../data/debates.json', import.meta.url), 'utf8'));
  let count = 0,
    cards = 0;
  try {
    for (const t of topics) {
      const own = new Set(
        t.positions.flatMap((p) => [...p.support, ...p.oppose].map((e) => e.view)),
      );
      fill('#corpus-query', t.question);
      q('#corpus-form').requestSubmit();
      assert.equal(q('.cn-debate h3').textContent, t.question);
      for (const el of d.querySelectorAll('.cn-view')) {
        cards++;
        const id = el.dataset.cn;
        assert.equal(el.querySelector('.cn-title').hash, '#/view/' + id);
        const links = el.querySelectorAll('.source-row a[href^="#/topic/"]');
        if (own.has(id)) {
          count++;
          assert.equal(links[0].hash.split('/')[2], t.id, t.question + ' · ' + id);
        }
        for (const a of links) {
          const [, , topic, side, view] = a.hash.split('/');
          assert.equal(view, id);
          const position = topics.find((x) => x.id === topic)?.positions[side];
          assert(
            position && [...position.support, ...position.oppose].some((e) => e.view === id),
            a.hash,
          );
        }
      }
    }
    assert.equal(topics.length, 84);
    assert(cards >= 440 && count >= 344);
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});

test('22 guided readings connect books, questions and notes, storing only explicitly completed view ids', async () => {
  const { w, d, q, navigate, errors } = open('#/paths', 'https://atlas.example/');
  try {
    assert.equal(d.querySelectorAll('.path-card').length, 5);
    const addresses = Array.from(d.querySelectorAll('.path-outline a'), (a) => a.hash);
    assert.equal(new Set(addresses).size, 22);
    const views = new Set();
    for (const hash of addresses) {
      await navigate(hash);
      assert.equal(q('.lesson-map [aria-current=step]').hash, hash);
      assert(q('.lesson-source a[href^="#/book/"]'));
      assert(q('.lesson-ask a[href^="#/topic/"]'));
      assert(q('.journal-form'));
      assert(!q('.lesson').textContent.includes('undefined'));
      const id = q('[data-complete]').dataset.complete;
      assert.equal(q('.lesson-source a[href^="#/view/"]').hash, '#/view/' + id);
      views.add(id);
    }
    assert.equal(views.size, 22);
    assert.equal(w.localStorage.length, 0);
    await navigate('#/path/love/1');
    q('[data-complete]').click();
    assert.equal(q('[data-progress]').textContent, '1');
    assert.deepEqual(JSON.parse(w.localStorage.getItem('philosophy-atlas.reading.v1')), [
      'plato-ladder',
    ]);
    await navigate(q('.lesson-source a[href^="#/book/"]').hash);
    assert.equal(q('.return-links a[href^="#/path/"]').hash, '#/path/love/1');
    await navigate('#/explore');
    assert.equal(q('.resume-path').hash, '#/path/love/2');
    await navigate('#/journal');
    assert.equal(q('.resume-path').hash, '#/path/love/2');
    assert.equal(d.querySelectorAll('h1').length, 1);
    await navigate('#/path/love/1');
    q('[data-complete]').click();
    assert.equal(q('[data-progress]').textContent, '0');
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});

async function readDownload(w, blob) {
  return new Promise((resolve, reject) => {
    const reader = new w.FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsText(blob);
  });
}

test('the full report matches chosen positions, filters by name, and exports even the hidden lines', async () => {
  const { q, d, w, submit, fill, downloads, errors } = open('#/compare', 'https://atlas.example/');
  try {
    await submit('人性本善。知识都来自经验吗？调查显示，这种感觉平均持续1.75年。');
    q('[data-mode=overview]').click();
    assert.equal(d.querySelectorAll('[data-line]').length, 2);
    assert.match(q('[data-line="0"] .names-support').textContent, /孟子/);
    assert.match(q('[data-line="0"] .names-oppose').textContent, /荀子/);
    assert(!q('[data-line="1"] dl'));
    q('[data-overview-filter="open"]').click();
    assert.equal(d.querySelectorAll('[data-line]').length, 1);
    assert(q('[data-line="1"]'));
    assert.match(q('[data-open-reading="1"]').textContent, /选择主张/);
    q('[data-open-reading="1"]').click();
    q('[data-side="0"]').click();
    const first = q('[data-side="0"]').textContent;
    const second = q('[data-side="1"]').textContent;
    q('[data-side="1"]').click();
    const philosopher = q('.lane.support .author-name').textContent;
    const unfinished = '没保存的看法 <img src=x>';
    q('.write-note').open = true;
    fill('.journal-form textarea', unfinished);
    q('.journal-form [value=赞同]').click();
    q('[data-resume-overview]').click();
    assert.equal(d.activeElement.dataset.openReading, '1');
    assert.equal(q('[data-overview-filter=all]').getAttribute('aria-pressed'), 'true');
    assert.equal(q('[data-line="1"] .overview-thesis p').textContent, second);
    assert(q('[data-line="1"] .names-support').textContent.includes(philosopher));
    fill('#overview-search', '孟子');
    assert.equal(d.querySelectorAll('[data-line]').length, 1);
    q('[data-download-report]').click();
    const report = await readDownload(w, downloads[0]);
    assert(!report.includes(unfinished));
    assert(report.includes('检验主张　' + second));
    assert(!report.includes('检验主张　' + first));
    for (const word of [
      '孟子',
      '荀子',
      philosopher,
      '1.75年',
      '阅读线索',
      '【质疑】',
      '【补充与限定】',
    ])
      assert(report.includes(word), word);
    fill('#overview-search', '不存在的读者 <img src=x>');
    assert(!q('.overview img'));
    assert(!q('[data-line]'));
    q('[data-reset-overview]').click();
    assert.equal(d.querySelectorAll('[data-line]').length, 2);
    q('[data-open-reading="1"]').click();
    assert(q('.write-note').open);
    assert.equal(q('.journal-form textarea').value, unfinished);
    assert(q('.journal-form [value=赞同]').checked);
    assert(!q('.journal-form img'));
    assert.equal(q('[data-side="1"]').getAttribute('aria-pressed'), 'true');
    assert.equal(w.localStorage.length, 0);
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});

test('identical passages and checked assertions retain every location and same-sentence links', async () => {
  const { q, d, w, submit, errors } = open();
  try {
    const fact = '调查显示，这种感觉平均持续1.75年。';
    const input = '人性本善。人性本善。' + fact + fact + '人性本善，但贫富差距应该有利于最穷的人。';
    await submit(input);
    assert.equal(q('.source-text').textContent, input);
    const repeats = [...d.querySelectorAll('[data-span]')].filter(
      (el) => el.textContent === '人性本善。',
    );
    assert.equal(repeats.length, 2);
    repeats[1].click();
    q('[data-locate]').click();
    assert.equal(d.activeElement.dataset.offset, String('人性本善。'.length));
    const facts = d.querySelectorAll('.source-fact');
    assert.equal(facts.length, 2);
    const last = facts[1].dataset.offset;
    facts[1].click();
    assert.equal(d.activeElement.dataset.factRow, '0');
    q('[data-locate-fact="0"]').click();
    assert.equal(d.activeElement.dataset.offset, last);
    const fairness = [...d.querySelectorAll('[data-span]')].find((el) =>
      el.textContent.includes('贫富差距'),
    );
    fairness.click();
    assert.match(q('[data-peer]').textContent, /善/);
    q('[data-peer]').click();
    assert.match(q('.lane.support').textContent, /孟子/);
    q('[data-locate]').click();
    assert.equal(d.activeElement.dataset.offset, String(input.lastIndexOf('人性本善')));
    await submit(
      '人性本善。调查显示，这种感觉平均持续1.75年。爱情的多巴胺浓度平均只能维持2.5年，所以大多数爱情止步于第三年。',
    );
    assert(q('.source-check'));
    q('.source-check').click();
    q('.check-inline').click();
    assert.match(d.activeElement.textContent, /2\.5年/);
    assert.equal(d.activeElement.dataset.factRow, '1');
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});

test('bookmarks follow their exact reference, support undo, and travel with progress and legacy notes', async () => {
  const { q, d, w, submit, navigate, fill, errors, downloads } = open(
    '#/compare',
    'https://atlas.example/',
  );
  try {
    await submit('人性本善。花园里的私人留言只在这里看。');
    q('[data-side="1"]').click();
    q('.analysis>[data-save]').click();
    const view = q('.lane.support .bookmark').dataset.save;
    q('.lane.support .bookmark').click();
    await navigate('#/book/art-of-loving');
    q('.detail-actions .bookmark').click();
    await navigate('#/thinker/fromm');
    q('.detail-actions .bookmark').click();
    await navigate('#/path/love/1');
    q('[data-complete]').click();
    await navigate('#/journal/saved');
    assert.equal(d.querySelectorAll('.saved-item').length, 4);
    assert(q('.saved-item a[href="#/topic/nature/1"]'));
    assert(q('.saved-item a[href="#/' + view + '"]'));
    fill('#saved-search', '弗洛姆');
    assert.equal(d.querySelectorAll('.saved-item').length, 2);
    q('[data-saved-kind=book]').click();
    assert.equal(d.querySelectorAll('.saved-item').length, 1);
    q('.saved-item .bookmark').click();
    assert(!q('.saved-item'));
    q('[data-undo-save]').click();
    assert(q('.saved-item a[href="#/book/art-of-loving"]'));
    q('[data-notes=export]').click();
    const contents = await readDownload(w, downloads[0]);
    assert(!contents.includes('私人留言'));
    const backup = JSON.parse(contents);
    assert.equal(backup.saved.length, 4);
    assert.deepEqual(backup.completed, ['plato-ladder']);
    assert.deepEqual(backup.entries, []);
    q('.saved-item .bookmark').click();
    await navigate('#/path/love/1');
    q('[data-complete]').click();
    await navigate('#/journal');
    async function restore(data) {
      const field = q('#notes-file');
      Object.defineProperty(field, 'files', {
        configurable: true,
        value: [{ size: 100, text: async () => JSON.stringify(data) }],
      });
      field.dispatchEvent(new w.Event('change', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 15));
    }
    await restore({ ...backup, saved: ['view/unknown', '<bad>'] });
    assert.match(q('#notes-message').textContent, /无法导入/);
    assert(!q('.resume-path'));
    await restore(backup);
    assert.equal(q('.resume-path').hash, '#/path/love/2');
    assert.equal(d.querySelectorAll('.saved-item').length, 4);
    await restore(backup);
    assert.match(q('#notes-message').textContent, /0 项收藏、0 讲进度/);
    await restore({
      version: 1,
      entries: [
        { id: 'n1', at: Date.now(), position: '保留意见', claim: '旧版笔记', note: '过几天想想' },
      ],
    });
    assert.equal(d.querySelectorAll('.saved-item').length, 4);
    assert.equal(d.querySelectorAll('.revision').length, 1);
    await navigate(q('.saved-item a[href="#/topic/nature/1"]').hash);
    assert.equal(q('.analysis>[data-save]').getAttribute('aria-pressed'), 'true');
    assert.equal(q('[data-side="1"]').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});
