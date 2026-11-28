/* app.js — 起動処理と設定画面（AIモード・思考レベル・読み上げ） */
(function () {
  'use strict';
  const App = window.App;
  const C = window.CONFIG;
  const { $, $$, esc } = App;

  /* ---------- 設定画面 ---------- */
  App.route('settings', (el) => {
    const M = C.GEMINI.MODELS;
    const s = App.settings;
    el.innerHTML = `
      <h2>⚙️ 設定</h2>
      <section class="card">
        <h3>🤖 AI（Gemini）のモード</h3>
        <div class="stack" id="st-mode">
          <label style="font-weight:400"><input type="radio" name="mode" value="auto"> <b>自動モード</b>：やりたいことに合わせて自動で選びます</label>
          ${Object.keys(M).map(k => `<label style="font-weight:400"><input type="radio" name="mode" value="${k}"> <b>${esc(M[k].label)}</b>：${esc(M[k].desc)} ${M[k].badge ? '<span class="badge new">' + esc(M[k].badge) + '</span>' : ''}<br><span class="muted small">モデルID：${esc(M[k].id)}</span></label>`).join('')}
        </div>
        <details class="hint"><summary>自動モードの振り分け</summary>
          <ul>${Object.keys(C.GEMINI.AUTO_ROUTE).map(t => `<li>${esc({ tackleSummary: '短い要約・用語解説', recipeSuggest: 'キャンプ飯の提案', fishPhoto: '写真の魚種推定', tideComment: '潮と地形の分析', trend: '傾向分析', free: '複雑な作業' }[t] || t)} → ${esc(M[C.GEMINI.AUTO_ROUTE[t]].label)}</li>`).join('')}</ul>
        </details>
        <label>思考レベル（thinking）<select id="st-thinking"><option value="low">低（速い）</option><option value="medium">中</option><option value="high">高（じっくり・時間がかかる）</option></select></label>
        <button class="btn small" id="st-models">利用できるモデルを確認</button>
        <div id="st-model-list"></div>
      </section>
      <section class="card">
        <h3>🔊 読み上げ</h3>
        <label>声<select id="st-voice">${C.GEMINI.TTS_VOICES.map(v => `<option value="${v.id}">${esc(v.label)}</option>`).join('')}</select></label>
        <label>話し方<select id="st-style"><option value="normal">ふつう</option><option value="slow">ゆっくり・はっきり</option><option value="guide">案内係ふう（明るく）</option></select></label>
        <div id="st-tts-test"></div>
      </section>
      <section class="card">
        <h3>👓 見やすさ</h3>
        <label style="font-weight:400"><input type="checkbox" id="st-big"> 文字をさらに大きくする</label>
      </section>
      <p class="center muted small">${esc(C.APP_NAME)} ${esc(C.APP_VERSION)}</p>`;
    $$('#st-mode input').forEach(r => { r.checked = r.value === s.aiMode; r.addEventListener('change', () => { s.aiMode = r.value; App.saveSettings(); App.toast('AIモードを変更しました'); }); });
    const bind = (id, key, ev) => { const e = $(id); if (e.type === 'checkbox') e.checked = !!s[key]; else e.value = s[key]; e.addEventListener(ev || 'change', () => { s[key] = e.type === 'checkbox' ? e.checked : e.value; App.saveSettings(); }); };
    bind('#st-thinking', 'thinking'); bind('#st-voice', 'voice'); bind('#st-style', 'ttsStyle'); bind('#st-big', 'bigText');
    $('#st-tts-test').appendChild(App.TTS.button('こんにちは。潮よみ釣りキャンプ帳です。今日も安全に楽しみましょう。', '🔊 試しに聞く'));
    $('#st-models').addEventListener('click', async () => {
      try {
        const r = await App.api('listModels', {});
        $('#st-model-list').innerHTML = `<p class="hint">config.js の GEMINI.MODELS の id をここにあるIDに合わせてください。</p><ul class="small">${r.models.map(m => `<li><code>${esc(m.id)}</code> ${esc(m.name || '')}</li>`).join('')}</ul>`;
      } catch (e) { App.err(e); }
    });
  });

  /* ---------- 起動 ---------- */
  async function boot() {
    $$('.app-version').forEach(e => { e.textContent = C.APP_VERSION; });
    App.Auth.init();
    $('#btn-menu').addEventListener('click', () => {
      const m = $('#side-menu');
      m.hidden = !m.hidden;
      $('#btn-menu').setAttribute('aria-expanded', String(!m.hidden));
    });
    document.addEventListener('click', (e) => {
      const m = $('#side-menu');
      if (!m.hidden && !m.contains(e.target) && e.target !== $('#btn-menu')) m.hidden = true;
    });
    $('.modal-close').addEventListener('click', App.closeModal);
    $('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal') App.closeModal(); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#modal').hidden) App.closeModal(); });
    window.addEventListener('hashchange', () => {
      App.closeModal();
      if (App.user) App.render();
      else if (!App.Public.route()) App.showAuth('login');
    });
    $('#pub-login').addEventListener('click', () => App.showAuth('login'));

    if (/XXXXXXXX/.test(C.GAS_URL)) {
      App.showAuth('login');
      App.toast('config.js の GAS_URL を設定してください', true);
      return;
    }
    // 未ログイン：共有リンク（非登録者含む）や公開一覧はそのまま表示
    if (!App.token) {
      if (App.Public.route()) return;
      return App.showAuth('login');
    }
    try {
      const r = await App.api('me', {}, { loadingText: '起動中…' });
      App.user = r.user;
      if (r.user.mustChange) App.showAuth('change'); else App.showApp();
    } catch (e) {
      App.clearSession();
      if (!App.Public.route()) App.showAuth('login');
    }
  }
  document.addEventListener('DOMContentLoaded', boot);
})();
