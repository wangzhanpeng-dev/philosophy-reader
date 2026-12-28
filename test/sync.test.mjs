import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import { createSync } from '../server/sync.mjs';
import { createSyncPanel, credentials, seal, unseal } from '../src/sync.js';
import { serviceURL } from '../src/services.js';

const origin = 'https://appassets.androidplatform.net';
const invite = 'test-invitation';
const samplePassword = 'example-access-899';
async function fixture(t, file = ':memory:', invitation = invite) {
  const server = createSync({ file, origins: [origin], invite: invitation });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const close = () =>
    server.listening ? new Promise((resolve) => server.close(resolve)) : undefined;
  t.after(close);
  const base = 'http://127.0.0.1:' + server.address().port + '/atlas-sync';
  async function submit(data, status = 200, token, headers = {}) {
    const res = await fetch(base, {
      method: 'POST',
      headers: {
        origin,
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}),
        ...headers,
      },
      body: JSON.stringify(data),
    });
    assert.equal(res.status, status);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    return res.json();
  }
  return { close, base, submit };
}

test('sync sends only credentials on login and checks origin, invite, session, revision and account scope', async (t) => {
  const { base, submit } = await fixture(t);
  const preflight = await fetch(base, { method: 'OPTIONS', headers: { origin } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
  assert.match(preflight.headers.get('access-control-allow-headers'), /Authorization/);
  await submit({ action: 'read' }, 403, null, { origin: 'https://example.invalid' });
  await submit({ action: 'read' }, 415, null, { 'Content-Type': 'text/plain' });
  await submit({ action: 'read' }, 401);
  const { login, key } = await credentials('alpha', samplePassword, base);
  const signup = { name: 'alpha', password: login, action: 'register', invite };
  await submit({ ...signup, invite: '' }, 403);
  await submit({ ...signup, password: 'short' }, 400);
  const a = (await submit(signup)).token;
  assert.match(a, /^[a-f0-9]{64}$/);
  await submit(signup, 409);
  await submit({ ...signup, action: 'login', password: 'f'.repeat(64) }, 401);
  const b = (await submit({ ...signup, action: 'login' })).token;
  assert.notEqual(a, b);
  const empty = { revision: 0, backup: null };
  const read = { action: 'read' };
  assert.deepEqual(await submit(read, 200, b), empty);
  const raw = JSON.stringify({ version: 1, entries: [{ note: 'synthetic note only' }] });
  const backup = await seal(raw, key);
  assert(!backup.includes('synthetic'));
  assert.equal(await unseal(backup, key), raw);
  await submit({ action: 'write', backup: raw, revision: 0 }, 400, a);
  const write = { action: 'write', revision: 0, backup };
  assert.deepEqual(await submit(write, 200, a), { revision: 1 });
  await submit({ ...write, backup: null }, 409, b);
  assert.deepEqual(await submit(read, 200, b), { revision: 1, backup });
  const other = await credentials('beta', samplePassword, base);
  await assert.rejects(unseal(backup, other.key), /无法验证/);
  const c = (await submit({ ...signup, name: 'beta', password: other.login })).token;
  assert.deepEqual(await submit(read, 200, c), empty);
  await submit({ action: 'logout' }, 200, a);
  await submit(read, 401, a);
  assert.deepEqual(await submit({ ...write, backup: null, revision: 1 }, 200, b), { revision: 2 });
  assert.deepEqual(await submit(read, 200, b), { revision: 2, backup: null });
});

test('remote sync requires TLS, allows a loopback test service, and rejects credentials in a URL', () => {
  for (const u of [
    'http://example.net/atlas-sync',
    'https://user:pw@example.net',
    'https://example.net/api?key=t',
    'javascript:alert(0)',
  ])
    assert.throws(() => serviceURL(u));
  assert.equal(serviceURL('https://example.net/atlas-sync'), 'https://example.net/atlas-sync');
  assert.equal(serviceURL('http://127.0.0.1:3946/atlas-sync'), 'http://127.0.0.1:3946/atlas-sync');
});

function device(t, base, start) {
  const { window } = new JSDOM('<main></main>', { url: origin + '/index.html#/sync' });
  t.after(() => window.close());
  const main = window.document.querySelector('main');
  const entries = new Set(start);
  const panel = createSyncPanel({
    main,
    h: (x) => String(x).replaceAll('&', '&amp;').replaceAll('<', '&lt;'),
    backup: () => JSON.stringify({ version: 1, entries: [...entries] }),
    restore: (raw) => {
      const data = JSON.parse(raw);
      assert.equal(data.version, 1);
      for (const entry of data.entries) entries.add(entry);
      return '已导入。';
    },
  });
  main.innerHTML = panel.page();
  const q = (s) => main.querySelector(s);
  async function wait(regex) {
    const deadline = Date.now() + 25000;
    while (Date.now() < deadline && !regex.test(q('#sync-status').textContent)) await pause(10);
    assert.match(q('#sync-status').textContent, regex);
  }
  async function login(action) {
    const f = q('#sync-form');
    const set = (name, val) => {
      f.elements.namedItem(name).value = val;
    };
    set('url', base);
    set('name', 'First_Reader');
    set('password', samplePassword);
    if (action === 'register') set('invite', invite);
    f.requestSubmit(q('button[value=' + action + ']'));
    await wait(/已登录。还没有传送/);
    assert(!main.innerHTML.includes(samplePassword));
    assert(!main.innerHTML.includes(invite));
  }
  async function press(action, expect) {
    q('[data-sync=' + action + ']').click();
    await wait(expect);
  }
  return { login, press, entries, window };
}

test('two independent reader pages merge on demand, retain records on logout and require confirmation before clearing', async (t) => {
  const { base } = await fixture(t);
  const phone = device(t, base, ['mobile-note']);
  const web = device(t, base, ['web-note']);
  await phone.login('register');
  await phone.press('merge', /第 1 版/);
  await web.login('login');
  assert.deepEqual([...web.entries], ['web-note']);
  await web.press('merge', /第 2 版/);
  assert.deepEqual([...web.entries], ['web-note', 'mobile-note']);
  assert.deepEqual([...phone.entries], ['mobile-note']);
  await phone.press('merge', /第 3 版/);
  assert.deepEqual([...phone.entries], ['mobile-note', 'web-note']);
  phone.window.confirm = () => false;
  await phone.press('erase', /已取消/);
  await web.press('merge', /第 4 版/);
  phone.window.confirm = () => true;
  await phone.press('erase', /已清空远端备份/);
  await phone.press('logout', /已在本机退出/);
  assert.equal(phone.entries.size, 2);
  assert.equal(phone.window.localStorage.length, 0);
  assert.equal(web.window.localStorage.length, 0);
  await web.press('logout', /已在本机退出/);
});

test('SQLite keeps the encrypted snapshot across restarts while clearing sessions and closing registration by default', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'atlas-sync-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'test.sqlite');
  const first = await fixture(t, file);
  const { key, login } = await credentials(
    'mobile',
    samplePassword,
    'https://example.test/atlas-sync',
  );
  const user = { action: 'register', name: 'mobile', password: login, invite };
  const { token } = await first.submit(user);
  const sample = JSON.stringify({ version: 1, entries: [{ note: '离线设备模拟笔记' }] });
  const backup = await seal(sample, key);
  await first.submit({ action: 'write', revision: 0, backup }, 200, token);
  await first.close();
  const content = await readFile(file);
  for (const value of [samplePassword, login, token, '离线设备模拟笔记'])
    assert(!content.includes(value));
  const second = await fixture(t, file, '');
  try {
    await second.submit({ ...user, name: 'new-reader' }, 403);
    await second.submit({ action: 'read' }, 401, token);
    const session = await second.submit({ ...user, action: 'login' });
    const remote = await second.submit({ action: 'read' }, 200, session.token);
    assert.equal(remote.revision, 1);
    assert.equal(await unseal(remote.backup, key), sample);
  } finally {
    await second.close();
  }
});
