/**
 * 潮よみ釣りキャンプ帳 — バックエンド（Google Apps Script / JSON API）
 * ------------------------------------------------------------------
 * フロント（GitHub Pages）から POST（Content-Type: text/plain）で JSON を受け取り、
 * JSON を返します。権限チェックはすべてここで行います。
 *
 * スクリプトプロパティ（必須／任意）
 *   SPREADSHEET_ID      … データ用スプレッドシートID（未設定ならバインド先）
 *   DRIVE_FOLDER_ID     … 写真・動画・音声を保存する Drive フォルダID（必須）
 *   GEMINI_API_KEY_1    … 第1優先キー
 *   GEMINI_API_KEY_2    … 第2優先キー（任意）
 *   GEMINI_API_KEY_3    … 第3優先キー（任意）
 *   APP_URL             … 公開URL（メール本文に記載）例 https://kenken6291.github.io/tsuri-camp-map/
 */

const APP = {
  NAME: '潮よみ釣りキャンプ帳',
  VERSION: 'v1.1.0',
  SESSION_HOURS: 24 * 14,      // ログイン有効期間
  LOCK_MAX_FAIL: 5,            // 連続失敗でロック
  LOCK_MINUTES: 15,            // ロック時間
  HASH_ITER: 500,              // ハッシュ反復回数
  MAX_IMAGE_MB: 8,
  MAX_VIDEO_MB: 25,
  MAX_SERVE_MB: 25,            // getFile で返せる最大サイズ
  TIDE_URL: 'https://www.data.jma.go.jp/kaiyou/data/db/tide/suisan/txt/{YYYY}/{CODE}.txt',
  GEMINI_BASE: 'https://generativelanguage.googleapis.com/v1beta/models/',
  DEFAULT_MODEL: 'gemini-2.5-flash',
  DEFAULT_TTS_MODEL: 'gemini-2.5-flash-preview-tts'
};

/* ---------- シート定義 ---------- */
const SHEETS = {
  Users:    ['userId','nickname','email','salt','hash','mustChange','failCount','lockedUntil','tutorialDone','createdAt','lastLogin','status'],
  Sessions: ['token','userId','expiresAt','createdAt'],
  Points:   ['id','ownerId','name','type','lat','lng','precision','memo','videoFileId','videoUrl','createdAt','updatedAt','source'],
  Catches:  ['id','ownerId','pointId','datetime','fish','size','count','weather','tide','photoFileId','tackle','bait','memo','aiFish','createdAt','updatedAt','source'],
  Tackles:  ['id','ownerId','title','targetFish','body','tips','imageFileId','aiSummary','createdAt','updatedAt','source'],
  Recipes:  ['id','ownerId','title','ingredients','steps','tools','fishArrange','imageFileId','createdAt','updatedAt','source'],
  Shares:   ['type','itemId','ownerId','visibility','allowUsers','allowGroups','updatedAt'],
  Groups:   ['id','ownerId','name','memberIds','createdAt','updatedAt'],
  Comments: ['id','targetType','targetId','userId','body','createdAt'],
  Likes:    ['id','targetType','targetId','userId','createdAt'],
  Favorites:['id','targetType','targetId','userId','createdAt'],
  Requests: ['id','userId','kind','category','title','body','status','createdAt','updatedAt'],
  TideStations: ['code','name','lat','lng'],
  Logs:     ['time','userId','action','detail','keyUsed','model','status']
};

/* コンテンツ種別 → シートとフィールド */
const TYPES = {
  point:  { sheet: 'Points',  fields: ['name','type','lat','lng','precision','memo','videoFileId','videoUrl','source'], files: { videoBase64: 'videoFileId' }, label: 'ポイント' },
  catch:  { sheet: 'Catches', fields: ['pointId','datetime','fish','size','count','weather','tide','photoFileId','tackle','bait','memo','aiFish','source'], files: { photoBase64: 'photoFileId' }, label: '釣果' },
  tackle: { sheet: 'Tackles', fields: ['title','targetFish','body','tips','imageFileId','aiSummary','source'], files: { imageBase64: 'imageFileId' }, label: '仕掛け' },
  recipe: { sheet: 'Recipes', fields: ['title','ingredients','steps','tools','fishArrange','imageFileId','source'], files: { imageBase64: 'imageFileId' }, label: 'レシピ' }
};
const POINT_TYPES = ['海','川','湖','磯','堤防','キャンプ場'];
// 公開範囲：非公開／指定した会員のみ／登録者全員／非登録者含む（ログイン不要）
const VIS = ['private','limited','members','anyone'];
function normVis_(v) { return v === 'public' ? 'members' : (VIS.indexOf(v) >= 0 ? v : 'private'); } // 旧 public は登録者全員

/* ================================================================
 * エントリポイント
 * ================================================================ */
function doGet(e) {
  return json_({ ok: true, app: APP.NAME, version: APP.VERSION, time: new Date().toISOString() });
}

function doPost(e) {
  let req = {};
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'JSONの形式が正しくありません' });
  }
  const action = String(req.action || '');
  const data = req.data || {};
  try {
    const pub = PUBLIC_ACTIONS[action];
    if (pub) return json_(Object.assign({ ok: true }, pub(data)));
    const fn = AUTH_ACTIONS[action];
    if (!fn) return json_({ ok: false, error: '不明な操作です: ' + action });
    const user = auth_(req.token);
    if (!user) return json_({ ok: false, error: 'ログインが必要です', code: 'AUTH' });
    if (truthy_(user.mustChange) && action !== 'changePassword' && action !== 'me' && action !== 'logout') {
      return json_({ ok: false, error: 'パスワードの変更が必要です', code: 'MUST_CHANGE' });
    }
    return json_(Object.assign({ ok: true }, fn(user, data)));
  } catch (err) {
    const msg = (err && err.message) || String(err);
    try { log_('', action, 'ERROR: ' + msg, '', '', 'error'); } catch (e2) {}
    const code = /^(FORBIDDEN|NOT_FOUND)/.test(msg) ? msg.split(':')[0] : undefined;
    return json_({ ok: false, error: msg.replace(/^(FORBIDDEN|NOT_FOUND):\s*/, ''), code: code });
  }
}

const PUBLIC_ACTIONS = {
  ping: () => ({ app: APP.NAME, version: APP.VERSION }),
  register: register_,
  login: login_,
  forgotPassword: forgotPassword_,
  // ログイン不要（「非登録者含む」の投稿だけ）
  publicList: (d) => publicList_(d),
  publicGetItem: (d) => publicGetItem_(d),
  publicGetFile: (d) => publicGetFile_(d)
};

const AUTH_ACTIONS = {
  me: (u) => ({ user: publicUser_(u) }),
  logout: logout_,
  changePassword: changePassword_,
  setTutorialDone: (u) => { updateUser_(u.userId, { tutorialDone: true }); return {}; },

  listItems: listItems_,
  getItem: getItem_,
  saveItem: saveItem_,
  deleteItem: deleteItem_,
  getFile: getFile_,

  setShare: setShare_,
  setShareBulk: setShareBulk_,
  listMyShares: listMyShares_,
  importFetch: importFetch_,
  listGroups: listGroups_,
  saveGroup: saveGroup_,
  deleteGroup: deleteGroup_,
  searchUsers: searchUsers_,
  getUsers: getUsers_,

  addComment: addComment_,
  deleteComment: deleteComment_,
  toggleLike: (u, d) => toggleReaction_('Likes', u, d),
  toggleFavorite: (u, d) => toggleReaction_('Favorites', u, d),
  listFavorites: listFavorites_,

  listRequests: listRequests_,
  saveRequest: saveRequest_,
  deleteRequest: deleteRequest_,

  getTide: getTide_,
  ai: ai_,
  tts: tts_,
  listModels: listModels_
};

/* ================================================================
 * 共通ユーティリティ
 * ================================================================ */
function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k); }
function now_() { return new Date().toISOString(); }
function uid_(p) { return (p || '') + Utilities.getUuid().replace(/-/g, '').slice(0, 16); }
function truthy_(v) { return v === true || v === 'TRUE' || v === 'true' || v === 1 || v === '1'; }
function str_(v, max) { v = (v === null || v === undefined) ? '' : String(v); return max ? v.slice(0, max) : v; }
function splitIds_(v) { return str_(v).split(',').map(s => s.trim()).filter(Boolean); }

function ss_() {
  const id = prop_('SPREADSHEET_ID');
  return id ? SpreadsheetApp.openById(id) : SpreadsheetApp.getActiveSpreadsheet();
}
const _sheetCache = {};
function sheet_(name) {
  if (_sheetCache[name]) return _sheetCache[name];
  const ss = ss_();
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, SHEETS[name].length).setValues([SHEETS[name]]).setFontWeight('bold');
    sh.setFrozenRows(1);
    if (name === 'TideStations') seedStations_(sh);
  }
  // 列が増えたときは見出しを自動で追加
  const head = SHEETS[name];
  if (sh.getLastColumn() < head.length) sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
  _sheetCache[name] = sh;
  return sh;
}
/** 全行をオブジェクト配列で返す（_row に行番号） */
function rows_(name) {
  const sh = sheet_(name);
  const last = sh.getLastRow();
  if (last < 2) return [];
  const head = SHEETS[name];
  const vals = sh.getRange(2, 1, last - 1, head.length).getValues();
  const out = [];
  for (let i = 0; i < vals.length; i++) {
    const o = { _row: i + 2 };
    for (let j = 0; j < head.length; j++) {
      let v = vals[i][j];
      if (v instanceof Date) v = v.toISOString();
      o[head[j]] = v;
    }
    out.push(o);
  }
  return out;
}
function append_(name, obj) {
  const head = SHEETS[name];
  sheet_(name).appendRow(head.map(h => (obj[h] === undefined ? '' : obj[h])));
}
function update_(name, rowNum, obj) {
  const head = SHEETS[name];
  const sh = sheet_(name);
  const cur = sh.getRange(rowNum, 1, 1, head.length).getValues()[0];
  const next = head.map((h, i) => (obj[h] === undefined ? cur[i] : obj[h]));
  sh.getRange(rowNum, 1, 1, head.length).setValues([next]);
}
function deleteRows_(name, predicate) {
  const sh = sheet_(name);
  const list = rows_(name).filter(predicate).map(r => r._row).sort((a, b) => b - a);
  list.forEach(r => sh.deleteRow(r));
  return list.length;
}
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}
function log_(userId, action, detail, keyUsed, model, status) {
  try {
    append_('Logs', { time: now_(), userId: userId || '', action: action, detail: str_(detail, 500), keyUsed: keyUsed || '', model: model || '', status: status || 'ok' });
  } catch (e) {}
}

/* ================================================================
 * 認証
 * ================================================================ */
function hash_(salt, pw) {
  let h = salt + ':' + pw;
  for (let i = 0; i < APP.HASH_ITER; i++) {
    const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + salt, Utilities.Charset.UTF_8);
    h = bytes.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join('');
  }
  return h;
}
function tempPassword_() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let s = '';
  for (let i = 0; i < 10; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
  return s + Math.floor(Math.random() * 10);
}
function validEmail_(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e); }
function strongPw_(p) { return typeof p === 'string' && p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p); }
function publicUser_(u) {
  return { userId: u.userId, nickname: u.nickname, mustChange: truthy_(u.mustChange), tutorialDone: truthy_(u.tutorialDone) };
}
function findUserBy_(key, val) {
  val = String(val || '').trim().toLowerCase();
  return rows_('Users').find(u => String(u[key]).trim().toLowerCase() === val) || null;
}
function updateUser_(userId, patch) {
  const u = rows_('Users').find(x => x.userId === userId);
  if (u) update_('Users', u._row, patch);
}
function sendMail_(to, subject, body) {
  MailApp.sendEmail({ to: to, subject: '【' + APP.NAME + '】' + subject, body: body, name: APP.NAME });
}
function mailFooter_() {
  return '\n\n' + (prop_('APP_URL') || '') + '\n※このメールに心当たりがない場合は破棄してください。\n' + APP.NAME;
}

function register_(d) {
  const nickname = str_(d.nickname, 30).trim();
  const email = str_(d.email, 120).trim().toLowerCase();
  if (!nickname) throw new Error('ニックネームを入力してください');
  if (!validEmail_(email)) throw new Error('メールアドレスの形式が正しくありません');
  if (!d.agreed || !Array.isArray(d.agreed) || d.agreed.length < 6) throw new Error('すべての同意項目にチェックしてください');
  return withLock_(() => {
    if (findUserBy_('email', email)) throw new Error('このメールアドレスは登録済みです');
    if (findUserBy_('nickname', nickname)) throw new Error('このニックネームは使われています');
    const pw = tempPassword_();
    const salt = Utilities.getUuid();
    const user = {
      userId: uid_('u'), nickname: nickname, email: email, salt: salt, hash: hash_(salt, pw),
      mustChange: true, failCount: 0, lockedUntil: '', tutorialDone: false,
      createdAt: now_(), lastLogin: '', status: 'active'
    };
    append_('Users', user);
    sendMail_(email, '仮パスワードのお知らせ',
      nickname + ' さん\n\nご登録ありがとうございます。\n仮パスワード：' + pw +
      '\n\n初回ログイン時にパスワードの変更をお願いします。' + mailFooter_());
    log_(user.userId, 'register', nickname);
    return { message: '仮パスワードをメールで送りました。メールをご確認ください。' };
  });
}

function login_(d) {
  const email = str_(d.email).trim().toLowerCase();
  const pw = str_(d.password);
  const u = findUserBy_('email', email);
  const generic = 'メールアドレスまたはパスワードが違います';
  if (!u || u.status === 'disabled') throw new Error(generic);
  const now = Date.now();
  if (u.lockedUntil && new Date(u.lockedUntil).getTime() > now) {
    const min = Math.ceil((new Date(u.lockedUntil).getTime() - now) / 60000);
    throw new Error('ログインに' + APP.LOCK_MAX_FAIL + '回続けて失敗したため一時ロック中です。約' + min + '分後にお試しください');
  }
  if (hash_(u.salt, pw) !== u.hash) {
    const fc = (Number(u.failCount) || 0) + 1;
    if (fc >= APP.LOCK_MAX_FAIL) {
      update_('Users', u._row, { failCount: 0, lockedUntil: new Date(now + APP.LOCK_MINUTES * 60000).toISOString() });
      log_(u.userId, 'lock', 'locked');
      throw new Error('ログインに' + APP.LOCK_MAX_FAIL + '回続けて失敗したため、' + APP.LOCK_MINUTES + '分間ロックしました');
    }
    update_('Users', u._row, { failCount: fc });
    throw new Error(generic + '（あと' + (APP.LOCK_MAX_FAIL - fc) + '回でロック）');
  }
  const token = Utilities.getUuid() + Utilities.getUuid().replace(/-/g, '');
  append_('Sessions', { token: token, userId: u.userId, expiresAt: new Date(now + APP.SESSION_HOURS * 3600000).toISOString(), createdAt: now_() });
  update_('Users', u._row, { failCount: 0, lockedUntil: '', lastLogin: now_() });
  log_(u.userId, 'login', '');
  cleanupSessions_();
  return { token: token, user: publicUser_(u) };
}

function cleanupSessions_() {
  if (Math.random() > 0.1) return;
  const now = Date.now();
  deleteRows_('Sessions', s => new Date(s.expiresAt).getTime() < now);
}

function auth_(token) {
  if (!token) return null;
  const cache = CacheService.getScriptCache();
  let uidCached = cache.get('s_' + token);
  let userId = uidCached;
  if (!userId) {
    const s = rows_('Sessions').find(x => x.token === token);
    if (!s || new Date(s.expiresAt).getTime() < Date.now()) return null;
    userId = s.userId;
    cache.put('s_' + token, userId, 600);
  }
  const u = rows_('Users').find(x => x.userId === userId);
  if (!u || u.status === 'disabled') return null;
  u._token = token;
  return u;
}

function logout_(u) {
  CacheService.getScriptCache().remove('s_' + u._token);
  deleteRows_('Sessions', s => s.token === u._token);
  return {};
}

function changePassword_(u, d) {
  if (hash_(u.salt, str_(d.oldPassword)) !== u.hash) throw new Error('現在のパスワードが違います');
  if (!strongPw_(d.newPassword)) throw new Error('新しいパスワードは8文字以上で、英字と数字を両方含めてください');
  if (d.oldPassword === d.newPassword) throw new Error('現在と違うパスワードにしてください');
  const salt = Utilities.getUuid();
  update_('Users', u._row, { salt: salt, hash: hash_(salt, d.newPassword), mustChange: false });
  log_(u.userId, 'changePassword', '');
  return { user: Object.assign(publicUser_(u), { mustChange: false }) };
}

function forgotPassword_(d) {
  const email = str_(d.email).trim().toLowerCase();
  const msg = { message: '登録済みのメールアドレスであれば、新しい仮パスワードを送りました。' };
  if (!validEmail_(email)) return msg;
  withLock_(() => {
    const u = findUserBy_('email', email);
    if (!u || u.status === 'disabled') return;
    const pw = tempPassword_();
    const salt = Utilities.getUuid();
    update_('Users', u._row, { salt: salt, hash: hash_(salt, pw), mustChange: true, failCount: 0, lockedUntil: '' });
    sendMail_(email, '仮パスワード再発行のお知らせ',
      u.nickname + ' さん\n\n仮パスワードを再発行しました。\n仮パスワード：' + pw +
      '\n\nログイン後、パスワードの変更をお願いします。' + mailFooter_());
    log_(u.userId, 'forgotPassword', '');
  });
  return msg;
}

/* ================================================================
 * 権限（公開設定）
 * ================================================================ */
function shareMap_() {
  const m = {};
  rows_('Shares').forEach(s => { m[s.type + ':' + s.itemId] = s; });
  return m;
}
function groupMap_() {
  const m = {};
  rows_('Groups').forEach(g => { m[g.id] = g; });
  return m;
}
/** 閲覧可否（必ずサーバー側で判定） */
function canView_(userId, item, share, groups) {
  if (!item) return false;
  if (userId && item.ownerId === userId) return true;
  const vis = normVis_(share ? share.visibility : 'private');
  if (vis === 'anyone') return true;            // 非登録者含む
  if (!userId) return false;                    // 以降はログイン必須
  if (vis === 'members') return true;           // 登録者全員
  if (vis !== 'limited') return false;
  if (splitIds_(share.allowUsers).indexOf(userId) >= 0) return true;
  const gids = splitIds_(share.allowGroups);
  for (let i = 0; i < gids.length; i++) {
    const g = groups[gids[i]];
    if (g && g.ownerId === item.ownerId && splitIds_(g.memberIds).indexOf(userId) >= 0) return true;
  }
  return false;
}
function cleanShare_(d) {
  const visibility = normVis_(d.visibility);
  const users = (Array.isArray(d.allowUsers) ? d.allowUsers : splitIds_(d.allowUsers)).map(String).slice(0, 200);
  const groups = (Array.isArray(d.allowGroups) ? d.allowGroups : splitIds_(d.allowGroups)).map(String).slice(0, 50);
  return { visibility: visibility, allowUsers: users.join(','), allowGroups: groups.join(',') };
}
function upsertShare_(type, itemId, ownerId, share) {
  const cur = rows_('Shares').find(s => s.type === type && s.itemId === itemId);
  const obj = Object.assign({ type: type, itemId: itemId, ownerId: ownerId, updatedAt: now_() }, share);
  if (cur) update_('Shares', cur._row, obj); else append_('Shares', obj);
}

/* 位置のぼかし：約1km格子に丸めてから決定的なずれを加える */
function maskPoint_(p, viewerId) {
  if (p.ownerId === viewerId) return p;
  const prec = p.precision || 'exact';
  if (prec === 'hidden') { p.lat = ''; p.lng = ''; p.locationHidden = true; }
  else if (prec === 'blur1km') {
    const lat = Number(p.lat), lng = Number(p.lng);
    const seed = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, p.id);
    const g = 0.01;
    p.lat = Math.round((Math.round(lat / g) * g + ((seed[0] & 0xff) / 255 - 0.5) * g * 0.6) * 10000) / 10000;
    p.lng = Math.round((Math.round(lng / g) * g + ((seed[1] & 0xff) / 255 - 0.5) * g * 0.6) * 10000) / 10000;
    p.locationBlurred = true;
  }
  return p;
}

/* ================================================================
 * コンテンツ CRUD
 * ================================================================ */
function typeDef_(type) {
  const t = TYPES[type];
  if (!t) throw new Error('種別が正しくありません');
  return t;
}
function nickMap_() {
  const m = {};
  rows_('Users').forEach(u => { m[u.userId] = u.nickname; });
  return m;
}
function reactionIndex_() {
  const idx = { likes: {}, myLikes: {}, favs: {}, comments: {} };
  return idx;
}
function decorate_(type, list, user, shares, nicks) {
  const likes = rows_('Likes'), favs = rows_('Favorites'), comments = rows_('Comments');
  const cnt = (arr, key) => { const m = {}; arr.forEach(r => { if (r.targetType === type) m[r.targetId] = (m[r.targetId] || 0) + 1; }); return m; };
  const mine = (arr) => { const m = {}; arr.forEach(r => { if (r.targetType === type && r.userId === user.userId) m[r.targetId] = true; }); return m; };
  const lc = cnt(likes), cc = cnt(comments), ml = mine(likes), mf = mine(favs);
  return list.map(it => {
    const o = clean_(it);
    o.itemType = type;
    o.ownerNickname = nicks[it.ownerId] || '（退会）';
    o.isMine = it.ownerId === user.userId;
    const sh = shares[type + ':' + it.id];
    o.visibility = normVis_(sh ? sh.visibility : 'private');
    if (o.isMine) { o.allowUsers = sh ? splitIds_(sh.allowUsers) : []; o.allowGroups = sh ? splitIds_(sh.allowGroups) : []; }
    o.likeCount = lc[it.id] || 0;
    o.commentCount = cc[it.id] || 0;
    o.liked = !!ml[it.id];
    o.favorited = !!mf[it.id];
    if (type === 'point') maskPoint_(o, user.userId);
    return o;
  });
}
function clean_(r) { const o = {}; Object.keys(r).forEach(k => { if (k.charAt(0) !== '_') o[k] = r[k]; }); return o; }

function listItems_(user, d) {
  const type = d.type;
  const t = typeDef_(type);
  const scope = d.scope || 'visible'; // mine | others | visible
  const shares = shareMap_(), groups = groupMap_();
  let list = rows_(t.sheet).filter(it => {
    if (scope === 'mine') return it.ownerId === user.userId;
    const ok = canView_(user.userId, it, shares[type + ':' + it.id], groups);
    if (scope === 'others') return ok && it.ownerId !== user.userId;
    return ok;
  });
  if (d.pointId) list = list.filter(it => it.pointId === d.pointId);
  if (d.q) {
    const q = String(d.q).toLowerCase();
    list = list.filter(it => t.fields.some(f => String(it[f]).toLowerCase().indexOf(q) >= 0));
  }
  list.sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
  const limit = Math.min(Number(d.limit) || 300, 1000);
  return { items: decorate_(type, list.slice(0, limit), user, shares, nickMap_()) };
}

function getItem_(user, d) {
  const t = typeDef_(d.type);
  const it = rows_(t.sheet).find(x => x.id === d.id);
  if (!it) throw new Error('NOT_FOUND: 投稿が見つかりません（削除された可能性があります）');
  const shares = shareMap_();
  if (!canView_(user.userId, it, shares[d.type + ':' + it.id], groupMap_())) {
    throw new Error('FORBIDDEN: この投稿を見る権限がありません');
  }
  const nicks = nickMap_();
  const item = decorate_(d.type, [it], user, shares, nicks)[0];
  const comments = rows_('Comments').filter(c => c.targetType === d.type && c.targetId === d.id)
    .map(c => Object.assign(clean_(c), { nickname: nicks[c.userId] || '（退会）', isMine: c.userId === user.userId }))
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  return { item: item, comments: comments };
}

function saveItem_(user, d) {
  const type = d.type;
  const t = typeDef_(type);
  const input = d.item || {};
  return withLock_(() => {
    const obj = {};
    t.fields.forEach(f => { if (input[f] !== undefined) obj[f] = str_(input[f], 5000); });
    if (type === 'point') {
      const lat = Number(input.lat), lng = Number(input.lng);
      if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new Error('位置が正しくありません');
      if (!str_(input.name).trim()) throw new Error('ポイント名を入力してください');
      obj.lat = lat; obj.lng = lng;
      const isNew = !input.id;
      if (isNew || obj.type !== undefined) { if (POINT_TYPES.indexOf(obj.type) < 0) obj.type = '海'; }
      if (isNew || obj.precision !== undefined) { if (['exact','blur1km','hidden'].indexOf(obj.precision) < 0) obj.precision = 'blur1km'; }
      if (input.videoUrl !== undefined) {
        const fid = driveIdFromUrl_(input.videoUrl);
        if (input.videoUrl && !fid) throw new Error('DriveのURLまたはファイルIDを確認してください');
        obj.videoUrl = str_(input.videoUrl, 500);
        if (fid) obj.videoFileId = fid;
      }
    }
    if (type === 'catch' && input.pointId) {
      // 自分が見られるポイントにのみ紐づけ可能
      const p = rows_('Points').find(x => x.id === input.pointId);
      if (!p || !canView_(user.userId, p, shareMap_()['point:' + p.id], groupMap_())) obj.pointId = '';
    }
    // ファイル保存
    Object.keys(t.files).forEach(k => {
      if (input[k]) obj[t.files[k]] = saveFile_(user, type, input[k], input[k + 'Name']);
    });
    const now = now_();
    let id = input.id;
    if (id) {
      const cur = rows_(t.sheet).find(x => x.id === id);
      if (!cur) throw new Error('NOT_FOUND: 投稿が見つかりません');
      if (cur.ownerId !== user.userId) throw new Error('FORBIDDEN: 自分の投稿だけ編集できます');
      obj.updatedAt = now;
      update_(t.sheet, cur._row, obj);
    } else {
      id = uid_(type.charAt(0));
      append_(t.sheet, Object.assign({ id: id, ownerId: user.userId, createdAt: now, updatedAt: now }, obj));
      upsertShare_(type, id, user.userId, cleanShare_(d.share || { visibility: 'private' }));
    }
    if (id && input.id && d.share) upsertShare_(type, id, user.userId, cleanShare_(d.share));
    log_(user.userId, 'save:' + type, id);
    return { id: id };
  });
}

function deleteItem_(user, d) {
  const t = typeDef_(d.type);
  return withLock_(() => {
    const cur = rows_(t.sheet).find(x => x.id === d.id);
    if (!cur) throw new Error('NOT_FOUND: 投稿が見つかりません');
    if (cur.ownerId !== user.userId) throw new Error('FORBIDDEN: 自分の投稿だけ削除できます');
    sheet_(t.sheet).deleteRow(cur._row);
    deleteRows_('Shares', s => s.type === d.type && s.itemId === d.id);
    ['Comments','Likes','Favorites'].forEach(n => deleteRows_(n, r => r.targetType === d.type && r.targetId === d.id));
    Object.keys(t.files).forEach(k => {
      const fid = cur[t.files[k]];
      if (fid) { try { DriveApp.getFileById(fid).setTrashed(true); } catch (e) {} }
    });
    log_(user.userId, 'delete:' + d.type, d.id);
    return {};
  });
}

/* ---------- Drive ---------- */
function folder_(sub) {
  const rootId = prop_('DRIVE_FOLDER_ID');
  if (!rootId) throw new Error('DRIVE_FOLDER_ID が設定されていません');
  const root = DriveApp.getFolderById(rootId);
  const it = root.getFoldersByName(sub);
  return it.hasNext() ? it.next() : root.createFolder(sub);
}
function saveFile_(user, type, dataUrl, name) {
  const m = String(dataUrl).match(/^data:([\w\/\-\.+]+);base64,(.+)$/);
  if (!m) throw new Error('ファイル形式が正しくありません');
  const mime = m[1];
  const okMime = /^image\/(jpeg|png|webp|gif)$/.test(mime) || mime === 'video/mp4' || /^audio\//.test(mime);
  if (!okMime) throw new Error('この形式のファイルは保存できません: ' + mime);
  const bytes = Utilities.base64Decode(m[2]);
  const mb = bytes.length / 1048576;
  const limit = mime === 'video/mp4' ? APP.MAX_VIDEO_MB : APP.MAX_IMAGE_MB;
  if (mb > limit) throw new Error('ファイルが大きすぎます（上限 ' + limit + 'MB）');
  const sub = mime === 'video/mp4' ? 'earth_studio_videos' : (/^audio/.test(mime) ? 'audio' : 'photos');
  const ext = mime.split('/')[1].replace('jpeg', 'jpg');
  const fname = type + '_' + user.userId + '_' + Date.now() + '.' + ext;
  const file = folder_(sub).createFile(Utilities.newBlob(bytes, mime, str_(name, 80) || fname).setName(fname));
  file.setDescription('owner:' + user.userId);
  return file.getId();
}
function driveIdFromUrl_(u) {
  u = str_(u).trim();
  if (!u) return '';
  let m = u.match(/\/d\/([\w-]{20,})/) || u.match(/[?&]id=([\w-]{20,})/);
  if (m) return m[1];
  if (/^[\w-]{20,}$/.test(u)) return u;
  return '';
}
/** ファイル取得：参照している投稿の閲覧権限を確認してから返す */
function getFile_(user, d) { return serveFile_(user ? user.userId : '', d); }
function serveFile_(userId, d) {
  const fid = str_(d.fileId);
  if (!fid) throw new Error('ファイルIDがありません');
  const shares = shareMap_(), groups = groupMap_();
  let allowed = false;
  Object.keys(TYPES).some(type => {
    const t = TYPES[type];
    const cols = Object.keys(t.files).map(k => t.files[k]);
    const hit = rows_(t.sheet).find(r => cols.some(c => r[c] === fid));
    if (hit && canView_(userId, hit, shares[type + ':' + hit.id], groups)) { allowed = true; return true; }
    return false;
  });
  if (!allowed) throw new Error('FORBIDDEN: このファイルを見る権限がありません');
  const file = DriveApp.getFileById(fid);
  const size = file.getSize();
  if (size > APP.MAX_SERVE_MB * 1048576) {
    return { tooLarge: true, previewUrl: 'https://drive.google.com/file/d/' + fid + '/preview', size: size };
  }
  const blob = file.getBlob();
  return { mime: blob.getContentType(), base64: Utilities.base64Encode(blob.getBytes()), size: size };
}

/* ================================================================
 * 公開管理・グループ・ユーザー
 * ================================================================ */
function setShare_(user, d) {
  const t = typeDef_(d.type);
  return withLock_(() => {
    const it = rows_(t.sheet).find(x => x.id === d.id);
    if (!it) throw new Error('NOT_FOUND: 投稿が見つかりません');
    if (it.ownerId !== user.userId) throw new Error('FORBIDDEN: 自分の投稿だけ公開設定を変えられます');
    const sh = cleanShare_(d);
    // 指定できるグループは自分のグループのみ
    const myGroups = rows_('Groups').filter(g => g.ownerId === user.userId).map(g => g.id);
    sh.allowGroups = splitIds_(sh.allowGroups).filter(g => myGroups.indexOf(g) >= 0).join(',');
    upsertShare_(d.type, d.id, user.userId, sh);
    log_(user.userId, 'share:' + d.type, d.id + ' ' + sh.visibility);
    return { share: { visibility: sh.visibility, allowUsers: splitIds_(sh.allowUsers), allowGroups: splitIds_(sh.allowGroups) } };
  });
}

/** 公開範囲の一括変更（自分の投稿だけ） */
function setShareBulk_(user, d) {
  const targets = (d.items || []).slice(0, 500);
  if (!targets.length) throw new Error('対象を選んでください');
  const sh = cleanShare_(d);
  const myGroups = rows_('Groups').filter(g => g.ownerId === user.userId).map(g => g.id);
  sh.allowGroups = splitIds_(sh.allowGroups).filter(g => myGroups.indexOf(g) >= 0).join(',');
  if (sh.visibility === 'limited' && !sh.allowUsers && !sh.allowGroups) throw new Error('公開する相手（会員かグループ）を選んでください');
  return withLock_(() => {
    let done = 0, skipped = 0;
    const own = {};
    Object.keys(TYPES).forEach(type => rows_(TYPES[type].sheet).forEach(r => { if (r.ownerId === user.userId) own[type + ':' + r.id] = true; }));
    const shares = rows_('Shares');
    const idx = {}; shares.forEach(s => { idx[s.type + ':' + s.itemId] = s; });
    const appendRows = [];
    targets.forEach(t => {
      const key = t.type + ':' + t.id;
      if (!TYPES[t.type] || !own[key]) { skipped++; return; }
      const obj = Object.assign({ type: t.type, itemId: t.id, ownerId: user.userId, updatedAt: now_() }, sh);
      if (idx[key]) update_('Shares', idx[key]._row, obj); else appendRows.push(SHEETS.Shares.map(h => obj[h] === undefined ? '' : obj[h]));
      done++;
    });
    if (appendRows.length) {
      const s2 = sheet_('Shares');
      s2.getRange(s2.getLastRow() + 1, 1, appendRows.length, SHEETS.Shares.length).setValues(appendRows);
    }
    log_(user.userId, 'shareBulk', done + '件 → ' + sh.visibility);
    return { updated: done, skipped: skipped, visibility: sh.visibility };
  });
}

/* ---------- ログイン不要の閲覧（非登録者含む） ---------- */
const GUEST = { userId: '' };
function publicList_(d) {
  const type = d.type;
  const t = typeDef_(type);
  const shares = shareMap_();
  const list = rows_(t.sheet).filter(it => normVis_((shares[type + ':' + it.id] || {}).visibility) === 'anyone')
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt))).slice(0, 200);
  return { items: decorate_(type, list, GUEST, shares, nickMap_()).map(guestClean_) };
}
function publicGetItem_(d) {
  const t = typeDef_(d.type);
  const it = rows_(t.sheet).find(x => x.id === d.id);
  if (!it) throw new Error('NOT_FOUND: 投稿が見つかりません');
  const shares = shareMap_();
  if (normVis_((shares[d.type + ':' + it.id] || {}).visibility) !== 'anyone') {
    throw new Error('FORBIDDEN: この投稿は会員限定です。ログインしてご覧ください');
  }
  const nicks = nickMap_();
  const comments = rows_('Comments').filter(c => c.targetType === d.type && c.targetId === d.id)
    .map(c => ({ nickname: nicks[c.userId] || '（退会）', body: c.body, createdAt: c.createdAt }));
  return { item: guestClean_(decorate_(d.type, [it], GUEST, shares, nicks)[0]), comments: comments };
}
function publicGetFile_(d) { return serveFile_('', d); }
function guestClean_(o) { delete o.ownerId; delete o.allowUsers; delete o.allowGroups; o.isMine = false; return o; }

/* ---------- 情報登録：Webページの本文取得 ---------- */
function importFetch_(user, d) {
  const url = str_(d.url, 1000).trim();
  if (!/^https?:\/\/[^\s]+$/i.test(url)) throw new Error('URLは http:// か https:// で始まるものを入れてください');
  if (/^https?:\/\/(localhost|127\.|10\.|192\.168\.|169\.254\.)/i.test(url)) throw new Error('このURLは読み込めません');
  let res;
  try {
    res = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true, headers: { 'User-Agent': 'Mozilla/5.0 (tsuri-camp-map)' } });
  } catch (e) { throw new Error('ページを読み込めませんでした。本文をコピーして「テキスト」から登録してください'); }
  if (res.getResponseCode() >= 400) throw new Error('ページを読み込めませんでした（' + res.getResponseCode() + '）。本文をコピーして「テキスト」から登録してください');
  const html = res.getContentText().slice(0, 600000);
  const meta = (name) => { const m = html.match(new RegExp('<meta[^>]+(?:property|name)=["\']' + name + '["\'][^>]*content=["\']([^"\']*)', 'i')); return m ? decodeHtml_(m[1]) : ''; };
  const titleM = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const text = decodeHtml_(html
    .replace(/<(script|style|noscript|svg|nav|footer|header|aside|form)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/p>|<\/h\d>|<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, ' '))
    .replace(/[ \t\u3000]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
  log_(user.userId, 'importFetch', url);
  return {
    url: url,
    title: meta('og:title') || (titleM ? decodeHtml_(titleM[1]).trim() : ''),
    site: meta('og:site_name'),
    published: meta('article:published_time'),
    text: text.slice(0, 15000)
  };
}
function decodeHtml_(s) {
  return String(s).replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n)));
}

function listMyShares_(user) {
  const shares = shareMap_();
  const out = [];
  Object.keys(TYPES).forEach(type => {
    const t = TYPES[type];
    rows_(t.sheet).filter(r => r.ownerId === user.userId).forEach(r => {
      const sh = shares[type + ':' + r.id];
      out.push({
        type: type, typeLabel: t.label, id: r.id,
        title: r.name || r.title || r.fish || '(無題)',
        sub: type === 'catch' ? str_(r.datetime).slice(0, 16).replace('T', ' ') : (r.type || r.targetFish || ''),
        visibility: normVis_(sh ? sh.visibility : 'private'),
        allowUsers: sh ? splitIds_(sh.allowUsers) : [],
        allowGroups: sh ? splitIds_(sh.allowGroups) : [],
        updatedAt: r.updatedAt
      });
    });
  });
  out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  return { items: out };
}

function listGroups_(user) {
  const nicks = nickMap_();
  return {
    groups: rows_('Groups').filter(g => g.ownerId === user.userId).map(g => ({
      id: g.id, name: g.name, memberIds: splitIds_(g.memberIds),
      members: splitIds_(g.memberIds).map(id => ({ userId: id, nickname: nicks[id] || '（退会）' }))
    }))
  };
}
function saveGroup_(user, d) {
  const name = str_(d.name, 40).trim();
  if (!name) throw new Error('グループ名を入力してください');
  const valid = {};
  rows_('Users').forEach(u => { valid[u.userId] = true; });
  const members = (d.memberIds || []).map(String).filter(id => valid[id] && id !== user.userId).slice(0, 200);
  return withLock_(() => {
    if (d.id) {
      const g = rows_('Groups').find(x => x.id === d.id);
      if (!g || g.ownerId !== user.userId) throw new Error('FORBIDDEN: 自分のグループだけ編集できます');
      update_('Groups', g._row, { name: name, memberIds: members.join(','), updatedAt: now_() });
      return { id: d.id };
    }
    const id = uid_('g');
    append_('Groups', { id: id, ownerId: user.userId, name: name, memberIds: members.join(','), createdAt: now_(), updatedAt: now_() });
    return { id: id };
  });
}
function deleteGroup_(user, d) {
  return withLock_(() => {
    const n = deleteRows_('Groups', g => g.id === d.id && g.ownerId === user.userId);
    if (!n) throw new Error('グループが見つかりません');
    return {};
  });
}
function searchUsers_(user, d) {
  const q = str_(d.q).trim().toLowerCase();
  if (q.length < 1) return { users: [] };
  return {
    users: rows_('Users').filter(u => u.userId !== user.userId && u.status !== 'disabled' && String(u.nickname).toLowerCase().indexOf(q) >= 0)
      .slice(0, 20).map(u => ({ userId: u.userId, nickname: u.nickname }))
  };
}
function getUsers_(user, d) {
  const ids = (d.ids || []).map(String);
  const nicks = nickMap_();
  return { users: ids.map(id => ({ userId: id, nickname: nicks[id] || '（退会）' })) };
}

/* ================================================================
 * コメント・いいね・お気に入り・リクエスト
 * ================================================================ */
function assertViewable_(user, type, id) {
  if (type === 'request') {
    if (!rows_('Requests').find(r => r.id === id)) throw new Error('NOT_FOUND: 見つかりません');
    return;
  }
  const t = typeDef_(type);
  const it = rows_(t.sheet).find(x => x.id === id);
  if (!it) throw new Error('NOT_FOUND: 投稿が見つかりません');
  if (!canView_(user.userId, it, shareMap_()[type + ':' + id], groupMap_())) throw new Error('FORBIDDEN: 権限がありません');
}
function addComment_(user, d) {
  const body = str_(d.body, 1000).trim();
  if (!body) throw new Error('コメントを入力してください');
  assertViewable_(user, d.type, d.id);
  const id = uid_('c');
  withLock_(() => append_('Comments', { id: id, targetType: d.type, targetId: d.id, userId: user.userId, body: body, createdAt: now_() }));
  return { id: id };
}
function deleteComment_(user, d) {
  return withLock_(() => {
    const n = deleteRows_('Comments', c => c.id === d.id && c.userId === user.userId);
    if (!n) throw new Error('自分のコメントだけ削除できます');
    return {};
  });
}
function toggleReaction_(sheetName, user, d) {
  assertViewable_(user, d.type, d.id);
  return withLock_(() => {
    const cur = rows_(sheetName).find(r => r.targetType === d.type && r.targetId === d.id && r.userId === user.userId);
    if (cur) { sheet_(sheetName).deleteRow(cur._row); }
    else append_(sheetName, { id: uid_('r'), targetType: d.type, targetId: d.id, userId: user.userId, createdAt: now_() });
    const count = rows_(sheetName).filter(r => r.targetType === d.type && r.targetId === d.id).length;
    return { on: !cur, count: count };
  });
}
function listFavorites_(user) {
  const favs = rows_('Favorites').filter(f => f.userId === user.userId);
  const shares = shareMap_(), groups = groupMap_(), nicks = nickMap_();
  const out = [];
  Object.keys(TYPES).forEach(type => {
    const ids = favs.filter(f => f.targetType === type).map(f => f.targetId);
    if (!ids.length) return;
    const list = rows_(TYPES[type].sheet).filter(r => ids.indexOf(r.id) >= 0 && canView_(user.userId, r, shares[type + ':' + r.id], groups));
    decorate_(type, list, user, shares, nicks).forEach(x => out.push(x));
  });
  return { items: out };
}
function listRequests_(user, d) {
  const nicks = nickMap_();
  const comments = rows_('Comments').filter(c => c.targetType === 'request');
  let list = rows_('Requests');
  if (d.category) list = list.filter(r => r.category === d.category);
  list.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return {
    items: list.slice(0, 300).map(r => Object.assign(clean_(r), {
      nickname: nicks[r.userId] || '（退会）', isMine: r.userId === user.userId,
      replies: comments.filter(c => c.targetId === r.id).map(c => Object.assign(clean_(c), { nickname: nicks[c.userId] || '（退会）', isMine: c.userId === user.userId }))
    }))
  };
}
function saveRequest_(user, d) {
  const title = str_(d.title, 100).trim();
  if (!title) throw new Error('タイトルを入力してください');
  const kind = d.kind === 'offer' ? 'offer' : 'ask';
  const category = d.category === 'recipe' ? 'recipe' : 'tackle';
  return withLock_(() => {
    if (d.id) {
      const r = rows_('Requests').find(x => x.id === d.id);
      if (!r || r.userId !== user.userId) throw new Error('FORBIDDEN: 自分の投稿だけ編集できます');
      update_('Requests', r._row, { title: title, body: str_(d.body, 2000), kind: kind, category: category, status: d.status === 'done' ? 'done' : 'open', updatedAt: now_() });
      return { id: d.id };
    }
    const id = uid_('q');
    append_('Requests', { id: id, userId: user.userId, kind: kind, category: category, title: title, body: str_(d.body, 2000), status: 'open', createdAt: now_(), updatedAt: now_() });
    return { id: id };
  });
}
function deleteRequest_(user, d) {
  return withLock_(() => {
    const n = deleteRows_('Requests', r => r.id === d.id && r.userId === user.userId);
    if (!n) throw new Error('自分の投稿だけ削除できます');
    deleteRows_('Comments', c => c.targetType === 'request' && c.targetId === d.id);
    return {};
  });
}

/* ================================================================
 * 潮汐（気象庁 潮位表テキスト）
 * 書式：1-72 毎時潮位(3桁×24) / 73-78 年月日 / 79-80 地点記号 /
 *       81-108 満潮(時刻4桁+潮位3桁)×4 / 109-136 干潮×4 （9999/999 は欠測）
 * ================================================================ */
const STATION_CSV = `WN,稚内,45-24,141-41
KE,枝幸,44-56,142-35
A0,紋別,44-21,143-22
AS,網走,44-01,144-17
A6,羅臼,44-01,145-12
NM,根室,43-21,145-35
HN,花咲,43-17,145-34
KP,霧多布,43-05,145-07
KR,釧路,42-59,144-22
B1,十勝,42-18,143-19
A9,浦河,42-10,142-46
C8,苫小牧東,42-36,141-49
TM,苫小牧西,42-38,141-37
SO,白老,42-31,141-19
A8,室蘭,42-21,140-57
A3,森,42-07,140-36
HK,函館,41-47,140-43
Q0,吉岡,41-27,140-14
A5,松前,41-25,140-06
ES,江差,41-52,140-08
ZP,奥尻,42-05,139-29
OR,奥尻港,42-10,139-31
SE,瀬棚,42-27,139-51
B6,寿都,42-48,140-14
B5,岩内,42-59,140-30
Z8,忍路,43-13,140-52
B3,小樽,43-12,141-00
IK,石狩新港,43-13,141-18
B2,留萌,43-57,141-38
F3,沓形,45-11,141-08
Q1,竜飛,41-15,140-23
AO,青森,40-50,140-46
ZA,浅虫,40-54,140-52
Q2,大湊,41-15,141-09
B4,大間,41-32,140-54
SH,下北,41-22,141-14
XS,むつ小川原,40-56,141-23
HG,八戸港,40-32,141-33
XT,久慈,40-12,141-48
MY,宮古,39-39,141-59
Q6,釜石,39-16,141-53
OF,大船渡,39-01,141-45
AY,鮎川,38-18,141-30
E6,石巻,38-24,141-16
SG,塩釜,38-19,141-02
SD,仙台新港,38-16,141-00
ZM,相馬,37-50,140-58
ON,小名浜,36-56,140-54
D1,日立,36-30,140-38
D3,大洗,36-18,140-34
D2,鹿島,35-56,140-42
CS,銚子漁港,35-45,140-52
ZF,勝浦,35-08,140-15
MR,布良,34-55,139-50
TT,館山,34-59,139-51
KZ,木更津,35-22,139-55
QL,千葉,35-34,140-03
CB,千葉港,35-36,140-06
TK,東京,35-39,139-46
KW,川崎,35-31,139-45
YK,京浜港,35-28,139-38
QS,横浜,35-27,139-39
HM,本牧,35-26,139-40
QN,横須賀,35-17,139-39
Z1,油壺,35-10,139-37
OK,岡田,34-47,139-23
QO,神津島,34-13,139-08
MJ,三宅島（坪田）,34-03,139-33
QP,三宅島（阿古）,34-04,139-29
D4,八丈島（八重根）,33-06,139-46
QQ,八丈島（神湊）,33-08,139-48
CC,父島,27-06,142-12
MC,南鳥島,24-17,153-59
D8,湘南港,35-18,139-29
OD,小田原,35-14,139-09
Z3,伊東,34-54,139-08
D6,下田,34-41,138-58
QK,南伊豆,34-38,138-53
G9,石廊崎,34-37,138-51
Z4,田子,34-48,138-46
UC,内浦,35-01,138-53
SM,清水港,35-01,138-31
Z5,焼津,34-52,138-20
OM,御前崎,34-37,138-13
MI,舞阪,34-41,137-37
I4,赤羽根,34-36,137-11
G4,三河,34-44,137-19
G5,形原,34-47,137-11
G8,衣浦,34-53,136-57
ZD,鬼崎,34-54,136-49
NG,名古屋,35-05,136-53
G3,四日市港,34-58,136-38
TB,鳥羽,34-29,136-49
OW,尾鷲,34-05,136-12
KN,熊野,33-56,136-10
UR,浦神,33-34,135-54
KS,串本,33-29,135-46
SR,白浜,33-41,135-23
GB,御坊,33-51,135-10
H1,下津,34-07,135-08
Z9,海南,34-09,135-12
WY,和歌山,34-13,135-09
TN,淡輪,34-20,135-11
KK,関空島,34-26,135-12
J2,岸和田,34-28,135-22
IO,泉大津,34-31,135-24
SI,堺,34-36,135-28
OS,大阪,34-39,135-26
AM,尼崎,34-42,135-24
J5,西宮,34-43,135-20
KB,神戸,34-41,135-11
AK,明石,34-39,134-59
ST,洲本,34-21,134-54
EI,江井,34-28,134-50
K1,姫路（飾磨）,34-47,134-40
SB,三蟠,34-36,133-59
UN,宇野,34-29,133-57
MM,水島,34-32,133-44
LG,乙島,34-30,133-41
IZ,糸崎,34-24,133-05
TH,竹原,34-20,132-55
Q9,呉,34-14,132-33
Q8,広島,34-21,132-28
QA,徳山,34-02,131-48
J9,三田尻,34-02,131-35
WH,宇部,33-56,131-15
CF,長府,34-01,131-00
A1,弟子待,33-56,130-56
TI,田ノ首,33-55,130-55
OH,大山の鼻,33-55,130-54
HR,南風泊,33-57,130-53
MT,松山,33-52,132-43
M3,波止浜,34-06,132-56
M0,今治市小島,34-08,132-59
M1,来島航路,34-07,132-59
L0,今治,34-04,133-00
NI,新居浜,33-58,133-16
L8,伊予三島,33-59,133-33
TX,多度津,34-17,133-45
AX,青木,34-22,133-41
J8,与島,34-23,133-49
TA,高松,34-21,134-03
KM,小松島,34-01,134-35
J6,橘,33-52,134-38
AW,阿波由岐,33-46,134-36
HW,日和佐,33-43,134-33
L7,甲浦,33-33,134-18
MU,室戸岬,33-16,134-10
KC,高知,33-30,133-34
V7,須崎,33-23,133-18
ZH,久礼,33-20,133-15
L6,高知下田,32-56,133-00
TS,土佐清水,32-47,132-58
SU,片島,32-55,132-42
UW,宇和島,33-14,132-33
N1,日明,33-55,130-53
N0,砂津,33-54,130-53
MO,門司,33-57,130-57
AH,青浜,33-57,131-01
O3,苅田,33-48,131-00
BP,別府,33-18,131-30
QC,大分,33-16,131-41
X5,佐伯,32-57,131-58
Z6,細島,32-26,131-40
MG,宮崎,31-54,131-27
AB,油津,31-35,131-25
X6,志布志,31-29,131-07
QG,大泊,31-01,130-41
KG,鹿児島,31-36,130-34
MK,枕崎,31-16,130-18
ZJ,阿久根,32-01,130-11
QH,西之表,30-44,131-00
TJ,種子島,30-28,130-58
QI,中之島,29-51,129-51
QJ,名瀬,28-24,129-30
O9,奄美,28-19,129-32
NK,中城湾港,26-20,127-50
ZO,沖縄,26-11,127-49
NH,那覇,26-13,127-40
DJ,南大東,25-52,131-14
R1,平良,24-49,125-17
IS,石垣,24-20,124-10
IJ,西表,24-21,123-45
YJ,与那国,24-27,122-57
O7,水俣,32-12,130-22
O5,八代,32-31,130-34
HS,本渡瀬戸,32-26,130-13
RH,苓北,32-28,130-02
MS,三角,32-37,130-27
KU,熊本,32-45,130-34
O6,大牟田,33-01,130-25
OU,大浦,32-59,130-13
KT,口之津,32-36,130-12
NS,長崎,32-44,129-52
KO,皇后,32-43,129-50
FE,福江,32-42,128-51
QD,佐世保,33-09,129-43
X2,平戸瀬戸,33-22,129-35
ZL,仮屋,33-28,129-51
KA,唐津,33-28,129-58
QF,博多,33-37,130-24
X3,郷ノ浦,33-45,129-41
QE,厳原,34-12,129-18
O1,対馬,34-16,129-19
N5,対馬比田勝,34-39,129-29
K5,萩,34-26,131-25
ZK,須佐,34-38,131-36
HA,浜田,34-54,132-04
SK,境,35-33,133-15
SA,西郷,36-12,133-20
ZE,田後,35-36,134-19
T6,津居山,35-39,134-50
T2,宮津,35-32,135-12
MZ,舞鶴,35-29,135-23
XM,敦賀,35-40,136-04
ZG,三国,36-15,136-09
T1,金沢,36-37,136-36
Z7,輪島,37-24,136-54
SZ,能登,37-30,137-09
XO,七尾,37-03,136-58
XQ,伏木富山,36-48,137-04
SN,新湊,36-47,137-07
TY,富山,36-46,137-13
I7,生地,36-53,137-25
T3,直江津,37-11,138-15
ZC,柏崎,37-21,138-31
S6,新潟西港,37-56,139-04
I5,新潟東港,37-59,139-13
ZN,小木,37-49,138-17
RZ,両津,38-05,138-26
S0,佐渡,38-19,138-31
QR,粟島,38-28,139-15
ZB,鼠ヶ関,38-34,139-33
S9,酒田,38-55,139-49
ZQ,飛島,39-11,139-33
S1,秋田,39-45,140-04
S2,船川港,39-55,139-51
ZI,男鹿,39-57,139-42
FK,深浦,40-39,139-56`;

function parseDm_(s) { const p = s.split('-'); return Math.round((Number(p[0]) + Number(p[1]) / 60) * 10000) / 10000; }
function seedStations_(sh) {
  const rows = STATION_CSV.split('\n').map(l => { const c = l.split(','); return [c[0], c[1], parseDm_(c[2]), parseDm_(c[3])]; });
  sh.getRange(2, 1, rows.length, 4).setValues(rows);
}
function distKm_(a, b, c, d) {
  const R = 6371, toR = Math.PI / 180;
  const dLat = (c - a) * toR, dLng = (d - b) * toR;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a * toR) * Math.cos(c * toR) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function getTide_(user, d) {
  const lat = Number(d.lat), lng = Number(d.lng);
  if (!isFinite(lat) || !isFinite(lng)) throw new Error('位置がないため潮汐を取得できません（手入力をご利用ください）');
  const date = d.date ? new Date(d.date + 'T00:00:00+09:00') : new Date();
  const stations = rows_('TideStations').map(s => Object.assign(s, { dist: distKm_(lat, lng, Number(s.lat), Number(s.lng)) }))
    .sort((a, b) => a.dist - b.dist);
  const nearest = d.code ? stations.find(s => s.code === d.code) : stations[0];
  if (!nearest) throw new Error('観測地点が見つかりません');
  const ymd = Utilities.formatDate(date, 'Asia/Tokyo', 'yyyy-MM-dd');
  const [Y, M, D] = ymd.split('-');
  const key = 'tide_' + nearest.code + '_' + Y;
  const cache = CacheService.getScriptCache();
  let text = cache.get(key);
  if (!text) {
    const url = APP.TIDE_URL.replace('{YYYY}', Y).replace('{CODE}', nearest.code);
    const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) {
      return { ok: true, available: false, station: pick_(nearest), candidates: stations.slice(0, 5).map(pick_), message: '潮位表を取得できませんでした（手入力に切り替えてください）' };
    }
    text = res.getContentText('Shift_JIS');
    try { cache.put(key, text, 21600); } catch (e) {}
  }
  const tag = Y.slice(2) + pad2s_(Number(M)) + pad2s_(Number(D));
  const line = text.split(/\r?\n/).find(l => l.length >= 80 && l.substr(72, 6) === tag && l.substr(78, 2) === nearest.code);
  if (!line) {
    return { available: false, station: pick_(nearest), candidates: stations.slice(0, 5).map(pick_), message: 'その日のデータが見つかりませんでした' };
  }
  const hourly = [];
  for (let h = 0; h < 24; h++) hourly.push(Number(line.substr(h * 3, 3)));
  const ev = (start) => {
    const out = [];
    for (let i = 0; i < 4; i++) {
      const t = line.substr(start + i * 7, 4), lv = line.substr(start + i * 7 + 4, 3);
      if (!t.trim() || t.trim() === '9999') continue;
      const tt = t.replace(/ /g, '0');
      out.push({ time: tt.slice(0, 2) + ':' + tt.slice(2, 4), level: Number(lv) });
    }
    return out;
  };
  return {
    available: true, date: ymd, station: pick_(nearest),
    candidates: stations.slice(0, 5).map(pick_),
    hourly: hourly, highs: ev(80), lows: ev(108),
    source: '気象庁 潮位表'
  };
}
function pad2s_(n) { return n < 10 ? ' ' + n : String(n); }
function pick_(s) { return { code: s.code, name: s.name, lat: s.lat, lng: s.lng, distKm: Math.round(s.dist * 10) / 10 }; }

/* ================================================================
 * Gemini（多重キー・自動切替）
 * ================================================================ */
function validModel_(m, fallback) {
  m = str_(m).trim();
  return /^gemini-[\w.\-]+$/.test(m) ? m : fallback;
}
function thinkingConfig_(model, level) {
  if (!level) return null;
  if (/gemini-2\.5/.test(model)) {
    if (/tts|image/.test(model)) return null;
    return { thinkingBudget: { low: 512, medium: 4096, high: 16384 }[level] || 1024 };
  }
  return { thinkingLevel: { low: 'low', medium: 'medium', high: 'high' }[level] || 'low' };
}
function isRetryable_(code, text) {
  return code === 429 || code === 403 || code >= 500 || /quota|RESOURCE_EXHAUSTED|rate limit/i.test(text || '');
}
/** キー1→2→3の順に試す */
function callGemini_(userId, model, body, task) {
  const keys = [1, 2, 3].map(i => ({ i: i, k: prop_('GEMINI_API_KEY_' + i) })).filter(x => x.k);
  if (!keys.length) throw new Error('GEMINI_API_KEY_1 が設定されていません');
  let lastErr = '';
  for (let n = 0; n < keys.length; n++) {
    const key = keys[n];
    let payload = body;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = UrlFetchApp.fetch(APP.GEMINI_BASE + model + ':generateContent', {
        method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        headers: { 'x-goog-api-key': key.k }, payload: JSON.stringify(payload)
      });
      const code = res.getResponseCode();
      const text = res.getContentText();
      if (code === 200) {
        log_(userId, 'gemini:' + task, 'ok', 'GEMINI_API_KEY_' + key.i, model, 'ok');
        return JSON.parse(text);
      }
      // 思考設定／システム指示に未対応のモデルなら外して再試行
      if (code === 400 && attempt === 0 && /thinking|system_instruction|systemInstruction/i.test(text)) {
        payload = JSON.parse(JSON.stringify(payload));
        if (payload.generationConfig) delete payload.generationConfig.thinkingConfig;
        if (/system/i.test(text)) delete payload.systemInstruction;
        continue;
      }
      lastErr = code + ' ' + text.slice(0, 300);
      log_(userId, 'gemini:' + task, lastErr, 'GEMINI_API_KEY_' + key.i, model, 'error');
      if (isRetryable_(code, text)) break; // 次のキーへ
      throw new Error('AIの呼び出しに失敗しました（' + code + '）');
    }
  }
  throw new Error('AIが混み合っています。しばらくしてからお試しください（' + lastErr.slice(0, 60) + '）');
}
function textOf_(res) {
  try {
    return res.candidates[0].content.parts.filter(p => p.text && !p.thought).map(p => p.text).join('').trim();
  } catch (e) { return ''; }
}

const AI_SYSTEM = 'あなたは釣りとアウトドア料理に詳しい、親切なアシスタントです。日本語で、50〜60代にも若い人にも分かりやすく、短い文で答えてください。' +
  '安全（ライフジャケット着用、天候急変・高波・増水への注意、立入禁止区域・漁業権・遊漁規則の順守）に関わる点があれば一言添えてください。' +
  '断定を避け、参考情報として伝えてください。';

function ai_(user, d) {
  const task = str_(d.task);
  const model = validModel_(d.model, APP.DEFAULT_MODEL);
  const tc = thinkingConfig_(model, d.thinking);
  const p = d.payload || {};
  let parts = [], jsonMode = false;

  switch (task) {
    case 'fishPhoto': {
      const m = String(p.image || '').match(/^data:(image\/[\w+]+);base64,(.+)$/);
      if (!m) throw new Error('画像がありません');
      parts = [
        { inlineData: { mimeType: m[1], data: m[2] } },
        { text: 'この写真に写っている魚の種類を推定してください。JSONのみで返答：{"fish":"和名","candidates":["候補1","候補2"],"confidence":"高|中|低","sizeCm":推定全長の数値またはnull,"note":"見分けのポイントを1〜2文"}。魚が写っていなければ fish を空文字に。' }
      ];
      jsonMode = true;
      break;
    }
    case 'tideComment':
      parts = [{ text: 'ポイント情報と潮汐から「狙い目の時間帯」と「立ち位置」の目安を、箇条書き3〜5点でコメントしてください。最後に安全面の注意を1行。\n' +
        'ポイント：' + str_(p.name, 100) + '（種別：' + str_(p.pointType, 20) + '）\nメモ：' + str_(p.memo, 500) +
        '\n日付：' + str_(p.date, 20) + '\n潮回り：' + str_(p.tideName, 20) +
        '\n満潮：' + JSON.stringify(p.highs || []) + '\n干潮：' + JSON.stringify(p.lows || []) +
        '\n対象魚（任意）：' + str_(p.target, 50) }];
      break;
    case 'tackleSummary':
      parts = [{ text: '次の仕掛け解説を初心者向けにまとめてください。形式：\n【かんたん要約】3行以内\n【用語解説】専門用語を「用語：意味」で最大6個\n【はじめての人へのコツ】1〜2行\n\n' +
        'タイトル：' + str_(p.title, 100) + '\n対象魚：' + str_(p.targetFish, 50) + '\n本文：' + str_(p.body, 4000) + '\nコツ：' + str_(p.tips, 1000) }];
      break;
    case 'recipeSuggest':
      parts = [{ text: '釣れた魚「' + str_(p.fish, 50) + '」（' + str_(p.size, 20) + '、' + str_(p.count, 10) + '匹）を使った、キャンプで作りやすい料理を2〜3品提案してください。' +
        '各品：料理名／必要な道具／材料（2人分）／手順（4〜6ステップ）／下処理の注意。最後に、生食や寄生虫（アニサキス等）、持ち帰り時の保冷についての注意を1行。' }];
      break;
    case 'trend':
      parts = [{ text: '次は利用者自身の釣果集計です。傾向と、次の釣行に役立つヒントを4〜6点の箇条書きで。数字の読み違いがないように。\n' + JSON.stringify(p.stats || {}).slice(0, 6000) }];
      break;
    case 'import': {
      const want = ['auto','catch','tackle','recipe','point'].indexOf(p.target) >= 0 ? p.target : 'auto';
      const instr = '次の素材（写真またはWeb記事）から、釣り・アウトドアアプリに登録する情報を作ってください。' +
        '登録先：' + (want === 'auto' ? '内容に一番合うものを catch(釣果)/tackle(仕掛け)/recipe(キャンプ飯レシピ)/point(釣り場・キャンプ場) から選ぶ' : want) + '。\n' +
        '【大切】記事の文章をそのまま写さず、必ず自分の言葉で短く要約すること。人名・電話番号など個人情報は含めない。分からない項目は空文字。\n' +
        'あわせて内容チェックを行う：安全上の問題（立入禁止区域・危険行為の推奨）、漁業権・遊漁規則・禁漁期間・採捕制限への抵触の恐れ、食中毒や寄生虫のリスク、個人情報、誇大・不確かな情報、無断転載にあたる恐れ。\n' +
        'JSONのみで返答：{"type":"catch|tackle|recipe|point","fields":{' +
        '"fish":"","size":"","count":"","weather":"","tide":"大潮|中潮|小潮|長潮|若潮|不明|空","datetime":"YYYY-MM-DDTHH:mm または空","tackle":"","bait":"","memo":"",' +
        '"title":"","targetFish":"","body":"","tips":"","ingredients":"","steps":"","tools":"","fishArrange":"",' +
        '"name":"","pointType":"海|川|湖|磯|堤防|キャンプ場","placeName":"地名（市町村まで）","lat":数値またはnull,"lng":数値またはnull},' +
        '"check":{"level":"ok|caution|ng","summary":"チェック結果を1〜2文","issues":["気になる点"]},"confidence":"高|中|低"}' +
        '\n type に関係ない項目は空にする。lat/lng は有名な場所で分かる場合だけ概算、不明なら null。';
      parts = [];
      const im = String(p.image || '').match(/^data:(image\/[\w+]+);base64,(.+)$/);
      if (im) parts.push({ inlineData: { mimeType: im[1], data: im[2] } });
      if (p.text) parts.push({ text: '【素材テキスト】' + (p.title ? '\nタイトル：' + str_(p.title, 300) : '') + (p.url ? '\n出典URL：' + str_(p.url, 500) : '') + '\n' + str_(p.text, 12000) });
      if (!parts.length) throw new Error('写真かテキストを指定してください');
      parts.push({ text: instr });
      jsonMode = true;
      break;
    }
    case 'free':
      parts = [{ text: str_(p.text, 3000) }];
      break;
    default:
      throw new Error('不明なAI処理です');
  }

  const body = {
    contents: [{ role: 'user', parts: parts }],
    systemInstruction: { parts: [{ text: AI_SYSTEM }] },
    generationConfig: { temperature: (task === 'fishPhoto' || task === 'import') ? 0.2 : 0.7, maxOutputTokens: 4096 }
  };
  if (tc) body.generationConfig.thinkingConfig = tc;
  if (jsonMode) body.generationConfig.responseMimeType = 'application/json';
  const res = callGemini_(user.userId, model, body, task);
  const text = textOf_(res);
  if (jsonMode) {
    try { return { data: JSON.parse(text.replace(/^```json|```$/g, '')), model: model }; }
    catch (e) { return { data: { fish: '', note: text.slice(0, 200) }, model: model }; }
  }
  return { text: text, model: model };
}

/* ---------- 読み上げ（Gemini TTS） ---------- */
/** 本文から「〜で読み上げてください」等の指示文を取り除く */
function sanitizeTtsText_(t) {
  return str_(t, 6000)
    .split(/\r?\n/)
    .filter(l => !/(読み上げ(て|ろ|てください)|ナレーション(して|で)|^\s*(スタイル|style|声|トーン)\s*[:：])/i.test(l))
    .join('\n')
    .replace(/[#*_`>|]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
function tts_(user, d) {
  const model = validModel_(d.model, APP.DEFAULT_TTS_MODEL);
  const text = sanitizeTtsText_(d.text).slice(0, 1500);
  if (!text) throw new Error('読み上げる本文がありません');
  const voice = /^[A-Za-z]+$/.test(str_(d.voice)) ? d.voice : 'Kore';
  const style = str_(d.style, 200) || '落ち着いた、聞き取りやすい速さの日本語で話す。';
  const body = {
    // 本文だけを contents に渡す。スタイルは systemInstruction に分離（音声に混入させない）
    contents: [{ role: 'user', parts: [{ text: text }] }],
    systemInstruction: { parts: [{ text: '次のテキストを一字一句そのまま音声にする。指示文や前置きは読まない。話し方：' + style }] },
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } }
    }
  };
  const res = callGemini_(user.userId, model, body, 'tts');
  let audio = null;
  try { audio = res.candidates[0].content.parts.find(p => p.inlineData).inlineData; } catch (e) {}
  if (!audio) throw new Error('音声を生成できませんでした');
  return { mime: audio.mimeType, base64: audio.data, model: model };
}

/* ---------- 利用可能なモデル一覧（設定画面の確認用） ---------- */
function listModels_(user) {
  const key = prop_('GEMINI_API_KEY_1');
  if (!key) throw new Error('GEMINI_API_KEY_1 が設定されていません');
  const res = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200', {
    muteHttpExceptions: true, headers: { 'x-goog-api-key': key }
  });
  if (res.getResponseCode() !== 200) throw new Error('モデル一覧を取得できませんでした');
  const list = (JSON.parse(res.getContentText()).models || [])
    .filter(m => /gemini/.test(m.name))
    .map(m => ({ id: m.name.replace('models/', ''), name: m.displayName, methods: m.supportedGenerationMethods }));
  return { models: list };
}

/* ================================================================
 * 初期化（エディタから一度だけ実行）
 * ================================================================ */
function setup() {
  Object.keys(SHEETS).forEach(n => sheet_(n));
  if (prop_('DRIVE_FOLDER_ID')) ['photos','earth_studio_videos','audio'].forEach(folder_);
  Logger.log('シートを準備しました: ' + Object.keys(SHEETS).join(', '));
}
/** 権限承認用（初回にエディタで実行） */
function authorize() {
  DriveApp.getRootFolder();
  MailApp.getRemainingDailyQuota();
  UrlFetchApp.fetch('https://www.google.com', { muteHttpExceptions: true });
  Logger.log('承認OK');
}
