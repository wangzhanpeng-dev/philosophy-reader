import test from 'node:test';
import assert from 'node:assert/strict';
import { makeReader } from '../src/interpret.js';
import { makeIndex } from '../src/search.js';
import { examine } from '../src/claims.js';
import { breakDown } from '../src/depth.js';
import { readFileSync } from 'node:fs';
import { JSDOM, VirtualConsole } from 'jsdom';
import { setTimeout as wait } from 'node:timers/promises';

const data = (s) => JSON.parse(readFileSync(new URL('../data/' + s + '.json', import.meta.url)));
const c = data('catalog'),
  d = data('debates'),
  reader = makeReader(makeIndex(c, d), c, d, data('passages'));
test('V16 daily-language reading set checks 21 directions and safe abstentions', async () => {
  const fixtures = [
    ['只要努力就一定会成功。', 'effort', 0],
    ['努力不一定会成功。', 'effort', 1],
    ['人性未必本善。', 'nature', null],
    ['人性本善。', 'nature', 0],
    ['人性本善吗？', 'nature', null],
    ['没有人说过爱是占有。', 'possession', null],
    ['婚姻也要考虑钱。', 'partnership', 0],
    ['爱情完全是荷尔蒙的结果。', 'embodiment', 0],
    ['荷尔蒙可能影响恋爱。', 'embodiment', 0],
    ['爱情不只是多巴胺。', 'embodiment', 1],
    ['道德的价值完全取决于结果。', 'ethics', 0],
    ['说谎永远都是错的。', 'honesty', 1],
    ['了解自己有助于幸福。', 'self-happiness', 0],
    ['认识自己，一定会幸福。', 'self-happiness', 0],
    ['即使认识自己，也未必会幸福。', 'self-happiness', 1],
    ['顺从就代表忠诚。', 'recognition', 0],
    ['恐惧会让人服从，却未必让人忠诚。', 'recognition', 1],
    ['只有认识自己，才能真正去爱。', 'knowing-love', 0],
    ['难道爱就是占有吗？', 'possession', null],
    ['爱并不等于占有。', 'possession', 1],
    ['先理解自己，才懂得如何爱别人。', 'knowing-love', 0],
  ];
  assert.equal(fixtures.length, 21);
  for (const [text, topic, side] of fixtures) {
    const hit = (await reader.analyze(text)).hits[0];
    assert.deepEqual([hit?.item?.id, hit?.side], [topic, side], text);
  }
});
test('V16 follows the author and checks the limits of the chosen comparison', async () => {
  const s = '有人说爱就是占有。我并不认同。\\n认识自己，一定会幸福。'.replace('\\n', '\n');
  const report = await reader.analyze(s);
  const rows = breakDown(report, s, (i) => ({
    hit: report.hits[i],
    topic: report.hits[i].item,
    side: report.hits[i].side,
  }));
  assert.equal(rows[0].lens.speaker, '作者反对');
  assert.match(rows[0].gap, /反对/);
  assert.equal(rows[1].chains[0].from.text, '认识自己');
  assert.match(rows[1].gap, /更强/);
  assert.match(rows[1].revision, /处境/);
  assert(!examine({ segment: { text: '积攒了一定财富' } }, '积攒了一定财富').marker);
  assert.equal(
    examine({ segment: { text: '有人说爱就是占有。' } }, '有人说爱就是占有。\n\n我同意。').speaker,
    '转述，作者态度待定',
  );
});
test('V16 thesis, inference, correction and selecting the exact text stay local', async () => {
  const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
  const errors = [],
    log = new VirtualConsole();
  log.on('jsdomError', (e) => errors.push(e.message));
  const { window: w } = new JSDOM(html, {
    url: 'https://reader.example/#/compare',
    runScripts: 'dangerously',
    virtualConsole: log,
    beforeParse(w) {
      w.HTMLElement.prototype.scrollIntoView = () => {};
      w.scrollTo = () => {};
    },
  });
  try {
    const q = (s) => w.document.querySelector(s),
      p = q('#passage');
    p.value = '认识自己，一定会幸福。<img src=x> 婚姻本质上是一场交易。';
    p.dispatchEvent(new w.Event('input', { bubbles: true }));
    q('#read-form').requestSubmit();
    for (let i = 0; i < 500 && !q('[data-mode=depth]'); i++) await wait(20);
    q('[data-mode=depth]').click();
    assert(q('.decomp-chain'));
    assert(!q('.decomp-layout img'));
    q('[data-depth-edit="0"]').click();
    assert.match(p.value.slice(p.selectionStart, p.selectionEnd), /认识自己/);
    q('[data-depth-card] [data-open-reading]').click();
    q('[data-unset-choice]').click();
    assert(!q('.lane.support'));
    assert(q('.choose-note'));
    q('[data-resume-depth]').click();
    assert(q('[data-depth-card]'));
    assert.equal(w.localStorage.length, 0);
    assert.deepEqual(errors, []);
  } finally {
    w.close();
  }
});
