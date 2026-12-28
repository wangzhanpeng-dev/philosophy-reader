(() => {
  'use strict';
  let port;
  let waiting;
  function flush() {
    if (port && waiting) {
      port.postMessage(waiting);
      waiting = null;
    }
  }
  // The host supplies one message port to this document after navigation.
  // There is no generic JavaScript-to-Java API.
  window.addEventListener('message', event => {
    if (event.data !== 'atlas-export' || event.ports.length !== 1) return;
    if (port) port.close();
    port = event.ports[0];
    flush();
  });
  window.atlasSave = (name, text) => {
    if (waiting) return;
    waiting = JSON.stringify({ name, text });
    flush();
    if (waiting) setTimeout(() => {
      if (!waiting) return;
      waiting = null;
      const msg = document.createElement('p');
      msg.id = 'android-notice';
      msg.setAttribute('role', 'alert');
      msg.textContent = '导出未启动，请稍后重试。';
      document.body.append(msg);
      setTimeout(() => msg.remove(), 5000);
    }, 3500);
  };
  const keyboard = () => {
    const input = document.activeElement;
    const editing = input && input.matches('input:not([type=radio]):not([type=file]),textarea');
    document.documentElement.classList.toggle('editing', !!editing && window.innerHeight < 530);
  };
  window.addEventListener('resize', keyboard);
  document.addEventListener('focusin', keyboard);
  document.addEventListener('focusout', () => setTimeout(keyboard, 50));
  document.addEventListener('click', event => {
    const a = event.target.closest('a');
    if (!a) return;
    if (a.getAttribute('href') === location.hash && a.closest('.header-bar')) window.scrollTo(0, 0);
    // A real user navigation allows WebViewClient to hand the URL to Android.
    if (a.protocol === 'https:' || a.protocol === 'http:') {
      if (a.origin !== location.origin) a.target = '_self';
    }
  }, true);
  document.addEventListener('DOMContentLoaded', () => {
    const main = document.getElementById('content');
    if (main && !main.firstElementChild) {
      const note = document.createElement('p');
      note.className = 'blank-state';
      note.textContent = '阅读器未能启动。请更新 Android 系统 WebView 或 Chrome 后重试。';
      main.append(note);
    }
  });
})();
