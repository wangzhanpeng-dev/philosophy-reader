import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import catalog from '../data/catalog.json' with { type: 'json' };
import topics from '../data/debates.json' with { type: 'json' };
import concepts from '../data/concepts.json' with { type: 'json' };
import { conceptLinks, conceptIndex, createConcepts } from '../src/concepts.js';
const lookup = Object.fromEntries(
  Object.entries({ ...catalog, topics }).map(([field, rows]) => [
    field,
    new Map(rows.map((row) => [row.id, row])),
  ]),
);
function fixture(t) {
  const { window } = new JSDOM('<main></main>', { url: 'https://atlas.example/#/concepts' });
  t.after(() => window.close());
  const main = window.document.querySelector('main');
  const h = (v) =>
    String(v).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
  const { page } = createConcepts({ main, h, lookup });
  const q = (s) => main.querySelector(s),
    all = (s) => [...main.querySelectorAll(s)];
  function set(s, value) {
    const el = q(s);
    el.value = value;
    el.dispatchEvent(
      new window.Event(el.tagName === 'INPUT' ? 'input' : 'change', { bubbles: true }),
    );
  }
  return { page, main, q, all, set };
}
test('all paired concept guides resolve distinct thinkers and form one connected exploration graph', () => {
  const ids = new Set(concepts.items.map((i) => i.id));
  assert.equal(ids.size, 36);
  const edges = new Map([...ids].map((i) => [i, new Set()]));
  assert.equal(concepts.links.length, 70);
  for (const [a, b, label, prompt] of concepts.links) {
    assert(ids.has(a) && ids.has(b) && a !== b);
    assert(!edges.get(a).has(b));
    assert(label && prompt.endsWith('？'));
    edges.get(a).add(b);
    edges.get(b).add(a);
  }
  const reachable = new Set(['desire']);
  for (const id of reachable) for (const next of edges.get(id)) reachable.add(next);
  assert.deepEqual(reachable, ids);
  for (const item of concepts.items) {
    const views = item.lenses.map(([key]) => lookup.views.get(key));
    assert(lookup.topics.has(item.topic));
    assert(item.meaning && item.question && item.example);
    assert(edges.get(item.id).size >= 3 && edges.get(item.id).size <= 6);
    assert(views.every((v) => v.claim && v.reason && (v.passage || lookup.books.has(v.book))));
    assert(new Set(views.map((v) => v.author)).size >= 2);
    assert.equal(
      conceptLinks(views.flatMap((v) => [v.id, v.id])).filter((row) => row.id === item.id).length,
      1,
    );
  }
  assert.deepEqual(conceptLinks(['not-a-view']), []);
});
test('search preserves shared titles, original terms, books, Chinese names and co-occurring authors', () => {
  const db = conceptIndex(lookup);
  const expected = new Set([
    ...concepts.items.map((t) => t.title),
    ...catalog.views.filter((v) => v.original || v.author === 'fromm').map((v) => v.title),
  ]);
  assert.equal(db.list.length, expected.size);
  assert.equal(db.entries.size, expected.size);
  assert(db.list.length >= 750);
  assert(db.search('言语行为')[0].citations.length >= 2);
  for (const [query, id] of [
    ['欲望', 'desire'],
    ['Lacan 叔本华', 'desire'],
    ['《爱的艺术》', 'love'],
    ['PERSONAL identity', 'continuity'],
    ['AI', 'machines'],
    ['自由意志', 'freedom'],
    ['缘起', 'dependent'],
    ['John Rawls', 'justice'],
  ]) {
    assert.equal(db.search(query)[0]?.id, id, query);
  }
  assert(
    db
      .search('无知之幕', 'terms')
      .some((i) => i.citations.some((row) => row.author.id === 'rawls')),
  );
  assert(
    db
      .search('Lacan')
      .every((item) =>
        item.citations.some(
          (row) => row.author.id === 'lacan' || row.view.original?.includes('Lacan'),
        ),
      ),
  );
  assert.equal(db.search('', '欲望与爱').length, 6);
});
test('every feature and index page has working internal references and a scoped corpus query', (t) => {
  const { page } = fixture(t);
  const db = conceptIndex(lookup);
  for (const row of db.list) {
    const html = page(row.id);
    assert(html.includes('data-concept-query='));
    assert(!html.includes('undefined'));
    for (const [, path] of html.matchAll(/href="#\/([^"]+)"/g)) {
      const [kind, id, mode, peer] = path.split('/');
      const idSet = {
        concepts: db.entries,
        view: lookup.views,
        thinker: lookup.people,
        book: lookup.books,
        topic: lookup.topics,
        atlas: lookup.people,
      };
      assert(Object.hasOwn(idSet, kind) && (!id || idSet[kind].has(id)), path);
      if (mode === 'pair') assert(lookup.people.has(peer) && peer !== id);
    }
  }
});
test('selecting a neighbor, comparing two lenses and returning to a filtered search stays local', (t) => {
  const { page, main, q, all, set } = fixture(t);
  main.innerHTML = page();
  q('[data-cp-more]').click();
  assert.equal(all('.cp-card').length, 36);
  set('#cp-filter', '欲望与爱');
  assert.equal(all('.cp-card').length, 6);
  set('#cp-query', 'Lacan 叔本华');
  assert.equal(all('.cp-card').length, 1);
  assert.equal(q('.cp-card').hash, '#/concepts/desire');
  main.innerHTML = page('desire');
  assert.equal(all('.cp-line li').length, 4);
  assert.equal(all('.cp-map line').length, 6);
  q('[data-cp-edge="1"]').click();
  assert.equal(q('.cp-bridge a').hash, '#/concepts/recognition');
  assert.equal(all('.cp-map line.is-current').length, 1);
  set('[data-cp-slot="1"]', '3');
  assert.match(all('.cp-columns article')[1].textContent, /德勒兹/);
  assert(q('[data-cp-slot="0"]').options[3].disabled);
  main.innerHTML = page('unconscious');
  assert.match(q('.cp-comparison > a').hash, /freud\/pair\/lacan/);
  main.innerHTML = page();
  assert.equal(q('#cp-query').value, 'Lacan 叔本华');
  set('#cp-query', '"><img src=x>');
  main.innerHTML = page();
  assert(!q('img'));
  q('[data-cp-clear]').click();
  assert.equal(q('#cp-query').value, '');
  assert.match(page('missing'), /未找到这个词条/);
});
