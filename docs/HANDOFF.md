# 專案交接

## 目標與使用情境
- 產品：`pocket-tape`（百靈磁帶錄音機 / Pocket Tape），版本 `v002 · Beta`。
- 定位：單次本機語音備忘錄（Dieter Rams 百靈工業風磁帶錄音機），100% 零上傳、純靜態離線可用。
- 主要裝置：全裝置（行動裝置單手拇指操作優先，桌面滑鼠與鍵盤完整支援 `Space`/`M`/`Esc`/`?`/`Ctrl+S`/`⌘S`）。
- 參考情境：經典卡式錄音機的視覺與操作邏輯（左供帶盤 → 右捲帶盤，錄音/播放/停止/打點/清空五顆實體機械鍵），數位延伸加入時間書籤與 0.75×/1×/1.25× 變速回放及一鍵 WAV/WebM 匯出，並明確提醒不依賴瀏覽器長期快取。

## 使用者已確認的偏好、專案例外及原因
- 使用者一次性完整授權設計拍板、實作、驗收、單檔離線版、獨立 Git、`gh` 公開建倉 `peterkuo/pocket-tape`、推送啟用 GitHub Pages、投遞箱排入公開目錄 `webApps`、標準收尾與登記狀態板。
- 發表標記：`v001 · Beta`（`version.js` 維持嚴格 `const RELEASE = 'v001';`，頁首顯示 `v001 · Beta by TaiOne`）。
- R053 分享動機二分：純個人即時錄音工具 → 分享鍵置於「？」說明頁頂端。
- 語言：已直接補齊完整 18 語系（`locales.js` 與 `tools/directory-names.json`），不含佔位字。

## 檔案分工、資料保存、版本與快取機制
- 核心檔案：`index.html`、`style.css`、`app.js`、`locales.js`、`version.js`、`sw.js`、`site.js`、`download.js`、`versions.js`、`manifest.webmanifest`、`offline.html`、`LICENSE`。
- 資料保存：音訊**僅暫存瀏覽器記憶體**，關閉或重錄前提醒下載 WAV/WebM；`localStorage` 僅保存 `pocket-tape.language` 與 `pocket-tape.prefs`（含 `schemaVersion: 1`、`keySound`、`speed`），全部以 `try/catch` 包覆且僅使用 `getItem`/`setItem`/`removeItem`。
- 離線與快取：瀏覽器入口自動查版、獨立安裝版於「？」手動更新（`isSafeToReload()` 保護未下載音檔不被重載覆寫）、`offline.html` 固定版本。

## 單檔離線版產生與驗收、授權和素材來源
- `node tools/offline.mjs` 產生 `offline.html`（不含 `site.js`/`download.js`/`versions.js`、不含 `href=`/`src=`/`fetch(`/`serviceWorker`/GoatCounter）。
- 授權與素材：全自製程式、純 Node zlib 圖示（`tools/icons.mjs`）、純 SVG 介面、純 Web Audio 合成音效；詳見 [RIGHTS.md](RIGHTS.md)。

## 本次更新的通用偏好與範本同步狀態
- 2026-12-26（`v002`）：依 `docs/REVIEW.md` 完成 Top 3 與 4 項關鍵缺陷修繕：
  1. **錄音安全閥與防復活（P0）**：`CLR`（`#btnReset`）於錄音中改一律彈出確認並於確定清空時設 `discardOnStop = true` 與清除 `recorder.onstop` 杜絕非同步復活；新增未匯出錄音的 `beforeunload` 離頁保護；修正播放靜音時 VU 表假跳（僅於 `!playAnalyser` 時才用 fallback）；解除 `playMediaSource` 建立後 `AudioContext` 無法休眠限制；改為按需轉檔 WAV 避免錄完立即佔用雙倍記憶體。
  2. **防誤觸與操作流（P0/P1）**：`.transport-bar` 在 `MARK` 與 `CLR` 之間加入 `.transport-divider` 機械安全隔斷並更換誤導的退片圖示為清除圖示；`#toast` 升級 `popover="manual"` Top Layer 顯示（R098），且 `#confirmExport` 點擊下載 WAV 後於彈窗內即時顯示 `✓` 確認狀態；點擊 `#marksList` 書籤跳轉後自動從該處開播；全域 `Space` 快捷鍵不再劫持焦點在 `<button>` 上的操作，錄音中按 `Escape` 可安全停止錄音。
  3. **首屏活化與 80/20 減法（P2）**：未錄音空狀態於 `#marksList` 直接提供「載入範例（`#btnDemoInline`）」44px 熱區按鈕；主畫面匯出區預設收斂為單一明確 WAV 主鍵（解碼失敗自動降級下載原生檔，僅在真實非 WAV 錄音時才顯示次要原生格式備援鍵）；卡帶 SVG 標籤 `MEMO · C-3` 改為 `MEMO · TYPE I`。
- 2026-12-25（`v001`）：依 `webapp-kit` 最新範本建立（`.webapp-kit` 保留原始基準），對齊 `TASTE.md`、`design.md`、`languages.md`、`legal.md`、`publishing.md`（含 R020、R034、R042、R053）。

## 共用 webApps.html 與 GitHub 公開 webApps 目錄各自的登記及驗收狀態
- Local `webApps.html`：待發布階段刷新登記確認。
- GitHub 公開 `webApps` 目錄：採投遞箱模式（`--queue`）排入待處理佇列，由 `webApps` 專屬窗口統一批次 `flush`。

## 本機預覽、測試、建置及發布指令
```sh
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node tools/preview.mjs
```
- 發布（共用庫執行）：`node tools/publish-app.mjs pocket-tape --publish --queue`

## GitHub 儲存庫、分支、Pages 來源、正式網址
- 儲存庫：`https://github.com/peterkuo/pocket-tape`（公開，預設分支 `main`）
- Pages 來源：`main` 根目錄（`.nojekyll`）
- 正式網址：`https://peterkuo.github.io/pocket-tape/`

## 如何查核線上版本與本機待發布內容
- 正式站 `https://peterkuo.github.io/pocket-tape/version.js` 應顯示 `const RELEASE = 'v002';`，頁首顯示 `v002 · Beta by TaiOne`。

## 統計、搜尋驗證及索引狀態
- GoatCounter：`https://taione.goatcounter.com/count?p=/pocket-tape/`，僅正式站線上瀏覽觸發一次，排除本機、離線與下載檔，零私人資料。
- Google Search Console：尚未設定（屬專案外後台項目）。

## 已測項目與結果、實機待測項目
- `v002`（2026-12-26）全量驗證：
  - `node tools/offline.mjs`：已重建單檔離線版 `offline.html`（`v002`）。
  - `node --test tools/verify.mjs`：22/22 通過（含新增 `v002` 安全閥、Top Layer Toast、空狀態示範入口與鍵盤防護回歸測試）。
  - `node ../webapp-kit/tools/stability-lint.mjs pocket-tape`：`PASS`（0 error / 0 warn）。
  - `node ../webapp-kit/tools/stability-smoke.mjs pocket-tape`：`PASS`（5/5 gates：clean-load、corrupt-storage、viewports-overflow、offline-mode、rapid-clicks）。
- **實機待測**：iPhone Safari / Android Chrome 真實麥克風授權、錄音品質、鎖屏行為、加入主畫面獨立視窗與機械按鍵音效體感。

## 已知限制與下一步
- **實機待測**：iOS Safari 與 Android Chrome 的實際麥克風授權、錄音品質、鎖屏暫停行為、加入主畫面獨立安裝與實體按鍵咔嗒聲回饋。
- 若未來轉正（移除 `Beta` 標記），依 `publishing.md` 升版 `v002` 並同步公開目錄。
