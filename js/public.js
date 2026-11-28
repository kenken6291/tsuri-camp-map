/* public.js — ログインしていない人向けの閲覧（「非登録者含む」の投稿だけ） */
(function () {
  'use strict';
  const App = window.App;
  const { $, $$, esc } = App;
  const ICON = { point: '📍', catch: '🐟', tackle: '🪝', recipe: '🍳' };
  let miniMap = null;

  function show() {
    if (!$('#modal').hidden) App.closeModal();
    $('#auth-screen').hidden = true;
    $('#app-screen').hidden = true;
    $('#public-screen').hidden = false;
  }

  async function loadFileUrl(fid) {
    const r = await App.api('publicGetFile', { fileId: fid }, { silent: true });
    if (r.tooLarge) return { previewUrl: r.previewUrl };
    const bin = atob(r.base64); const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return { url: URL.createObjectURL(new Blob([u], { type: r.mime })), mime: r.mime };
  }
  function fillImages(root) {
    $$('img[data-pfile]', root).forEach(async (img) => {
      try { const f = await loadFileUrl(img.dataset.pfile); if (f.url) img.src = f.url; else img.remove(); } catch (e) { img.remove(); }
    });
  }
  const titleOf = (type, it) => type === 'point' ? it.name : App.Posts.DEF[type].titleOf(it);
  const subOf = (type, it) => type === 'point' ? it.type : App.Posts.DEF[type].subOf(it);
  const imgOf = (type, it) => type === 'point' ? '' : it[App.Posts.DEF[type].image];

  async function list(type) {
    show();
    type = ICON[type] ? type : 'catch';
    const body = $('#public-body');
    body.innerHTML = `
      <h2>🌏 公開投稿（どなたでも見られます）</h2>
      <p class="hint">会員が「非登録者含む」で公開した投稿です。コメントやいいね、投稿は会員登録（無料）するとできます。</p>
      <div class="tabs">${Object.keys(ICON).map(t => `<button data-t="${t}" class="${t === type ? 'active' : ''}">${ICON[t]} ${App.TYPE_LABEL[t]}</button>`).join('')}</div>
      <div id="pub-list"><p class="hint">読み込み中…</p></div>`;
    $$('.tabs button', body).forEach(b => b.addEventListener('click', () => { location.hash = '#/public/' + b.dataset.t; }));
    try {
      const r = await App.api('publicList', { type: type }, { silent: true });
      const box = $('#pub-list');
      if (!box) return;
      box.innerHTML = r.items.length ? r.items.map((it, i) => `
        <article class="card clickable" data-id="${esc(it.id)}" tabindex="0">
          ${imgOf(type, it) && i < 12 ? `<img class="card-thumb" data-pfile="${esc(imgOf(type, it))}" alt="">` : ''}
          <h3>${ICON[type]} ${esc(titleOf(type, it))}</h3>
          <div class="meta">${esc(subOf(type, it))}</div>
          <div class="meta">${esc(it.ownerNickname)}・👍${it.likeCount}・💬${it.commentCount}</div>
        </article>`).join('') : '<p class="empty">まだ公開投稿はありません。</p>';
      fillImages(box);
      box.onclick = (e) => { const c = e.target.closest('[data-id]'); if (c) location.hash = '#/view/' + type + '/' + c.dataset.id; };
    } catch (e) { App.err(e); }
  }

  async function item(type, id) {
    show();
    const body = $('#public-body');
    body.innerHTML = '<p class="hint">読み込み中…</p>';
    let data;
    try { data = await App.api('publicGetItem', { type: type, id: id }); }
    catch (e) {
      // 会員限定の投稿 → ログイン後に開く
      sessionStorage.setItem('tcm_pending', '#/view/' + type + '/' + id);
      App.showAuth('login');
      App.toast(e.code === 'FORBIDDEN' ? 'この投稿は会員限定です。ログインしてご覧ください' : (e.message || '投稿が見つかりません'), true);
      return;
    }
    const it = data.item;
    let detail = '';
    if (type === 'point') {
      detail = `<dl class="kv"><dt>種別</dt><dd>${esc(it.type)}</dd>${it.memo ? `<dt>メモ</dt><dd>${esc(it.memo)}</dd>` : ''}</dl>
        ${it.locationHidden ? '<p class="hint">位置は非公開です。</p>' : `${it.locationBlurred ? '<p class="notice">位置は約1kmぼかして表示しています。</p>' : ''}<div id="pub-map" style="height:260px;border-radius:12px;border:2px solid #9fb3bc"></div>`}`;
    } else {
      const d = App.Posts.DEF[type];
      detail = `${imgOf(type, it) ? `<img class="card-thumb" style="max-height:420px;object-fit:contain" data-pfile="${esc(imgOf(type, it))}" alt="">` : ''}
        <dl class="kv">${d.detail.filter(([k]) => it[k] !== '' && it[k] != null).map(([k, l]) => `<dt>${l}</dt><dd>${esc(k === 'datetime' ? App.fmtDate(it[k], true) : it[k])}</dd>`).join('')}</dl>
        ${it.aiSummary ? App.aiBox(it.aiSummary, 'AIの初心者向け要約・用語解説（参考情報）') : ''}`;
    }
    body.innerHTML = `
      <p><a href="#/public/${type}">◀ 公開投稿の一覧へ</a></p>
      <article class="card">
        <h2>${ICON[type]} ${esc(titleOf(type, it))}</h2>
        <p class="meta">${esc(App.TYPE_LABEL[type])}・${esc(it.ownerNickname)}・${App.fmtDate(it.updatedAt)} ${App.visBadge(it.visibility)}</p>
        ${detail}
        ${it.source ? `<p class="source-note">📰 出典・参考：<br>${App.sourceHtml(it.source)}</p>` : ''}
        <p class="meta">👍 ${it.likeCount}</p>
      </article>
      <section class="card"><h3>💬 コメント（${data.comments.length}）</h3>
        ${data.comments.map(c => `<div class="comment"><span class="who">${esc(c.nickname)}</span> <span class="muted small">${App.fmtDate(c.createdAt, true)}</span><div>${App.nl2br(c.body)}</div></div>`).join('') || '<p class="hint">まだコメントはありません</p>'}
        <p class="hint">コメント・いいね・読み上げは、会員登録（無料）するとできます。</p>
        <button class="btn primary" id="pub-join">ログイン・新規登録</button>
      </section>
      ${App.Share.html(type, it.id, titleOf(type, it), it.visibility)}`;
    fillImages(body);
    App.Share.bind(body);
    $('#pub-join').addEventListener('click', () => { sessionStorage.setItem('tcm_pending', '#/view/' + type + '/' + id); App.showAuth('login'); });
    if (type === 'point' && !it.locationHidden && it.lat !== '') {
      if (miniMap) { miniMap.remove(); miniMap = null; }
      miniMap = L.map('pub-map').setView([Number(it.lat), Number(it.lng)], it.locationBlurred ? 13 : 15);
      L.tileLayer(window.CONFIG.MAP.tile, { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(miniMap);
      L.marker([Number(it.lat), Number(it.lng)]).addTo(miniMap);
      if (it.locationBlurred) L.circle([Number(it.lat), Number(it.lng)], { radius: 700, color: '#8a5a00', fillOpacity: .08 }).addTo(miniMap);
    }
    window.scrollTo(0, 0);
  }

  /** 未ログイン時のハッシュ処理。対応したら true */
  function route() {
    const h = location.hash || '';
    let m = h.match(/^#\/view\/(point|catch|tackle|recipe)\/([\w-]+)/);
    if (m) { item(m[1], m[2]); return true; }
    m = h.match(/^#\/public(?:\/(\w+))?/);
    if (m) { list(m[1]); return true; }
    return false;
  }

  App.Public = { route: route, list: list, item: item };
})();
