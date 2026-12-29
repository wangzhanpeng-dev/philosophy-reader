import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';
import { JSDOM, VirtualConsole } from 'jsdom';
import { panelFor, decodeDebate } from '../src/roundtable.js';
const read = (name) =>
  JSON.parse(readFileSync(new URL('../data/' + name + '.json', import.meta.url)));
const byId = (rows) => new Map(rows.map((row) => [row.id, row]));
const c = read('catalog'),
  topics = read('debates'),
  lookup = { people: byId(c.people), books: byId(c.books), views: byId(c.views) };
test('V19 every question, orientation and the special panel have distinct readers, claims and sources', () => {
  for (const t of [...topics, { id: 'love-choice' }]) {
    for (const side of [0, 1]) {
      const seats = panelFor(t, side, lookup);
      assert(seats.length >= 2, t.id);
      if (t.positions)
        for (const role of ['支持', '质疑'])
          assert(
            seats.slice(0, 6).some((x) => x.role.startsWith(role)),
            t.id + '/' + side,
          );
      assert.equal(new Set(seats.map((x) => x.person.id)).size, seats.length);
      for (const x of seats) assert(x.ref && x.v.claim && x.reply && x.ask && x.role, t.id);
    }
  }
});
test('V19 every topic has a distinct situation and a follow-up that changes the situation', () => {
  const cases = read('roundtable-cases');
  assert.deepEqual(Object.keys(cases).sort(), topics.map((t) => t.id).sort());
  assert.equal(new Set(Object.values(cases).flat()).size, topics.length * 2);
  for (const [scene, question] of Object.values(cases)) {
    assert(scene.length > 40);
    assert(question.endsWith('？'));
  }
});
const fake = (n) => ({
  choices: [
    {
      message: {
        content: JSON.stringify({
          speeches: Array.from({ length: n }, (_, i) => ({
            source: i + 1,
            respondsTo: ((i + 1) % n) + 1,
            comment: '<img src=x>角度' + i,
          })),
          followup: '你的看法呢？',
        }),
      },
    },
  ],
});
test('V19 fabricated or repeated source numbers cannot become attributed answers', () => {
  assert.throws(() => decodeDebate(fake(1), 1));
  assert.throws(() => decodeDebate(fake(3), 2));
  assert.equal(decodeDebate(fake(3), 3).speeches.length, 3);
  const data = fake(2);
  data.choices[0].message.content = data.choices[0].message.content.replace(
    '"source":2',
    '"source":1',
  );
  assert.throws(() => decodeDebate(data, 2));
});
test('V19 debate changes seats, supports all six stages and only sends an explicitly approved payload', async (t) => {
  const chats = [],
    errors = [],
    log = new VirtualConsole();
  log.on('jsdomError', (e) => errors.push(e.message));
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  const { window: w } = new JSDOM(html, {
    url: 'https://reader.example/#/roundtable',
    runScripts: 'dangerously',
    virtualConsole: log,
    beforeParse(w) {
      w.HTMLElement.prototype.scrollIntoView = () => {};
      w.scrollTo = () => {};
      w.fetch = async (url, opt) => {
        chats.push([url, opt]);
        return Response.json(fake(3));
      };
    },
  });
  t.after(() => w.close());
  const q = (sel) => w.document.querySelector(sel),
    all = (sel) => [...w.document.querySelectorAll(sel)];
  assert.equal(all('[data-rt-id]').length, 6);
  q('#rt-query').value = '查询不应发送';
  q('#rt-query').dispatchEvent(new w.Event('input', { bubbles: true }));
  all('[data-rt-id]')
    .slice(3)
    .forEach((x) => x.click());
  q('[data-rt-start]').click();
  for (let i = 0; i < 5; i++) {
    q('[data-rt-step="' + i + '"]').click();
    assert.equal(all('#rt-stage .rt-cite').length, 3);
  }
  q('[data-rt-step="5"]').click();
  q('#rt-draft').value = '应该给对方空间';
  q('#rt-draft').dispatchEvent(new w.Event('input', { bubbles: true }));
  q('[data-rt-question]').click();
  assert(q('#rt-probe a'));
  const f = q('#rt-api');
  f.elements.url.value = 'https://model.example/chat';
  f.elements.model.value = 'test';
  f.elements.key.value = 'fake-key';
  assert.equal(chats.length, 0);
  f.requestSubmit();
  await pause(100);
  assert.equal(chats.length, 1);
  assert(!chats[0][1].body.includes('查询不应发送'));
  assert(!chats[0][1].body.includes('fake-key'));
  assert(chats[0][1].body.includes('应该给对方空间'));
  assert.equal(all('#rt-results article').length, 3);
  assert(!q('#rt-results img'));
  assert.equal(f.elements.key.value, '');
  q('[data-rt-clear]').click();
  assert(!q('#rt-results article'));
  q('[data-rt-note]').click();
  await pause(100);
  assert.equal(q('.journal-form textarea').value, '应该给对方空间');
  w.location.hash = '#/roundtable/nature/1';
  await pause(120);
  q('[data-rt-step="3"]').click();
  for (const text of read('roundtable-cases').nature)
    assert(q('#rt-stage').textContent.includes(text));
  assert.equal(w.localStorage.length, 0);
  assert.deepEqual(errors, []);
});
