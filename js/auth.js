/* auth.js — 会員登録・ログイン・パスワード変更／再発行 */
(function () {
  'use strict';
  const App = window.App;
  const { $, $$, esc } = App;

  const TERMS = `【利用規約】
第1条（目的）
本規約は「潮よみ釣りキャンプ帳」（以下「本サービス」）の利用条件を定めるものです。会員は本規約に同意のうえ本サービスを利用するものとします。

第2条（会員登録）
1. 登録はニックネームとメールアドレスで行います。登録時に仮パスワードをメールでお送りし、初回ログイン時にパスワードを変更していただきます。
2. 1人で複数のアカウントを作ること、他人のメールアドレスで登録することを禁止します。

第3条（アカウントの管理）
パスワードは会員ご自身で管理してください。ログインに5回続けて失敗すると、一定時間ログインできなくなります。

第4条（投稿と公開範囲）
1. ポイント・釣果・仕掛け・レシピは、初期設定では「非公開」です。公開範囲（非公開／指定した会員のみ／登録者全員／非登録者含む）は会員ご自身で設定してください。「非登録者含む」を選んだ投稿は、会員でない人もリンクや公開一覧から閲覧できます。
2. ポイントの位置は「正確な位置／約1kmぼかし／非表示」から選べます。秘密のポイントや私有地・立入禁止区域を特定できる情報の公開にはご注意ください。
3. 投稿内容の著作権は投稿者に帰属します。運営者は本サービスの提供・改善に必要な範囲で投稿を利用できるものとします。
4. 共有リンクを他の人に送っても、「指定した会員のみ」「登録者全員」の投稿は、ログインして閲覧権限がある会員しか見られません。
5. 写真やWebの記事から登録する場合、記事の文章や写真をそのまま転載せず、要約と出典の記載にとどめてください。AIによる内容チェックは参考であり、適法性や正確性を保証するものではありません。

第5条（禁止事項）
次の行為を禁止します。
・法令や公序良俗に反する行為、立入禁止区域への立ち入りを勧める投稿
・漁業権・遊漁規則・採捕禁止（禁漁期間・サイズ制限等）に違反する行為やその推奨
・キャンプ場や施設のルールに反する行為の推奨（直火禁止場所での焚き火など）
・他の会員への誹謗中傷、つきまとい、個人情報の詮索や公開
・他人の写真や文章の無断転載
・営業・勧誘・宗教・政治活動を目的とした利用
・本サービスの運営を妨げる行為、不正アクセス

第6条（安全）
釣り・アウトドアは自然の中での活動です。天候の急変、高波、離岸流、増水、落石、熱中症、低体温症などの危険があります。ライフジャケットの着用、天気予報・潮汐・河川水位の確認、単独行動を避けるなど、安全対策は会員ご自身の責任で行ってください。

第7条（免責）
1. 本サービスに掲載される情報（ポイント、潮汐、地形、仕掛け、レシピ等）や、AI（Gemini）によるコメント・魚種推定・提案の正確性、完全性、安全性は保証しません。参考情報としてご利用ください。
2. 潮汐は気象庁の潮位表をもとに表示しますが、取得できない場合や実際の潮位と異なる場合があります。
3. 本サービスの利用により生じた損害について、運営者は故意または重過失がある場合を除き責任を負いません。
4. 会員同士のトラブル（待ち合わせ、物品のやり取り、言動など）は当事者間で解決していただきます。

第8条（サービスの変更・停止）
運営者は予告なく本サービスの内容を変更・停止することがあります。

第9条（退会・利用停止）
会員は運営者に連絡して退会できます。規約違反があった場合、運営者は投稿の削除や利用停止を行うことがあります。

第10条（規約の変更）
規約を変更する場合は本サービス上でお知らせします。変更後も利用を続けた場合は、変更に同意したものとみなします。

【プライバシーポリシー】
1. 取得する情報
・ニックネーム、メールアドレス
・パスワード（ソルト付きハッシュで保存し、元のパスワードは保存しません）
・投稿内容（位置情報、写真、動画、文章、音声入力したテキスト）
・ログイン日時、利用ログ（AI機能の利用状況を含む）

2. 利用目的
・本人確認、ログイン、仮パスワードの送付
・投稿の保存と、会員が指定した範囲での表示
・AI機能（文章生成・画像解析・読み上げ）の提供
・不正利用の防止、サービスの改善

3. 外部サービスへの送信
・データは Google スプレッドシート／Google ドライブに保存します。
・AI機能を使うと、該当する文章や画像が Google の Gemini API に送信されます。
・潮汐データは気象庁のWebサイトから取得します。
・地図は OpenStreetMap のタイルを表示します。
・Web記事から登録する場合、指定したURLのページを本サービスのサーバー（Google Apps Script）が読み込み、本文を Gemini API に送信します。
・音声入力はブラウザの音声認識機能を使います（ブラウザによっては音声が提供元のサーバーで処理されます）。

4. 第三者提供
法令に基づく場合を除き、本人の同意なく第三者に個人情報を提供しません。メールアドレスは他の会員に表示しません。

5. 位置情報
ポイントの位置は、会員が選んだ精度（正確／約1kmぼかし／非表示）で他の会員に表示されます。

6. 開示・訂正・削除
ご自身の情報の開示・訂正・削除は、運営者までご連絡ください。

7. 改定
本ポリシーを改定する場合は本サービス上でお知らせします。`;

  const CONSENTS = [
    { id: 'safety', label: '安全に関する注意書きを読みました', body: '天候の急変・高波・離岸流・増水に注意し、海や川・磯・堤防ではライフジャケットを着用します。天気予報や潮汐、河川の水位を確認し、危険を感じたらすぐに中止します。' },
    { id: 'disclaimer', label: '免責事項に同意します', body: '掲載情報やAI（Gemini）のコメント・魚種推定・提案の正確性は保証されません。潮汐や地形の情報も参考としてご利用ください。' },
    { id: 'self', label: '自己責任で利用します', body: '釣行・キャンプ・調理（魚の下処理、生食、寄生虫や食中毒への注意を含む）は、ご自身の判断と責任で行います。' },
    { id: 'trouble', label: '会員同士のトラブルは当事者間で解決します', body: '交流や情報交換で生じたトラブルについて、運営者は仲裁や責任を負いません。' },
    { id: 'rules', label: '立入禁止区域・漁業権・遊漁規則・キャンプ場ルールを守ります', body: '立入禁止の堤防や私有地に入らない、漁業権の対象魚種・禁漁期間・サイズ制限を守る、キャンプ場の直火・ゴミ・騒音などのルールを守ります。' },
    { id: 'terms', label: '利用規約・プライバシーポリシーに同意します', body: null }
  ];

  function renderConsents() {
    $('#consent-list').innerHTML = CONSENTS.map(c => `
      <div class="consent-item">
        <label><input type="checkbox" name="agree" value="${c.id}"> <span>${esc(c.label)}</span></label>
        <details><summary>内容を読む</summary>
          ${c.body ? '<p>' + esc(c.body) + '</p>' : '<div class="terms-box" tabindex="0">' + esc(TERMS) + '</div>'}
        </details>
      </div>`).join('');
    const update = () => {
      const all = $$('#consent-list input[name=agree]');
      $('#btn-register').disabled = !all.every(i => i.checked);
    };
    $$('#consent-list input').forEach(i => i.addEventListener('change', update));
    $('#btn-check-all').addEventListener('click', () => {
      $$('#consent-list details').forEach(d => { d.open = true; });
      $$('#consent-list input').forEach(i => { i.checked = true; });
      update();
      App.toast('内容を表示しました。目を通してから登録してください');
    });
    update();
  }

  /* 目のアイコン（表示／非表示） */
  function bindEyes(root) {
    $$('.pw-eye', root).forEach(b => {
      b.addEventListener('click', () => {
        const input = b.previousElementSibling;
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        b.classList.toggle('on', show);
        b.setAttribute('aria-label', show ? 'パスワードを隠す' : 'パスワードを表示');
        b.textContent = show ? '🙈' : '👁';
      });
    });
  }
  App.bindEyes = bindEyes;

  App.showAuth = (panel) => {
    if (!$('#modal').hidden) App.closeModal();
    $('#app-screen').hidden = true;
    $('#public-screen').hidden = true;
    $('#auth-screen').hidden = false;
    $$('.auth-panel').forEach(p => { p.hidden = p.dataset.panel !== panel; });
    const isForced = App.user && App.user.mustChange;
    $('#btn-change-cancel').hidden = panel !== 'change' || isForced || !App.user;
    $('#change-hint').textContent = isForced ? 'はじめてのログイン（または仮パスワード）です。新しいパスワードを決めてください。' : '新しいパスワードを入力してください。';
    const first = $('.auth-panel:not([hidden]) input');
    if (first) first.focus();
  };

  App.showApp = () => {
    $('#auth-screen').hidden = true;
    $('#public-screen').hidden = true;
    $('#app-screen').hidden = false;
    $('#me-name').textContent = App.user.nickname;
    // 共有リンクから来た場合は、その投稿へ
    const pending = sessionStorage.getItem('tcm_pending');
    if (pending) { sessionStorage.removeItem('tcm_pending'); history.replaceState(null, '', pending); }
    else if (/^#\/public/.test(location.hash)) history.replaceState(null, '', '#/map');
    App.render();
    if (!App.user.tutorialDone && App.Help) setTimeout(() => App.Help.tutorial(), 400);
  };

  function formData(form) {
    const o = {};
    new FormData(form).forEach((v, k) => { if (o[k] !== undefined) o[k] = [].concat(o[k], v); else o[k] = v; });
    return o;
  }

  function init() {
    renderConsents();
    bindEyes(document);
    $$('[data-go]').forEach(b => b.addEventListener('click', () => App.showAuth(b.dataset.go)));

    $('#form-login').addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = formData(e.target);
      try {
        const r = await App.api('login', { email: d.email, password: d.password }, { loadingText: 'ログイン中…' });
        App.setSession(r.token, r.user);
        e.target.reset();
        if (r.user.mustChange) App.showAuth('change'); else App.showApp();
      } catch (err) { App.err(err); }
    });

    $('#form-register').addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = formData(e.target);
      const agreed = $$('#consent-list input:checked').map(i => i.value);
      if (agreed.length < CONSENTS.length) return App.toast('すべての項目にチェックしてください', true);
      try {
        const r = await App.api('register', { nickname: d.nickname, email: d.email, agreed: agreed }, { loadingText: '登録中…' });
        App.toast(r.message);
        e.target.reset(); renderConsents();
        App.showAuth('login');
        $('#form-login [name=email]').value = d.email;
      } catch (err) { App.err(err); }
    });

    $('#form-forgot').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const r = await App.api('forgotPassword', { email: formData(e.target).email });
        App.toast(r.message);
        App.showAuth('login');
      } catch (err) { App.err(err); }
    });

    $('#form-change').addEventListener('submit', async (e) => {
      e.preventDefault();
      const d = formData(e.target);
      if (d.newPassword !== d.newPassword2) return App.toast('確認用のパスワードが一致しません', true);
      if (!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(d.newPassword)) return App.toast('8文字以上で、英字と数字を両方含めてください', true);
      try {
        const r = await App.api('changePassword', { oldPassword: d.oldPassword, newPassword: d.newPassword });
        App.user = Object.assign(App.user || {}, r.user, { mustChange: false });
        e.target.reset();
        App.toast('パスワードを変更しました');
        App.showApp();
      } catch (err) { App.err(err); }
    });
    $('#btn-change-cancel').addEventListener('click', () => App.showApp());

    $('#btn-logout').addEventListener('click', async () => {
      try { await App.api('logout', {}, { silent: true }); } catch (e) {}
      App.clearSession();
      App.showAuth('login');
    });
    $('#btn-pwchange').addEventListener('click', () => { $('#side-menu').hidden = true; App.showAuth('change'); });
  }

  App.Auth = { init: init, TERMS: TERMS };
})();
