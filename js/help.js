/* help.js — 使い方ページと初回チュートリアル（読み上げ対応） */
(function () {
  'use strict';
  const App = window.App;
  const { $, $$, esc } = App;

  const SECTIONS = [
    { id: 'point', title: '📍 ポイントを登録する', steps: [
      '下の「地図」を開きます。',
      '右下の「＋」ボタンを押し、地図の上で登録したい場所をタップします。',
      'ポイント名、種別（海・川・湖・磯・堤防・キャンプ場）、メモを入れます。メモはマイクのボタンで声でも入力できます。',
      '「位置の公開範囲」を選びます。正確な位置、約1kmぼかし、非表示の3つです。秘密のポイントは「約1kmぼかし」か「非表示」がおすすめです。自分には常に正確な位置で表示されます。',
      '「保存する」を押せば完了です。'
    ] },
    { id: 'catch', title: '🐟 釣果を記録する', steps: [
      '「釣果」を開き、右下の「＋」を押します。ポイントの詳しい画面からも記録できます。',
      '日時、魚種、サイズ、匹数、天気、潮回り、仕掛け、エサ、メモを入れます。潮回りは日付から自動で目安が入ります。',
      '写真を選ぶと「写真から魚種を推定」ボタンが出ます。AIの推定は間違えることがあるので、違っていたら魚種を直してください。',
      '「保存する」で記録されます。'
    ] },
    { id: 'tide', title: '🌊 潮の見方', steps: [
      'ポイントの詳しい画面に「潮汐と狙い目」があります。',
      '日付を選ぶと、近くの観測地点の潮位を気象庁の潮位表から取得してグラフにします。山が満潮、谷が干潮です。',
      '大潮は潮の動きが大きく、小潮や長潮は動きが小さい日です。一般に、潮が動き始める時間帯は魚の活性が上がりやすいといわれます。',
      '取得できないときは「手入力する」を開いて、潮見表で調べた満潮・干潮の時刻と潮位を入れてください。',
      '「狙い目の時間帯・立ち位置をAIに聞く」を押すと、地形と潮回りから参考コメントが出ます。現地の状況と安全を最優先にしてください。'
    ] },
    { id: 'earth', title: '🌍 Google Earth Studio で空撮映像を作る', steps: [
      'ポイントの詳しい画面の「Earth Studio 空撮プロジェクト」で、動きかた・長さ・半径・高さを選び「.esp をダウンロード」を押します。',
      'パソコンの Chrome で Google Earth Studio（earth.google.com/studio）を開き、Googleアカウントでログインします。はじめての方は利用の申し込みが必要な場合があります。',
      'プロジェクトの作成画面で、ESPファイルを読み込む（Import）を選び、ダウンロードした .esp を指定します。',
      'うまく読み込めないときは「Quick Start」の「Orbit」を選び、画面に表示された座標を入れると、同じように旋回する映像が作れます。',
      '再生して確認したら、右上の「Render」を押します。形式に MP4（動画）が選べるときはそれを選びます。画像の連番で書き出された場合は、動画編集アプリなどで MP4 にまとめます。',
      '画面にGoogle Earthのクレジット表示を残すなど、Earth Studio の利用条件を守ってください。',
      'できた MP4 を、ポイントの詳しい画面の「映像を追加する」からアップロードします。大きいファイルは、Driveにアップロードしてから、そのURLを貼り付けても使えます。'
    ] },
    { id: 'share', title: '🔒 公開設定', steps: [
      '新しく作った投稿は、最初はすべて「非公開」で、自分だけが見られます。',
      '公開範囲は、非公開、指定した会員のみ、全体公開の3つです。',
      '「指定した会員のみ」では、ニックネームで会員を探して追加できます。家族や友人などのグループを作っておくと、まとめて指定できます。',
      'メニューの「公開管理」では、自分の投稿の一覧から、トグルスイッチで公開・非公開をその場で切り替えられます。公開相手の追加や削除もここでできます。'
    ] },
    { id: 'line', title: '💬 LINEで共有する', steps: [
      '投稿の詳しい画面の下にある「LINEで送る」を押すと、LINEの送信画面が開きます。',
      '「URLをコピー」でリンクをコピーして、メールなどに貼り付けることもできます。スマホでは「共有」ボタンから他のアプリにも送れます。',
      '限定公開や非公開の投稿は、リンクを開いても、ログインして見る権限がある人だけが見られます。'
    ] },
    { id: 'voice', title: '🎤 音声入力', steps: [
      'メモや投稿の入力欄の右下にあるマイクのボタンを押すと、声で入力できます。',
      '話している間に少し間があいても、止まらずに聞き続けます。',
      '入力が終わったら、赤い「■」ボタンを押して止めてください。',
      'マイクの使用を許可するよう表示されたら「許可」を選んでください。'
    ] },
    { id: 'tts', title: '🔊 読み上げ', steps: [
      '仕掛け解説、レシピ手順、ポイント案内、この使い方ページには「読み上げ」ボタンがあります。',
      '押すとAIの声で読み上げます。もう一度押すと止まります。',
      '声の種類や話し方（ふつう・ゆっくり・案内係ふう）は、メニューの「設定」で変えられます。'
    ] },
    { id: 'safety', title: '🦺 安全のために', steps: [
      '海や川、磯、堤防ではライフジャケットを着用しましょう。',
      '天気予報、波の高さ、河川の水位を必ず確認し、天候の急変や増水の気配があればすぐに中止しましょう。',
      '立入禁止区域には入らず、漁業権や遊漁規則、キャンプ場のルールを守りましょう。',
      'AIのコメントや掲載情報は参考です。現地の状況と自分の判断を優先してください。'
    ] }
  ];
  const sectionText = s => s.title.replace(/^[^\s]+\s/, '') + '。' + s.steps.map((t, i) => (i + 1) + '。' + t).join('');

  App.route('help', (el) => {
    el.innerHTML = `<h2>📖 使い方</h2>
      <div class="actions"><span id="help-all"></span><button class="btn small" id="help-tutorial">▶ はじめてガイドをもう一度見る</button></div>
      ${SECTIONS.map(s => `<section class="help-sec" id="help-${s.id}"><h3>${esc(s.title)}</h3><ol>${s.steps.map(t => `<li>${esc(t)}</li>`).join('')}</ol><div class="h-tts"></div></section>`).join('')}
      <p class="center muted small">バージョン ${esc(window.CONFIG.APP_VERSION)}</p>`;
    $('#help-all').appendChild(App.TTS.button(() => SECTIONS.map(sectionText).join('\n'), '🔊 すべて読み上げ'));
    SECTIONS.forEach(s => $('#help-' + s.id + ' .h-tts').appendChild(App.TTS.button(() => sectionText(s), '🔊 この項目を読み上げ')));
    $('#help-tutorial').addEventListener('click', () => tutorial(true));
  });

  /* ---------- 初回チュートリアル ---------- */
  const SLIDES = [
    { t: 'ようこそ！🎣', b: '「潮よみ釣りキャンプ帳」は、釣れた場所と釣果を地図に記録し、仲間と共有するアプリです。' },
    { t: '📍 ポイントを登録', b: '地図の「＋」を押して場所をタップ。秘密のポイントは「約1kmぼかし」や「非表示」で守れます。' },
    { t: '🐟 釣果と潮', b: '釣果を記録すると、魚種別・月別・潮回り別に分析できます。ポイントでは潮汐グラフとAIの狙い目コメントも見られます。' },
    { t: '🤝 世代をこえて交流', b: 'ベテランの「仕掛けの知恵」と若い世代の「キャンプ飯レシピ」を、「教えて／教えます」で交換しましょう。' },
    { t: '🔒 公開は自分で決める', b: '投稿は最初「非公開」です。家族や友人のグループだけに見せることもできます。LINEでの共有もかんたんです。' },
    { t: '🦺 安全第一で', b: 'ライフジャケットを着用し、天候の急変・高波・増水に注意しましょう。困ったときは「使い方」を開いてください。' }
  ];
  function tutorial(manual) {
    let i = 0;
    const paint = (root) => {
      const s = SLIDES[i];
      $('#tu-body', root).innerHTML = `<h2>${esc(s.t)}</h2><p style="font-size:1.1em">${esc(s.b)}</p>`;
      $('#tu-dots', root).innerHTML = SLIDES.map((_, k) => `<span class="${k === i ? 'on' : ''}"></span>`).join('');
      $('#tu-prev', root).disabled = i === 0;
      $('#tu-next', root).textContent = i === SLIDES.length - 1 ? 'はじめる' : '次へ ▶';
    };
    // 表示した時点で「見た」ことにする（✕で閉じても次回は出さない。使い方からいつでも再表示可）
    if (!manual && App.user && !App.user.tutorialDone) {
      App.user.tutorialDone = true;
      App.api('setTutorialDone', {}, { silent: true }).catch(() => {});
    }
    const finish = () => App.closeModal();
    App.modal(`<div id="tu-body"></div><div class="tutorial-dots" id="tu-dots"></div>
      <div class="tts-bar" id="tu-tts"></div>
      <div class="row between" style="margin-top:12px"><button class="btn" id="tu-prev">◀ 戻る</button><button class="link" id="tu-skip">スキップ</button><button class="btn primary" id="tu-next"></button></div>`, (root) => {
      $('#tu-tts', root).appendChild(App.TTS.button(() => SLIDES[i].t + '。' + SLIDES[i].b, '🔊 読み上げ'));
      $('#tu-prev', root).addEventListener('click', () => { App.TTS.stop(); i = Math.max(0, i - 1); paint(root); });
      $('#tu-next', root).addEventListener('click', () => { App.TTS.stop(); if (i < SLIDES.length - 1) { i++; paint(root); } else finish(); });
      $('#tu-skip', root).addEventListener('click', finish);
      paint(root);
    });
  }

  App.Help = { tutorial: () => tutorial(false), SECTIONS: SECTIONS };
})();
