/* components.js — 音声入力・読み上げ・公開範囲エディタ・共有・コメント */
(function () {
  'use strict';
  const App = window.App;
  const C = window.CONFIG;
  const { $, $$, esc } = App;

  /* ================================================================
   * 音声入力（Web Speech API）
   * continuous=true / interimResults=true、onend で自動再開。
   * 停止ボタンを押すまで聞き続ける。
   * ================================================================ */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const Voice = App.Voice = {
    rec: null, field: null, btn: null, status: null, wantOn: false, base: '', finals: '',
    supported: !!SR,
    attach(root) {
      $$('[data-voice]', root).forEach(field => {
        if (field.parentElement.classList.contains('field-voice')) return;
        const wrap = document.createElement('div');
        wrap.className = 'field-voice';
        field.parentNode.insertBefore(wrap, field);
        wrap.appendChild(field);
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'mic-btn'; btn.textContent = '🎤';
        btn.setAttribute('aria-label', '音声で入力');
        wrap.appendChild(btn);
        const st = document.createElement('div');
        st.className = 'mic-status';
        wrap.after(st);
        btn.addEventListener('click', () => {
          if (!Voice.supported) return App.toast('このブラウザは音声入力に対応していません（Chrome・Safari をお試しください）', true);
          if (Voice.wantOn && Voice.field === field) Voice.stop(); else Voice.start(field, btn, st);
        });
      });
    },
    start(field, btn, status) {
      Voice.stop();
      Voice.field = field; Voice.btn = btn; Voice.status = status;
      Voice.base = field.value ? field.value.replace(/\s*$/, '') + (field.value.trim() ? '\n' : '') : '';
      Voice.finals = '';
      Voice.wantOn = true;
      btn.classList.add('on'); btn.textContent = '■';
      btn.setAttribute('aria-label', '音声入力を停止');
      status.textContent = '● 聞いています… 終わったら ■ を押してください';
      Voice._begin();
    },
    _begin() {
      const rec = new SR();
      rec.lang = 'ja-JP';
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (ev) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const t = ev.results[i][0].transcript;
          if (ev.results[i].isFinal) Voice.finals += t; else interim += t;
        }
        if (Voice.field) {
          Voice.field.value = Voice.base + Voice.finals + interim;
          Voice.field.dispatchEvent(new Event('input'));
        }
      };
      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          App.toast('マイクの使用が許可されていません。ブラウザの設定をご確認ください', true);
          Voice.stop();
        }
        // no-speech / aborted / network は onend で再開
      };
      rec.onend = () => {
        if (Voice.wantOn) {
          // 言葉の間が空いて止まっても自動で再開
          Voice.base = Voice.base + Voice.finals; Voice.finals = '';
          setTimeout(() => { if (Voice.wantOn) { try { Voice._begin(); } catch (e) {} } }, 250);
        }
      };
      Voice.rec = rec;
      try { rec.start(); } catch (e) {}
    },
    stop() {
      Voice.wantOn = false;
      if (Voice.rec) { try { Voice.rec.stop(); } catch (e) {} }
      Voice.rec = null;
      if (Voice.btn) { Voice.btn.classList.remove('on'); Voice.btn.textContent = '🎤'; Voice.btn.setAttribute('aria-label', '音声で入力'); }
      if (Voice.status) Voice.status.textContent = '';
      Voice.field = null;
    },
    stopAll() { Voice.stop(); }
  };

  /* ================================================================
   * 読み上げ（Gemini TTS）— 本文だけを送り、スタイルは別パラメータ
   * ================================================================ */
  function pcmToWav(b64, rate) {
    const bin = atob(b64);
    const len = bin.length;
    const buf = new ArrayBuffer(44 + len);
    const v = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + len, true); w(8, 'WAVE'); w(12, 'fmt ');
    v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    w(36, 'data'); v.setUint32(40, len, true);
    for (let i = 0; i < len; i++) v.setUint8(44 + i, bin.charCodeAt(i));
    return new Blob([buf], { type: 'audio/wav' });
  }
  function toBlob(mime, b64) {
    if (/L16|pcm/i.test(mime)) {
      const m = mime.match(/rate=(\d+)/);
      return pcmToWav(b64, m ? Number(m[1]) : 24000);
    }
    const bin = atob(b64); const u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new Blob([u], { type: mime });
  }
  /** 指示文（「〜で読み上げてください」等）を本文から除く */
  function cleanText(t) {
    return String(t || '').split(/\n/)
      .filter(l => !/(読み上げ(て|ろ|てください)|ナレーション(して|で)|^\s*(スタイル|style|声|トーン)\s*[:：])/i.test(l))
      .join('\n').replace(/[#*_`>|]/g, '').trim();
  }
  function chunks(text, max) {
    const sentences = text.split(/(?<=[。！？!?\n])/);
    const out = []; let cur = '';
    sentences.forEach(s => {
      if ((cur + s).length > max && cur) { out.push(cur); cur = ''; }
      cur += s;
      while (cur.length > max) { out.push(cur.slice(0, max)); cur = cur.slice(max); }
    });
    if (cur.trim()) out.push(cur);
    return out.filter(x => x.trim());
  }
  const TTS = App.TTS = {
    audio: new Audio(), playing: false, token: 0, btn: null,
    async speak(text, btn) {
      if (TTS.playing) { TTS.stop(); return; }
      const body = cleanText(text);
      if (!body) return App.toast('読み上げる文章がありません', true);
      const my = ++TTS.token;
      TTS.playing = true; TTS.btn = btn;
      if (btn) { btn.dataset.label = btn.textContent; btn.textContent = '⏹ 停止'; }
      const parts = chunks(body, 450);
      const style = C.GEMINI.TTS_STYLES[App.settings.ttsStyle] || C.GEMINI.TTS_STYLES.normal;
      const fetchPart = (t) => App.api('tts', { text: t, style: style, voice: App.settings.voice, model: C.GEMINI.TTS_MODEL }, { silent: true })
        .then(r => URL.createObjectURL(toBlob(r.mime, r.base64)));
      try {
        App.toast('音声を準備しています…');
        let next = fetchPart(parts[0]);
        for (let i = 0; i < parts.length; i++) {
          const url = await next;
          if (my !== TTS.token) return;
          next = i + 1 < parts.length ? fetchPart(parts[i + 1]) : null;
          await new Promise((ok) => {
            TTS.audio.src = url;
            TTS.audio.onended = ok; TTS.audio.onerror = ok;
            TTS.audio.play().catch(ok);
          });
          URL.revokeObjectURL(url);
          if (my !== TTS.token) return;
        }
      } catch (e) { App.err(e); }
      if (my === TTS.token) TTS.stop();
    },
    stop() {
      TTS.token++;
      TTS.playing = false;
      try { TTS.audio.pause(); } catch (e) {}
      if (TTS.btn) { TTS.btn.textContent = TTS.btn.dataset.label || '🔊 読み上げ'; TTS.btn = null; }
    },
    button(getText, label) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'btn small'; b.textContent = label || '🔊 読み上げ';
      b.addEventListener('click', () => TTS.speak(typeof getText === 'function' ? getText() : getText, b));
      return b;
    }
  };

  /* ================================================================
   * 公開範囲エディタ（非公開／指定した会員のみ／全体公開）
   * ================================================================ */
  App.VisEditor = {
    async render(container, init) {
      init = init || {};
      const state = {
        visibility: App.normVis(init.visibility),
        users: (init.allowUsers || []).slice(),
        groups: (init.allowGroups || []).slice()
      };
      const groups = await App.getGroups().catch(() => []);
      const names = await App.nicknames(state.users).catch(() => []);
      names.forEach(n => { App.userCache[n.userId] = n.nickname; });
      const uid = 'v' + Math.random().toString(36).slice(2, 8);
      container.innerHTML = `
        <fieldset><legend>公開範囲</legend>
          <div class="vis-options">
            ${App.VIS.map(v => `<label><input type="radio" name="${uid}" value="${v}"> ${App.VIS_ICON[v]} ${App.VIS_LABEL[v]}</label>`).join('')}
          </div>
          <p class="hint vis-desc"></p>
          <div class="vis-limited" hidden>
            <p class="hint">グループ（家族・友人など）や会員を選んでください。複数指定できます。</p>
            <div class="vis-groups">${groups.length ? groups.map(g => `<label style="font-weight:400"><input type="checkbox" value="${esc(g.id)}"> ${esc(g.name)}（${g.memberIds.length}人）</label>`).join('') : '<p class="hint">グループはまだありません。「公開管理」で作れます。</p>'}</div>
            <div class="vis-users"></div>
            <label>会員をニックネームで探す<input type="search" class="vis-search" placeholder="ニックネームの一部"></label>
            <div class="search-results"></div>
          </div>
        </fieldset>`;
      const lim = $('.vis-limited', container);
      const paint = () => {
        $$('.vis-options label', container).forEach(l => l.classList.toggle('checked', l.querySelector('input').checked));
        lim.hidden = state.visibility !== 'limited';
        $('.vis-desc', container).textContent = App.VIS_DESC[state.visibility] + (state.visibility === 'anyone' ? '（検索サイトに載ることはありませんが、リンクを知っている人は誰でも見られます）' : '');
        $('.vis-users', container).innerHTML = state.users.map(id => `<span class="chip">${esc(App.userCache[id] || id)}<button type="button" data-rm="${esc(id)}" aria-label="外す">✕</button></span>`).join('');
      };
      $$('input[type=radio]', container).forEach(r => {
        r.checked = r.value === state.visibility;
        r.addEventListener('change', () => { state.visibility = r.value; paint(); });
      });
      $$('.vis-groups input', container).forEach(c => {
        c.checked = state.groups.indexOf(c.value) >= 0;
        c.addEventListener('change', () => {
          state.groups = $$('.vis-groups input:checked', container).map(x => x.value);
        });
      });
      container.addEventListener('click', (e) => {
        const rm = e.target.closest('[data-rm]');
        if (rm) { state.users = state.users.filter(x => x !== rm.dataset.rm); paint(); }
        const add = e.target.closest('[data-add]');
        if (add) {
          if (state.users.indexOf(add.dataset.add) < 0) state.users.push(add.dataset.add);
          App.userCache[add.dataset.add] = add.dataset.name;
          $('.search-results', container).innerHTML = '';
          $('.vis-search', container).value = '';
          paint();
        }
      });
      let t;
      $('.vis-search', container).addEventListener('input', (e) => {
        clearTimeout(t);
        const q = e.target.value.trim();
        if (!q) { $('.search-results', container).innerHTML = ''; return; }
        t = setTimeout(async () => {
          try {
            const r = await App.api('searchUsers', { q: q }, { silent: true });
            $('.search-results', container).innerHTML = r.users.length
              ? r.users.map(u => `<button type="button" data-add="${esc(u.userId)}" data-name="${esc(u.nickname)}">＋ ${esc(u.nickname)}</button>`).join('')
              : '<p class="hint">見つかりません</p>';
          } catch (err) {}
        }, 350);
      });
      paint();
      return { get: () => ({ visibility: state.visibility, allowUsers: state.users, allowGroups: state.groups }) };
    }
  };

  /* ================================================================
   * 共有ボタン（LINE／URLコピー／Web Share）
   * ================================================================ */
  App.Share = {
    html(type, id, title, visibility) {
      visibility = App.normVis(visibility);
      const note = {
        anyone: '<p class="hint">🌏 非登録者含むの投稿です。リンクを受け取った人は、ログインしなくても見られます。</p>',
        members: '<p class="hint">🎣 登録者全員の投稿です。リンクを開いた人は、ログインすると見られます。</p>',
        limited: '<p class="hint">👥 指定した会員のみの投稿です。リンクを開いても、ログインして権限がある人だけが見られます。</p>',
        private: '<p class="hint">🔒 非公開の投稿です。リンクを送っても、あなた以外は見られません。</p>'
      }[visibility];
      return `<div class="share-box" data-type="${esc(type)}" data-id="${esc(id)}" data-title="${esc(title)}">
        <div class="actions">
          <button type="button" class="btn small" data-share="line" style="border-color:#06C755;color:#06C755">LINEで送る</button>
          <button type="button" class="btn small" data-share="copy">🔗 URLをコピー</button>
          ${navigator.share ? '<button type="button" class="btn small" data-share="native">📤 共有</button>' : ''}
        </div>${note}</div>`;
    },
    bind(root) {
      $$('.share-box', root).forEach(box => {
        const url = App.shareUrl(box.dataset.type, box.dataset.id);
        const title = box.dataset.title + '｜' + C.APP_NAME;
        box.addEventListener('click', async (e) => {
          const b = e.target.closest('[data-share]');
          if (!b) return;
          if (b.dataset.share === 'line') window.open(C.LINE_SHARE + encodeURIComponent(url), '_blank', 'noopener');
          if (b.dataset.share === 'copy') {
            try { await navigator.clipboard.writeText(url); App.toast('URLをコピーしました'); }
            catch (err) { window.prompt('このURLをコピーしてください', url); }
          }
          if (b.dataset.share === 'native') {
            try { await navigator.share({ title: title, text: title, url: url }); } catch (err) {}
          }
        });
      });
    }
  };

  /* ================================================================
   * いいね・お気に入り・コメント
   * ================================================================ */
  App.Social = {
    html(type, item, comments) {
      return `<div class="social" data-type="${esc(type)}" data-id="${esc(item.id)}">
        <div class="actions">
          <button type="button" class="btn small ${item.liked ? 'on' : ''}" data-act="like">👍 いいね <b>${item.likeCount || 0}</b></button>
          <button type="button" class="btn small ${item.favorited ? 'on' : ''}" data-act="fav">⭐ お気に入り</button>
        </div>
        <h3>💬 コメント（${(comments || []).length}）</h3>
        <div class="comments">${(comments || []).map(c => `
          <div class="comment"><span class="who">${esc(c.nickname)}</span> <span class="muted small">${App.fmtDate(c.createdAt, true)}</span>
          ${c.isMine ? `<button type="button" class="link danger small" data-delc="${esc(c.id)}">削除</button>` : ''}
          <div>${App.nl2br(c.body)}</div></div>`).join('') || '<p class="hint">まだコメントはありません</p>'}</div>
        <label>コメントを書く<textarea class="c-body" data-voice rows="2" maxlength="1000" placeholder="質問や感想をどうぞ"></textarea></label>
        <button type="button" class="btn small primary" data-act="comment">送信</button>
      </div>`;
    },
    bind(root, onChange) {
      $$('.social', root).forEach(box => {
        const type = box.dataset.type, id = box.dataset.id;
        App.Voice.attach(box);
        box.addEventListener('click', async (e) => {
          const b = e.target.closest('[data-act],[data-delc]');
          if (!b) return;
          try {
            if (b.dataset.act === 'like' || b.dataset.act === 'fav') {
              const r = await App.api(b.dataset.act === 'like' ? 'toggleLike' : 'toggleFavorite', { type: type, id: id }, { silent: true });
              b.classList.toggle('on', r.on);
              if (b.dataset.act === 'like') b.querySelector('b').textContent = r.count;
              else App.toast(r.on ? 'お気に入りに追加しました' : 'お気に入りを外しました');
            }
            if (b.dataset.act === 'comment') {
              const ta = $('.c-body', box);
              if (!ta.value.trim()) return App.toast('コメントを入力してください', true);
              App.Voice.stop();
              await App.api('addComment', { type: type, id: id, body: ta.value });
              App.toast('コメントしました');
              if (onChange) onChange();
            }
            if (b.dataset.delc) {
              if (!(await App.confirm('このコメントを削除しますか？'))) return;
              await App.api('deleteComment', { id: b.dataset.delc });
              if (onChange) onChange();
            }
          } catch (err) { App.err(err); }
        });
      });
    }
  };

  /* AIコメント表示 */
  App.aiBox = (text, label) => `<div class="ai-box"><span class="ai-label">🤖 ${esc(label || 'AIのコメント（参考情報）')}</span>${esc(text)}</div>`;
})();
