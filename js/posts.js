/* posts.js — 釣果・仕掛け・レシピの一覧／登録／詳細 */
(function () {
  'use strict';
  const App = window.App;
  const { $, $$, esc } = App;

  const WEATHER = ['晴れ', '曇り', '雨', '小雨', '雪', '強風', '霧'];
  const TIDES = ['大潮', '中潮', '小潮', '長潮', '若潮', '不明'];

  const DEF = {
    catch: {
      route: 'catches', heading: '🐟 釣果記録', icon: '🐟', addLabel: '釣果を記録',
      titleOf: c => c.fish || '魚種未入力',
      subOf: c => [App.fmtDate(c.datetime, true), c.size ? c.size + 'cm' : '', c.count ? c.count + '匹' : '', c.tide, c.weather].filter(Boolean).join('・'),
      image: 'photoFileId', imageInput: 'photoBase64',
      fields: [
        { name: 'pointId', label: 'ポイント', type: 'point' },
        { name: 'datetime', label: '日時', type: 'datetime-local', required: true },
        { name: 'photo', label: '写真', type: 'image' },
        { name: 'fish', label: '魚種', type: 'text', placeholder: '例：マアジ', required: true },
        { name: 'size', label: 'サイズ（cm）', type: 'number', step: '0.1' },
        { name: 'count', label: '匹数', type: 'number' },
        { name: 'weather', label: '天気', type: 'select', options: WEATHER },
        { name: 'tide', label: '潮回り', type: 'select', options: TIDES },
        { name: 'tackle', label: '仕掛け', type: 'text', placeholder: '例：サビキ 6号', voice: true },
        { name: 'bait', label: 'エサ', type: 'text', placeholder: '例：アミエビ', voice: true },
        { name: 'memo', label: 'メモ', type: 'textarea', voice: true, placeholder: '釣れた時間帯、棚、風向きなど' }
      ],
      detail: [['datetime', '日時'], ['fish', '魚種'], ['size', 'サイズ(cm)'], ['count', '匹数'], ['weather', '天気'], ['tide', '潮回り'], ['tackle', '仕掛け'], ['bait', 'エサ'], ['memo', 'メモ']],
      speech: c => `${c.fish}。${c.size ? c.size + 'センチ、' : ''}${c.count ? c.count + '匹。' : ''}${c.tackle ? '仕掛けは' + c.tackle + '。' : ''}${c.bait ? 'エサは' + c.bait + '。' : ''}${c.memo || ''}`
    },
    tackle: {
      route: 'tackle', heading: '🪝 仕掛け知識', icon: '🪝', addLabel: '仕掛けを投稿',
      intro: 'ベテランの知恵を残そう。図解の写真を添えると伝わりやすくなります。AIが初心者向けの要約と用語解説を付けます。',
      titleOf: t => t.title, subOf: t => '対象魚：' + (t.targetFish || '—'),
      image: 'imageFileId', imageInput: 'imageBase64',
      fields: [
        { name: 'title', label: 'タイトル', type: 'text', required: true, placeholder: '例：堤防のウキフカセ（クロダイ）' },
        { name: 'targetFish', label: '対象魚', type: 'text', placeholder: '例：クロダイ' },
        { name: 'photo', label: '仕掛けの図解（写真・手書きの図）', type: 'image' },
        { name: 'body', label: '仕掛けの説明（図解をテキストで）', type: 'textarea', voice: true, rows: 7, placeholder: '道糸 3号 → ウキ止め → 円錐ウキ B → からまん棒 → サルカン → ハリス 1.5号 2ヒロ → チヌ針 2号' },
        { name: 'tips', label: 'コツ', type: 'textarea', voice: true, placeholder: 'マキエと付けエサを同調させる…' }
      ],
      detail: [['targetFish', '対象魚'], ['body', '仕掛け'], ['tips', 'コツ']],
      speech: t => `${t.title}。対象魚は${t.targetFish || '指定なし'}。${t.body || ''}。コツ。${t.tips || ''}${t.aiSummary ? '。初心者向けの要約。' + t.aiSummary : ''}`
    },
    recipe: {
      route: 'recipes', heading: '🍳 キャンプ飯レシピ', icon: '🍳', addLabel: 'レシピを投稿',
      intro: '若い世代のアイデアを共有しよう。釣った魚を使うアレンジも書いてみてください。',
      titleOf: r => r.title, subOf: r => '道具：' + (r.tools || '—'),
      image: 'imageFileId', imageInput: 'imageBase64',
      fields: [
        { name: 'title', label: '料理名', type: 'text', required: true, placeholder: '例：メスティンでアジの炊き込みご飯' },
        { name: 'photo', label: '写真', type: 'image' },
        { name: 'ingredients', label: '材料', type: 'textarea', voice: true, placeholder: '米 1合\nアジ 2匹\n醤油 大さじ1…' },
        { name: 'steps', label: '手順', type: 'textarea', voice: true, rows: 7, placeholder: '1. 米を30分浸水\n2. …' },
        { name: 'tools', label: '調理器具', type: 'text', voice: true, placeholder: '例：メスティン、シングルバーナー' },
        { name: 'fishArrange', label: '釣った魚を使う場合のアレンジ', type: 'textarea', voice: true }
      ],
      detail: [['ingredients', '材料'], ['steps', '手順'], ['tools', '調理器具'], ['fishArrange', '魚アレンジ']],
      speech: r => `${r.title}。材料。${r.ingredients || ''}。手順。${r.steps || ''}${r.fishArrange ? '。釣った魚を使うアレンジ。' + r.fishArrange : ''}`
    }
  };

  /* ---------- 一覧 ---------- */
  function listView(type) {
    const d = DEF[type];
    return async (el) => {
      el.innerHTML = `
        <h2>${d.heading}</h2>
        ${d.intro ? `<p class="hint">${d.intro}</p>` : ''}
        <a class="btn small" href="#/import">📥 写真・Web記事から登録</a>
        <div class="tabs" role="tablist">
          <button data-scope="mine" class="active">自分の投稿</button>
          <button data-scope="others">みんなの投稿</button>
        </div>
        <div class="row"><input type="search" id="post-q" class="grow" placeholder="キーワードで探す" aria-label="キーワード"><button class="btn small" id="post-search">検索</button></div>
        <div id="post-list"><p class="hint">読み込み中…</p></div>
        <button class="fab" id="post-add" aria-label="${d.addLabel}">＋</button>`;
      let scope = 'mine';
      const load = async () => {
        try {
          const r = await App.api('listItems', { type: type, scope: scope, q: $('#post-q').value }, { silent: true });
          $('#post-list').innerHTML = r.items.length ? r.items.map((it, i) => card(type, it, i < 12)).join('') : `<p class="empty">${scope === 'mine' ? 'まだ投稿がありません。右下の＋から' + d.addLabel + 'しましょう。' : '見られる投稿はまだありません。'}</p>`;
          App.fillImages($('#post-list'));
        } catch (e) { App.err(e); }
      };
      $$('.tabs button', el).forEach(b => b.addEventListener('click', () => {
        $$('.tabs button', el).forEach(x => x.classList.toggle('active', x === b));
        scope = b.dataset.scope; load();
      }));
      $('#post-search').addEventListener('click', load);
      $('#post-q').addEventListener('keydown', e => { if (e.key === 'Enter') load(); });
      $('#post-add').addEventListener('click', () => openForm(type, {}, load));
      $('#post-list').addEventListener('click', e => {
        const c = e.target.closest('[data-item]');
        if (c) openDetail(type, c.dataset.item, load);
      });
      load();
    };
  }
  function card(type, it, withImg) {
    const d = DEF[type];
    const fid = it[d.image];
    return `<article class="card clickable" data-item="${esc(it.id)}" tabindex="0">
      ${fid && withImg ? `<img class="card-thumb" data-file="${esc(fid)}" alt="">` : ''}
      <h3>${d.icon} ${esc(d.titleOf(it))}</h3>
      <div class="meta">${esc(d.subOf(it))}</div>
      <div class="row between"><span class="meta">${esc(it.ownerNickname)}・👍${it.likeCount}・💬${it.commentCount}</span>${App.visBadge(it.visibility)}</div>
    </article>`;
  }

  /* ---------- 登録・編集フォーム ---------- */
  /**
   * @param opts.photo  事前に読み込んだ写真（dataURL）
   * @param opts.banner フォーム上部に出すHTML（AIチェック結果など）
   */
  async function openForm(type, item, done, opts) {
    const d = DEF[type];
    opts = opts || {};
    item = Object.assign({}, item || {});
    const isNew = !item.id;
    if (type === 'catch' && isNew) {
      item.datetime = item.datetime || App.localDateTime();
      item.tide = item.tide || App.Tide.tideName(item.datetime.slice(0, 10)).name;
    }
    let points = [];
    if (type === 'catch') {
      try { points = (await App.api('listItems', { type: 'point', scope: 'visible' }, { silent: true })).items; } catch (e) {}
    }
    const field = (f) => {
      const v = item[f.name] == null ? '' : item[f.name];
      const req = f.required ? 'required' : '';
      const voice = f.voice ? 'data-voice' : '';
      if (f.type === 'textarea') return `<label>${f.label}<textarea name="${f.name}" rows="${f.rows || 4}" ${voice} ${req} placeholder="${esc(f.placeholder || '')}">${esc(v)}</textarea></label>`;
      if (f.type === 'select') return `<label>${f.label}<select name="${f.name}"><option value="">選んでください</option>${f.options.map(o => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select></label>`;
      if (f.type === 'point') return `<label>${f.label}<select name="pointId"><option value="">（ポイントを指定しない）</option>${points.map(p => `<option value="${esc(p.id)}" ${p.id === v ? 'selected' : ''}>${esc(p.name)}（${esc(p.type)}${p.isMine ? '' : '・' + esc(p.ownerNickname)}）</option>`).join('')}</select></label>`;
      if (f.type === 'image') return `<label>${f.label}<input type="file" accept="image/*" capture="environment" class="f-photo"></label>
        <img class="card-thumb f-preview" ${item[d.image] ? `data-file="${esc(item[d.image])}"` : 'hidden'} alt="プレビュー">
        ${type === 'catch' ? '<button type="button" class="btn small forest f-ai-fish" hidden>🤖 写真から魚種を推定</button><div class="f-ai-out"></div>' : ''}`;
      const val = f.type === 'datetime-local' ? String(v).slice(0, 16) : v;
      return `<label>${f.label}<input type="${f.type}" name="${f.name}" value="${esc(val)}" ${f.step ? 'step="' + f.step + '"' : ''} ${voice} ${req} placeholder="${esc(f.placeholder || '')}" ${f.type === 'number' ? 'inputmode="decimal" min="0"' : ''}></label>`;
    };
    App.modal(`
      <h2>${d.icon} ${isNew ? d.addLabel : '編集'}</h2>
      ${opts.banner || ''}
      <form id="post-form">
        ${d.fields.map(field).join('')}
        <label>出典・参考（任意）<input name="source" maxlength="500" value="${esc(item.source || '')}" placeholder="記事のURLやサイト名など"></label>
        <div id="pf-vis"></div>
        <button class="btn primary block" type="submit">保存する</button>
      </form>`, async (root) => {
      App.Voice.attach(root);
      App.fillImages(root);
      const vis = await App.VisEditor.render($('#pf-vis', root), item);
      let photo = opts.photo || null;
      if (photo) {
        const pv = $('.f-preview', root);
        if (pv) { pv.removeAttribute('data-file'); pv.src = photo; pv.hidden = false; }
        const ab = $('.f-ai-fish', root);
        if (ab) ab.hidden = false;
      }
      const confirmBox = $('.import-confirm', root);
      const fileInput = $('.f-photo', root);
      if (fileInput) fileInput.addEventListener('change', async () => {
        const f = fileInput.files[0];
        if (!f) return;
        try {
          photo = await App.resizeImage(f);
          const pv = $('.f-preview', root);
          pv.src = photo; pv.hidden = false;
          const aiBtn = $('.f-ai-fish', root);
          if (aiBtn) aiBtn.hidden = false;
        } catch (e) { App.err(e); }
      });
      const aiBtn = $('.f-ai-fish', root);
      if (aiBtn) aiBtn.addEventListener('click', async () => {
        if (!photo) return;
        try {
          const r = await App.ai('fishPhoto', { image: photo }, { loadingText: 'AIが写真を見ています…' });
          const g = r.data || {};
          const out = $('.f-ai-out', root);
          if (!g.fish) { out.innerHTML = App.aiBox(g.note || '魚を見つけられませんでした。', 'AIの推定'); return; }
          out.innerHTML = App.aiBox(`推定：${g.fish}（確からしさ：${g.confidence || '—'}）\n${g.candidates && g.candidates.length ? '他の候補：' + g.candidates.join('、') + '\n' : ''}${g.note || ''}\n※AIによる推定です。違っていたら魚種を直してください。`, 'AIの魚種推定（推定です）');
          const fishInput = $('[name=fish]', root);
          if (!fishInput.value) fishInput.value = g.fish;
          const sizeInput = $('[name=size]', root);
          if (sizeInput && !sizeInput.value && g.sizeCm) sizeInput.value = g.sizeCm;
          item.aiFish = g.fish + '（' + (g.confidence || '') + '）';
        } catch (e) { App.err(e); }
      });
      const dt = $('[name=datetime]', root);
      if (dt) dt.addEventListener('change', () => {
        const sel = $('[name=tide]', root);
        if (sel) sel.value = App.Tide.tideName(dt.value.slice(0, 10)).name;
      });
      $('#post-form', root).addEventListener('submit', async (e) => {
        e.preventDefault();
        App.Voice.stop();
        if (confirmBox && !confirmBox.checked) return App.toast('AIのチェック結果を確認して、チェックを付けてください', true);
        const fd = new FormData(e.target);
        const data = { id: item.id, source: fd.get('source') || '' };
        d.fields.forEach(f => { if (f.type !== 'image') data[f.name] = fd.get(f.name) || ''; });
        if (type === 'catch' && data.datetime) data.datetime = new Date(data.datetime).toISOString();
        if (item.aiFish) data.aiFish = item.aiFish;
        if (photo) data[d.imageInput] = photo;
        try {
          const r = await App.api('saveItem', { type: type, item: data, share: vis.get() }, { loadingText: '保存中…' });
          App.toast('保存しました');
          App.closeModal();
          if (done) done();
          openDetail(type, r.id, done);
        } catch (err) { App.err(err); }
      });
    });
  }

  /* ---------- 詳細 ---------- */
  async function openDetail(type, id, onChange) {
    const d = DEF[type];
    let data;
    try { data = await App.api('getItem', { type: type, id: id }); }
    catch (e) {
      if (e.code === 'FORBIDDEN') return App.modal('<h2>🔒 見る権限がありません</h2><p>この投稿は限定公開または非公開です。投稿者に公開してもらうよう頼んでみてください。</p>');
      return App.err(e);
    }
    const it = data.item;
    const reopen = () => openDetail(type, id, onChange);
    const val = (k) => k === 'datetime' ? App.fmtDate(it[k], true) : it[k];
    App.modal(`
      <h2>${d.icon} ${esc(d.titleOf(it))}</h2>
      <p class="meta">${esc(it.ownerNickname)}・${App.fmtDate(it.updatedAt)} ${App.visBadge(it.visibility)}</p>
      ${it[d.image] ? `<img class="card-thumb" style="max-height:420px;object-fit:contain" data-file="${esc(it[d.image])}" alt="${esc(d.titleOf(it))}">` : ''}
      <dl class="kv">${d.detail.filter(([k]) => it[k] !== '' && it[k] != null).map(([k, l]) => `<dt>${l}</dt><dd>${esc(val(k))}</dd>`).join('')}</dl>
      ${type === 'catch' && it.aiFish ? `<p class="hint">🤖 AI推定：${esc(it.aiFish)}（推定）</p>` : ''}
      ${it.source ? `<p class="source-note">📰 出典・参考：${/^https?:\/\//.test(it.source) ? `<a href="${esc(it.source)}" target="_blank" rel="noopener">${esc(it.source)}</a>` : esc(it.source)}</p>` : ''}
      ${type === 'catch' && it.pointId ? `<button class="btn small" id="pd-point">📍 ポイントを見る</button>` : ''}
      <div class="tts-bar" id="pd-tts"></div>
      <div id="pd-ai">${it.aiSummary ? App.aiBox(it.aiSummary, 'AIの初心者向け要約・用語解説（参考情報）') : ''}</div>
      <div class="actions" id="pd-ai-actions"></div>
      ${App.Share.html(type, it.id, d.titleOf(it), it.visibility)}
      ${App.Social.html(type, it, data.comments)}
      ${it.isMine ? `<div class="actions"><button class="btn" id="pd-edit">✏️ 編集</button><button class="btn" id="pd-share">🔒 公開設定</button><button class="btn danger" id="pd-del">🗑 削除</button></div>` : ''}
    `, (root) => {
      App.fillImages(root);
      $('#pd-tts', root).appendChild(App.TTS.button(() => d.speech(it), type === 'recipe' ? '🔊 レシピ手順を読み上げ' : type === 'tackle' ? '🔊 仕掛け解説を読み上げ' : '🔊 読み上げ'));
      App.Share.bind(root);
      App.Social.bind(root, reopen);
      const acts = $('#pd-ai-actions', root);
      if (type === 'tackle') {
        const b = document.createElement('button');
        b.className = 'btn small forest';
        b.textContent = it.aiSummary ? '🤖 AI要約を作り直す' : '🤖 初心者向けの要約と用語解説を作る';
        b.addEventListener('click', async () => {
          try {
            const r = await App.ai('tackleSummary', { title: it.title, targetFish: it.targetFish, body: it.body, tips: it.tips });
            it.aiSummary = r.text;
            $('#pd-ai', root).innerHTML = App.aiBox(r.text, 'AIの初心者向け要約・用語解説（参考情報）');
            if (it.isMine) await App.api('saveItem', { type: 'tackle', item: { id: it.id, aiSummary: r.text } }, { silent: true });
          } catch (e) { App.err(e); }
        });
        acts.appendChild(b);
      }
      if (type === 'catch' && it.fish) {
        const b = document.createElement('button');
        b.className = 'btn small forest';
        b.textContent = '🍳 「' + it.fish + '」に合うキャンプ飯をAIに聞く';
        b.addEventListener('click', async () => {
          try {
            const r = await App.ai('recipeSuggest', { fish: it.fish, size: it.size ? it.size + 'cm' : '', count: it.count || 1 });
            $('#pd-ai', root).innerHTML = App.aiBox(r.text, 'AIのキャンプ飯提案（参考情報）');
            $('#pd-ai', root).appendChild(App.TTS.button(r.text));
          } catch (e) { App.err(e); }
        });
        acts.appendChild(b);
      }
      const pp = $('#pd-point', root);
      if (pp) pp.addEventListener('click', () => App.MapView.openPointDetail(it.pointId));
      if (it.isMine) {
        $('#pd-edit', root).addEventListener('click', () => openForm(type, it, onChange));
        $('#pd-share', root).addEventListener('click', () => App.Manage.openShareDialog(type, it, reopen));
        $('#pd-del', root).addEventListener('click', async () => {
          if (!(await App.confirm('削除しますか？（元に戻せません）'))) return;
          try { await App.api('deleteItem', { type: type, id: it.id }); App.toast('削除しました'); App.closeModal(); if (onChange) onChange(); } catch (e) { App.err(e); }
        });
      }
    });
  }

  App.route('catches', listView('catch'));
  App.route('tackle', listView('tackle'));
  App.route('recipes', listView('recipe'));

  /* 共有リンク #/view/type/id */
  App.route('view', async (el, args) => {
    const type = args[0], id = args[1];
    const target = { point: 'map', catch: 'catches', tackle: 'tackle', recipe: 'recipes' }[type] || 'map';
    await App.views[target](el, []);
    if (type === 'point') App.MapView.openPointDetail(id);
    else if (DEF[type]) openDetail(type, id);
  });

  App.Posts = { openForm: openForm, openDetail: openDetail, DEF: DEF, card: card };
})();
