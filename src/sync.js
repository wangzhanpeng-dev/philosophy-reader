import { serviceURL, post } from './services.js';
function pack(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 16384)
    s += String.fromCharCode(...bytes.subarray(i, i + 16384));
  return btoa(s);
}
export async function credentials(name, password, base) {
  if (!globalThis.crypto?.subtle) throw Error('此处无法加密。请使用 HTTPS、localhost 或离线版。');
  const utf = new TextEncoder();
  const raw = await crypto.subtle.importKey('raw', utf.encode(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: utf.encode('atlas-sync:v1:' + base + ':' + name),
        iterations: 600000,
      },
      raw,
      512,
    ),
  );
  const key = await crypto.subtle.importKey('raw', bits.slice(32), 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ]);
  const login = Array.from(bits.slice(0, 32), (x) => x.toString(16).padStart(2, '0')).join('');
  bits.fill(0);
  return { login, key };
}
export async function seal(raw, key) {
  const plain = new TextEncoder().encode(raw);
  if (plain.length > 8388608) throw Error('备份超过 8 MB，请先导出本地文件。');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const text = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  const out = new Uint8Array(12 + text.length);
  out.set(iv);
  out.set(text, 12);
  return 'v1.' + pack(out);
}
export async function unseal(raw, key) {
  if (typeof raw !== 'string' || !raw.startsWith('v1.') || raw.length > 12 * 1024 * 1024)
    throw Error('无法识别这份同步数据。');
  try {
    // Avoid creating an intermediate array of millions of one-character strings
    // when opening a large backup in a mobile WebView.
    const binary = atob(raw.slice(3));
    if (binary.length > 8388608 + 28 || binary.length < 28) throw Error();
    const data = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) data[i] = binary.charCodeAt(i);
    return new TextDecoder().decode(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: data.slice(0, 12) }, key, data.slice(12)),
    );
  } catch {
    throw Error('无法验证远端备份，未合并。请核对服务地址、账号和密码。');
  }
}
export function createSyncPanel({
  h,
  backup,
  restore,
  main = globalThis.document.querySelector('main'),
}) {
  const document = main.ownerDocument;
  const window = document.defaultView;

  let current, controller, expiry;
  function forget() {
    clearTimeout(expiry);
    current = null;
  }

  function page() {
    if (current?.expires <= Date.now()) forget();
    return `<section class="scene studio"><a class="text-link" href="#/journal">← 我的学习</a><p class="overline">SYNC　 /　可选服务</p><h1>在其他设备继续读</h1>
  <p>在受信任的同步服务上登录同一账号。登录不会自动上传。手动同步会合并本机所有笔记、收藏、已读进度和复习日期，也会合并此前从其他账号导入的记录。分析原文、画像设置、草稿与 AI 密钥不会上传。</p>
  <div class="studio-box">
  ${
    current
      ? `<h2>${h(current.name)}</h2><p>${h(current.base)}</p><p>合并会保留两端的记录。已在一台设备删除的内容可能从另一端恢复。如需彻底删除，请在所有设备上移除记录，清空远端后再同步。</p><div class="flow"><button class="button primary" data-sync="merge">合并两端并同步</button><button class="outline" data-sync="logout">退出账号</button></div><details><summary>管理远端备份</summary><p>清除远端不会影响本机。下次同步将用本机内容建立新备份。</p><button class="outline" data-sync="erase">清空远端备份</button></details>`
      : `<form id="sync-form" autocomplete="off">
  <label>同步服务地址<input name="url" type="url" placeholder="https://你的域名/atlas-sync" required></label>
  <label>账号<input name="name" required minlength="3" maxlength="40" autocapitalize="none" placeholder="3 至 40 位英文、数字、短横线或下划线"></label>
  <label>密码<input name="password" type="password" minlength="12" maxlength="160" autocomplete="off" required placeholder="至少 12 位，请妥善保管"></label>
  <label>注册邀请码（登录时留空）<input type="password" autocomplete="off" name="invite"></label>
  <div class="flow"><button class="button primary" type="submit" value="login">登录</button><button class="outline" type="submit" value="register">注册并登录</button></div></form>`
  }
  <p id="sync-status" role="status"></p></div>
  <details class="studio-box"><summary>没有服务地址？</summary><p>可继续在“我的学习”中导出和导入 JSON 文件。若自行托管，请使用源码包中的 server/sync.mjs，通过 HTTPS 代理并设置注册邀请码。普通文件下载站无法用作账号服务。</p><p>不同设备须填写相同服务地址。密码与服务地址用于生成本地加密密钥，遗失密码后无法恢复备份。登录凭据只在本次会话中保留，登录 30 分钟后需重新验证。退出会保留本机记录。</p></details></section>`;
  }
  const replace = (msg) => {
    main.innerHTML = page();
    document.getElementById('sync-status').textContent = msg;
  };

  async function handle(action, form) {
    if (controller) return;
    const s = document.getElementById('sync-status');
    const ctl = (controller = new AbortController());
    const timer = setTimeout(() => ctl.abort(), 50000);
    const active = () => {
      if (ctl.signal.aborted) throw new DOMException('Cancelled', 'AbortError');
      return s.isConnected;
    };
    const call = (params) => post(current.base, params, current.token, ctl.signal);
    const buttons = [...s.parentElement.querySelectorAll('button')];
    buttons.forEach((b) => (b.disabled = true));
    let restored = '';
    try {
      if (form) {
        const data = new window.FormData(form);
        const base = serviceURL(data.get('url').trim());
        const name = data.get('name').trim().toLowerCase();
        if (!/^[a-z0-9_-]{3,40}$/.test(name) || data.get('password').length < 12)
          throw Error('请检查账号格式和密码长度。');
        const invite = data.get('invite');
        if (action === 'register' && !invite) throw Error('请填写服务管理员提供的邀请码。');
        s.textContent = '正在验证账号…';
        const { login, key } = await credentials(name, data.get('password'), base);
        if (!active()) return;
        const { token } = await post(
          base,
          { action, name, password: login, ...(action === 'register' ? { invite } : {}) },
          null,
          ctl.signal,
        );
        if (typeof token !== 'string' || !/^[a-f0-9]{64}$/.test(token))
          throw Error('请检查同步服务地址。');
        if (active()) {
          current = { base, name, token, key, expires: Date.now() + 1800000 };
          expiry = setTimeout(() => {
            forget();
            if (main.querySelector('[data-sync="logout"]')) {
              controller?.abort();
              controller = null;
              replace('登录已过期，请重新验证。');
            }
          }, 1800000);
          expiry.unref?.();
          replace('已登录。还没有传送学习记录。');
        }
        return;
      }
      if (!current || current.expires <= Date.now()) {
        forget();
        replace('登录已过期，请重新验证。');
        return;
      }
      if (action === 'logout') {
        const { base, token } = current;
        forget();
        replace('已在本机退出。');
        controller = null;
        await post(base, { action: 'logout' }, token, ctl.signal).catch(() => {});
        return;
      }
      s.textContent = '正在检查备份版本…';
      const remote = await call({ action: 'read' });
      if (!active()) return;
      if (!Number.isSafeInteger(remote.revision) || remote.revision < 0)
        throw Error('备份版本无效。');
      if (action === 'erase') {
        if (!window.confirm('确定永久清空该账号的远端备份？本机记录会保留。')) {
          s.textContent = '已取消。';
          return;
        }
        const out = await call({ action: 'write', revision: remote.revision, backup: null });
        if (out?.revision !== remote.revision + 1) throw Error('未确认清除，请重试。');
        s.textContent = '已清空远端备份。';
        return;
      }
      if (action !== 'merge') return;

      if (remote.backup !== null) {
        const raw = await unseal(remote.backup, current.key);
        if (!active()) return;
        restored = restore(raw);
      }
      const sealed = await seal(backup(), current.key);
      if (!active()) return;
      const out = await call({ action: 'write', backup: sealed, revision: remote.revision });
      if (out.revision !== remote.revision + 1) throw Error('未确认写入，请再次同步。');
      s.textContent = '同步成功 · 第 ' + out.revision + ' 版。' + restored;
    } catch (err) {
      if (err.name === 'AbortError') s.textContent = '连接超时，请重新操作。';
      else if (err.name === 'TypeError') s.textContent = '请检查服务地址、网络和跨域设置。';
      else s.textContent = err.message + (current ? ' 如登录已过期，请退出并重新登录。' : '');
      if (restored) s.textContent = '本机' + restored + ' 远端保存未确认。' + s.textContent;
    } finally {
      clearTimeout(timer);
      buttons.forEach((b) => (b.disabled = false));
      if (controller === ctl) controller = null;
    }
  }
  main.addEventListener('submit', (e) => {
    if (e.target.id === 'sync-form') {
      e.preventDefault();
      handle(e.submitter?.value || 'login', e.target);
    }
  });
  main.addEventListener('click', (e) => {
    const cmd = e.target.closest('[data-sync]');
    if (cmd) handle(cmd.dataset.sync);
  });
  return {
    page,
    leave() {
      controller?.abort();
      controller = null;
    },
  };
}
