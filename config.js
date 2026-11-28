/**
 * 潮よみ釣りキャンプ帳 — 設定ファイル
 * デプロイURLやモデルIDはここだけ差し替えればOKです。
 */
window.CONFIG = {
  APP_NAME: '潮よみ釣りキャンプ帳',
  APP_VERSION: 'v1.1.1',

  // GAS ウェブアプリのデプロイURL（/exec で終わるURL）に差し替えてください
  GAS_URL: 'https://script.google.com/macros/s/AKfycbzvJv4AowERv6KBdnocCCAFUbB4jddE5x9LGAKkaWYrUPsZtr6J2kf4rK4aYBCsz7l_ig/exec',

  // 公開URL（共有リンクの組み立てに使用）
  PUBLIC_URL: 'https://kenken6291.github.io/tsuri-camp-map/',

  // 地図の初期表示（日本全体）
  MAP: { center: [35.0, 137.0], zoom: 5, tile: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png' },

  // 写真は送信前にこの長辺(px)まで縮小します
  IMAGE_MAX_PX: 1600,
  VIDEO_MAX_MB: 25,

  /**
   * Gemini モデル設定
   * id は Google AI Studio の実際のモデルIDに差し替えてください。
   * （アプリの「設定」→「利用できるモデルを確認」で一覧を表示できます）
   */
  GEMINI: {
    MODELS: {
      hydrogen: { label: '4 Hydrogen', desc: '日々の暮らしをサポート（軽い処理）', id: 'gemini-2.5-flash-lite' },
      neon:     { label: '4 Neon',     desc: '詳細な分析', badge: 'New',            id: 'gemini-2.5-flash' },
      carbon:   { label: '4 Carbon',   desc: 'コードと複雑な作業',                  id: 'gemini-2.5-pro' }
    },
    // 自動モード：処理の種類 → 使うモデル
    AUTO_ROUTE: {
      tackleSummary: 'hydrogen',   // 短い要約・用語解説
      recipeSuggest: 'hydrogen',   // キャンプ飯提案
      fishPhoto:     'neon',       // 画像解析
      tideComment:   'neon',       // 地形×潮の分析
      trend:         'neon',       // 傾向分析
      free:          'carbon'      // 複雑な作業
    },
    DEFAULT_MODE: 'auto',          // auto | hydrogen | neon | carbon
    DEFAULT_THINKING: 'low',       // low | medium | high
    TTS_MODEL: 'gemini-2.5-flash-preview-tts',
    TTS_VOICES: [
      { id: 'Kore',   label: 'しっかり（女性的）' },
      { id: 'Aoede',  label: 'やわらか（女性的）' },
      { id: 'Charon', label: '落ち着き（男性的）' },
      { id: 'Puck',   label: '明るい（男性的）' }
    ],
    // 読み上げのスタイル（本文とは別にシステム側で渡します）
    TTS_STYLES: {
      normal: '落ち着いた、聞き取りやすい速さで話す。',
      slow:   'ゆっくり、はっきりと、間を少し多めにとって話す。',
      guide:  '屋外の案内係のように、明るく親しみやすく話す。'
    }
  },

  LINE_SHARE: 'https://social-plugins.line.me/lineit/share?url='
};
