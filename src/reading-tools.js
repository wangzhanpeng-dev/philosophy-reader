// Store reading preferences separately from the journal, never queries or selected text.
const preferenceKey = 'philosophy-atlas.display.v1',
  resumeKey = 'philosophy-atlas.resume.v1';
const defaults = { theme: 'paper', font: 'original', size: 18, leading: 185, resume: false };
const themes = { paper: '纸白', warm: '暖黄', night: '深色', system: '系统' };
const fonts = { original: '原版', song: '宋体', sans: '黑体' };
const between = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
export function settings(raw) {
  const { theme, font, size, leading, resume } = raw ?? {};
  return {
    theme: typeof theme === 'string' && Object.hasOwn(themes, theme) ? theme : 'paper',
    font: typeof font === 'string' && Object.hasOwn(fonts, font) ? font : 'original',
    size: between(size, 16, 24) ? size : 18,
    leading: between(leading, 150, 220) ? leading : 185,
    resume: resume === true,
  };
}
// History and annotation links are restricted to public, static reading pages.
export const readingRoute = (s) =>
  typeof s === 'string' &&
  /^(?:#\/(?:guides|book|thinker|systems|concepts|view)\/[a-z0-9_-]{1,128}|#\/path\/[a-z0-9_-]{1,80}\/[1-9][0-9]?|#\/topic\/[a-z0-9_-]{1,80}(?:\/[01])?|#\/passages)$/u.test(
    s,
  );
export function createReadingTools({ main, h, state, reader, lookup, announce }) {
  const doc = main.ownerDocument,
    win = doc.defaultView,
    root = doc.documentElement;
  const el = (id) => doc.getElementById(id);
  function read(key) {
    try {
      return JSON.parse(win.localStorage.getItem(key));
    } catch {
      return null;
    }
  }
  let prefs = settings(read(preferenceKey)),
    last = prefs.resume ? read(resumeKey) : null;
  function safeLast(x) {
    return (
      readingRoute(x?.page) &&
      between(x.percent, 0, 100) &&
      typeof x.title === 'string' &&
      x.title.length < 160
    );
  }
  if (!safeLast(last)) last = null;
  let here = '',
    title = '',
    focus = false,
    selection = '',
    timer,
    restore,
    skip = false;
  const launch = el('display-tools'),
    meter = el('read-meter'),
    popup = el('display-panel'),
    action = el('reading-action'),
    os = win.matchMedia?.('(prefers-color-scheme: dark)');
  const toggles = (key, values) =>
    Object.entries(values)
      .map(
        ([value, name]) =>
          `<button type="button" data-pref="${key}" data-value="${value}">${name}</button>`,
      )
      .join('');
  popup.innerHTML = `<div class="rd-top"><h2 id="display-heading">阅读设置</h2><button id="display-close" aria-label="关闭阅读设置">×</button></div>
 <div class="rd-themes" role="group" aria-label="主题">${toggles('theme', themes)}</div>
 <div class="rd-preview"><small>正文预览</small><p>思考从一个好问题开始。</p></div>
 <div class="rd-row"><span>正文字体</span><div role="group" aria-label="正文字体">${toggles('font', fonts)}</div></div>
 <label class="rd-row">字号<input type="range" min="16" max="24" step="1" data-range="size"><output id="rd-size"></output></label>
 <label class="rd-row">行距<input type="range" min="150" max="220" step="5" data-range="leading"><output id="rd-leading"></output></label>
 <label class="rd-history"><input type="checkbox" id="rd-remember">下次从上次读到的地方继续</label>
 <p class="small-note">开启后只在此设备记住最近阅读的一个页面和位置。关闭即清除。选中文段，可查词或写批注。</p>
 <div id="rd-status" role="status"></div><div class="rd-row"><button id="rd-reset" class="text-link">恢复默认</button><button class="button primary" id="rd-focus">沉浸阅读</button></div>`;
  function persist() {
    try {
      if (!prefs.resume) win.localStorage.removeItem(resumeKey);
      win.localStorage.setItem(preferenceKey, JSON.stringify(prefs));
      el('rd-status').textContent = '';
    } catch {
      if (!prefs.resume)
        try {
          win.localStorage.removeItem(preferenceKey);
        } catch {}
      el('rd-status').textContent = '当前设备无法保存设置，本次仍可使用。';
    }
  }
  function paint() {
    root.dataset.theme = prefs.theme === 'system' ? (os?.matches ? 'night' : 'paper') : prefs.theme;
    root.dataset.readFont = prefs.font;
    root.style.setProperty('--read-size', prefs.size + 'px');
    root.style.setProperty('--read-leading', prefs.leading / 100);
    root.classList.toggle('immersed', focus && !!here);
    for (const b of popup.querySelectorAll('[data-pref]'))
      b.setAttribute('aria-pressed', String(prefs[b.dataset.pref] === b.dataset.value));
    for (const input of popup.querySelectorAll('input[data-range]'))
      input.value = prefs[input.dataset.range];
    el('rd-size').value = prefs.size + ' px';
    el('rd-leading').value = (prefs.leading / 100).toFixed(2);
    el('rd-remember').checked = prefs.resume;
    el('rd-focus').hidden = !here;
    el('rd-focus').textContent = focus ? '退出沉浸' : '沉浸阅读';
    el('rd-exit').hidden = !focus || !here;
  }
  const close = () => {
    if (popup.open && popup.close) popup.close();
    else popup.removeAttribute('open');
    launch.focus({ preventScroll: true });
  };
  launch.addEventListener('click', () => {
    dismiss();
    paint();
    if (popup.showModal) popup.showModal();
    else popup.setAttribute('open', '');
  });
  el('display-close').addEventListener('click', close);
  function immersion(on) {
    focus = on;
    paint();
    if (!on) launch.focus({ preventScroll: true });
    else el('rd-exit').focus({ preventScroll: true });
    updateMeter();
  }
  el('rd-exit').addEventListener('click', () => immersion(false));
  popup.addEventListener('click', (e) => {
    if (e.target === popup) {
      const r = popup.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
        close();
      return;
    }
    const b = e.target.closest('button');
    if (!b) return;
    if (b.hasAttribute('data-pref')) prefs[b.dataset.pref] = b.dataset.value;
    else if (b.id === 'rd-reset') {
      prefs = { ...defaults };
      last = null;
      focus = false;
    } else if (b.id === 'rd-focus') {
      close();
      immersion(!focus);
      return;
    } else return;
    persist();
    paint();
    updateMeter();
    updateHome();
  });
  popup.addEventListener('input', (e) => {
    const k = e.target.dataset.range;
    if (k) {
      prefs[k] = Number(e.target.value);
      paint();
      persist();
      updateMeter();
      return;
    }
    if (e.target.id === 'rd-remember') {
      prefs.resume = e.target.checked;
      persist();
      if (prefs.resume) save();
      else {
        last = null;
        clearTimeout(timer);
      }
      updateHome();
    }
  });
  function percent() {
    const total = main.getBoundingClientRect().bottom + win.scrollY - win.innerHeight;
    return total > 10 ? Math.max(0, Math.min(100, Math.round((win.scrollY * 100) / total))) : 0;
  }
  function locationForReading() {
    const side = main.querySelector('button[data-context=topic][aria-pressed=true]')?.dataset.side;
    return here.startsWith('#/topic/') && side
      ? here.split('/').slice(0, 3).join('/') + '/' + side
      : here;
  }
  function save() {
    if (skip || !prefs.resume || !here || here !== win.location.hash) return;
    last = { page: locationForReading(), title, percent: percent() };
    try {
      win.localStorage.setItem(resumeKey, JSON.stringify(last));
    } catch {
      el('rd-status').textContent = '本次阅读位置未能保存。';
    }
  }
  function updateMeter() {
    meter.hidden = !here;
    if (here) meter.firstElementChild.style.width = percent() + '%';
  }
  function updateHome() {
    const home = el('rd-continue');
    if (!home) return;
    home.hidden = !last || !prefs.resume;
    home.innerHTML =
      last && prefs.resume
        ? `<a class="text-link" href="${h(last.page)}">继续阅读 · ${h(last.title)}　${last.percent}% →</a>`
        : '';
  }
  win.addEventListener(
    'scroll',
    () => {
      if (!here || skip) return;
      updateMeter();
      if (prefs.resume) {
        clearTimeout(timer);
        timer = setTimeout(save, 220);
      }
    },
    { passive: true },
  );
  win.addEventListener('pagehide', save);
  win.addEventListener('resize', updateMeter);
  os?.addEventListener?.('change', paint);
  // Capture the old page while it is still visible, before hash navigation.
  doc.addEventListener(
    'click',
    (e) => {
      if (e.target.closest('a[href^="#/"]')) save();
    },
    true,
  );
  function dismiss() {
    action.hidden = true;
    action.innerHTML = '';
    selection = '';
  }
  function selectionTools() {
    if (!here || popup.hasAttribute('open') || action.querySelector('.rd-gloss')) return;
    const s = win.getSelection?.();
    if (!s || s.isCollapsed || !s.rangeCount) {
      dismiss();
      return;
    }
    const r = s.getRangeAt(0);
    if (
      !main.contains(r.commonAncestorContainer) ||
      [s.anchorNode, s.focusNode].some((n) =>
        n?.parentElement?.closest('form,button,input,textarea,.write-note,nav'),
      )
    ) {
      dismiss();
      return;
    }
    const t = String(s).trim().replace(/\s+/gu, ' ');
    if (!t || t.length > 500) {
      dismiss();
      return;
    }
    selection = t;
    action.innerHTML = `<div class="rd-bar"><button data-clip="gloss">查词与观点</button><button data-clip="note">写批注</button><button data-clip="cancel" aria-label="关闭划词工具">×</button></div>`;
    action.hidden = false;
  }
  doc.addEventListener('selectionchange', () => {
    if (here && action.hidden === false && action.contains(doc.activeElement)) return;
    selectionTools();
  });
  action.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) e.preventDefault();
  });
  action.addEventListener('click', (e) => {
    const cmd = e.target.closest('button')?.dataset.clip;
    if (!cmd) return;
    if (cmd === 'note' && here && selection) {
      if (state.annotation && !win.confirm('要用新的选段替换尚未保存的批注吗？')) return;
      state.annotation = { claim: selection, note: '', origin: locationForReading() };
      state.noteDraft = null;
      dismiss();
      win.location.hash = '#/journal/write';
      return;
    }
    if (cmd === 'gloss' && selection) {
      const data = reader.chinese(selection);
      const views = data.views.slice(0, 3).map((x) => x.item);
      const info = data.author?.intro ?? data.work?.intro;
      const lesson = lookup.views.get(main.querySelector('[data-lesson-view]')?.dataset.lessonView);
      const related = lesson && !views.some((v) => v.id === lesson.id);
      const viewLink = (v) =>
        `<article><a class="text-link" href="#/view/${v.id}">${h(lookup.people.get(v.author).name)} · ${h(v.title)} ↗</a><p>${h(v.claim)}</p></article>`;
      action.insertAdjacentHTML(
        'afterbegin',
        `<section class="rd-gloss"><strong>${h(selection.slice(0, 45))}${selection.length > 45 ? '…' : ''}</strong><p class="small-note">${views.length || info ? '本机查到的相关读法' : '未直接匹配选段，试试缩短选中的文字。'}</p>
    ${info ? '<p>' + h(info) + '</p>' : ''}
    ${views.map(viewLink).join('')}
    ${related ? '<p class="category">本课关联观点</p>' + viewLink(lesson) : ''}</section>`,
      );
      action.querySelector('[data-clip=gloss]').hidden = true;
      return;
    }
    dismiss();
    win.getSelection?.()?.removeAllRanges();
  });
  doc.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || popup.hasAttribute('open')) return;
    if (!action.hidden) dismiss();
    else if (focus) immersion(false);
  });
  let targetNote;
  doc.addEventListener('click', (e) => {
    const a = e.target.closest('[data-return-quote]');
    if (a) targetNote = a.closest('.revision')?.querySelector('.annotated-quote')?.textContent;
  });
  function highlight(text) {
    const walker = doc.createTreeWalker(main, 4);
    // Browser selections add line breaks around blocks. Map non-whitespace
    // characters back to text nodes instead of rebuilding HTML around links.
    const needle = text.replace(/\s/gu, '');
    const chunks = [];
    let n,
      full = '';
    while ((n = walker.nextNode())) {
      if (n.parentElement.closest('form,button,nav,.write-note,script,style')) continue;
      const offsets = [];
      for (let i = 0; i < n.length; i++) if (!/\s/u.test(n.data[i])) offsets.push(i);
      if (!offsets.length) continue;
      chunks.push({ node: n, start: full.length, offsets });
      full += n.data.replace(/\s/gu, '');
    }
    const start = full.indexOf(needle),
      end = start + needle.length;
    if (!needle || start < 0) {
      announce.textContent = '已回到出处，未找到完整的连续原句。';
      return;
    }
    let first;
    for (const { node, start: base, offsets } of chunks) {
      const from = Math.max(0, start - base),
        to = Math.min(offsets.length, end - base);
      if (from >= to) continue;
      const range = doc.createRange();
      range.setStart(node, offsets[from]);
      range.setEnd(node, offsets[to - 1] + 1);
      const mark = doc.createElement('mark');
      mark.className = 'rd-found';
      range.surroundContents(mark);
      first ??= mark;
      for (let p = mark.parentElement; p && p !== main; p = p.parentElement)
        if (p.tagName === 'DETAILS') p.open = true;
    }
    first?.scrollIntoView({ block: 'center' });
  }
  function mount() {
    clearTimeout(timer);
    clearTimeout(restore);
    dismiss();
    skip = false;
    if (popup.hasAttribute('open')) close();
    const path = win.location.hash;
    const [, kind, id, side, view, ...rest] = path.split('/');
    const linked =
      kind === 'topic' &&
      !rest.length &&
      lookup.topics.has(id) &&
      ['0', '1'].includes(side) &&
      lookup.views.has(view);
    here =
      (readingRoute(path) || linked) &&
      !main.textContent.startsWith('找不到这个条目') &&
      main.querySelector('h1')
        ? path
        : '';
    title = (main.querySelector('h1')?.textContent || '').trim().slice(0, 120);
    if (!here || /^未找到|^找不到/.test(title)) {
      here = '';
      focus = false;
    }
    main.classList.toggle('rd-page', !!here);
    paint();
    updateMeter();
    updateHome();
    const note = targetNote;
    targetNote = null;
    if (here && (note || prefs.resume) && !linked) {
      skip = true;
      restore = setTimeout(() => {
        if (path !== win.location.hash) return;
        if (note) highlight(note);
        else if (last?.page === locationForReading() && last.percent > 0) {
          const height = main.getBoundingClientRect().bottom + win.scrollY - win.innerHeight;
          if (height > 0) win.scrollTo(0, (height * last.percent) / 100);
        }
        skip = false;
        updateMeter();
        save();
      }, 100);
    }
  }
  paint();
  return { mount, save };
}
