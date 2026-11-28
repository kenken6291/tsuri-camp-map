/* exchange.js — 交換・交流（教えて／教えます、お気に入り、魚→キャンプ飯提案） */
(function () {
  'use strict';
  const App = window.App;
  const { $, $$, esc } = App;

  const KIND = { ask: '🙋 教えて', offer: '🎓 教えます' };
  const CAT = { tackle: '🪝 仕掛け', recipe: '🍳 キャンプ飯' };

  App.route('exchange', async (el) => {
    el.innerHTML = `
      <h2>🤝 交換・交流</h2>
      <p class="hint">ベテランの仕掛けの知恵と、若い世代のキャンプ飯レシピを「教えて／教えます」で交換しましょう。</p>
      <div class="tabs">
        <button data-tab="board" class="active">教えて・教えます</button>
        <button data-tab="suggest">魚→キャンプ飯</button>
        <button data-tab="fav">⭐ お気に入り</button>
      </div>
      <div id="ex-body"></div>`;
    const tabs = { board: board, suggest: suggest, fav: favorites };
    $$('.tabs button', el).forEach(b => b.addEventListener('click', () => {
      $$('.tabs button', el).forEach(x => x.classList.toggle('active', x === b));
      tabs[b.dataset.tab]($('#ex-body'));
    }));
    board($('#ex-body'));
  });

  /* ---------- 教えて／教えます ---------- */
  async function board(box) {
    box.innerHTML = `
      <div class="row"><select id="ex-cat" class="grow" aria-label="カテゴリ"><option value="">すべて</option><option value="tackle">仕掛け</option><option value="recipe">キャンプ飯</option></select>
      <button class="btn forest" id="ex-new">＋ 投稿する</button></div>
      <div id="ex-list"><p class="hint">読み込み中…</p></div>`;
    const load = async () => {
      try {
        const r = await App.api('listRequests', { category: $('#ex-cat').value }, { silent: true });
        $('#ex-list').innerHTML = r.items.length ? r.items.map(q => `
          <article class="card">
            <div class="row between"><span><b>${KIND[q.kind]}</b>・${CAT[q.category]}</span>${q.status === 'done' ? '<span class="badge public">解決済み</span>' : ''}</div>
            <h3>${esc(q.title)}</h3>
            ${q.body ? `<p>${App.nl2br(q.body)}</p>` : ''}
            <div class="meta">${esc(q.nickname)}・${App.fmtDate(q.createdAt)}</div>
            <div class="replies">${q.replies.map(c => `<div class="comment"><span class="who">${esc(c.nickname)}</span> <span class="muted small">${App.fmtDate(c.createdAt, true)}</span>${c.isMine ? ` <button class="link danger small" data-delc="${esc(c.id)}">削除</button>` : ''}<div>${App.nl2br(c.body)}</div></div>`).join('')}</div>
            <label>返信する<textarea class="ex-reply" data-voice rows="2" maxlength="1000"></textarea></label>
            <div class="actions">
              <button class="btn small primary" data-reply="${esc(q.id)}">返信</button>
              ${q.isMine ? `<button class="btn small" data-done="${esc(q.id)}" data-status="${q.status === 'done' ? 'open' : 'done'}">${q.status === 'done' ? '受付中に戻す' : '✅ 解決済みにする'}</button><button class="btn small danger" data-del="${esc(q.id)}">削除</button>` : ''}
            </div>
          </article>`).join('') : '<p class="empty">まだ投稿がありません。最初の「教えて」を投稿してみましょう。</p>';
        App.Voice.attach($('#ex-list'));
        list = r.items;
      } catch (e) { App.err(e); }
    };
    let list = [];
    $('#ex-cat').addEventListener('change', load);
    $('#ex-new').addEventListener('click', () => openRequestForm({}, load));
    $('#ex-list').addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      try {
        if (b.dataset.reply) {
          const ta = b.closest('.card').querySelector('.ex-reply');
          if (!ta.value.trim()) return App.toast('返信を入力してください', true);
          App.Voice.stop();
          await App.api('addComment', { type: 'request', id: b.dataset.reply, body: ta.value });
          App.toast('返信しました'); load();
        }
        if (b.dataset.done) {
          const q = list.find(x => x.id === b.dataset.done);
          await App.api('saveRequest', Object.assign({}, q, { status: b.dataset.status }));
          load();
        }
        if (b.dataset.del) {
          if (!(await App.confirm('この投稿を削除しますか？'))) return;
          await App.api('deleteRequest', { id: b.dataset.del }); load();
        }
        if (b.dataset.delc) {
          if (!(await App.confirm('この返信を削除しますか？'))) return;
          await App.api('deleteComment', { id: b.dataset.delc }); load();
        }
      } catch (err) { App.err(err); }
    });
    load();
  }

  function openRequestForm(q, done) {
    App.modal(`
      <h2>🤝 教えて／教えます</h2>
      <form id="rq-form">
        <fieldset><legend>どちら？</legend>
          <label style="font-weight:400"><input type="radio" name="kind" value="ask" checked> 🙋 教えてほしい</label>
          <label style="font-weight:400"><input type="radio" name="kind" value="offer"> 🎓 教えられます</label>
        </fieldset>
        <label>カテゴリ<select name="category"><option value="tackle">🪝 仕掛け</option><option value="recipe">🍳 キャンプ飯</option></select></label>
        <label>タイトル<input name="title" required maxlength="100" placeholder="例：メスティンで炊くコツを教えてください"></label>
        <label>くわしく<textarea name="body" data-voice maxlength="2000"></textarea></label>
        <p class="hint">この掲示板は会員全員が見られます。個人情報は書かないでください。</p>
        <button class="btn primary block">投稿する</button>
      </form>`, (root) => {
      App.Voice.attach(root);
      $('#rq-form', root).addEventListener('submit', async (e) => {
        e.preventDefault();
        App.Voice.stop();
        const fd = new FormData(e.target);
        try {
          await App.api('saveRequest', { kind: fd.get('kind'), category: fd.get('category'), title: fd.get('title'), body: fd.get('body') });
          App.toast('投稿しました'); App.closeModal(); done();
        } catch (err) { App.err(err); }
      });
    });
  }

  /* ---------- 魚種からキャンプ飯を提案 ---------- */
  async function suggest(box) {
    box.innerHTML = `
      <p class="hint">釣れた魚に合うキャンプ飯をAIが提案します。</p>
      <label>魚種<input id="sg-fish" list="sg-list" placeholder="例：アジ、サバ、ニジマス"><datalist id="sg-list"></datalist></label>
      <div class="grid-2"><label>サイズ<input id="sg-size" placeholder="例 20cm"></label><label>匹数<input id="sg-count" type="number" min="1" value="2" inputmode="numeric"></label></div>
      <button class="btn forest block" id="sg-go">🤖 キャンプ飯を提案してもらう</button>
      <div id="sg-out"></div>`;
    try {
      const r = await App.api('listItems', { type: 'catch', scope: 'mine' }, { silent: true });
      const fishes = Array.from(new Set(r.items.map(c => c.fish).filter(Boolean)));
      $('#sg-list').innerHTML = fishes.map(f => `<option value="${esc(f)}">`).join('');
    } catch (e) {}
    $('#sg-go').addEventListener('click', async () => {
      const fish = $('#sg-fish').value.trim();
      if (!fish) return App.toast('魚種を入力してください', true);
      try {
        const r = await App.ai('recipeSuggest', { fish: fish, size: $('#sg-size').value, count: $('#sg-count').value });
        $('#sg-out').innerHTML = App.aiBox(r.text, 'AIのキャンプ飯提案（参考情報）') +
          '<div class="actions" id="sg-acts"></div><p class="hint">気に入ったら「キャンプ飯レシピ」に投稿して、みんなと共有しましょう。</p>';
        $('#sg-acts').appendChild(App.TTS.button(r.text));
        const post = document.createElement('button');
        post.className = 'btn small'; post.textContent = '📝 レシピとして投稿する';
        post.addEventListener('click', () => App.Posts.openForm('recipe', { title: fish + 'のキャンプ飯', fishArrange: r.text }));
        $('#sg-acts').appendChild(post);
      } catch (e) { App.err(e); }
    });
  }

  /* ---------- お気に入り ---------- */
  async function favorites(box) {
    box.innerHTML = '<p class="hint">読み込み中…</p>';
    try {
      const r = await App.api('listFavorites', {}, { silent: true });
      if (!r.items.length) { box.innerHTML = '<p class="empty">お気に入りはまだありません。投稿の「⭐ お気に入り」を押すとここに集まります。</p>'; return; }
      box.innerHTML = r.items.map(it => it.itemType === 'point'
        ? `<article class="card clickable" data-type="point" data-item="${esc(it.id)}"><h3>${App.MapView.ICON[it.type] || '📍'} ${esc(it.name)}</h3><div class="meta">ポイント・${esc(it.ownerNickname)}</div></article>`
        : App.Posts.card(it.itemType, it, true).replace('data-item', `data-type="${it.itemType}" data-item`)).join('');
      App.fillImages(box);
      box.onclick = (e) => {
        const c = e.target.closest('[data-item]');
        if (!c) return;
        if (c.dataset.type === 'point') App.MapView.openPointDetail(c.dataset.item);
        else App.Posts.openDetail(c.dataset.type, c.dataset.item, () => favorites(box));
      };
    } catch (e) { App.err(e); }
  }
})();
