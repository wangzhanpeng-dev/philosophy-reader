import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';
import { JSDOM, VirtualConsole } from 'jsdom';
import { readingRoute, settings } from '../src/reading-tools.js';
import { createJournal } from '../src/journal.js';
const storage = 'philosophy-atlas.resume.v1',
  guide = '#/guides/art-of-loving';
test('V22 restricts reading locations and sanitizes display settings', () => {
  for (const value of [
    '#/journal',
    'javascript:alert(1)',
    '#/roundtable/x',
    '#/compare',
    '#/book/test?raw=x',
    '#/corpus',
    null,
    {},
    '#/topic/test/../',
  ])
    assert(!readingRoute(value));
  for (const value of [
    guide,
    '#/topic/nature/1',
    '#/book/art-of-loving',
    '#/passages',
    '#/view/desire',
  ])
    assert(readingRoute(value));
  assert.deepEqual(
    settings({
      theme: { toString: null },
      font: 'constructor',
      size: 400,
      leading: NaN,
      resume: 1,
    }),
    settings(),
  );
  assert.equal(settings({ theme: 'night' }).theme, 'night');
});
function openBook(t) {
  const errors = [],
    log = new VirtualConsole();
  log.on('jsdomError', (e) => errors.push(String(e)));
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  const { window: w } = new JSDOM(html, {
    url: 'https://reader.example/' + guide,
    runScripts: 'dangerously',
    virtualConsole: log,
    beforeParse(w) {
      w.HTMLElement.prototype.scrollIntoView = () => {};
      w.scrollTo = () => {};
      w.fetch = () => {
        errors.push('unexpected external request');
        throw Error();
      };
    },
  });
  t.after(() => {
    w.close();
    assert.deepEqual(errors, []);
  });
  return {
    w,
    q: (sel) => w.document.querySelector(sel),
    go: async (hash) => {
      w.location.hash = hash;
      await pause(230);
    },
  };
}
test('V22 remembers only one static reading page after opt-in, never the notebook, and clears it on opt-out', async (t) => {
  const { w, q, go } = openBook(t);
  const root = w.document.documentElement;
  assert(q('main.rd-page .gd-case'));
  assert.equal(w.localStorage.length, 0);
  q('#display-tools').click();
  assert(q('#display-panel[open]'));
  q('[data-value=night]').click();
  q('[data-value=song]').click();
  assert.equal(root.dataset.theme, 'night');
  assert.equal(root.dataset.readFont, 'song');
  const size = q('[data-range=size]');
  size.value = '23';
  size.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(root.style.getPropertyValue('--read-size'), '23px');
  assert.equal(w.localStorage.getItem(storage), null);
  q('#rd-remember').click();
  q('#rd-focus').click();
  assert(root.classList.contains('immersed'));
  q('#rd-exit').click();
  assert(!root.classList.contains('immersed'));
  assert.equal(q('#rd-exit').hidden, true);
  const last = JSON.parse(w.localStorage.getItem(storage));
  assert.equal(last.page, guide);
  assert.deepEqual(Object.keys(last).sort(), ['page', 'percent', 'title']);
  await go('#/journal');
  assert(!q('.rd-page'));
  assert(q('#read-meter').hidden);
  assert.deepEqual(JSON.parse(w.localStorage.getItem(storage)), last);
  await go('#/explore');
  assert.equal(q('#rd-continue a').hash, guide);
  q('#display-tools').click();
  q('#rd-remember').click();
  assert(q('#rd-continue').hidden);
  assert.equal(w.localStorage.getItem(storage), null);
  q('#rd-reset').click();
  assert.equal(root.dataset.theme, 'paper');
});
test('V22 looks up selections locally and keeps quoted text with its source only on explicit save', async (t) => {
  const { w, q, go } = openBook(t),
    doc = w.document,
    p = q('.gd-case p'),
    text = p.textContent;
  const range = doc.createRange();
  range.selectNodeContents(p);
  w.getSelection().addRange(range);
  doc.dispatchEvent(new w.Event('selectionchange'));
  q('[data-clip=gloss]').click();
  assert.match(q('.rd-gloss').textContent, /本课关联观点/);
  assert.equal(q('.rd-gloss a').hash, '#/view/' + q('.gd-text').dataset.lessonView);
  q('[data-clip=note]').click();
  await pause(150);
  const f = q('#notebook > .write-note .journal-form');
  assert.equal(f.elements.claim.value, text);
  assert.equal(f.dataset.origin, guide);
  assert.equal(w.localStorage.length, 0);
  f.elements.position[0].click();
  f.elements.note.value = '记录一次判断';
  f.elements.note.dispatchEvent(new w.Event('input', { bubbles: true }));
  await go('#/journal');
  assert(q('a[href="#/journal/write"]'));
  await go('#/journal/write');
  const restored = q('#notebook > .write-note .journal-form');
  assert.equal(restored.elements.note.value, '记录一次判断');
  assert(restored.elements.position[0].checked);
  assert.equal(w.localStorage.length, 0);
  restored.requestSubmit();
  assert.equal(q('[data-return-quote]').hash, guide);
  const row = JSON.parse(w.localStorage.getItem('philosophy-atlas.journal.v1')).entries[0];
  assert.equal(row.origin, guide);
  assert.equal(row.claim, text);
  const journal = createJournal({ lookup: {} });
  const pack = (origin) => JSON.stringify({ version: 1, entries: [{ ...row, origin }] });
  assert.throws(() => journal.merge(pack('https://example.invalid/')));
  assert.equal(journal.merge(pack(guide)), 1);
  q('[data-return-quote]').click();
  await pause(280);
  assert.equal(q('.rd-found').textContent, text);
  assert.equal(w.localStorage.getItem(storage), null);
});
test('V22 restores the actual side of a debate and can discard a draft without saving', async (t) => {
  const { w, q, go } = openBook(t),
    doc = w.document;
  await go('#/topic/nature');
  q('[data-context=topic][data-side="1"]').click();
  const range = doc.createRange();
  range.selectNodeContents(q('#topic-panel .focus'));
  // Setting focus on a side button also creates a collapsed range in jsdom.
  w.getSelection().removeAllRanges();
  w.getSelection().addRange(range);
  doc.dispatchEvent(new w.Event('selectionchange'));
  q('[data-clip=note]').click();
  await pause(180);
  assert.equal(q('#notebook > .write-note .journal-form').dataset.origin, '#/topic/nature/1');
  q('[data-drop-annotation]').click();
  await go('#/journal/write');
  assert(!q('[data-drop-annotation]'));
  assert.equal(w.localStorage.length, 0);
});
test('V22 reopens a selection across paragraphs without flattening its source structure', async (t) => {
  const { w, q } = openBook(t),
    doc = w.document;
  const range = doc.createRange(),
    start = q('.gd-case p').firstChild,
    stop = q('.gd-case p:nth-of-type(2)').firstChild;
  range.setStart(start, start.length - 7);
  range.setEnd(stop, 6);
  const expected = range.toString().replace(/\s+/gu, '');
  w.getSelection().removeAllRanges();
  w.getSelection().addRange(range);
  doc.dispatchEvent(new w.Event('selectionchange'));
  q('[data-clip=note]').click();
  await pause(180);
  const f = q('form[data-origin]');
  f.elements.position[1].click();
  f.requestSubmit();
  q('[data-return-quote]').click();
  await pause(310);
  const marks = [...doc.querySelectorAll('.gd-case mark.rd-found')];
  assert.equal(marks.length, 3);
  assert(q('.gd-case h3 mark.rd-found'));
  assert.equal(
    marks
      .map((m) => m.textContent)
      .join('')
      .replace(/\s+/gu, ''),
    expected,
  );
});
