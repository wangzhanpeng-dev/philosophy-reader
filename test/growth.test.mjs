import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';
import catalog from '../data/catalog.json' with { type: 'json' };
import topics from '../data/debates.json' with { type: 'json' };
import { createRecall } from '../src/recall.js';
import { growthHistory, nextReading } from '../src/growth.js';

const lookup = Object.fromEntries(
  Object.entries({ ...catalog, topics }).map(([field, rows]) => [
    field,
    new Map(rows.map((r) => [r.id, r])),
  ]),
);
const vote = (n, topic, side = 0, position = '赞同') => ({
  id: 'n-' + n,
  at: 1700000000000 + n * 60000,
  topic,
  side,
  position,
  note: 'PRIVATE NOTE #' + n,
});
const records = [
  vote(1, 'will', 0, '保留意见'),
  vote(7, 'freedom'),
  vote(2, 'will', 1),
  vote(4, 'will', 1, '保留意见'),
  vote(6, 'will', 1, '反对'),
  vote(3, 'will', 1),
  vote(5, 'will', 1, '赞同'),
  { id: 'f', claim: 'PRIVATE TEXT', position: '赞同', note: 'PRIVATE NOTE', at: 1700000000011 },
  { id: 'v', view: 'desire', position: '保留意见', at: 1700000000000, note: 'PRIVATE NOTE' },
];
test('V21 groups history by question, compares only identical claims, and omits unlinked notes', () => {
  const history = growthHistory(records, lookup);
  assert.equal(history.length, 3);
  assert.deepEqual(
    history.map((g) => g.id),
    ['topic/freedom', 'topic/will', 'view/desire'],
  );
  const group = history[1];
  assert.equal(group.changes, 3);
  assert.deepEqual(
    group.pending.map((r) => r.path),
    ['topic/will/0'],
  );
  assert.deepEqual(
    group.records.map((r) => r.label),
    ['赞同 → 反对', '保留意见 → 赞同', '赞同 → 保留意见', '再次记录', '另一项主张', '首次记录'],
  );
  assert(!JSON.stringify(history).includes('PRIVATE'));
  assert.equal(
    growthHistory([vote(1, 'nature', 1, '反对'), vote(2, 'nature', 0)], lookup)[0].changes,
    0,
  );
  assert.equal(growthHistory([...records, vote(9, 'will', 0)], lookup)[0].pending.length, 0);
});
test('V21 next readings use only relevant arguments, never classify qualifications as objections, and resolve for all views', () => {
  for (const topic of topics)
    for (const side of [0, 1])
      for (const position of ['赞同', '反对', '保留意见']) {
        const [group] = growthHistory([vote(1, topic.id, side, position)], lookup);
        const { readings, round } = nextReading(group.records[0], lookup);
        assert.equal(round, '#/roundtable/' + topic.id + '/' + side);
        assert.equal(readings.length, position === '保留意见' ? 2 : 1);
        if (position === '反对') assert.match(readings[0].label, /支持/);
        if (position === '赞同') assert.match(readings[0].label, /质疑/);
        for (const x of readings) {
          assert(x.view && x.reason && !x.label.includes('适用范围'));
          assert.equal(x.href, '#/topic/' + topic.id + '/' + side + '/' + x.view.id);
        }
      }
  for (const view of catalog.views) {
    const [group] = growthHistory([{ view: view.id, at: 1, position: '赞同' }], lookup);
    const path = nextReading(group.records[0], lookup);
    assert.equal(path.readings[0].view, view);
    if (path.round) assert(path.topic.positions.some((p) => p.claim === path.claim));
    else assert.equal(path.system, '#/systems/' + view.author);
  }
});
test('V21 consent, timeline navigation, re-reading, exclusions and exit are confined to the current page', (t) => {
  const errors = [],
    log = new VirtualConsole();
  log.on('jsdomError', (e) => errors.push(e.message));
  const { window: w } = new JSDOM('<main tabindex="-1"></main>', {
    url: 'https://reader.example/#/profile',
    virtualConsole: log,
  });
  t.after(() => w.close());
  w.scrollTo = () => {};
  w.HTMLElement.prototype.scrollIntoView = () => {};
  const main = w.document.querySelector('main');
  const q = (s) => main.querySelector(s),
    all = (s) => [...main.querySelectorAll(s)];
  const recall = createRecall({
    main,
    h: String,
    journal: { serialize: () => JSON.stringify({ entries: records }) },
    lookup,
  });
  main.innerHTML = recall.profile();
  assert(!q('.growth'));
  assert(!q('[data-include]'));
  q('[data-recall="profile"]').click();
  assert.equal(all('[data-include]').length, 8);
  assert(!main.textContent.includes('PRIVATE'));
  assert.equal(q('#growth-question').value, 'topic/freedom');
  assert.equal(all('.growth-pairs details').length, 1);
  q('[data-growth-go]').click();
  assert.equal(q('#growth-question').value, 'topic/will');
  assert.equal(all('.growth-event').length, 5);
  q('[data-growth-older]').click();
  assert.equal(all('.growth-event').length, 6);
  assert.equal(all('.growth-event[data-growth-changed]').length, 3);
  assert.equal(q('.growth-path a[href^="#/roundtable"]').hash, '#/roundtable/will/1');
  const change = (id) => q(id).dispatchEvent(new w.Event('change', { bubbles: true }));
  q('#growth-claim').value = 'topic/will/0';
  change('#growth-claim');
  assert.equal(q('.growth-path a[href^="#/roundtable"]').hash, '#/roundtable/will/0');
  assert.equal(all('.growth-reading').length, 2);
  q('[data-growth-mode=pending]').click();
  assert.equal(all('#growth-question option').length, 2);
  q('#growth-question').value = 'view/desire';
  change('#growth-question');
  assert(q('.growth-path a[href="#/view/desire"]'));
  q('[data-include="n-1"]').click();
  assert.equal(all('#growth-question option').length, 1);
  q('[data-include="n-7"]').click();
  assert(!q('.growth-pairs'));
  q('[data-growth-mode=changes]').click();
  assert.equal(q('#growth-question').value, 'topic/will');
  assert(!main.textContent.includes('PRIVATE'));
  q('[data-recall=stop]').click();
  assert(!q('#growth-question'));
  assert(!q('[data-include]'));
  q('[data-recall=profile]').click();
  assert.equal(q('#growth-question').value, 'topic/freedom');
  for (const id of all('[data-include]').map((n) => n.dataset.include))
    q('[data-include="' + id + '"]').click();
  assert(!q('.growth-event'));
  assert(!q('.growth-path'));
  assert(!q('.growth-pairs'));
  q('[data-include="n-1"]').click();
  assert.equal(all('.growth-event').length, 1);
  recall.leave();
  main.innerHTML = recall.profile();
  assert(!q('.growth'));
  assert.equal(w.localStorage.length, 0);
  assert.equal(w.location.hash, '#/profile');
  assert.deepEqual(errors, []);
});
