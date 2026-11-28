/* core.js — 共通処理（API通信・画面部品・ユーティリティ） */
(function () {
  'use strict';
  const C = window.CONFIG;
  const App = window.App = {
    user: null,
    token: localStorage.getItem('tcm_token') || '',
    views: {},
    userCache: {},
    groupsCache: null
  };

  /* ---------- 小物 ---------- */
  App.$ = (sel, root) => (root || document).querySelector(sel);
  App.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  App.esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  App.nl2br = (s) => App.esc(s).replace(/\n/g, '<br>');
  /* 出典・参考の表示用HTML：文字列中のURLを1件ずつリンク化（「／」・空白・改行・読点などで区切られた複数URLに対応） */
  App.sourceHtml = (src) => {
    const s = String(src == null ? '' : src).trim();
    if (!s) return '';
    const urlRe = /https?:\/\/[^\s／<>"'「」、，,]+/g;
    const parts = [];
    let last = 0, m;
    while ((m = urlRe.exec(s)) !== null) {
      let url = m[0];
      // 末尾の句読点・閉じ括弧はURLに含めない
      const trail = url.match(/[.。)）\]】』」]+$/);
      if (trail) url = url.slice(0, -trail[0].length);
      const before = s.slice(last, m.index);
      if (before) parts.push({ t: 'text', v: before });
      parts.push({ t: 'url', v: url });
      last = m.index + url.length;
      urlRe.lastIndex = last;
    }
    if (last < s.length) parts.push({ t: 'text', v: s.slice(last) });
    const urls = parts.filter(p => p.t === 'url');
    if (!urls.length) return App.esc(s);
    // 区切り記号だけのテキストは捨て、URLごとに1行で表示
    return parts.map(p => {
      if (p.t === 'url') return `<a href="${App.esc(p.v)}" target="_blank" rel="noopener noreferrer">${App.esc(p.v)}</a>`;
      const t = p.v.replace(/^[\s／\/、，,|｜]+|[\s／\/、，,|｜]+$/g, '');
      return t ? `<span>${App.esc(t)}</span>` : '';
    }).filter(Boolean).join('<br>');
  };
  App.fmtDate = (iso, withTime) => {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return String(iso);
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '/' + p(d.getMonth() + 1) + '/' + p(d.getDate()) + (withTime ? ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) : '');
  };
  App.localDateTime = (d) => {
    d = d || new Date();
    const p = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  };
  App.today = () => App.localDateTime().slice(0, 10);
  App.TYPE_LABEL = { point: 'ポイント', catch: '釣果', tackle: '仕掛け', recipe: 'レシピ' };
  // 公開範囲：非公開／指定した会員のみ／登録者全員／非登録者含む
  App.VIS = ['private', 'limited', 'members', 'anyone'];
  App.VIS_LABEL = { private: '非公開', limited: '指定した会員のみ', members: '登録者全員', anyone: '非登録者含む' };
  App.VIS_ICON = { private: '🔒', limited: '👥', members: '🎣', anyone: '🌏' };
  App.VIS_DESC = {
    private: '自分だけが見られます',
    limited: '選んだ会員・グループだけが見られます',
    members: 'ログインした会員なら誰でも見られます',
    anyone: 'ログインしていない人も、リンクや公開一覧から見られます'
  };
  App.normVis = (v) => v === 'public' ? 'members' : (App.VIS.indexOf(v) >= 0 ? v : 'private');
  App.visBadge = (v) => { v = App.normVis(v); return '<span class="badge ' + v + '">' + App.VIS_ICON[v] + ' ' + App.VIS_LABEL[v] + '</span>'; };

  /* ---------- 設定（localStorage） ---------- */
  const defaults = { aiMode: C.GEMINI.DEFAULT_MODE, thinking: C.GEMINI.DEFAULT_THINKING, voice: 'Kore', ttsStyle: 'normal', bigText: false };
  App.settings = Object.assign({}, defaults, JSON.parse(localStorage.getItem('tcm_settings') || '{}'));
  App.saveSettings = () => {
    localStorage.setItem('tcm_settings', JSON.stringify(App.settings));
    document.documentElement.classList.toggle('big', !!App.settings.bigText);
  };
  document.documentElement.classList.toggle('big', !!App.settings.bigText);

  /** 処理の種類からモデルIDを決める（自動モード対応） */
  App.resolveModel = (task) => {
    const M = C.GEMINI.MODELS;
    const mode = App.settings.aiMode;
    const key = mode === 'auto' ? (C.GEMINI.AUTO_ROUTE[task] || 'hydrogen') : mode;
    return (M[key] || M.hydrogen).id;
  };

  /* ---------- API ---------- */
  App.api = async (action, data, opt) => {
    opt = opt || {};
    if (!opt.silent) App.loading(true, opt.loadingText);
    try {
      const res = await fetch(C.GAS_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' }, // プリフライト回避
        body: JSON.stringify({ action: action, token: App.token, data: data || {} })
      });
      const json = await res.json();
      if (!json.ok) {
        if (json.code === 'AUTH') { App.clearSession(); App.showAuth('login'); }
        if (json.code === 'MUST_CHANGE') App.showAuth('change');
        const err = new Error(json.error || 'エラーが発生しました');
        err.code = json.code;
        throw err;
      }
      return json;
    } catch (e) {
      if (e instanceof TypeError) e.message = '通信できませんでした。電波の良い場所で再度お試しください。';
      throw e;
    } finally {
      if (!opt.silent) App.loading(false);
    }
  };
  App.ai = (task, payload, opt) => App.api('ai', {
    task: task, payload: payload, model: App.resolveModel(task), thinking: App.settings.thinking
  }, Object.assign({ loadingText: 'AIが考えています…' }, opt || {}));

  App.setSession = (token, user) => {
    App.token = token; App.user = user;
    localStorage.setItem('tcm_token', token);
  };
  App.clearSession = () => {
    App.token = ''; App.user = null; App.groupsCache = null;
    localStorage.removeItem('tcm_token');
  };

  /* ---------- 表示部品 ---------- */
  let toastTimer;
  App.toast = (msg, isError) => {
    const t = App.$('#toast');
    t.textContent = msg;
    t.className = 'toast show' + (isError ? ' error' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.className = 'toast'; }, isError ? 5000 : 2800);
  };
  App.err = (e) => {
    // 画面を切り替えた直後に、前の画面の読み込み完了処理が消えた要素を触ったときのエラーは表示しない
    if (e instanceof TypeError && /null|undefined/.test(e.message || '')) { console.warn('[画面切替中のため無視]', e); return; }
    App.toast((e && e.message) || String(e), true);
  };
  let loadingCount = 0;
  App.loading = (on, text) => {
    loadingCount = Math.max(0, loadingCount + (on ? 1 : -1));
    App.$('#loading-text').textContent = text || '読み込み中…';
    App.$('#loading').hidden = loadingCount === 0;
  };
  App.modal = (html, onReady) => {
    const m = App.$('#modal');
    App.$('#modal-body').innerHTML = html;
    m.hidden = false;
    document.body.style.overflow = 'hidden';
    if (onReady) onReady(App.$('#modal-body'));
    const f = App.$('#modal-body h2, #modal-body h3');
    if (f) { f.setAttribute('tabindex', '-1'); f.focus(); }
  };
  App.closeModal = () => {
    App.$('#modal').hidden = true;
    App.$('#modal-body').innerHTML = '';
    document.body.style.overflow = '';
    if (App.Voice) App.Voice.stopAll();
    if (App.TTS) App.TTS.stop();
  };
  App.confirm = (msg) => Promise.resolve(window.confirm(msg));

  /* ---------- ファイル ---------- */
  App.readAsDataURL = (file) => new Promise((ok, ng) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = () => ng(new Error('ファイルを読み込めませんでした'));
    r.readAsDataURL(file);
  });
  /** 画像を長辺 max px に縮小して JPEG の dataURL にする */
  App.resizeImage = (file, max) => new Promise((ok, ng) => {
    max = max || C.IMAGE_MAX_PX;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const s = Math.min(1, max / Math.max(img.width, img.height));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(url);
      ok(cv.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); ng(new Error('画像を読み込めませんでした')); };
    img.src = url;
  });
  /** Drive のファイルを権限チェック付きで取得して img/video に表示 */
  const fileCache = {};
  App.loadFile = async (fileId) => {
    if (!fileId) return null;
    if (fileCache[fileId]) return fileCache[fileId];
    const r = await App.api('getFile', { fileId: fileId }, { silent: true });
    if (r.tooLarge) return (fileCache[fileId] = { previewUrl: r.previewUrl });
    const bin = atob(r.base64);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([buf], { type: r.mime }));
    return (fileCache[fileId] = { url: url, mime: r.mime });
  };
  App.fillImages = (root) => {
    App.$$('img[data-file]', root).forEach(async (img) => {
      try {
        const f = await App.loadFile(img.dataset.file);
        if (f && f.url) img.src = f.url; else img.remove();
      } catch (e) { img.alt = '画像を表示できません'; }
    });
  };

  /* ---------- ユーザー名キャッシュ ---------- */
  App.nicknames = async (ids) => {
    const need = ids.filter(id => id && !App.userCache[id]);
    if (need.length) {
      const r = await App.api('getUsers', { ids: need }, { silent: true });
      r.users.forEach(u => { App.userCache[u.userId] = u.nickname; });
    }
    return ids.map(id => ({ userId: id, nickname: App.userCache[id] || '…' }));
  };
  App.getGroups = async (force) => {
    if (!App.groupsCache || force) App.groupsCache = (await App.api('listGroups', {}, { silent: true })).groups;
    return App.groupsCache;
  };

  /* ---------- ルーター ---------- */
  App.route = (name, render) => { App.views[name] = render; };
  App.go = (hash) => { if (location.hash === hash) App.render(); else location.hash = hash; };
  App.renderSeq = 0;
  App.render = async () => {
    if (!App.user) return;
    const seq = ++App.renderSeq;
    const parts = (location.hash || '#/map').replace(/^#\//, '').split('/');
    const name = parts[0] || 'map';
    const view = App.views[name] || App.views.map;
    App.$$('.bottom-nav a').forEach(a => a.classList.toggle('active', a.dataset.nav === name));
    App.$$('.side-menu a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#/' + name));
    App.$('#side-menu').hidden = true;
    const el = App.$('#view');
    if (App.Voice) App.Voice.stopAll();
    if (App.TTS) App.TTS.stop();
    el.innerHTML = '';
    try { await view(el, parts.slice(1)); }
    catch (e) { if (seq === App.renderSeq) App.err(e); else console.warn('[古い画面の処理を中断]', e); }
    window.scrollTo(0, 0);
  };

  /* ---------- 共有URL ---------- */
  App.shareUrl = (type, id) => C.PUBLIC_URL + '#/view/' + type + '/' + id;
})();
