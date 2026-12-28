import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { atlasIndex, createAtlas } from '../src/atlas.js';
import catalog from '../data/catalog.json' with { type: 'json' };
import topics from '../data/debates.json' with { type: 'json' };
import connections from '../data/connections.json' with { type: 'json' };
import readings from '../data/atlas.json' with { type: 'json' };

const db = atlasIndex(catalog, topics);
test('all thinkers are reachable and the timeline retains uncertain dates', () => {
  const ids = db.time.map((p) => p.id);
  assert.equal(ids.length, 235);
  assert.deepEqual(
    db.eras.flatMap((e) => e.items),
    db.time,
  );
  assert(ids.indexOf('thales') < ids.indexOf('plato'));
  assert(ids.indexOf('socrates') < ids.indexOf('aristotle'));
  assert(ids.indexOf('laozi') < ids.indexOf('xunzi'));
  assert(ids.indexOf('buddha') < ids.indexOf('nagarjuna'));
  assert(ids.indexOf('marx') < ids.indexOf('freud'));
  for (const p of catalog.people) {
    const neighbors = db.neighbors(p.id);
    assert(neighbors.length > 0, p.name);
    assert.equal(new Set(neighbors.map((n) => n.other.id)).size, neighbors.length);
    assert(!neighbors.some((n) => n.other === p));
    assert(db.search(p.name).includes(p));
  }
  assert.equal(db.search('Zizek')[0].id, 'zizek');
  assert.equal(db.search('雅克·拉康')[0].id, 'lacan');
  assert.equal(db.search('黑格尔')[0].id, 'hegel');
});
test('scholarly readings, original network leads and editorial comparisons remain distinct', () => {
  const pairs = new Set();
  for (const [v1, v2, label, question, note, source] of readings) {
    const a = db.view.get(v1).author,
      b = db.view.get(v2).author;
    const group = db.between(a, b);
    assert.notEqual(a, b);
    assert(!pairs.has(group));
    pairs.add(group);
    assert.equal(group.reading.question, question);
    assert(label && source && note);
    assert.equal(db.between(b, a), group);
  }
  for (const [a, b, type] of connections) assert(db.between(a, b).types.includes(type));
  assert.equal(db.between('fromm', 'freud').reading.label, '修正');
  const x = db.between('lacan', 'freud');
  assert.equal(x.reading.label, '重读');
  assert(x.types.includes('i'));
  for (const p of catalog.people)
    for (const n of db.neighbors(p.id, 'questions')) {
      for (const { topic, authors } of n.topics) {
        for (const id of [p.id, n.other.id]) {
          assert.equal(authors.get(id).author, id);
          assert(
            topic.positions.some((pos) =>
              [...pos.support, ...pos.oppose].some((e) => e.view === authors.get(id).id),
            ),
          );
        }
      }
    }
});

function open() {
  const { window } = new JSDOM('<main></main>', { url: 'https://example.test/#/atlas' });
  const main = window.document.querySelector('main');
  const h = (s) =>
    String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
  const atlas = createAtlas({ h, catalog, topics, main });
  const q = (s) => main.querySelector(s),
    all = (s) => Array.from(main.querySelectorAll(s));
  const move = (path) => {
    window.history.replaceState(null, '', '#/atlas' + path);
    main.innerHTML = atlas.page(path.split('/')[1]);
  };
  const update = (selector, value, event = 'change') => {
    const node = q(selector);
    node.value = value;
    node.dispatchEvent(new window.Event(event, { bubbles: true }));
  };
  move('');
  return { window, main, q, all, move, update };
}
test('chart nodes, pagination, search and same-question lens work without a network', () => {
  const { window, main, q, all, move, update } = open();
  try {
    assert(q('a[href="#/ideas"]') && q('a[href="#/thinkers"]'));
    assert.equal(all('[data-at-node]').length, 6);
    assert.match(q('#at-detail').textContent, /梦如何说话/);
    q('[data-at-node=hegel]').click();
    assert.match(q('#at-detail').textContent, /承认/);
    assert.equal(q('.at-tabs a:nth-child(2)').hash, '#/atlas/lacan/pair/hegel');
    assert.equal(window.document.activeElement, q('[data-at-node=hegel]'));
    q('[data-at-move="1"]').click();
    assert.equal(all('[data-at-node]').length, db.neighbors('lacan').length - 6);
    assert.match(q('#at-detail').textContent, /The Philosophy Web/);
    q('[data-at-move="-1"]').click();
    q('[data-at-lens=questions]').click();
    assert(q('#at-detail a[href^="#/topic/"]'));
    assert.match(q('#at-detail').textContent, /本书编排/);
    move('/fromm');
    assert.match(q('#at-detail').textContent, /逃避自由/);
    update('#at-term', '<img onerror=alert()>', 'input');
    assert(!q('#at-results img'));
    update('#at-term', 'Jacques Lacan', 'input');
    assert.equal(q('.at-found a').hash, '#/atlas/lacan');
    q('[data-at-clear]').click();
    assert(q('#at-results').hidden);
    move('/unknown');
    assert.match(main.textContent, /未找到/);
  } finally {
    window.close();
  }
});
test('two-person comparison can select a common issue, or any two independent views', () => {
  const { window, q, all, move, update } = open();
  try {
    move('/lacan/pair/freud');
    assert.equal(all('.at-col').length, 2);
    assert.equal(q('[data-at-view=lacan]').value, 'lacan-v2');
    assert.equal(q('[data-at-view=freud]').value, 'dreamwork');
    assert.equal(all('[data-at-picker=left] option').length, catalog.people.length - 1);
    update('[data-at-context]', 'mind');
    assert(q('.at-brief a[href="#/topic/mind"]'));
    update('[data-at-view=lacan]', 'mirror');
    assert.equal(q('[data-at-context]').value, 'free');
    assert(q('a[href="#/view/mirror"]'));
    move('/freud/pair/lacan');
    assert.equal(q('[data-at-view=freud]').value, 'dreamwork');
    move('/freud/pair/freud');
    assert.notEqual(q('[data-at-picker=left]').value, q('[data-at-picker=right]').value);
    move('/thales/pair/fromm');
    assert.equal(all('h1').length, 1);
    assert.match(q('.at-brief').textContent, /自由选读/);
    update('[data-at-picker=right]', 'confucius');
    assert.equal(window.location.hash, '#/atlas/thales/pair/confucius');
  } finally {
    window.close();
  }
});
test('timeline filters by date and keeps the originally selected thinker for comparisons', () => {
  const { window, q, all, move } = open();
  try {
    move('/lacan/timeline');
    assert.equal(all('.at-line li').length, db.eras.at(-1).items.length);
    assert.equal(q('.at-line .is-center a').hash, '#/atlas/lacan');
    q('[data-at-era="0"]').click();
    assert.match(q('.at-line').textContent, /传统说法为公元前6世纪/);
    assert(q('a[href="#/atlas/lacan/pair/confucius"]'));
    assert(!q('[data-at-locate]'));
    q('[data-at-era="-1"]').click();
    assert.equal(all('.at-line li').length, catalog.people.length);
    assert(q('[data-at-locate]'));
  } finally {
    window.close();
  }
});
