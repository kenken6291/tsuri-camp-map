/* manage.js — 公開管理（トグル・公開相手・一括変更）とグループ管理 */
(function () {
  'use strict';
  const App = window.App;
  const { $, $$, esc } = App;

  /** 公開設定ダイアログ（どの画面からも使う） */
  function openShareDialog(type, item, done) {
    App.modal(`<h2>🔒 公開設定</h2><p><b>${esc(App.TYPE_LABEL[type])}</b>：${esc(item.name || item.title || item.fish || '')}</p>
      <div id="sd-vis"></div><button class="btn primary block" id="sd-save">保存する</button>`, async (root) => {
      const vis = await App.VisEditor.render($('#sd-vis', root), item);
      $('#sd-save', root).addEventListener('click', async () => {
        const s = vis.get();
        if (s.visibility === 'limited' && !s.allowUsers.length && !s.allowGroups.length) return App.toast('公開する相手（会員かグループ）を選んでください', true);
        if (s.visibility === 'anyone' && !(await App.confirm('「非登録者含む」にすると、ログインしていない人もリンクから見られます。よろしいですか？'))) return;
        try {
          await App.api('setShare', Object.assign({ type: type, id: item.id }, s));
          App.toast('公開設定を保存しました');
          App.closeModal();
          if (done) done();
        } catch (e) { App.err(e); }
      });
    });
  }

  /** 一括変更ダイアログ */
  function openBulkDialog(targets, done) {
    App.modal(`<h2>📦 公開範囲の一括変更</h2>
      <p>チェックした <b>${targets.length}件</b> の公開範囲をまとめて変更します。</p>
      <div id="bk-vis"></div>
      <p class="hint">「指定した会員のみ」を選んだ場合、選んだ相手で<strong>置き換え</strong>ます（それまでの相手は外れます）。</p>
      <button class="btn primary block" id="bk-save">${targets.length}件を変更する</button>`, async (root) => {
      const vis = await App.VisEditor.render($('#bk-vis', root), { visibility: 'private' });
      $('#bk-save', root).addEventListener('click', async () => {
        const s = vis.get();
        if (s.visibility === 'limited' && !s.allowUsers.length && !s.allowGroups.length) return App.toast('公開する相手（会員かグループ）を選んでください', true);
        const warn = s.visibility === 'anyone' ? '\nログインしていない人もリンクから見られるようになります。' : '';
        if (!(await App.confirm(targets.length + '件を「' + App.VIS_LABEL[s.visibility] + '」に変更します。よろしいですか？' + warn))) return;
        try {
          const r = await App.api('setShareBulk', Object.assign({ items: targets.map(t => ({ type: t.type, id: t.id })) }, s), { loadingText: 'まとめて変更中…' });
          App.toast(r.updated + '件を「' + App.VIS_LABEL[r.visibility] + '」にしました' + (r.skipped ? '（' + r.skipped + '件は変更できませんでした）' : ''));
          App.closeModal();
          if (done) done();
        } catch (e) { App.err(e); }
      });
    });
  }

  App.route('manage', async (el) => {
    el.innerHTML = `
      <h2>🔒 公開管理</h2>
      <p class="hint">自分の投稿の公開範囲を、その場で切り替えられます。新しい投稿は最初「非公開」です。チェックを付けると、まとめて変更できます。</p>
      <div class="tabs" id="mg-filter">
        <button data-f="" class="active">すべて</button>
        ${App.VIS.map(v => `<button data-f="${v}">${App.VIS_ICON[v]} ${v === 'limited' ? '限定' : App.VIS_LABEL[v]}</button>`).join('')}
      </div>
      <div class="row"><select id="mg-type" class="grow" aria-label="種類"><option value="">すべての種類</option>${Object.keys(App.TYPE_LABEL).map(t => `<option value="${t}">${App.TYPE_LABEL[t]}</option>`).join('')}</select></div>
      <div class="bulk-bar">
        <div class="row between">
          <b id="mg-count">0件選択中</b>
          <span class="row">
            <button class="btn small" id="mg-all">☑ 全選択</button>
            <button class="btn small" id="mg-none">☐ 選択解除</button>
          </span>
        </div>
        <div class="row" style="margin-top:6px">
          <select id="mg-bulk-vis" class="grow" aria-label="変更後の公開範囲">
            ${App.VIS.map(v => `<option value="${v}">${App.VIS_ICON[v]} ${App.VIS_LABEL[v]}にする</option>`).join('')}
          </select>
          <button class="btn primary" id="mg-bulk-go" disabled>一括変更</button>
        </div>
      </div>
      <div id="mg-list"><p class="hint">読み込み中…</p></div>
      <h2>👪 グループ（家族・友人など）</h2>
      <p class="hint">グループを作っておくと、「指定した会員のみ」の相手としてまとめて指定できます。</p>
      <button class="btn forest" id="mg-new-group">＋ グループを作る</button>
      <div id="mg-groups"></div>`;
    let items = [], filter = '', typeFilter = '';
    const selected = new Set();
    const key = (i) => i.type + ':' + i.id;
    const visible = () => items.filter(i => (!filter || i.visibility === filter) && (!typeFilter || i.type === typeFilter));
    const updateCount = () => {
      $('#mg-count').textContent = selected.size + '件選択中';
      $('#mg-bulk-go').disabled = selected.size === 0;
    };
    const paint = async () => {
      const list = visible();
      const groups = await App.getGroups().catch(() => []);
      const gname = {}; groups.forEach(g => { gname[g.id] = g.name; });
      const allUsers = Array.from(new Set([].concat.apply([], list.map(i => i.allowUsers))));
      await App.nicknames(allUsers).catch(() => {});
      const box = $('#mg-list');
      if (!box) return;
      box.innerHTML = list.length ? list.map(i => `
        <div class="card ${selected.has(key(i)) ? 'selected' : ''}" data-type="${i.type}" data-id="${esc(i.id)}">
          <div class="row between">
            <input type="checkbox" class="bulk-check mg-check" ${selected.has(key(i)) ? 'checked' : ''} aria-label="${esc(i.title)}を選択">
            <div class="grow"><span class="meta">${esc(i.typeLabel)}</span><h3>${esc(i.title)}</h3><span class="meta">${esc(i.sub || '')}</span></div>
            <label class="switch" title="公開する／しない"><input type="checkbox" class="mg-toggle" ${i.visibility !== 'private' ? 'checked' : ''} aria-label="${esc(i.title)}を公開する"><span class="slider"></span></label>
          </div>
          <div class="row">${App.visBadge(i.visibility)}
            ${i.visibility === 'limited' ? [].concat(i.allowGroups.map(g => '👪' + esc(gname[g] || '削除済みグループ')), i.allowUsers.map(u => '👤' + esc(App.userCache[u] || '…'))).map(s => `<span class="chip" style="padding-right:12px">${s}</span>`).join('') : ''}
          </div>
          <div class="actions"><button class="btn small mg-edit">公開範囲・相手を変更</button><button class="btn small mg-open">開く</button></div>
        </div>`).join('') : '<p class="empty">該当する投稿はありません。</p>';
      updateCount();
    };
    const load = async () => {
      try {
        items = (await App.api('listMyShares', {}, { silent: true })).items.map(i => Object.assign(i, { visibility: App.normVis(i.visibility) }));
        const exist = new Set(items.map(key));
        Array.from(selected).forEach(k => { if (!exist.has(k)) selected.delete(k); });
        await paint();
      } catch (e) { App.err(e); }
    };
    $$('#mg-filter button').forEach(b => b.addEventListener('click', () => {
      $$('#mg-filter button').forEach(x => x.classList.toggle('active', x === b));
      filter = b.dataset.f; paint();
    }));
    $('#mg-type').addEventListener('change', (e) => { typeFilter = e.target.value; paint(); });
    $('#mg-all').addEventListener('click', () => { visible().forEach(i => selected.add(key(i))); paint(); App.toast('表示中の' + visible().length + '件を選択しました'); });
    $('#mg-none').addEventListener('click', () => { selected.clear(); paint(); });
    $('#mg-bulk-go').addEventListener('click', async () => {
      const targets = items.filter(i => selected.has(key(i)));
      if (!targets.length) return;
      const v = $('#mg-bulk-vis').value;
      if (v === 'limited') return openBulkDialog(targets, () => { selected.clear(); load(); });
      const warn = v === 'anyone' ? '\nログインしていない人もリンクから見られるようになります。' : '';
      if (!(await App.confirm(targets.length + '件を「' + App.VIS_LABEL[v] + '」に変更します。よろしいですか？' + warn))) return;
      try {
        const r = await App.api('setShareBulk', { items: targets.map(t => ({ type: t.type, id: t.id })), visibility: v }, { loadingText: 'まとめて変更中…' });
        App.toast(r.updated + '件を「' + App.VIS_LABEL[r.visibility] + '」にしました');
        selected.clear();
        load();
      } catch (e) { App.err(e); }
    });

    $('#mg-list').addEventListener('change', async (e) => {
      const card = e.target.closest('.card');
      if (!card) return;
      const it = items.find(i => i.id === card.dataset.id && i.type === card.dataset.type);
      if (e.target.classList.contains('mg-check')) {
        if (e.target.checked) selected.add(key(it)); else selected.delete(key(it));
        card.classList.toggle('selected', e.target.checked);
        updateCount();
        return;
      }
      if (!e.target.classList.contains('mg-toggle')) return;
      let next;
      if (!e.target.checked) next = 'private';
      else if (it.allowUsers.length || it.allowGroups.length) next = 'limited';
      else {
        const ok = await App.confirm('公開相手が決まっていないため「登録者全員」に公開します。よろしいですか？\n（相手を選ぶ・非登録者にも公開する場合は「キャンセル」→「公開範囲・相手を変更」）');
        if (!ok) { e.target.checked = false; return; }
        next = 'members';
      }
      try {
        const r = await App.api('setShare', { type: it.type, id: it.id, visibility: next, allowUsers: it.allowUsers, allowGroups: it.allowGroups }, { silent: true });
        it.visibility = App.normVis(r.share.visibility);
        App.toast('「' + App.VIS_LABEL[it.visibility] + '」にしました');
        paint();
      } catch (err) { e.target.checked = !e.target.checked; App.err(err); }
    });
    $('#mg-list').addEventListener('click', (e) => {
      const card = e.target.closest('.card');
      if (!card) return;
      const it = items.find(i => i.id === card.dataset.id && i.type === card.dataset.type);
      if (e.target.closest('.mg-edit')) openShareDialog(it.type, it, load);
      if (e.target.closest('.mg-open')) {
        if (it.type === 'point') App.MapView.openPointDetail(it.id, load);
        else App.Posts.openDetail(it.type, it.id, load);
      }
    });

    /* ---- グループ ---- */
    const loadGroups = async () => {
      try {
        const groups = await App.getGroups(true);
        const box = $('#mg-groups');
        if (!box) return;
        box.innerHTML = groups.length ? groups.map(g => `
          <div class="card"><h3>👪 ${esc(g.name)}</h3>
            <div>${g.members.map(m => `<span class="chip" style="padding-right:12px">${esc(m.nickname)}</span>`).join('') || '<span class="hint">メンバーなし</span>'}</div>
            <div class="actions"><button class="btn small" data-gedit="${esc(g.id)}">編集</button><button class="btn small danger" data-gdel="${esc(g.id)}">削除</button></div></div>`).join('')
          : '<p class="hint">グループはまだありません。</p>';
      } catch (e) { App.err(e); }
    };
    $('#mg-new-group').addEventListener('click', () => openGroupForm(null, loadGroups));
    $('#mg-groups').addEventListener('click', async (e) => {
      const ed = e.target.closest('[data-gedit]'), del = e.target.closest('[data-gdel]');
      if (!ed && !del) return;
      const groups = await App.getGroups();
      if (ed) openGroupForm(groups.find(g => g.id === ed.dataset.gedit), loadGroups);
      if (del) {
        if (!(await App.confirm('このグループを削除しますか？（このグループで限定公開していた投稿は、グループの人から見えなくなります）'))) return;
        try { await App.api('deleteGroup', { id: del.dataset.gdel }); App.toast('削除しました'); loadGroups(); load(); } catch (err) { App.err(err); }
      }
    });
    load();
    loadGroups();
  });

  function openGroupForm(g, done) {
    g = g || { name: '', members: [] };
    const members = g.members.map(m => ({ userId: m.userId, nickname: m.nickname }));
    App.modal(`<h2>👪 ${g.id ? 'グループを編集' : 'グループを作る'}</h2>
      <label>グループ名<input id="gf-name" maxlength="40" value="${esc(g.name)}" placeholder="例：家族、釣り仲間"></label>
      <h3>メンバー</h3><div id="gf-members"></div>
      <label>会員をニックネームで探す<input type="search" id="gf-q" placeholder="ニックネームの一部"></label>
      <div class="search-results" id="gf-results"></div>
      <button class="btn primary block" id="gf-save">保存する</button>`, (root) => {
      const paint = () => {
        $('#gf-members', root).innerHTML = members.map(m => `<span class="chip">${esc(m.nickname)}<button type="button" data-rm="${esc(m.userId)}" aria-label="外す">✕</button></span>`).join('') || '<p class="hint">まだいません</p>';
      };
      root.addEventListener('click', (e) => {
        const rm = e.target.closest('[data-rm]');
        if (rm) { const i = members.findIndex(m => m.userId === rm.dataset.rm); members.splice(i, 1); paint(); }
        const add = e.target.closest('[data-add]');
        if (add && !members.some(m => m.userId === add.dataset.add)) {
          members.push({ userId: add.dataset.add, nickname: add.dataset.name });
          $('#gf-results', root).innerHTML = ''; $('#gf-q', root).value = ''; paint();
        }
      });
      let t;
      $('#gf-q', root).addEventListener('input', (e) => {
        clearTimeout(t);
        const q = e.target.value.trim();
        if (!q) { $('#gf-results', root).innerHTML = ''; return; }
        t = setTimeout(async () => {
          try {
            const r = await App.api('searchUsers', { q: q }, { silent: true });
            $('#gf-results', root).innerHTML = r.users.map(u => `<button type="button" data-add="${esc(u.userId)}" data-name="${esc(u.nickname)}">＋ ${esc(u.nickname)}</button>`).join('') || '<p class="hint">見つかりません</p>';
          } catch (err) {}
        }, 350);
      });
      $('#gf-save', root).addEventListener('click', async () => {
        const name = $('#gf-name', root).value.trim();
        if (!name) return App.toast('グループ名を入力してください', true);
        try {
          await App.api('saveGroup', { id: g.id, name: name, memberIds: members.map(m => m.userId) });
          App.toast('保存しました'); App.closeModal(); done();
        } catch (e) { App.err(e); }
      });
      paint();
    });
  }

  App.Manage = { openShareDialog: openShareDialog };
})();
