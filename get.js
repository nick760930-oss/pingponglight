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
      nav: { privacy: '隱私權政策', terms: '服務條款', tokushoho: '日本法規標示', credits: '曲目來源' }, sfx: ''
    },
    en: {
      tag: 'Hit the light orbs on the beat and play famous classics yourself.<br>Light up the night sky solo, or play online with friends.',
      dl: 'Download on the App Store', note: 'Currently available on iPhone and iPad only.', copy: 'Copy Code', copied: 'Copied', copyFail: 'Could not copy. Please enter it manually.',
      room: ['A friend invited you to a match', 'After installing the app, enter this room code in Online Match:'],
      fc: ['A friend wants to add you', 'After installing the app, enter this friend code on the Friends page:'],
      inv: ['A friend invited you to PingPongLight', "After installing the app, enter your friend's invite code:"],
      nav: { privacy: 'Privacy Policy', terms: 'Terms of Service', tokushoho: 'Notices under Japanese Law', credits: 'Song Sources' }, sfx: '.en'
    },
    ja: {
      tag: 'ビートに合わせて光の球を打ち、名曲を自分の手で奏でましょう。<br>ひとりで星空を灯すことも、友だちとオンライン対戦することもできます。',
      dl: 'App Store からダウンロード', note: '現在は iPhone と iPad のみ対応しています。', copy: 'コードをコピー', copied: 'コピーしました', copyFail: 'コピーできません。手動で入力してください。',
      room: ['フレンドから対戦の招待が届いています', 'アプリをインストール後、「オンライン対戦」でルームコードを入力してください：'],
      fc: ['フレンド追加の招待が届いています', 'アプリをインストール後、「フレンド」ページでフレンドコードを入力してください：'],
      inv: ['PingPongLight への招待が届いています', 'アプリをインストール後、フレンドの招待コードを入力してください：'],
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
})();
