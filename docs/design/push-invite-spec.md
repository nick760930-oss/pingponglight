# 離線好友邀請推播（iOS）規格

分支 push-invite；不動 main、不上線、不改 MP_V（67）與 MIN_V（67）。只做 iOS App，網頁版不收推播（但網頁玩家可以邀請有開推播的好友）。

## 玩家看到的
1. 設定新增開關「好友邀請通知」（只在 App 顯示，預設關）。打開時才跳 iOS 同意視窗。被拒絕：開關回到關，提示「請到 iPhone 設定允許通知」。
2. 首次在 App 的好友頁按「邀請對戰」成功後，只問一次「要在離線時收到好友邀請嗎？」（開啟／不用）。
3. 好友列表與房內邀請選單：離線好友若 push=1，顯示「通知邀請」；沒有就維持現在的樣子。在線但忙碌者維持現狀。
4. 送出後提示：已通知／剛才通知過（請稍後）／對方未開啟通知／送不出去。不說成「已送達」，只說「已發出通知」。
5. 對方收到：標題 PingPongLight、內文「{name} 邀請您對戰《曲名》」，依登記的語言 zh/en/ja。
6. 點通知：開 App；若 10 分鐘內且房間還在就加入，否則顯示「邀請已結束」＋「回邀」。冷啟動、背景、前景都要正確；正在遊玩時不打斷，等結束再顯示。前景收到不跳系統橫幅（前景本來就有 WebSocket 邀請）。未完成教學或暱稱的人也不可當掉。

## 伺服器
- migrations/0016_push.sql（只新增）：push_tokens(token PK, pid, lang, env, ts) 索引 pid；push_log(frm, "to", ts) 索引。每人最多 5 個 token，同一 token 換人登記就改屬新的人。
- POST /fr/push/reg {pk, token, lang, env}、/fr/push/unreg {pk, token}（只能刪自己的）。token 限 hex 64～200 字；env 限 prod|dev。
- /fr/list 的 friends 加 push:1|0（沒有資料表時為 0，不可讓清單壞掉）。
- /fr/invite 加選填 push:true。沒有 delivered 且是好友、未封鎖、對方有 token 時送 APNs；回應加 push:'sent'|'limited'|'none'|'fail'。沒帶 push 的舊版行為完全不變。
- 限制以 D1 為準：同一對方 10 分鐘 1 次；每位寄件人每日 30 次；每位收件人每小時 6 次。並發請求也不可超量（用條件式 INSERT）。hub 既有限流保留。
- 通知的曲名由伺服器用既有曲目資料查，查不到就省略；暱稱被隱藏者不能發推播。
- APNs：api.push.apple.com 或 api.sandbox.push.apple.com，/3/device/{token}；ES256 JWT（快取約 40 分鐘）；apns-topic=com.nocticat.pingponglight、push-type alert、priority 10、expiration=10 分鐘後、collapse-id 為寄件人。逾時 5 秒。410、BadDeviceToken、DeviceTokenNotForTopic 刪 token；其他錯誤不刪。
- 設定只讀 env.APNS_KEY、APNS_KEY_ID、APNS_TEAM_ID（使用者自己 wrangler secret put）。缺任何一個：push 功能視為關閉，其他功能正常。測試用自己產生的臨時 P-256 金鑰，APNs 網址可由測試注入，正式環境不可由請求控制。
- 不把 token、金鑰寫進紀錄或回應。刪除線上資料（lb.js wipe）要刪 token 與雙向 push_log；cron 刪 7 天前 push_log 與 180 天沒更新的 token。刪好友、封鎖後立刻不能推。

## iOS
- 本機外掛 PPLPush.swift（不新增 npm 套件）：status、request、token、unregister、takeOpened；事件 token、open。UNUserNotificationCenter delegate 在 didFinishLaunching 設好；冷啟動點擊先存著，由 takeOpened 取走，只取一次。
- 在 PPLViewController 註冊；加進 project.pbxproj；新增 App.entitlements（aps-environment=production）並在 Debug/Release 設 CODE_SIGN_ENTITLEMENTS。
- 通知內容只信任 room（4 碼）、from id、song、d、ts，網頁端逐一檢查。每次啟動且開關為開時重新登記 token（token 或帳號可能改變）。關閉開關要向伺服器取消；離線失敗時下次啟動補做。刪除線上資料後也要清掉本機狀態。

## 文件
- privacy.html、terms.html（需要時）補：裝置推播代碼、用途、保存、關閉方式、經由 Apple 傳送。三語 i18n 齊全。PrivacyInfo 加 Device ID（連結身分、非追蹤、App 功能）。
- docs/design/push-invite-setup.md：使用者要做的設定（Apple 後台建 APNs 金鑰、App ID 開 Push、Codemagic 重新抓描述檔、三個 secret、App Store 隱私標籤），以及部署順序：備份 → 0016 → Worker → 網頁 → App。

## 驗收
server/test/push.mjs 覆蓋上列每條規則（含並發、缺 secret、缺資料表、刪帳號、封鎖、token 搶占）；既有 test/friends.js、iap.mjs 等不退步；node tools/i18n.mjs check 0 missing；node --check 全過；網頁版（非 App）畫面無變化，除了可對 push=1 的離線好友按通知邀請。無法驗證的（真 APNs、實機、編譯）要列出。
