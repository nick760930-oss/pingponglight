# 好友邀請推播：上線設定步驟

規格見 push-invite-spec.md。以下步驟需要使用者本人操作（Apple 帳號、Cloudflare 密鑰）。

## 1. Apple Developer

**2026-12-04 已完成（Claude 代操作）**：App ID 已勾選 Push Notifications；App Store 簽署檔已重新產生，Codemagic 已改用新抓的 ppl-appstore-push（舊的失效檔 ppl-appstore 已移除）；已建立金鑰「PingPongLight Push」，Key ID `8426N47P4S`，Team ID `6N3RDD2ZN7`，環境只限 Production、只限 com.nocticat.pingponglight。
TestFlight 與 App Store 都走 Production，所以夠用；Xcode Debug 版的 sandbox 代碼不能用這把金鑰（要測 sandbox 得另建一把 Sandbox 金鑰）。
剩下要本人做的：下載 .p8（只能一次），以及第 2 節的三個 secret。

1. Certificates, Identifiers & Profiles → Keys → 新增一把 key，勾選 Apple Push Notifications service (APNs)。下載 .p8（只能下載一次，請自行保管，不要放進專案）。記下 Key ID。
2. Identifiers → com.nocticat.pingponglight → 勾選 Push Notifications → Save。
3. 記下 Team ID（Membership 頁面）。
4. Codemagic（或 Xcode 自動簽署）重新取得 provisioning profile，讓它含有 aps-environment。專案有兩份 entitlements：Release 用 App.entitlements（aps-environment = production），Debug 用 AppDebug.entitlements（development）；由 project.pbxproj 的 CODE_SIGN_ENTITLEMENTS 分別指定。

## 2. Cloudflare Worker 密鑰

在 server 目錄，用 wrangler secret put 設定三個值（內容由使用者貼上，不寫進任何檔案）：

- APNS_KEY：.p8 檔的全部文字（含 BEGIN/END 行）
- APNS_KEY_ID：上面的 Key ID
- APNS_TEAM_ID：Team ID

三個缺任一個時，伺服器自動關閉推播：/fr/push/reg 回 503 off，/fr/list 的 push 一律 0，網頁與 App 不會顯示「通知邀請」按鈕。

## 3. App Store Connect

- App 隱私權標籤新增「裝置 ID」（Device ID）：用於 App 功能，不用於追蹤，與使用者身分連結。
- 隱私權政策頁（privacy.html 與英、日版）已加入推播代碼與 APNs 的說明。

## 4. 上線順序

1. 備份（D1 匯出）
2. 套用 migration 0015_push.sql
3. 部署 Worker（含 APNS_* 密鑰後推播才會啟用）
4. 部署網頁
5. **必做：改三語隱私權政策的生效日**（privacy.html、privacy.en.html、privacy.ja.html）為上線當天，並重新執行 `node tools/i18n.mjs build`。推播代碼與 APNs 的條目已寫入，但生效日要等上線當天才改，現在刻意沒動；漏掉的話，政策內容與生效日不一致。
6. 送審新版 App（推播需新版 App；舊版 App 不受影響）

## 備註

- 開發版（Debug）取得的 token 屬於 sandbox 環境，伺服器依 token 登記時的 env 欄位決定用 api.push.apple.com 或 api.sandbox.push.apple.com。
- 本機測試用的 APNS_URL 需要同時設 ALLOW_LOCAL=1，且只接受 http://127.0.0.1 或 localhost；正式環境不要設這兩個變數，設了 APNS_URL 但沒有 ALLOW_LOCAL=1 也不會生效。HUB_FREE=1（關掉 Hub 的邀請間隔，測試用）同樣只在 ALLOW_LOCAL=1 時有效。
- 推播邀請成功送出（push:'sent'）時，伺服器也會通知房間記下這筆邀請（ARENA /inv，ttl 10 分鐘），所以對方在通知有效的 10 分鐘內加入，邀請者仍會得到「邀約」成就；即時邀請維持 60 秒，不受影響。
- 尚未用真機與真 APNs 驗證，上線前請用 TestFlight 版實測：允許通知、離線被邀請、點通知進房、拒絕通知、關閉開關。
