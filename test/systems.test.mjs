import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createSystems } from '../src/systems.js';
import { guideBookIds } from '../src/guides.js';
import catalog from '../data/catalog.json' with { type: 'json' };
import studies from '../data/systems.json' with { type: 'json' };
import topics from '../data/debates.json' with { type: 'json' };

const lookup = Object.fromEntries(
  Object.entries({ ...catalog, topics }).map(([k, v]) => [k, new Map(v.map((x) => [x.id, x]))]),
);
const h = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const system = createSystems({ main: { addEventListener() {} }, h, lookup });
function validateLinks(html) {
  const maps = {
    book: 'books',
    view: 'views',
    thinker: 'people',
    systems: 'people',
    topic: 'topics',
    atlas: 'people',
  };
  for (const [, path] of html.matchAll(/href="#\/([^"]*)"/g)) {
    const [kind, id, flag, extra] = path.split('/');
    if (!id) {
      assert.equal(kind, 'systems');
      continue;
    }
    if (kind === 'guides') {
      assert(guideBookIds.includes(id));
      continue;
    }
    assert(lookup[maps[kind]]?.has(id), path);
    if (flag === 'pair') assert(lookup.people.has(extra) && extra !== id, path);
    if (kind === 'topic') {
      const pos = lookup.topics.get(id).positions[flag];
      assert(
        [...pos.support, ...pos.oppose].some((e) => e.view === extra),
        path,
      );
    }
  }
  assert.doesNotMatch(html, /\bundefined\b|href="javascript:|src="http/i);
}

test('editorial seminars follow three distinct documented steps and present a different writer and test case', () => {
  const ids = new Set(),
    cases = new Set();
  for (const study of studies.profiles) {
    const { id, scene, steps, contrast, variation } = study;
    assert(lookup.people.has(id) && !ids.has(id) && !cases.has(scene));
    ids.add(id);
    cases.add(scene);
    assert.equal(steps.length, 3);
    assert.equal(new Set(steps.map(([key]) => key)).size, 3);
    for (const [k, lesson] of steps) {
      const view = lookup.views.get(k);
      assert(view.passage && view.author === id && lesson.length >= 30, k);
    }
    assert(lookup.views.get(contrast[0]).author !== id);
    assert(
      contrast[1].includes('？') && variation[0].includes('？') && variation[1].length >= 25,
      id,
    );
    const html = system.page(id);
    for (const s of [scene, variation[0], variation[1], contrast[1]]) assert(html.includes(h(s)));
    assert(html.includes('#/view/' + contrast[0]));
  }
  assert(ids.size >= 30);
  for (const id of ['lacan', 'freud', 'sartre', 'confucius', 'nagarjuna']) assert(ids.has(id));
});

test('all 235 paths expose the right speaker, a reading order or witness, working links and a way to compare without assuming opposition', () => {
  let paired = 0,
    unassigned = 0;
  for (const p of catalog.people) {
    const html = system.page(p.id);
    const own = catalog.books.filter((b) => b.author === p.id || b.coauthor === p.id);
    for (const b of own) assert(html.includes('#/book/' + b.id + '"'), b.id);
    for (const v of catalog.views.filter((v) => v.author === p.id))
      assert(html.includes('#/view/' + v.id + '"'), v.id);
    for (const s of [p.name, p.question, p.start]) assert(html.includes(h(s)), p.id);
    if (!own.length) {
      ++unassigned;
      assert(html.includes('见证与研究') && html.includes('材料位置'), p.id);
    }
    if (html.includes('同题对读')) {
      paired++;
      assert(html.includes('#/topic/'));
    } else assert(html.includes('/pair/') && html.includes('并读其他人物'), p.id);
    validateLinks(html);
  }
  assert.equal(catalog.people.length, 235);
  assert.equal(unassigned, 12);
  assert.equal(paired, 138);
  assert.match(system.page('bad-id'), /未找到/);
});

test('all 374 books outside the original guided course have a traceable question and reading cue', () => {
  const extra = new Set();
  for (const b of catalog.books) {
    const html = system.book(b.id);
    if (guideBookIds.includes(b.id)) {
      assert.equal(html, '');
      continue;
    }
    assert(html.includes('<h2>') && html.includes('<details>'), b.id);
    const key = html.match(/href="#\/view\/([^"]+)/)[1];
    const v = lookup.views.get(key);
    assert.equal(v.book, b.id);
    if (v.passage) assert(html.includes(h(v.passage)), b.id);
    if (studies.books[b.id]) {
      extra.add(b.id);
      const [cue, prompt, check] = studies.books[b.id];
      assert(cue.length > 3 && prompt.includes('？') && check.length > 12);
      for (const s of [cue, prompt, check]) assert(html.includes(h(s)));
    } else assert(v.passage && html.includes(h(v.passage)), b.id);
    validateLinks(html);
  }
  assert.equal(catalog.books.length - guideBookIds.length, 374);
  assert.deepEqual(extra, new Set(Object.keys(studies.books)));
  assert.equal(extra.size, 150);
  assert.equal(new Set(Object.values(studies.books).map((row) => row[1])).size, 150);
  assert.equal(system.book('bad-id'), '');
});

test('the study index supports expandable results, names, works and editorial filters without persisting queries', () => {
  const dom = new JSDOM('<main></main>', { url: 'https://reader.example/' });
  const w = dom.window;
  const main = w.document.querySelector('main');
  try {
    const reading = createSystems({ main, h, lookup });
    main.innerHTML = reading.page();
    const q = (s) => main.querySelector(s);
    const count = () => main.querySelectorAll('.sy-index a').length;
    function enter(text) {
      q('#sy-query').value = text;
      q('#sy-query').dispatchEvent(new w.Event('input', { bubbles: true }));
    }
    assert.equal(count(), 24);
    q('[data-system-more]').click();
    assert.equal(count(), 48);
    enter('LACAN');
    assert.equal(q('.sy-index a').hash, '#/systems/lacan');
    enter('孟子');
    assert.equal(q('.sy-index a').hash, '#/systems/mencius');
    enter('幻与误认');
    assert.equal(q('.sy-index a').hash, '#/systems/shankara');
    q('[data-system-mode=cases]').click();
    assert.equal(count(), 0);
    enter('');
    assert(q('.sy-total').textContent.includes(String(studies.profiles.length)));
    enter('爱的艺术');
    assert.equal(q('.sy-index a').hash, '#/systems/fromm');
    enter('');
    q('[data-system-mode=books]').click();
    assert(q('.sy-total').textContent.includes('150 本'));
    assert.equal(count(), 24);
    for (let i = 0; i < 6; i++) q('[data-system-more]').click();
    assert.deepEqual(
      new Set([...main.querySelectorAll('.sy-index a')].map((a) => a.hash)),
      new Set(Object.keys(studies.books).map((k) => '#/book/' + k)),
    );
    enter('长期相伴');
    assert.equal(q('.sy-index a').hash, '#/book/wollstonecraft-b2');
    enter('婚姻');
    assert([...main.querySelectorAll('.sy-index a')].some((a) => a.hash === '#/book/hegel-b3'));
    enter('"><img src=x>');
    main.innerHTML = reading.page();
    assert(!q('img'));
    assert.equal(w.localStorage.length, 0);
  } finally {
    w.close();
  }
});
