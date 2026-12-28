import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import { createGuides, guideBookIds } from '../src/guides.js';
import tracks from '../data/guides.json' with { type: 'json' };
import catalog from '../data/catalog.json' with { type: 'json' };
import topics from '../data/debates.json' with { type: 'json' };

test('six reading tracks give each of fifty distinct works a question, argument, reference and exercise', () => {
  assert.equal(tracks.length, 6);
  assert.equal(new Set(tracks.map((t) => t.id)).size, 6);
  assert.equal(new Set(guideBookIds).size, 50);
  assert.deepEqual(
    guideBookIds,
    tracks.flatMap((t) => t.books.map((l) => l.book)),
  );
  assert.equal(guideBookIds.length, 50);
  assert(catalog.books.filter((b) => b.first).every((b) => guideBookIds.includes(b.id)));
  const answers = new Set();
  for (const t of tracks) {
    assert(t.title && t.task && t.goal && t.books.length);
    assert(!guideBookIds.includes(t.id));
    for (const l of t.books) {
      assert(
        catalog.books.some((b) => b.id === l.book),
        l.book,
      );
      assert(
        catalog.views.some((v) => v.book === l.book && v.id === l.view),
        l.view,
      );
      assert(
        topics.some((q) => q.id === l.topic),
        l.topic,
      );
      assert.equal(l.steps.length, 3);
      assert(l.location.split('→').length >= 3);
      assert(
        [l.objection, l.example, l.question, l.check, l.answer, ...l.steps].every(
          (s) => s.trim().length >= 6,
        ),
      );
      answers.add(l.answer);
    }
  }
  assert.equal(answers.size, 50);
});

test('open every track from the reading index, read distinct lessons, record and resume progress', () => {
  const { window: w } = new JSDOM('<main></main>', { url: 'https://reader.example/' });
  const prior = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: w.localStorage, configurable: true });
  const main = w.document.querySelector('main');
  const make = () =>
    createGuides({
      catalog,
      topics,
      main,
      h: (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;'),
      journal: { form: ({ view }) => '<span data-view="' + view + '"></span>' },
      bookmark: (id) => '<button data-save="' + id + '"></button>',
    });
  try {
    const guides = make();
    const open = (id) => (main.innerHTML = guides.page(id).html);
    const q = (s) => main.querySelector(s);
    open();
    assert.equal(main.querySelectorAll('.gd-card').length, 6);
    for (const dest of ['books', 'passages', 'paths', 'review'])
      assert(q('.gd-links [href="#/' + dest + '"]'));
    for (const t of tracks) {
      open(t.id);
      assert.equal(main.querySelectorAll('.gd-list li').length, t.books.length);
      assert.equal(q('.gd-intro a').hash, '#/guides/' + t.books[0].book);
      for (const [i, l] of t.books.entries()) {
        open(l.book);
        assert.equal(q('.gd-check details').open, false);
        assert.equal(q('.gd-check details p').textContent, l.answer);
        assert.equal(q('.gd-text h2').textContent, l.question);
        assert.equal(q('.gd-text [data-view]').dataset.view, l.view);
        assert.equal(q('.gd-title [data-save]').dataset.save, 'book/' + l.book);
        assert.equal(q('.gd-actions a.primary').hash, '#/guides/' + (t.books[i + 1]?.book || t.id));
        assert.equal(q('.gd-case a').hash, '#/topic/' + l.topic);
      }
    }
    assert.equal(w.localStorage.length, 0);
    assert.equal(guides.book('unknown'), '');
    assert(guides.book('art-of-loving').includes('#/guides/art-of-loving'));
    assert.throws(() => guides.progress.validate(['not-a-book']));
    open('apology');
    q('[data-guide-read]').click();
    assert.equal(q('[data-guide-read]').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(JSON.parse(w.localStorage.getItem('philosophy-atlas.guides.v1')), ['apology']);
    open();
    assert.equal(q('.gd-resume').hash, '#/guides/plato-meno-book');
    open('apology');
    q('[data-guide-read]').click();
    assert.equal(q('[data-guide-read]').getAttribute('aria-pressed'), 'false');
    guides.progress.merge(guideBookIds);
    assert.equal(make().progress.ids.size, 50);
    open();
    assert.equal(q('.gd-resume').hash, '#/review');
  } finally {
    w.close();
    if (prior) Object.defineProperty(globalThis, 'localStorage', prior);
    else delete globalThis.localStorage;
  }
});
