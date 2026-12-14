// v74: the download page (get.html) that replaced the web version. Picks the language, and when the visitor came from a
// shared link (?room= / ?fc= / ?inv=) shows the code to enter in the app. Challenge links (?ch=) only show the page.
(function () {
  'use strict';
  var T = {
    zh: {
      tag: '在拍子上擊中光球，親手奏出經典名曲。<br>單人闖關點亮星空，也能和朋友線上對戰。',
      dl: '在 App Store 下載', note: '目前僅提供 iPhone 與 iPad 版本。', copy: '複製代碼', copied: '已複製', copyFail: '無法複製，請手動輸入',
      room: ['好友邀請您對戰', '安裝 App 後，請在「線上對戰」輸入房號：'],
      fc: ['好友邀請您加為好友', '安裝 App 後，請在「好友」頁面輸入好友碼：'],
      inv: ['好友邀請您加入 PingPongLight', '安裝 App 後，請輸入好友的邀請碼：'],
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
