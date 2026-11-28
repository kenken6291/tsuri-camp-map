/* import.js — 情報登録：写真・Webのニュース/記事・テキストから、AIが読み取り＆内容チェックして登録 */
(function () {
  'use strict';
  const App = window.App;
  const { $, $$, esc } = App;

  const TARGETS = { auto: '🤖 おまかせ（AIが判断）', catch: '🐟 釣果', tackle: '🪝 仕掛け', recipe: '🍳 キャンプ飯レシピ', point: '📍 ポイント' };
  const LEVEL = {
    ok: { cls: 'check-ok', label: '✅ 問題は見つかりませんでした' },
    caution: { cls: 'check-caution', label: '⚠️ 注意が必要な点があります' },
    ng: { cls: 'check-ng', label: '⛔ このまま登録するのはおすすめできません' }
  };

  App.route('import', (el) => {
    el.innerHTML = `
      <h2>📥 情報登録（写真・Web記事から）</h2>
      <p class="hint">写真やWebのニュース・記事から、AIが内容を読み取って登録フォームに入れます。登録前にAIが内容チェック（安全・ルール・個人情報・転載など）をします。最後は必ずご自身で確認してから保存してください。</p>
      <div class="tabs" id="im-tabs">
        <button data-src="photo" class="active">📷 写真から</button>
        <button data-src="url">📰 Web記事から</button>
        <button data-src="text">📝 テキスト貼り付け</button>
      </div>
      <section class="card" data-pane="photo">
        <label>写真（釣果、仕掛けの図、レシピのメモ、釣り場の看板、新聞の切り抜きなど）<input type="file" accept="image/*" id="im-photo"></label>
        <img id="im-preview" class="card-thumb" hidden alt="プレビュー">
        <label>補足（任意）<textarea id="im-photo-note" data-voice rows="2" placeholder="例：昨日○○港で釣れた。仕掛けはサビキ"></textarea></label>
      </section>
      <section class="card" data-pane="url" hidden>
        <label>記事のURL<input type="url" id="im-url" inputmode="url" placeholder="https://..."></label>
        <p class="hint">ページを読み込めないサイト（会員制・ログインが必要なページなど）は「テキスト貼り付け」をご利用ください。記事の文章はそのまま写さず、AIが要約して登録します。</p>
      </section>
      <section class="card" data-pane="text" hidden>
        <label>本文<textarea id="im-text" data-voice rows="8" placeholder="記事やメモの本文を貼り付けてください"></textarea></label>
        <label>出典（任意）<input id="im-text-src" placeholder="サイト名やURL"></label>
      </section>
      <label>登録先<select id="im-target">${Object.keys(TARGETS).map(k => `<option value="${k}">${TARGETS[k]}</option>`).join('')}</select></label>
      <button class="btn forest block" id="im-go">🤖 AIで読み取り・内容チェック</button>
      <div id="im-result"></div>`;
    App.Voice.attach(el);
    let src = 'photo', photo = null, last = null;
    $$('#im-tabs button').forEach(b => b.addEventListener('click', () => {
      $$('#im-tabs button').forEach(x => x.classList.toggle('active', x === b));
      src = b.dataset.src;
      $$('[data-pane]', el).forEach(p => { p.hidden = p.dataset.pane !== src; });
    }));
    $('#im-photo').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        photo = await App.resizeImage(f);
        $('#im-preview').src = photo; $('#im-preview').hidden = false;
      } catch (err) { App.err(err); }
    });

    $('#im-go').addEventListener('click', async () => {
      App.Voice.stop();
      const payload = { target: $('#im-target').value };
      let source = '';
      try {
        if (src === 'photo') {
          if (!photo) return App.toast('写真を選んでください', true);
          payload.image = photo;
          payload.text = $('#im-photo-note').value;
        } else if (src === 'url') {
          const url = $('#im-url').value.trim();
          if (!url) return App.toast('URLを入力してください', true);
          const page = await App.api('importFetch', { url: url }, { loadingText: 'ページを読み込み中…' });
          if (!page.text || page.text.length < 30) return App.toast('本文を取り出せませんでした。「テキスト貼り付け」をご利用ください', true);
          payload.text = page.text; payload.title = page.title; payload.url = page.url;
          source = (page.site ? page.site + '「' + page.title + '」 ' : (page.title ? '「' + page.title + '」 ' : '')) + page.url;
        } else {
          const t = $('#im-text').value.trim();
          if (t.length < 10) return App.toast('本文を貼り付けてください', true);
          payload.text = t;
          source = $('#im-text-src').value.trim();
        }
        const r = await App.ai('import', payload, { loadingText: 'AIが読み取り・チェック中…' });
        last = { data: r.data || {}, photo: src === 'photo' ? photo : null, source: source };
        showResult(last);
      } catch (err) { App.err(err); }
    });

    function showResult(res) {
      const d = res.data;
      const type = TARGETS[d.type] && d.type !== 'auto' ? d.type : 'catch';
      const f = d.fields || {};
      const chk = d.check || {};
      const lv = LEVEL[chk.level] || LEVEL.caution;
      const rows = Object.keys(f).filter(k => f[k] !== '' && f[k] != null && !/^(lat|lng)$/.test(k));
      const label = { fish: '魚種', size: 'サイズ', count: '匹数', weather: '天気', tide: '潮回り', datetime: '日時', tackle: '仕掛け', bait: 'エサ', memo: 'メモ', title: 'タイトル', targetFish: '対象魚', body: '説明', tips: 'コツ', ingredients: '材料', steps: '手順', tools: '調理器具', fishArrange: '魚アレンジ', name: '名前', pointType: '種別', placeName: '地名' };
      $('#im-result').innerHTML = `
        <div class="ai-box ${lv.cls}"><span class="ai-label">🤖 AIの内容チェック（参考）</span><b>${lv.label}</b>
${esc(chk.summary || '')}${(chk.issues || []).length ? '\n' + chk.issues.map(i => '・' + esc(i)).join('\n') : ''}</div>
        <div class="card">
          <h3>読み取り結果：${esc(TARGETS[type])} <span class="muted small">（確からしさ：${esc(d.confidence || '—')}）</span></h3>
          <dl class="kv">${rows.map(k => `<dt>${esc(label[k] || k)}</dt><dd>${esc(f[k])}</dd>`).join('') || '<dd>読み取れた項目がありません</dd>'}</dl>
          ${res.source ? `<p class="source-note">📰 出典：<br>${App.sourceHtml(res.source)}</p>` : ''}
          <label>登録先を変える<select id="im-type">${['catch', 'tackle', 'recipe', 'point'].map(k => `<option value="${k}" ${k === type ? 'selected' : ''}>${TARGETS[k]}</option>`).join('')}</select></label>
          <button class="btn primary block" id="im-open" ${chk.level === 'ng' ? '' : ''}>✏️ 内容を確認して登録フォームへ</button>
          ${chk.level === 'ng' ? '<p class="hint">⛔ 問題があると判定されました。内容を直してから登録してください。</p>' : ''}
        </div>`;
      $('#im-open').addEventListener('click', () => openForm($('#im-type').value, res));
    }
  });

  /** AIの結果を各登録フォームに渡す */
  function openForm(type, res) {
    const f = (res.data && res.data.fields) || {};
    const chk = (res.data && res.data.check) || {};
    const lv = LEVEL[chk.level] || LEVEL.caution;
    const banner = `<div class="ai-box ${lv.cls}"><span class="ai-label">🤖 AIが読み取った内容です（必ず確認・修正してください）</span><b>${lv.label}</b>
${esc(chk.summary || '')}${(chk.issues || []).length ? '\n' + chk.issues.map(i => '・' + esc(i)).join('\n') : ''}</div>
      <label style="font-weight:700"><input type="checkbox" class="import-confirm"> 内容とAIのチェック結果を確認しました（記事の文章をそのまま写していません）</label>`;
    const source = res.source || '';
    const opts = { banner: banner, photo: res.photo || null };
    if (type === 'point') {
      const center = (isFinite(Number(f.lat)) && isFinite(Number(f.lng)) && f.lat !== null && f.lng !== null && f.lat !== '') ? [Number(f.lat), Number(f.lng)] : null;
      const memo = [f.memo, f.placeName ? '場所：' + f.placeName : '', f.body].filter(Boolean).join('\n');
      const pointType = (App.MapView.ICON[f.pointType] ? f.pointType : '海');
      App.toast('地図で場所をタップして確定してください');
      App.MapView.startImport({ name: f.name || f.placeName || f.title || '', type: pointType, memo: memo, source: source, precision: 'blur1km' }, opts, center);
      return;
    }
    const item = { source: source };
    if (type === 'catch') {
      Object.assign(item, {
        fish: f.fish || f.targetFish || '', size: String(f.size || '').replace(/[^\d.]/g, ''), count: String(f.count || '').replace(/[^\d]/g, ''),
        weather: f.weather || '', tide: f.tide && f.tide !== '空' ? f.tide : '', tackle: f.tackle || '', bait: f.bait || '',
        memo: [f.memo, f.placeName ? '場所：' + f.placeName : ''].filter(Boolean).join('\n')
      });
      if (/^\d{4}-\d{2}-\d{2}/.test(f.datetime || '')) item.datetime = f.datetime.length === 10 ? f.datetime + 'T12:00' : f.datetime.slice(0, 16);
    }
    if (type === 'tackle') Object.assign(item, { title: f.title || '', targetFish: f.targetFish || f.fish || '', body: f.body || f.tackle || '', tips: f.tips || f.memo || '' });
    if (type === 'recipe') Object.assign(item, { title: f.title || '', ingredients: f.ingredients || '', steps: f.steps || f.body || '', tools: f.tools || '', fishArrange: f.fishArrange || '' });
    App.Posts.openForm(type, item, () => {}, opts);
  }

  App.Import = { openForm: openForm };
})();
