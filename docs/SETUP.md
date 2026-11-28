# 潮よみ釣りキャンプ帳 — 設定手順書・シート定義（v1.0.0）

## 0. ファイル構成

```
tsuri-camp-map/
├─ index.html          … 画面の骨組み
├─ config.js           … GAS_URL・バージョン・Geminiモデル設定（ここだけ差し替え）
├─ css/style.css       … デザイン（スマホファースト・高コントラスト）
├─ js/
│   ├─ core.js         … API通信・共通部品・ルーター
│   ├─ auth.js         … 登録／ログイン／パスワード変更・再発行／利用規約全文
│   ├─ components.js   … 音声入力・読み上げ(TTS)・公開範囲エディタ・共有・コメント
│   ├─ tide.js         … 潮汐グラフ（気象庁）・手入力・AI狙い目コメント
│   ├─ earth.js        … Earth Studio .esp 生成
│   ├─ map.js          … ポイントマップ・ポイント詳細・空撮動画
│   ├─ posts.js        … 釣果・仕掛け・レシピ
│   ├─ exchange.js     … 教えて／教えます・魚→キャンプ飯・お気に入り
│   ├─ analysis.js     … 傾向分析（Chart.js）
│   ├─ manage.js       … 公開管理・グループ
│   ├─ help.js         … 使い方・初回チュートリアル
│   └─ app.js          … 起動処理・設定画面
├─ gas/Code.gs         … バックエンド（GitHub には置かなくてもOK）
└─ docs/SETUP.md       … この手順書
```

---

## 1. スプレッドシートの準備

1. Google ドライブで新しいスプレッドシートを作成（名前例：`潮よみ釣りキャンプ帳_DB`）。
2. URL の `/d/` と `/edit` の間が **スプレッドシートID** です。
3. シートは GAS の `setup()` を実行すると自動で作られます（手作業不要）。

### シート構成と列定義

| シート | 列（A列から順に） | 説明 |
|---|---|---|
| **Users**（会員） | userId, nickname, email, salt, hash, mustChange, failCount, lockedUntil, tutorialDone, createdAt, lastLogin, status | hash はソルト付きSHA-256（反復500回）。mustChange=TRUE で初回パスワード変更を強制。failCount 5回で lockedUntil に15分後を記録。status=disabled で利用停止 |
| **Sessions** | token, userId, expiresAt, createdAt | ログイン有効期間14日 |
| **Points**（ポイント） | id, ownerId, name, type, lat, lng, precision, memo, videoFileId, videoUrl, createdAt, updatedAt, source | type＝海/川/湖/磯/堤防/キャンプ場。precision＝exact/blur1km/hidden。lat,lng は常に正確な値を保存し、他人に返すときだけGASでぼかす |
| **Catches**（釣果） | id, ownerId, pointId, datetime, fish, size, count, weather, tide, photoFileId, tackle, bait, memo, aiFish, createdAt, updatedAt, source | aiFish はAI推定結果（参考） |
| **Tackles**（仕掛け） | id, ownerId, title, targetFish, body, tips, imageFileId, aiSummary, createdAt, updatedAt, source | aiSummary はAIの初心者向け要約・用語解説 |
| **Recipes**（レシピ） | id, ownerId, title, ingredients, steps, tools, fishArrange, imageFileId, createdAt, updatedAt, source | source＝出典・参考（記事URLなど）。v1.1.0で追加（見出しは自動で追加されます） |
| **Shares**（公開設定） | type, itemId, ownerId, visibility, allowUsers, allowGroups, updatedAt | visibility＝private（非公開）/limited（指定した会員のみ）/members（登録者全員）/anyone（非登録者含む）。既定 private。v1.0の public は members として扱います。allowUsers, allowGroups はカンマ区切りID |
| **Groups** | id, ownerId, name, memberIds, createdAt, updatedAt | 家族・友人などのグループ |
| **Comments** | id, targetType, targetId, userId, body, createdAt | targetType＝point/catch/tackle/recipe/request |
| **Likes** | id, targetType, targetId, userId, createdAt | |
| **Favorites** | id, targetType, targetId, userId, createdAt | |
| **Requests**（教えて／教えます） | id, userId, kind, category, title, body, status, createdAt, updatedAt | kind＝ask/offer、category＝tackle/recipe、status＝open/done |
| **TideStations** | code, name, lat, lng | 気象庁 潮位表掲載地点（約240地点を自動登録） |
| **Logs** | time, userId, action, detail, keyUsed, model, status | keyUsed に GEMINI_API_KEY_1〜3 のどれを使ったかを記録 |

> ※ 依頼にあった「公開設定」シート＝ **Shares** です。権限はポイント・釣果・仕掛け・レシピ共通でここ1枚で管理します。

---

## 2. Drive フォルダの準備（Drive フォルダIDの設定）

1. Google ドライブにフォルダを作成（例：`潮よみ釣りキャンプ帳_ファイル`）。
2. フォルダを開いたときの URL `https://drive.google.com/drive/folders/XXXXXXXX` の `XXXXXXXX` が **フォルダID** です。
3. このIDを、後述のスクリプトプロパティ `DRIVE_FOLDER_ID` に設定します。
4. `setup()` 実行時に、中に次のサブフォルダが作られます。
   - `photos` … 釣果写真・仕掛け図解・レシピ写真
   - `earth_studio_videos` … Earth Studio の書き出し MP4
   - `audio` … 音声（予備）
5. **フォルダは「リンクを知っている全員」に共有しないでください。** ファイルは GAS が権限チェックをしてから返します（限定公開の写真が漏れないため）。

---

## 3. GAS のデプロイ

1. スプレッドシートを開き、**拡張機能 → Apps Script**。
2. 最初からある `コード.gs` の中身をすべて消し、`gas/Code.gs` の全文を貼り付けて保存。
3. 左の「⚙️ プロジェクトの設定」→ タイムゾーンを **(GMT+09:00) 東京** に。
4. 次の「スクリプトプロパティの設定」を行う。
5. エディタ上部の関数選択で **`authorize`** を選び「実行」→ 権限を承認（Drive・メール・外部URL）。
6. 続けて **`setup`** を実行 → シートとサブフォルダが作られます。
7. 右上 **デプロイ → 新しいデプロイ**
   - 種類：**ウェブアプリ**
   - 説明：v1.0.0
   - 次のユーザーとして実行：**自分**
   - アクセスできるユーザー：**全員**
8. 表示された **ウェブアプリURL（…/exec）** をコピー → `config.js` の `GAS_URL` に貼り付け。

> **コードを更新したとき**：デプロイ → デプロイを管理 → ✏️ → バージョン「新バージョン」→ デプロイ。URL は変わりません。

### 動作確認
ブラウザで `GAS_URL` を開き、`{"ok":true,"app":"潮よみ釣りキャンプ帳","version":"v1.0.0",…}` と出ればOK。

---

## 4. スクリプトプロパティの設定

Apps Script の **⚙️ プロジェクトの設定 → スクリプト プロパティ → プロパティを追加**。

| プロパティ | 値 | 必須 |
|---|---|---|
| `SPREADSHEET_ID` | スプレッドシートID | スプレッドシートにバインドしていれば省略可 |
| `DRIVE_FOLDER_ID` | 手順2のフォルダID | 必須 |
| `GEMINI_API_KEY_1` | 第1優先の Gemini APIキー | 必須 |
| `GEMINI_API_KEY_2` | 第2優先のキー | 任意 |
| `GEMINI_API_KEY_3` | 第3優先のキー | 任意 |
| `APP_URL` | `https://kenken6291.github.io/tsuri-camp-map/` | 推奨（メール本文に記載） |

- APIキーは Google AI Studio（aistudio.google.com）の「Get API key」で作成します。別プロジェクトのキーを2〜3本用意すると、クォータ超過時の切り替えが有効に働きます。
- **429・403・5xx・クォータ超過**のとき、自動で次のキーに切り替えます。どのキーを使ったかは **Logs** シートの `keyUsed` 列で確認できます。
- APIキーはフロントには一切出ません（GAS 内だけで使用）。

---

## 5. Gemini モデルの設定（config.js）

```js
GEMINI: {
  MODELS: {
    hydrogen: { label: '4 Hydrogen', desc: '日々の暮らしをサポート（軽い処理）', id: '…' },
    neon:     { label: '4 Neon',     desc: '詳細な分析', badge: 'New', id: '…' },
    carbon:   { label: '4 Carbon',   desc: 'コードと複雑な作業', id: '…' }
  },
  AUTO_ROUTE: { tackleSummary:'hydrogen', recipeSuggest:'hydrogen', fishPhoto:'neon', tideComment:'neon', trend:'neon', free:'carbon' },
  TTS_MODEL: '…'
}
```

- 初期値は仮のID（Gemini 2.5 系）です。提供状況が変わっている可能性があるため、**アプリにログイン →「設定」→「利用できるモデルを確認」** で、お使いのキーで使えるモデルID一覧が出るので、`id` と `TTS_MODEL` をそれに合わせて書き換えてください。
- GAS 側は `gemini-` で始まるIDなら受け付けます（config.js だけ変えればOK）。
- 思考レベル（低・中・高）は、Gemini 3 系以降は `thinkingLevel`、2.5 系は `thinkingBudget` に自動変換します。未対応のモデルでは自動で外して再試行します。
- 読み上げ（TTS）は **本文だけ** を `contents` に渡し、話し方の指定は `systemInstruction` に分けて渡しています。さらに「〜で読み上げてください」のような行は送信前にフロントと GAS の両方で取り除きます。

---

## 6. GitHub Pages での公開

1. GitHub で新しいリポジトリ **`tsuri-camp-map`** を作成（Public）。
2. 次のファイルをアップロード（フォルダ構成を保つ）：
   `index.html`、`config.js`、`css/style.css`、`js/` フォルダ一式
   （`gas/Code.gs` と `docs/` は置いても置かなくても動作に影響しません）
3. **Settings → Pages** → Source：**Deploy from a branch**、Branch：**main / (root)** → Save。
4. 1〜2分後、`https://kenken6291.github.io/tsuri-camp-map/` で公開されます。
5. `config.js` の `GAS_URL` が設定済みか確認。バージョンを上げるときは `APP_VERSION` を変更（フッターとログイン画面に表示）。
6. 更新が反映されないときは、スマホのブラウザでページを再読み込み（キャッシュ削除）してください。

---

## 7. Google Earth Studio の書き出し手順

1. アプリでポイントを開き、「🌍 Google Earth Studio 空撮プロジェクト」で
   動きかた（接近→旋回／旋回のみ）、長さ、半径、高さ、画面サイズを選び **「.esp をダウンロード」**。
2. パソコンの **Chrome** で Google Earth Studio（https://earth.google.com/studio/）を開き、Googleアカウントでログイン（初回は利用申し込みが必要な場合があります）。
3. プロジェクト作成画面で **ESPファイルの読み込み（Import）** を選び、ダウンロードした `.esp` を指定。
4. **読み込めない場合の代替**：「Quick Start」→「Orbit」を選び、アプリに表示された座標（例 `35.30000, 139.60000`）を入力。高度・半径・長さを同じくらいに設定すれば、ほぼ同じ映像になります。アプリの「キーフレーム表（CSV）」も参考にできます。
5. プレビューで確認し、右上 **Render** →
   - 形式に **MP4（動画）** があればそれを選択。
   - 画像（JPEG連番）しか出ない場合は、動画編集アプリでつなぐか、ffmpeg を使います：
     ```
     ffmpeg -framerate 30 -i 画像フォルダ/ファイル名_%03d.jpeg -c:v libx264 -pix_fmt yuv420p -crf 23 -preset veryfast out.mp4
     ```
   - アプリ内で再生しやすいよう、**720p・15〜20秒・25MB以下** がおすすめです。
6. 画面内の Google Earth のクレジット（帰属表示）は消さないでください（Earth Studio の利用条件）。
7. アプリのポイント詳細 →「⬆ 映像を追加する」から MP4 をアップロード。
   25MBを超える場合は、ドライブの `earth_studio_videos` フォルダに直接アップロードし、そのファイルのURLを「DriveのURL」に貼り付けて保存します（この場合、25MBを超える動画は Drive のプレビューで再生されるため、そのファイルだけ Drive 側の共有設定が必要です）。

---

## 8. 潮汐データについて

- 気象庁「潮位表」のテキスト（`https://www.data.jma.go.jp/kaiyou/data/db/tide/suisan/txt/{年}/{地点記号}.txt`）を GAS で取得し、6時間キャッシュします。
- 書式：1〜72桁＝毎時潮位（3桁×24）、73〜78桁＝年月日、79〜80桁＝地点記号、81〜108桁＝満潮（時刻4桁＋潮位3桁×4）、109〜136桁＝干潮。
- ポイントから一番近い観測地点を自動で選びます（TideStations シート。地点を増減したい場合はシートを編集）。
- URL変更などで取得できない場合は、画面で「手入力」に切り替わります。URLは `Code.gs` 冒頭の `APP.TIDE_URL` で変更できます。

---

## 9. セキュリティと運用メモ

- **権限チェックはすべて GAS 側**（`canView_`）で行います。一覧・詳細・写真/動画の取得・コメント・いいね・お気に入りのすべてで確認しています。
- 限定公開の投稿は、共有リンクを開いてもログイン＆権限がないと「見る権限がありません」と表示されます。
- 位置のぼかし（約1km）は、GAS が他人へ返すときに約1.1km格子へ丸め、投稿ごとに決まったずれを加えます（毎回同じ位置になり、平均で真の位置が分かることはありません）。
- 会員の利用停止：Users シートの `status` を `disabled` に。
- ロック解除：Users シートの `lockedUntil` を空に、`failCount` を 0 に。
- メール送信は MailApp を使用（無料アカウントは1日100通程度まで）。
- ログが増えたら Logs シートの古い行を削除してください。

## 9-2. v1.1.0 の追加機能メモ
- **公開範囲**：非公開／指定した会員のみ／登録者全員／非登録者含む の4段階。「非登録者含む」はログイン不要の `publicList` `publicGetItem` `publicGetFile` で閲覧できます（それ以外の投稿は返しません）。
- **一括変更**：公開管理でチェック → 全選択／選択解除 → 公開範囲を選んで一括変更（`setShareBulk`、自分の投稿のみ・最大500件）。
- **情報登録**：写真・Web記事URL・テキストから Gemini が読み取り＆内容チェック（`importFetch` でページ本文を取得 → `ai` の task=`import`）。記事は要約して登録し、出典を source 列に保存します。
- **更新手順**：Code.gs を全文差し替え → デプロイを管理 → 新バージョンでデプロイ（URLは変わりません）。シートの列は自動で追加されます。

## 10. 更新履歴
- v1.0.0（2026-11-28）初版
- v1.0.1（2026-11-28）画面をすばやく切り替えたときに「Cannot read properties of null」が表示される不具合を修正
- v1.1.0（2026-11-29）公開範囲に「登録者全員」「非登録者含む」を追加、公開管理の一括変更（全選択・選択解除）、写真・Web記事からのAI読み取り＆内容チェック登録を追加
- v1.1.1（2026-11-29）出典・参考に複数のURLがあるとき、つながった1本の文字列になりリンクできなかった不具合を修正（URLごとに1行ずつリンク表示）。読み込みファイルにバージョン番号を付けてブラウザのキャッシュで古い表示が残らないようにした
