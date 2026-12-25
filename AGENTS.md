# pocket-tape 專案規則

此為獨立的 GitHub Pages Web App（百靈磁帶錄音機 / Pocket Tape）。先讀 `../webapp-kit/AGENTS.md`、`../webapp-kit/docs/TASTE.md` 及其共用章節。無法存取時讀 [完整規則快照](docs/WEBAPP-RULES.md)。用繁體中文溝通。

- 開工與續做固定讀取：`README.md` → `docs/HANDOFF.md` → `docs/KNOWLEDGE.md`（必先讀完第一、二層，絕不擅改真人原話與憲法）→ `docs/RIGHTS.md` → Git 狀態。
- 本專案版號格式為三位數 `v001`（`version.js` 嚴格保持 `const RELEASE = 'v001';`）；試作期於頁首版號旁顯示低調 `v001 · Beta by TaiOne`（純文字不可點擊、R042）。
- 嚴格遵守 R053 分享動機二分：本工具屬純個人即時錄音工具，分享鍵放在「？」說明頁頂端，不佔主畫面。
- 嚴格遵守 R020 無聲音訊禁令：Web Audio 僅於按鍵當下合成短暫咔嗒聲並於閒置時暫停，絕不使用無聲迴圈防休眠。
- 嚴格遵守單檔離線與歷史封存規範：`app.js` 禁止寫死 `href=`/`src=` 賦值、`fetch(`、`serviceWorker`、`location.reload` 或 `localStorage.clear()`，所有 `localStorage` 存取僅限 `getItem`/`setItem`/`removeItem` 並包在 `try/catch`。
- 常用指令：`node tools/icons.mjs`、`node tools/prepare-preview.mjs`、`node --test tools/verify.mjs`、`node tools/preview.mjs`。
- 公開發布一律透過 `webapp-kit` 的 `publish-app.mjs pocket-tape --publish --queue` 排入投遞箱，不搶 `webApps` 鎖。

## 本專案特有需求

- Dieter Rams 百靈工業風磁帶錄音機，定位為「單次本機語音備忘錄」。
- 雙捲帶軸依面積守恆呈真實捲繞比例，內外半徑轉速反比連動。
- 邊錄或播放時可按實體「打點」鍵標記時間書籤，錄完支援 `0.75×` / `1×` / `1.25×` 變速回放（保音高）與一鍵下載 WAV / WebM（並明確提醒下載保存，不依賴瀏覽器長期快取）。
- 100% 零上傳、零外部執行期 CDN；內建 12 秒範例磁帶（`? → 載入範例`）方便無麥克風或 `file://` 環境體驗完整流程。
