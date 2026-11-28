/* map.js — ポイントマップ（Leaflet + OpenStreetMap）とポイント詳細 */
(function () {
  'use strict';
  const App = window.App;
  const C = window.CONFIG;
  const { $, $$, esc } = App;

  const ICON = { '海': '🌊', '川': '🏞', '湖': '💧', '磯': '🪨', '堤防': '⚓', 'キャンプ場': '⛺' };
  const PREC_LABEL = { exact: '正確な位置', blur1km: '約1kmぼかし', hidden: '非表示' };
  let map = null, layer = null, addMode = false, points = [];
  let pendingImport = null; // 情報登録から来たポイント候補

  function pinIcon(p) {
    return L.divIcon({ className: '', html: `<div class="pin" title="${esc(p.name)}">${ICON[p.type] || '📍'}</div>`, iconSize: [30, 30], iconAnchor: [15, 28] });
  }

  async function loadPoints(scope) {
    const r = await App.api('listItems', { type: 'point', scope: scope }, { silent: true });
    points = r.items;
    return points;
  }

  function paintMarkers(filterType) {
    if (!layer) return;
    layer.clearLayers();
    const list = points.filter(p => p.lat !== '' && p.lat != null && (!filterType || p.type === filterType));
    list.forEach(p => {
      const m = L.marker([Number(p.lat), Number(p.lng)], { icon: pinIcon(p) }).addTo(layer);
      if (p.locationBlurred) L.circle([Number(p.lat), Number(p.lng)], { radius: 700, color: '#8a5a00', weight: 1, fillOpacity: .08 }).addTo(layer);
      m.bindPopup(`<b>${esc(p.name)}</b><br>${esc(p.type)}・${esc(p.ownerNickname)}<br>${App.visBadge(p.visibility)}<br><button class="btn small primary" data-open="${esc(p.id)}">詳しく見る</button>`);
    });
    $('#map-count').textContent = list.length + '件表示' + (points.length > list.length ? '（位置非表示 ' + points.filter(p => p.locationHidden).length + '件）' : '');
  }

  App.route('map', async (el) => {
    el.innerHTML = `
      <h2>🗺 ポイントマップ</h2>
      <div class="map-tools">
        <select id="map-scope" aria-label="表示する範囲"><option value="visible">見られるすべて</option><option value="mine">自分のポイント</option><option value="others">みんなのポイント</option></select>
        <select id="map-type" aria-label="種別"><option value="">すべての種別</option>${Object.keys(ICON).map(t => `<option>${t}</option>`).join('')}</select>
        <button class="btn small" id="btn-locate">📍 現在地</button>
        <span id="map-count" class="muted small"></span>
      </div>
      <div id="map-hint" class="map-hint" hidden>地図をタップして、ポイントの場所を選んでください <button class="btn small" id="btn-add-cancel">やめる</button></div>
      <div id="map"></div>
      <button class="fab" id="btn-add-point" aria-label="ポイントを登録">＋</button>
      <div id="hidden-points"></div>`;
    if (map) { map.remove(); map = null; }
    map = L.map('map', { zoomControl: true }).setView(C.MAP.center, C.MAP.zoom);
    L.tileLayer(C.MAP.tile, { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
    layer = L.layerGroup().addTo(map);
    addMode = false;

    const refresh = async () => {
      try {
        await loadPoints($('#map-scope').value);
        paintMarkers($('#map-type').value);
        const hidden = points.filter(p => p.locationHidden);
        $('#hidden-points').innerHTML = hidden.length ? '<h3>位置非表示のポイント</h3>' + hidden.map(p => `<div class="card clickable" data-open="${esc(p.id)}"><b>${ICON[p.type] || ''} ${esc(p.name)}</b> <span class="meta">${esc(p.ownerNickname)}</span></div>`).join('') : '';
        const withPos = points.filter(p => p.lat !== '' && p.lat != null);
        if (withPos.length && !map._fitted) {
          map.fitBounds(L.latLngBounds(withPos.map(p => [Number(p.lat), Number(p.lng)])).pad(0.2), { maxZoom: 13 });
          map._fitted = true;
        }
      } catch (e) { App.err(e); }
    };
    $('#map-scope').addEventListener('change', refresh);
    $('#map-type').addEventListener('change', () => paintMarkers($('#map-type').value));
    $('#btn-locate').addEventListener('click', () => {
      if (!navigator.geolocation) return App.toast('現在地を取得できません', true);
      navigator.geolocation.getCurrentPosition(
        pos => map.setView([pos.coords.latitude, pos.coords.longitude], 14),
        () => App.toast('現在地を取得できませんでした', true), { enableHighAccuracy: true, timeout: 10000 });
    });
    const setAdd = (on) => {
      addMode = on;
      $('#map-hint').hidden = !on;
      $('#map').style.cursor = on ? 'crosshair' : '';
    };
    $('#btn-add-point').addEventListener('click', () => setAdd(true));
    $('#btn-add-cancel').addEventListener('click', () => setAdd(false));
    map.on('click', (e) => {
      if (!addMode) return;
      setAdd(false);
      if (pendingImport) {
        const pi = pendingImport; pendingImport = null;
        openPointForm(Object.assign({}, pi.item, { lat: e.latlng.lat, lng: e.latlng.lng }), refresh, pi.opts);
      } else openPointForm({ lat: e.latlng.lat, lng: e.latlng.lng }, refresh);
    });
    $('#btn-add-cancel').addEventListener('click', () => { pendingImport = null; });
    if (pendingImport) {
      setAdd(true);
      $('#map-hint').firstChild.textContent = '「' + (pendingImport.item.name || 'ポイント') + '」の場所をタップして確定してください' + (pendingImport.center ? '（AIの推定位置を表示中・要確認）' : '') + ' ';
      if (pendingImport.center) { map.setView(pendingImport.center, 13); map._fitted = true; L.circle(pendingImport.center, { radius: 1500, color: '#2f6b3a', fillOpacity: .08 }).addTo(map); }
    }
    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-open]');
      if (b) openPointDetail(b.dataset.open, refresh);
    });
    map.on('popupopen', (ev) => {
      const b = ev.popup.getElement().querySelector('[data-open]');
      if (b) b.addEventListener('click', () => openPointDetail(b.dataset.open, refresh));
    });
    setTimeout(() => map.invalidateSize(), 200);
    refresh();
  });

  /* ---------- 登録・編集フォーム ---------- */
  async function openPointForm(p, done, opts) {
    opts = opts || {};
    const isNew = !p.id;
    App.modal(`
      <h2>${isNew ? '📍 ポイントを登録' : '✏️ ポイントを編集'}</h2>
      ${opts.banner || ''}
      <form id="point-form">
        <p class="hint">位置：${Number(p.lat).toFixed(5)}, ${Number(p.lng).toFixed(5)}</p>
        <label>ポイント名<input name="name" required maxlength="60" value="${esc(p.name || '')}" placeholder="例：○○港の赤灯台"></label>
        <label>種別<select name="type">${Object.keys(ICON).map(t => `<option ${p.type === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
        <label>メモ（地形・足場・駐車場・トイレなど）<textarea name="memo" data-voice maxlength="3000">${esc(p.memo || '')}</textarea></label>
        <label>出典・参考（任意）<input name="source" maxlength="500" value="${esc(p.source || '')}" placeholder="記事のURLやサイト名など"></label>
        <fieldset><legend>位置の公開範囲（他の人に見せる精度）</legend>
          ${['exact', 'blur1km', 'hidden'].map(v => `<label style="font-weight:400"><input type="radio" name="precision" value="${v}" ${(p.precision || 'blur1km') === v ? 'checked' : ''}> ${PREC_LABEL[v]}${v === 'blur1km' ? '（おすすめ・秘密のポイントを守る）' : ''}</label>`).join('')}
          <p class="hint">自分には常に正確な位置で表示されます。</p>
        </fieldset>
        <div id="pf-vis"></div>
        <button class="btn primary block" type="submit">保存する</button>
      </form>`, async (root) => {
      App.Voice.attach(root);
      const vis = await App.VisEditor.render($('#pf-vis', root), p);
      $('#point-form', root).addEventListener('submit', async (e) => {
        e.preventDefault();
        App.Voice.stop();
        const cb = $('.import-confirm', root);
        if (cb && !cb.checked) return App.toast('AIのチェック結果を確認して、チェックを付けてください', true);
        const fd = new FormData(e.target);
        const item = { id: p.id, lat: p.lat, lng: p.lng, name: fd.get('name'), type: fd.get('type'), memo: fd.get('memo'), precision: fd.get('precision'), source: fd.get('source') || '' };
        try {
          const r = await App.api('saveItem', { type: 'point', item: item, share: vis.get() }, { loadingText: '保存中…' });
          App.toast('保存しました');
          App.closeModal();
          if (done) done();
          openPointDetail(r.id, done);
        } catch (err) { App.err(err); }
      });
    });
  }

  /* ---------- 詳細 ---------- */
  async function openPointDetail(id, onChange) {
    let data;
    try { data = await App.api('getItem', { type: 'point', id: id }); } catch (e) { return App.err(e); }
    const p = data.item;
    const guideText = () => `${p.name}。種別は${p.type}です。${p.memo || ''}`;
    App.modal(`
      <h2>${ICON[p.type] || '📍'} ${esc(p.name)}</h2>
      <p class="meta">${esc(p.type)}・登録：${esc(p.ownerNickname)}・${App.fmtDate(p.updatedAt)} ${App.visBadge(p.visibility)}</p>
      ${p.isMine ? `<p class="hint">位置の公開：${PREC_LABEL[p.precision] || ''}</p>` : (p.locationBlurred ? '<p class="notice">位置は約1kmぼかして表示しています。</p>' : '')}
      ${p.memo ? `<div class="card">${App.nl2br(p.memo)}</div>` : ''}
      ${p.source ? `<p class="source-note">📰 出典・参考：${/^https?:\/\//.test(p.source) ? `<a href="${esc(p.source)}" target="_blank" rel="noopener">${esc(p.source)}</a>` : esc(p.source)}</p>` : ''}
      <div class="tts-bar" id="pd-tts"></div>
      <section class="card" id="pd-video"></section>
      <section class="card" id="pd-tide"></section>
      <section class="card" id="pd-earth"></section>
      <section class="card" id="pd-catches"><h3>🐟 このポイントの釣果</h3><p class="hint">読み込み中…</p></section>
      ${App.Share.html('point', p.id, p.name, p.visibility)}
      ${App.Social.html('point', p, data.comments)}
      ${p.isMine ? `<div class="actions"><button class="btn" id="pd-edit">✏️ 編集</button><button class="btn" id="pd-share">🔒 公開設定</button><button class="btn danger" id="pd-del">🗑 削除</button></div>` : ''}
    `, async (root) => {
      $('#pd-tts', root).appendChild(App.TTS.button(guideText, '🔊 ポイント案内を読み上げ'));
      renderVideo($('#pd-video', root), p, () => openPointDetail(id, onChange));
      App.Tide.render($('#pd-tide', root), p);
      App.Earth.render($('#pd-earth', root), p);
      App.Share.bind(root);
      App.Social.bind(root, () => openPointDetail(id, onChange));
      App.api('listItems', { type: 'catch', scope: 'visible', pointId: p.id }, { silent: true }).then(r => {
        $('#pd-catches', root).innerHTML = '<h3>🐟 このポイントの釣果</h3>' + (r.items.length
          ? r.items.slice(0, 20).map(c => `<div class="card clickable" data-catch="${esc(c.id)}"><b>${esc(c.fish || '魚種未入力')}</b> ${c.size ? esc(c.size) + 'cm' : ''} ${c.count ? '×' + esc(c.count) : ''}<div class="meta">${App.fmtDate(c.datetime, true)}・${esc(c.tide || '')}・${esc(c.ownerNickname)}</div></div>`).join('')
          : '<p class="hint">まだ釣果はありません</p>') +
          `<button class="btn small forest" id="pd-add-catch">＋ ここで釣果を記録</button>`;
        $('#pd-add-catch', root).addEventListener('click', () => App.Posts.openForm('catch', { pointId: p.id }));
        $$('[data-catch]', root).forEach(c => c.addEventListener('click', () => App.Posts.openDetail('catch', c.dataset.catch)));
      }).catch(() => {});
      if (p.isMine) {
        $('#pd-edit', root).addEventListener('click', () => openPointForm(p, onChange));
        $('#pd-share', root).addEventListener('click', () => App.Manage.openShareDialog('point', p, () => openPointDetail(id, onChange)));
        $('#pd-del', root).addEventListener('click', async () => {
          if (!(await App.confirm('このポイントを削除しますか？（コメントや動画も削除されます）'))) return;
          try { await App.api('deleteItem', { type: 'point', id: p.id }); App.toast('削除しました'); App.closeModal(); if (onChange) onChange(); } catch (e) { App.err(e); }
        });
      }
    });
  }

  /* ---------- Earth Studio 動画 ---------- */
  async function renderVideo(box, p, reload) {
    box.innerHTML = '<h3>🎬 空撮映像（Earth Studio）</h3>';
    if (p.videoFileId) {
      const holder = document.createElement('div');
      holder.innerHTML = '<p class="hint">映像を読み込み中…</p>';
      box.appendChild(holder);
      try {
        const f = await App.loadFile(p.videoFileId);
        if (f.url) holder.innerHTML = `<video controls playsinline preload="metadata" src="${f.url}"></video>`;
        else holder.innerHTML = `<iframe class="video-frame" src="${esc(f.previewUrl)}" allow="autoplay" allowfullscreen></iframe><p class="hint">大きな動画のため Drive のプレビューで表示しています（Drive側の共有設定が必要です）。</p>`;
      } catch (e) { holder.innerHTML = '<p class="hint">映像を表示できませんでした。</p>'; }
    } else {
      box.insertAdjacentHTML('beforeend', '<p class="hint">まだ映像はありません。</p>');
    }
    if (!p.isMine) return;
    const up = document.createElement('details');
    up.innerHTML = `<summary class="btn small ghost">⬆ 映像を${p.videoFileId ? '差し替える' : '追加する'}</summary>
      <label>MP4ファイル（${C.VIDEO_MAX_MB}MBまで）<input type="file" accept="video/mp4" class="v-file"></label>
      <p class="hint">または、Drive にアップロード済みの動画のURL（ファイルID）</p>
      <label>DriveのURL<input class="v-url" placeholder="https://drive.google.com/file/d/…/view" value="${esc(p.videoUrl || '')}"></label>
      <button type="button" class="btn small primary v-save">保存</button>`;
    box.appendChild(up);
    $('.v-save', up).addEventListener('click', async () => {
      const file = $('.v-file', up).files[0];
      const url = $('.v-url', up).value.trim();
      const item = { id: p.id, lat: p.lat, lng: p.lng, name: p.name };
      try {
        if (file) {
          if (file.size > C.VIDEO_MAX_MB * 1048576) return App.toast(C.VIDEO_MAX_MB + 'MB以下にしてください（720p・15秒程度がおすすめ）', true);
          item.videoBase64 = await App.readAsDataURL(file);
        } else if (url) item.videoUrl = url;
        else return App.toast('ファイルかURLを指定してください', true);
        // 位置はサーバー側で自分の正確な値を使うため、編集時は元の値を送る
        await App.api('saveItem', { type: 'point', item: item }, { loadingText: '映像をアップロード中…（少し時間がかかります）' });
        App.toast('映像を保存しました');
        reload();
      } catch (e) { App.err(e); }
    });
  }

  /** 情報登録から：地図で場所をタップしてポイントを確定する */
  function startImport(item, opts, center) {
    pendingImport = { item: item, opts: opts, center: center };
    App.closeModal();
    App.go('#/map');
  }

  App.MapView = { openPointDetail: openPointDetail, openPointForm: openPointForm, ICON: ICON, loadPoints: loadPoints, startImport: startImport };
})();
