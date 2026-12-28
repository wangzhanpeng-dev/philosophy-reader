import { readFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import test from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';
import { examine } from '../src/claims.js';
import { nextCard } from '../src/recall.js';

const html = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8');
async function until(fn) {
  for (let i = 0; i < 600; i++) {
    if (fn()) return;
    await pause(20);
  }
  assert.fail('Timed out waiting for ' + fn.toString());
}
function open(t, hash, service) {
  const log = new VirtualConsole(),
    errors = [],
    blobs = [],
    requests = [];
  log.on('jsdomError', (err) => errors.push(err.message));
  const dom = new JSDOM(html, {
    url: 'https://atlas.example/#/' + hash,
    pretendToBeVisual: true,
    virtualConsole: log,
    runScripts: 'dangerously',
    beforeParse(w) {
      Object.assign(w, {
        scrollTo() {},
        Blob,
        Response,
        TextDecoder,
        TextEncoder,
        DecompressionStream,
        structuredClone,
        atob,
        fetch: async (url, opts) => {
          if (['./corpus/index.bin', './corpus/excerpts.bin'].includes(url))
            return new Response(readFileSync(new URL('../dist/' + url, import.meta.url)));
          requests.push({ url, opts });
          return service?.(requests.length);
        },
      });
      Object.defineProperty(w.crypto, 'subtle', { value: webcrypto.subtle });
      w.HTMLElement.prototype.scrollIntoView = () => {};
      w.URL.createObjectURL = (blob) => {
        blobs.push(blob);
        return 'blob:test';
      };
      w.URL.revokeObjectURL = () => {};
    },
  });
  const w = dom.window,
    q = (sel) => w.document.querySelector(sel);
  w.document.addEventListener('click', (e) => {
    if (e.target.closest('a[download]')) e.preventDefault();
  });
  t.after(() => {
    w.close();
    assert.deepEqual(errors, []);
  });
  async function go(to) {
    const end = new Promise((r) => w.addEventListener('hashchange', r, { once: true }));
    w.location.hash = '#/' + to;
    await end;
  }
  function upload(data) {
    const file = q('#notes-file');
    Object.defineProperty(file, 'files', {
      value: [new Blob([JSON.stringify(data)])],
      configurable: true,
    });
    file.dispatchEvent(new w.Event('change', { bubbles: true }));
  }
  return { q, w, go, upload, blobs, requests };
}

test('V11 distinguishes attribution, modality, reply and an uncommitted question', () => {
  const probe = (raw, extra = '', meta = {}) =>
    examine(
      { segment: { text: raw, start: 0, ...meta }, item: { id: 'partnership' } },
      raw + extra,
    );
  assert.equal(probe('婚姻本质上是权衡。').tone, '还原判断');
  assert.equal(probe('配偶往往会权衡。').tone, '倾向判断');
  assert.equal(probe('婚姻不只是经济关系。').tone, '否定或保留');
  assert.equal(probe('有人说婚姻是权衡。', '我不认同。').speaker, '作者反对');
  assert.equal(probe('有人说婚姻是权衡，但我赞同。').speaker, '作者赞同');
  assert.equal(probe('有人说婚姻是权衡。', '我持保留意见。').speaker, '作者存疑');
  assert.equal(
    probe('有人说婚姻是权衡。', '另一件事也很重要。我同意。').speaker,
    '转述，作者态度待定',
  );
  assert.equal(probe('婚姻是权衡吗？', '', { question: true }).speaker, '提问，未表态');
  assert.equal(probe('我不同意。').speaker, '');
});
test('V12 previews a local excerpt, gates sharing, checks citation numbers and clears the session', async (t) => {
  const { q, w, go, requests } = open(t, 'compare', (n) =>
    Response.json({
      choices: [
        {
          message: {
            content: JSON.stringify({
              analysis: n === 1 ? '例子 <img src=x> [1]' : '不存在的书 [999]',
              question: '你怎么看？',
              citations: [1],
            }),
          },
        },
      ],
    }),
  );
  const passage = q('#passage');
  passage.value = '人性本善。PRIVATE OTHER.';
  passage.dispatchEvent(new w.Event('input', { bubbles: true }));
  q('#read-form').requestSubmit();
  await until(() => q('.dialogue-entry a'));
  await go('dialogue');
  q('#reply').value = 'OFFLINE DRAFT';
  q('[data-ai=next]').click();
  q('#studio-ai').open = true;
  assert(q('#ai-send').disabled);
  q('[data-ai=prepare]').click();
  await until(() => !q('#ai-send').disabled);
  assert(q('#ai-evidence article'));
  assert.doesNotMatch(q('#ai-status').textContent, /暂不可用/);
  const form = q('#ai-config');
  const address = 'https://model.example/v1/chat/completions';
  form.elements.url.value = address;
  form.elements.model.value = 'mock';
  form.elements.key.value = 'test-secret';
  assert.equal(requests.length, 0);
  form.requestSubmit();
  await until(() => q('#ai-chat article'));
  const { url, opts } = requests[0];
  assert.equal(url, address);
  assert.equal(opts.headers.Authorization, 'Bearer test-secret');
  assert.equal(opts.redirect, 'error');
  assert.equal(opts.credentials, 'omit');
  assert.equal(opts.referrerPolicy, 'no-referrer');
  const sent = JSON.parse(JSON.parse(opts.body).messages[1].content);
  assert.match(sent.text, /人性本善/);
  assert.doesNotMatch(opts.body, /PRIVATE OTHER|OFFLINE DRAFT|test-secret/);
  assert.equal(sent.sources.length, w.document.querySelectorAll('#ai-evidence article').length);
  assert(q('#ai-chat a'));
  assert(!q('#ai-chat img'));
  form.elements.question.value = '有例外吗？';
  form.requestSubmit();
  await until(() => !q('#ai-send').disabled);
  assert.match(q('#ai-status').textContent, /引用编号无效/);
  assert.equal(
    JSON.parse(JSON.parse(requests[1].opts.body).messages[1].content).previous.length,
    1,
  );
  assert.doesNotMatch(q('#ai-chat').textContent, /不存在的书/);
  form.elements.url.value = 'https://different.example/api';
  form.requestSubmit();
  await until(() => q('#ai-status').textContent.includes('切换服务'));
  assert.equal(requests.length, 2);
  const scope = q('#ai-scope');
  scope.value = 'full';
  scope.dispatchEvent(new w.Event('change', { bubbles: true }));
  assert(q('#ai-send').disabled);
  assert(!q('#ai-chat article'));
  q('[data-ai=prepare]').click();
  await until(() => !q('#ai-send').disabled);
  assert.match(q('#ai-evidence').textContent, /PRIVATE OTHER/);
  q('[data-ai=clear]').click();
  assert.equal(form.elements.key.value, '');
  assert(q('#ai-send').disabled);
  assert.equal(w.localStorage.length, 0);
  assert.equal(requests.length, 2);
});
test('V14–15 old backup, explicit profile, per-record exclusion, reading and review round-trip', async (t) => {
  const { q, w, go, requests, upload, blobs } = open(t, 'journal');
  const data = {
    version: 1,
    entries: [
      {
        id: 'n-1',
        at: Date.now(),
        position: '赞同',
        topic: 'nature',
        side: 0,
        note: 'PRIVATE NOTE',
      },
    ],
    saved: ['view/sprouts'],
    completed: [],
  };
  upload(data);
  await until(() => q('#notes-message')?.textContent.includes('已导入'));
  await go('profile');
  assert(!q('[data-include]'));
  q('[data-recall=profile]').click();
  assert(q('[data-include]').checked);
  assert.doesNotMatch(q('main').textContent, /PRIVATE NOTE/);
  q('[data-include]').click();
  assert(!q('[data-include]').checked);
  await go('guides/art-of-loving');
  q('[data-guide-read]').click();
  await go('profile');
  assert(!q('[data-include]'));
  await go('review');
  assert.match(q('main').textContent, /共 3 张/);
  q('[data-recall=pass]').click();
  q('[data-recall=again]').click();
  const reviews = JSON.parse(w.localStorage.getItem('philosophy-atlas.review.v1'));
  assert.deepEqual(
    reviews.map(([, r]) => r.due - r.at),
    [86400000, 600000],
  );
  await go('journal');
  q('[data-notes=export]').click();
  const exported = JSON.parse(await blobs[0].text());
  assert.deepEqual(exported.reviews, reviews);
  assert.deepEqual(exported.guides, ['art-of-loving']);
  assert.deepEqual(exported.entries, data.entries);
  assert.equal(requests.length, 0);
  const second = open(t, 'journal');
  second.upload({ ...exported, reviews: [['view/sprouts', { stage: 2, at: 1, due: 0 }]] });
  await until(() => second.q('#notes-message')?.textContent.includes('无法导入'));
  assert.equal(second.w.localStorage.length, 0);
  second.upload(exported);
  await until(() => second.q('#notes-message')?.textContent.includes('已导入'));
  await second.go('review');
  assert.match(second.q('main').textContent, /1 张待回顾/);
  assert.equal(second.requests.length, 0);
});
test('V15 successful reviews rise to 120 days and a lapse resets the interval', () => {
  let r;
  for (const days of [1, 3, 7, 14, 30, 60, 120, 120]) {
    r = nextCard(r, true, 123);
    assert.equal(r.due - r.at, days * 86400000);
  }
  r = nextCard(r, false, 456);
  assert.equal(r.due - r.at, 600000);
  assert.equal(r.stage, 0);
});

test('V15 orphaned review cards cannot change due dates, and storage failures are visible', async (t) => {
  const { q, w, upload } = open(t, 'journal');
  const data = {
    version: 1,
    entries: [],
    saved: ['view/sprouts'],
    guides: ['art-of-loving'],
    reviews: [['view/absent', nextCard(null, true, Date.now())]],
  };
  upload(data);
  await until(() => q('#notes-message')?.textContent.includes('无法导入'));
  assert.equal(w.localStorage.length, 0);
  const write = w.Storage.prototype.setItem;
  w.Storage.prototype.setItem = function (key, value) {
    if (key.includes('review') || key.includes('guide'))
      throw new w.DOMException('full', 'QuotaExceededError');
    return write.call(this, key, value);
  };
  data.reviews[0][0] = 'book/art-of-loving';
  upload(data);
  await until(() => q('#notes-message')?.textContent.includes('已导入'));
  assert.match(q('#notes-message').textContent, /无法保存全部记录/);
  assert.match(q('.study-actions').textContent, /1 张待回顾/);
  q('.saved-item .bookmark').click();
  assert.match(q('.study-actions').textContent, /0 张待回顾/);
});
