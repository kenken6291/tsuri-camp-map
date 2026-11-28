/* manage.js — 公開管理（トグル・公開相手）とグループ管理 */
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
        try {
          await App.api('setShare', Object.assign({ type: type, id: item.id }, s));
          App.toast('公開設定を保存しました');
          App.closeModal();
          if (done) done();
        } catch (e) { App.err(e); }
      });
    });
  }

  App.route('manage', async (el) => {
    el.innerHTML = `
      <h2>🔒 公開管理</h2>
      <p class="hint">自分の投稿の公開状態を、その場で切り替えられます。新しい投稿は最初「非公開」です。</p>
      <div class="tabs" id="mg-filter">
        <button data-f="" class="active">すべて</button><button data-f="private">🔒 非公開</button><button data-f="limited">👥 限定</button><button data-f="public">🌏 全体</button>
      </div>
      <div id="mg-list"><p class="hint">読み込み中…</p></div>
      <h2>👪 グループ（家族・友人など）</h2>
      <p class="hint">グループを作っておくと、限定公開の相手としてまとめて指定できます。</p>
      <button class="btn forest" id="mg-new-group">＋ グループを作る</button>
      <div id="mg-groups"></div>`;
    let items = [], filter = '';
    const paint = async () => {
      const list = items.filter(i => !filter || i.visibility === filter);
      const groups = await App.getGroups().catch(() => []);
      const gname = {}; groups.forEach(g => { gname[g.id] = g.name; });
      const allUsers = Array.from(new Set([].concat.apply([], list.map(i => i.allowUsers))));
      await App.nicknames(allUsers).catch(() => {});
      $('#mg-list').innerHTML = list.length ? list.map(i => `
        <div class="card" data-type="${i.type}" data-id="${esc(i.id)}">
          <div class="row between">
            <div class="grow"><span class="meta">${esc(i.typeLabel)}</span><h3>${esc(i.title)}</h3><span class="meta">${esc(i.sub || '')}</span></div>
            <label class="switch" title="公開する／しない"><input type="checkbox" class="mg-toggle" ${i.visibility !== 'private' ? 'checked' : ''} aria-label="${esc(i.title)}を公開する"><span class="slider"></span></label>
          </div>
          <div class="row">${App.visBadge(i.visibility)}
            ${i.visibility === 'limited' ? [].concat(i.allowGroups.map(g => '👪' + esc(gname[g] || '削除済みグループ')), i.allowUsers.map(u => '👤' + esc(App.userCache[u] || '…'))).map(s => `<span class="chip" style="padding-right:12px">${s}</span>`).join('') : ''}
          </div>
          <div class="actions"><button class="btn small mg-edit">公開相手を追加・削除</button><button class="btn small mg-open">開く</button></div>
        </div>`).join('') : '<p class="empty">該当する投稿はありません。</p>';
    };
    const load = async () => {
      try { items = (await App.api('listMyShares', {}, { silent: true })).items; await paint(); } catch (e) { App.err(e); }
    };
    $$('#mg-filter button').forEach(b => b.addEventListener('click', () => {
      $$('#mg-filter button').forEach(x => x.classList.toggle('active', x === b));
      filter = b.dataset.f; paint();
    }));
    $('#mg-list').addEventListener('change', async (e) => {
      if (!e.target.classList.contains('mg-toggle')) return;
      const card = e.target.closest('.card');
      const it = items.find(i => i.id === card.dataset.id && i.type === card.dataset.type);
      let next;
      if (!e.target.checked) next = 'private';
      else if (it.allowUsers.length || it.allowGroups.length) next = 'limited';
      else {
        const ok = await App.confirm('公開相手が決まっていないため「全体公開」にします。よろしいですか？\n（相手を選ぶ場合は「キャンセル」→「公開相手を追加・削除」）');
        if (!ok) { e.target.checked = false; return; }
        next = 'public';
      }
      try {
        const r = await App.api('setShare', { type: it.type, id: it.id, visibility: next, allowUsers: it.allowUsers, allowGroups: it.allowGroups }, { silent: true });
        it.visibility = r.share.visibility;
        App.toast(App.VIS_LABEL[it.visibility] + 'にしました');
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
        $('#mg-groups').innerHTML = groups.length ? groups.map(g => `
          <div class="card"><h3>👪 ${esc(g.name)}</h3>
            <div>${g.members.map(m => `<span class="chip" style="padding-right:12px">${esc(m.nickname)}</span>`).join('') || '<span class="hint">メンバーなし</span>'}</div>
            <div class="actions"><button class="btn small" data-gedit="${esc(g.id)}">編集</button><button class="btn small danger" data-gdel="${esc(g.id)}">削除</button></div></div>`).join('')
          : '<p class="hint">グループはまだありません。</p>';
      } catch (e) { App.err(e); }
    };
    $('#mg-new-group').addEventListener('click', () => openGroupForm(null, loadGroups));
    $('#mg-groups').addEventListener('click', async (e) => {
      const ed = e.target.closest('[data-gedit]'), del = e.target.closest('[data-gdel]');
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
