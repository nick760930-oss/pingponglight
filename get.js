// v74: the download page (get.html) that replaced the web version. Picks the language, and when the visitor came from a
// shared link (?room= / ?fc= / ?inv=) shows the code to enter in the app. A challenge link (?ch=) shows who sent it, the song,
// the level and the score (v76; the song names come from get-songs.js, loaded only then).
(function () {
  'use strict';
  var T = {
    zh: {
      tag: '在拍子上擊中光球，親手奏出經典名曲。<br>單人闖關點亮星空，也能和朋友線上對戰。',
      dl: '在 App Store 下載', note: '目前僅提供 iPhone 與 iPad 版本。', copy: '複製代碼', copied: '已複製', copyFail: '無法複製，請手動輸入',
      room: ['好友邀請您對戰', '安裝 App 後，請在「線上對戰」輸入房號：'],
      fc: ['好友邀請您加為好友', '安裝 App 後，請在「好友」頁面輸入好友碼：'],
      inv: ['好友邀請您加入 PingPongLight', '安裝 App 後，請輸入好友的邀請碼：'],
      ch: { h: '{n} 向您發出挑戰', s: '《{s}》・{d}', v: '{p} 分', t: '安裝 App 後，請選擇同一首曲目與難度，挑戰更高的分數。', who: '好友', d: ['簡單', '普通', '困難', '入門', '專家'],
        k: ['', '免費版中，同一星座的曲目須依序通關；通關前一首曲目後，即可遊玩本曲。購買完整版後，本曲立即開放。', '本曲為完整版曲目，未購買時亦可試聽，並可免費試玩前 30 秒。', '本曲為獎勵曲目，達成指定條件後開放。'] },
      wipe: { h: '網頁版的線上資料', t: '網頁版已於 2026 年 12 月 14 日停止提供，網頁版的進度無法移轉到 App。這個瀏覽器仍保有您在網頁版使用的裝置金鑰{name}，可以在這裡從伺服器永久刪除網頁版的暱稱、排行榜成績、好友與訊息、等級與經驗等線上資料。',
        name: '（暱稱：{n}）', b: '刪除網頁版的線上資料', ask: '確定要從伺服器永久刪除網頁版的線上資料嗎？這個瀏覽器中的遊戲資料（包括單人模式的進度）也會一併清除，刪除後無法復原。', busy: '刪除中⋯',
        done: '已刪除。伺服器上網頁版的線上資料與這個瀏覽器中的遊戲資料均已清除。', fail: '刪除失敗，請確認網路連線後再次嘗試。', busyS: '目前無法刪除，請稍後再次嘗試。' },
      nav: { privacy: '隱私權政策', terms: '服務條款', tokushoho: '日本法規標示', credits: '曲目來源' }, sfx: ''
    },
    en: {
      tag: 'Hit the light orbs on the beat and play famous classics yourself.<br>Light up the night sky solo, or play online with friends.',
      dl: 'Download on the App Store', note: 'Currently available on iPhone and iPad only.', copy: 'Copy Code', copied: 'Copied', copyFail: 'Could not copy. Please enter it manually.',
      room: ['A friend invited you to a match', 'After installing the app, enter this room code in Online Match:'],
      fc: ['A friend wants to add you', 'After installing the app, enter this friend code on the Friends page:'],
      inv: ['A friend invited you to PingPongLight', "After installing the app, enter your friend's invite code:"],
      ch: { h: '{n} challenges you', s: '“{s}” · {d}', v: '{p} pts', t: 'After installing the app, choose the same song and difficulty, and aim for a higher score.', who: 'A friend', d: ['Easy', 'Normal', 'Hard', 'Beginner', 'Expert'],
        k: ['', 'In the free version, songs in a constellation must be cleared in order, and this song becomes available once the previous one has been cleared. With the Full Version, it is available immediately.', 'This is a Full Version song. Without the Full Version, you can listen to it and try the first 30 seconds for free.', 'This is a bonus song. It opens once its condition is met.'] },
      wipe: { h: 'Your Web Version Online Data', t: 'The web version was discontinued on 14 December 2026, and progress made on it cannot be transferred to the app. This browser still holds the device key you used on the web version{name}. Here you can permanently delete the online data of the web version from the server, including your nickname, leaderboard scores, friends and messages, and level and EXP.',
        name: ' (nickname: {n})', b: 'Delete Web Version Online Data', ask: 'Permanently delete the online data of the web version from the server? The game data in this browser (including single-player progress) will also be removed. This cannot be undone.', busy: 'Deleting…',
        done: 'Deleted. The online data of the web version on the server and the game data in this browser have been removed.', fail: 'Deletion failed. Please check your connection and try again.', busyS: 'Deletion is not available right now. Please try again later.' },
      nav: { privacy: 'Privacy Policy', terms: 'Terms of Service', tokushoho: 'Notices under Japanese Law', credits: 'Song Sources' }, sfx: '.en'
    },
    ja: {
      tag: 'ビートに合わせて光の球を打ち、名曲を自分の手で奏でましょう。<br>ひとりで星空を灯すことも、友だちとオンライン対戦することもできます。',
      dl: 'App Store からダウンロード', note: '現在は iPhone と iPad のみ対応しています。', copy: 'コードをコピー', copied: 'コピーしました', copyFail: 'コピーできません。手動で入力してください。',
      room: ['フレンドから対戦の招待が届いています', 'アプリをインストール後、「オンライン対戦」でルームコードを入力してください：'],
      fc: ['フレンド追加の招待が届いています', 'アプリをインストール後、「フレンド」ページでフレンドコードを入力してください：'],
      inv: ['PingPongLight への招待が届いています', 'アプリをインストール後、フレンドの招待コードを入力してください：'],
      ch: { h: '{n}さんからの挑戦状', s: '『{s}』・{d}', v: '{p}点', t: 'アプリをインストール後、同じ曲と難易度を選び、より高いスコアに挑戦してください。', who: 'フレンド', d: ['イージー', 'ノーマル', 'ハード', 'ビギナー', 'エキスパート'],
        k: ['', '無料版では、同じ星座の曲を順番にクリアする必要があります。前の曲をクリアすると、この曲をプレイできます。完全版をご購入いただくと、この曲をすぐにプレイできます。', 'この曲は完全版の曲です。未購入の場合も試聴でき、最初の30秒を無料で体験プレイできます。', 'この曲はボーナス曲です。条件を満たすと開放されます。'] },
      wipe: { h: 'Web 版のオンラインデータ', t: 'Web 版は 2026 年 12 月 14 日に提供を終了しました。Web 版の進行状況はアプリに引き継げません。このブラウザには Web 版で使用していた端末キー{name}が残っています。ここから、Web 版のニックネーム、ランキング成績、フレンドとメッセージ、レベルと経験値などのオンラインデータをサーバーから完全に削除できます。',
        name: '（ニックネーム：{n}）', b: 'Web 版のオンラインデータを削除', ask: 'Web 版のオンラインデータをサーバーから完全に削除しますか？このブラウザ内のゲームデータ（1 人用モードの進行状況を含む）も消去されます。削除後は元に戻せません。', busy: '削除中…',
        done: '削除しました。サーバー上の Web 版のオンラインデータと、このブラウザ内のゲームデータを消去しました。', fail: '削除できませんでした。ネットワーク接続を確認して、もう一度お試しください。', busyS: '現在削除できません。しばらくしてから、もう一度お試しください。' },
      nav: { privacy: 'プライバシーポリシー', terms: '利用規約', tokushoho: '日本の法令に基づく表示', credits: '曲の出典' }, sfx: '.ja'
    }
  };
  var langs = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || 'en']).map(function (l) { return String(l).toLowerCase(); });
  var lang = 'en';
  for (var i = 0; i < langs.length; i++) {
    if (langs[i].indexOf('zh') === 0) { lang = 'zh'; break; }
    if (langs[i].indexOf('ja') === 0) { lang = 'ja'; break; }
    if (langs[i].indexOf('en') === 0) { lang = 'en'; break; }
  }
  var t = T[lang], $ = function (id) { return document.getElementById(id); };
  document.documentElement.lang = lang === 'zh' ? 'zh-Hant' : lang;
  $('tag').innerHTML = t.tag;
  $('dlT').textContent = t.dl;
  $('note').textContent = t.note;
  var as = $('nav').querySelectorAll('a[data-d]');
  for (var j = 0; j < as.length; j++) { var d = as[j].getAttribute('data-d'); as[j].textContent = t.nav[d]; as[j].href = d + t.sfx + '.html'; }

  // a shared link: show its codes (only the characters the app accepts, at the length the app expects).
  // A room link also carries the sharer's invite code (game.js shareLink): both are shown, the room first.
  var q = new URLSearchParams(location.search);
  var take = function (k, n) { var v = (q.get(k) || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return v.length === n ? v : ''; };
  var cards = [], room = take('room', 4), fc = take('fc', 8), inv = take('inv', 6);
  if (room) cards.push(['room', room]);
  else if (fc) cards.push(['fc', fc]);
  if (inv) cards.push(['inv', inv]);
  var tpl = $('code'), canCopy = !!(navigator.clipboard && navigator.clipboard.writeText);
  cards.forEach(function (c, n) {
    var el = n ? tpl.cloneNode(true) : tpl;
    var h = el.querySelector('.h'), b = el.querySelector('.cp');
    h.id = 'cH' + n; el.setAttribute('aria-labelledby', h.id);
    h.textContent = t[c[0]][0];
    el.querySelector('.t').textContent = t[c[0]][1];
    el.querySelector('.v').textContent = c[1];
    b.textContent = t.copy;
    if (!canCopy) b.hidden = true;
    b.onclick = function () { navigator.clipboard.writeText(c[1]).then(function () { b.textContent = t.copied; }, function () { b.textContent = t.copyFail; }); };
    el.hidden = false;
    if (n) tpl.parentNode.insertBefore(el, $('note'));
  });
  // the sender's name, or '' (then "a friend" is shown). The game's server allows no markup, invisible characters, web addresses or names that pose as
  // the staff in a nickname (server/src/names.js), so a name with any of these was not written by the game: it is dropped whole, never shown in part.
  function chName(s) {
    if (s.length > 200) return '';
    // invisible, control and direction characters go; the joiner (200d), the emoji style mark (fe0f) and the keycap (20e3) stay: emoji are made with them
    var n = s.replace(/[\u0000-\u001f\u007f-\u009f\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180b-\u180e\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u206f\u2800\u3164\ufe00-\ufe0e\ufeff\uffa0\ufff0-\uffff]|\udb40[\udc00-\udfff]/g, '').replace(/^[\s\u200d\ufe0f\u20e3]+/, '').trim();
    var c = n.normalize('NFKC'), f = c.replace(/[\s._\-\u2010-\u2015\u2022\u30fb\u00b7|*~!()\[\]{}\u3008-\u3011\u3014-\u301b]/g, '');   // f: without spaces and separators, so 官 方 and 官.方 count too
    if (/[<>&"'`\\\/]|www\.|[a-z0-9-][.\u3002][a-z]{2,}|\d{8,}/i.test(c) || /\d{8,}/.test(f)) return '';
    if (/官方|官網|官网|管理[員员者人]|客服|[開开][發发]者|系[統统]|公告|公式|運営|サポート|スタッフ|admin|official|support|moderator|pingpong/i.test(f) || /(^|[^a-z])(apple|staff)([^a-z]|$)/i.test(c)) return '';
    var a = Array.from(n), w = a.reduce(function (t, ch) {   // the width as the game counts it: full-width 2, half-width 1, joining parts 0
      var p = ch.codePointAt(0);
      return t + (p === 0x200d || p === 0xfe0f || p === 0x20e3 || (p >= 0x1f3fb && p <= 0x1f3ff) ? 0 : p >= 0x2e80 || (p >= 0x231a && p <= 0x2bff) || (p >= 0x1100 && p <= 0x115f) ? 2 : 1);
    }, 0);
    return w > 24 || a.length > 64 ? '' : n;   // a nickname is 16 wide at most; one kept from the old 12-character rule can be 24
  }
  // a challenge link: ?ch=<base64url JSON {k: song key, d: level, s: score, n: name}> (game.js #bChal). Anyone can write one, so every
  // field is checked against what the game can send and only ever shown as plain text; anything else leaves the ordinary page.
  function chRead(c) {
    try {
      if (!c || c.length > 600 || !/^[A-Za-z0-9_-]+$/.test(c)) return null;
      var o = JSON.parse(decodeURIComponent(escape(atob(c.replace(/-/g, '+').replace(/_/g, '/')))));
      if (!o || typeof o !== 'object' || typeof o.k !== 'string' || !/^[a-z0-9]{2,16}$/.test(o.k)) return null;
      var S = window.PPLSONGS, g = S && Object.prototype.hasOwnProperty.call(S, o.k) ? S[o.k] : null;
      if (!g || !Number.isInteger(o.d) || o.d < 0 || o.d > 4 || !Number.isInteger(o.s) || o.s < 1 || o.s > 999999999) return null;
      if (g.length > 4 && g[4] !== o.d) return null;   // a bonus song has one level only
      var n = typeof o.n === 'string' ? chName(o.n) : '';
      return { g: g, d: o.d, s: o.s, n: n };
    } catch (e) { return null; }
  }
  var chc = q.get('ch');
  if (chc && !cards.length) {
    var sc = document.createElement('script');
    sc.src = 'get-songs.js';
    sc.onload = function () {
      var o = chRead(chc), x = t.ch; if (!o) return;
      var put = function (s, k, v) { return s.replace(k, function () { return v; }); };
      var li = lang === 'zh' ? 0 : lang === 'en' ? 1 : 2;
      tpl.id = 'chal'; tpl.className = 'code chal';
      tpl.querySelector('.h').textContent = put(x.h, '{n}', o.n || x.who);
      tpl.querySelector('.t').textContent = put(put(x.s, '{s}', o.g[li]), '{d}', x.d[o.d]);
      tpl.querySelector('.v').textContent = put(x.v, '{p}', o.s.toLocaleString('en-US'));
      var p = document.createElement('p'); p.className = 'u'; p.textContent = x.t + (lang === 'en' && x.k[o.g[3]] ? ' ' : '') + x.k[o.g[3]];
      tpl.replaceChild(p, tpl.querySelector('.cp'));
      tpl.setAttribute('aria-labelledby', 'cH');
      $('dl').parentNode.insertBefore(tpl, $('dl'));   // the challenge first, then the download button
      tpl.hidden = false;
    };
    document.head.appendChild(sc);
  }
  // v75: a visitor who played the closed web version in this browser still has its device key (localStorage 'ppl-pk', same origin):
  // the online data kept for that key can be deleted here (/lb/delete, the same call as 「刪除我的線上資料」 in the game's settings),
  // since the game screen with that button is gone. The key never leaves except to that call; nothing shows without a key.
  var ls = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var pk = ls('ppl-pk');
  if (/^[0-9a-f]{32}$/.test(pk || '')) {
    var w = t.wipe, nick = '';
    try { var me = JSON.parse(ls('ppl-me') || 'null'); if (me && typeof me.name === 'string' && me.name) nick = Array.from(me.name).slice(0, 64).join(''); } catch (e) {}
    $('wH').textContent = w.h;
    $('wT').textContent = w.t.replace('{name}', function () { return nick ? w.name.replace('{n}', function () { return nick; }) : ''; });
    var wb = $('wB'), wr = $('wR');
    wb.textContent = w.b;
    wb.onclick = function () {
      if (!window.confirm(w.ask)) return;
      wb.disabled = true; wr.textContent = w.busy;
      var c = window.AbortController ? new AbortController() : null, tm = c ? setTimeout(function () { c.abort(); }, 10000) : 0;
      var opt = { method: 'POST', body: JSON.stringify({ pk: pk }) };   // text body: no CORS preflight
      if (c) opt.signal = c.signal;
      fetch('https://pingponglight-duel.nick760930.workers.dev/lb/delete', opt)
        .then(function (r) {
          if (!r.ok) { var e = new Error('http'); e.busy = true; throw e; }   // refused or rate-limited (429/403/5xx): not a connection problem
          return r.json();
        })
        .then(function (j) {
          if (!j || !j.ok) { var e = new Error('fail'); e.busy = true; throw e; }
          // the game's own keys: 'ppl-' and the older 'pmb6' prefixes (i18n.js treats both as the game's)
          try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf('ppl-') === 0 || k.indexOf('pmb6') === 0) localStorage.removeItem(k); }); } catch (e) {}
          wr.textContent = w.done; wb.hidden = true;
        })
        .catch(function (e) { wr.textContent = e && e.busy ? w.busyS : w.fail; wb.disabled = false; })
        .then(function () { if (tm) clearTimeout(tm); });
    };
    $('wipe').hidden = false;
  }
})();
