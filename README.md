# 一起記 Shared Ledger

兩人的共享生活帳本：依整數份數分攤、手動外幣匯率、全部歷史欠款、公開唯讀及共用密碼編輯。

## 本機啟動

需求：Node.js 22 或以上、pnpm 11。安裝 Node.js 後可用 `npm install -g pnpm@11.25.0` 準備套件管理工具。

```sh
pnpm install
pnpm setup
pnpm dev
```

開啟 http://localhost:8787 。請使用這個網址，不再直接以 `file://` 打開 HTML。

macOS 也可以執行 `./scripts/local.command`（或在 Finder 雙擊）。啟動器優先使用系統 Node／pnpm，找不到時可使用 Codex 已附的執行環境。本機改密碼可執行 `./scripts/local.command password`，不必手動找套件管理器路徑。

`setup` 只在 `.dev.vars` 不存在時產生本機隨機密碼與秘密值，密碼僅在終端顯示一次；再次執行不覆寫現有設定／帳目。使用 `pnpm password` 可自行設定新的本機密碼（無最低長度或字元組合限制，終端輸入可見）。設定變更後重啟開發伺服器。兩人共用一組密碼，不需建立帳號。

初始帳本沒有支出、期初為零，只有可調整的 Alice／Bob 預設稱呼、分類及匯率。先解鎖，在設定頁調整稱呼與分類，並在新增第一筆帳目前設定期初欠款。不要將示範匯率視為即時市場資訊。

## Docker 執行（本機）

Docker Desktop 需已開啟且引擎為 Running。容器執行的是本機 Worker／D1 開發環境；Sites 正式部署流程保持獨立。

目前專案已備有 `.dev.vars`。先設定自己的共用密碼，再啟動：

```sh
# 若先前本機 pnpm dev 還在執行，先按 Ctrl+C 停止，避免 8787 衝突。
./scripts/local.command password
docker compose up --build -d --wait
```

開啟 http://localhost:8787 。

```sh
docker compose logs -f ledger       # 查看日誌，Ctrl+C 只結束追蹤
docker compose down                 # 停止並移除容器，保留資料
docker compose up -d --wait          # 下次啟動
docker compose up -d --force-recreate --wait  # .dev.vars 改密碼後重新載入設定
```

本機直接執行使用主機 `.wrangler/state/`；Docker 使用獨立的 `ledger-data` named volume。兩種方式不自動共用帳目，避免跨平台同時操作 SQLite 檔案。重建映像或執行 `docker compose down` 不會清除 Docker 帳本；不要使用 `docker compose down -v`，除非確實要刪除容器帳本。容器只綁定本機 127.0.0.1:8787。

`.dev.vars` 由 Compose 在執行時讀取並注入；不會打包進映像。容器以非 root 使用者執行，啟動時套用尚未執行的 migration，提供 `/api/state` 健康檢查。MCP 在 Docker 本機模式強制關閉，不能信任自行傳入的 Sites 身分標頭。

### 全新 clone，沒有 Node.js 的 Docker-only 初始化

這段只需 Docker，不需本機 Node 或 pnpm：

```sh
docker build -t shared-ledger:local .
docker run --rm -it --user "$(id -u):$(id -g)" \
  --mount "type=bind,source=$PWD,target=/config" --workdir /config \
  --entrypoint node shared-ledger:local /app/scripts/setup.mjs
# 如需改成自訂密碼，再執行（輸入在終端可見）：
docker run --rm -it --user "$(id -u):$(id -g)" \
  --mount "type=bind,source=$PWD,target=/config" --workdir /config \
  --entrypoint node shared-ledger:local /app/scripts/setup.mjs --password
docker compose up -d --wait
```

初始化只建立主機 `.dev.vars`，不把密碼寫入映像。請保留終端首次顯示的隨機密碼，或自行改密碼。

## 位置與結構

```text
Dockerfile / compose.yaml  本機容器與 D1 持久化設定
.dockerignore              排除本機秘密與資料
public/                    三頁 HTML 模板、共用 partials/ 與 styles.css
src/client/app.ts          啟動與同步協調
src/client/home.ts         首頁記帳與預覽
src/client/records.ts      歷史列表與帳目編輯
src/client/settings.ts     分類、幣別與期初設定
src/client/shared.ts       API、共用對話框與前端狀態
src/shared/                資料型別、驗證限制與錯誤類型
src/server/index.ts        Worker 入口、HTTP 路由與權限檢查
src/server/session-routes.ts  解鎖、鎖定與嘗試次數限制
src/server/settings-routes.ts 稱呼與期初餘額
src/server/exports.ts      JSON 備份與 CSV 匯出
src/server/http.ts         HTTP 回應與請求解析
src/server/ledger.ts       記帳與設定服務、D1 存取
src/server/calculation.ts  BigInt 分子／分母、貨幣取位
src/server/auth.ts         密碼與 Cookie 工作階段
src/server/mcp.ts          Sites MCP 入口（本機預設關閉）
migrations/                舊本機 DB 升級歷史（保留，不重寫）
drizzle/                   本機與 Sites 共用的新 schema migration
db/schema.ts               schema 定義
scripts/                   建置、初始化、改密碼、備份還原
tests/                     計算及 API 整合測試
design/                    原始三頁靜態設計稿
.dev.vars                  本機秘密值，不提交 Git
.dev.vars.example          可提交的設定名稱範本
.wrangler/state/           本機 D1 資料，不提交 Git
dist/server/index.js       Worker 建置產物，不手動編輯
dist/client/               已展開共用片段的三頁 HTML 與前端資產
.openai/hosting.example.json  新 Site 的部署設定範本
```

原始設計稿僅保留在 `design/`。正式頁面來源是 `public/` 的三個模板，共用片段位於 `public/partials/`；建置會輸出完整頁面至 `dist/client/` 並嵌入 Worker，請勿直接用 file:// 開啟模板。

## 資料表總覽

帳本目前使用以下六張應用資料表；本機與 Sites 正式 D1 的核心資料結構相同，但各自保存獨立資料。

| 資料表 | 用途 | 主要儲存內容 |
|---|---|---|
| `settings` | 整本帳本的基本設定，固定一筆 | 兩人稱呼、期初欠款金額與設定時間。 |
| `categories` | 分類與分攤規則 | 自動遞增整數 ID、分類名稱、兩人的整數份數、啟用狀態，以及名稱是否跟隨某人的稱呼。 |
| `currencies` | 可用幣別與之後記帳採用的匯率 | USD／JPY 等幣別代碼、名稱、每單位外幣換算台幣的匯率、啟用狀態、匯率來源、資料日期與抓取時間。TWD 匯率固定為 1。 |
| `entries` | 全部歷史記帳與欠款計算依據 | 付款人、原幣金額、分類關聯、當時的分類名稱／份數／匯率快照、台幣總額、兩人分攤金額、欠款影響值、備註、建立／修改／軟刪除時間、版本與防重複識別碼。 |
| `sessions` | 各裝置解鎖編輯的工作階段 | Token 加上 SESSION_SECRET 後的雜湊、到期時間及密碼版本識別；不保存明文密碼或瀏覽器原始 token。 |
| `attempts` | 限制密碼猜測次數 | 來源 IP 的雜湊、嘗試失敗次數與計算時間窗。 |

目前欠款不是另一張表的固定值，而是 `settings.opening_cents` 加上全部未軟刪除 `entries.impact_cents` 的總和。`*_cents` 以台幣「分」為單位；原幣金額與匯率使用十進位字串保存。調整目前的分類或匯率不會回寫歷史快照。

共用密碼雜湊 `EDIT_PASSWORD_HASH` 與 `SESSION_SECRET` 不在上述資料表內，存於本機未追蹤的 `.dev.vars` 或 Sites 正式秘密設定。

此外，資料庫工具可能建立系統表，這些不是業務資料表，也不應手動編輯：

| 資料表 | 用途 |
|---|---|
| `d1_migrations` | 本機 Wrangler 記錄已套用的 migration，避免重複執行。 |
| `sqlite_sequence` | SQLite 維護 AUTOINCREMENT 欄位的編號進度，例如分類 ID；依資料庫實際使用情況出現。 |

Sites 正式 migration 的執行紀錄由平台管理；不要假設它與本機使用完全相同的系統表。

## 記帳正確性

- 份數以整數保存，例如 1：2；計算用 BigInt 分子／分母，畫面顯示 33%／67% 不參與計算。
- 原幣金額、匯率以十進位字串保存，最多六位小數。先精確換算、以 half-up 取台幣分，再分攤；A 的份額 half-up 取分，B 為總額扣 A。這是固定尾差規則，不等同試算表只在最後取位。
- 既有的「Alice 全出／Bob 全出」自動名稱分類以兩人目前稱呼顯示，手動自訂的分類名稱則保留。舊帳分類名稱維持建立時的快照。
- 每筆保存分類名稱、份數、匯率與分攤結果。分類改名／停用／改份數或匯率更新，不改舊帳、不改現有欠款，也不建立修正 row。
- 改金額沿用當筆舊設定；明確更換分類或幣別才採用目前設定。
- 欠款＝期初＋全部未刪除帳目的 impact_cents，直接加總，不另存易失去同步的餘額快取。正數 B 欠 A，負數 A 欠 B。
- 帳目使用 request_id 防重複；修改與刪除使用 version 檢查衝突。刪除為軟刪除，完整備份仍保留資料。
- 建立時間由後端記錄 UTC，畫面以台灣時間顯示；修改不改建立時間。
- 列表預設最近 30 天，查詢 API 最多 2000 筆，完整備份及 CSV 不受此限制。

## 環境設定

| Key                | 說明                                                        |
| ------------------ | ----------------------------------------------------------- |
| APP_ORIGIN         | 本機 `http://localhost:8787`；正式環境設定為實際 HTTPS 網址 |
| EDIT_PASSWORD_HASH | setup／password 指令產生 PBKDF2 雜湊；不可放前端或提交 Git  |
| SESSION_SECRET     | setup 隨機產生，用來保護工作階段識別                        |
| SESSION_TTL_DAYS   | 預設 30；未勾記住裝置則為 1 天                              |
| SITES_MCP_ENABLED  | 本機不設定／false；僅在 Sites 認證代理後方才能設 true       |
| MCP_EDITOR_ID      | 可寫入的 Sites 平台使用者 ID；未設定則 MCP 只讀             |

D1 `DB` 是 runtime binding，不是字串連線密碼。本機與正式資料庫彼此獨立，不自動同步。

網站所有資料公開可讀（包括完整匯出），寫入需密碼工作階段及正確 Origin。Cookie 為 HttpOnly、SameSite=Strict，HTTPS 時附 Secure；換密碼後舊資格失效。正式環境務必使用 HTTPS、獨立秘密值，不沿用本機設定。登入嘗試依來源限速。

## 備份與還原

設定頁提供完整 JSON 備份（期初、分類、幣別、全部帳目及軟刪除）與 CSV。JSON 不包含密碼或 session。

需要還原時，先另存目前備份，再執行：

```sh
pnpm restore path/to/ledger-backup.json --replace-local
```

此指令會取代本機帳本並清除 sessions，絕不操作遠端。不要刪除 `.wrangler`，除非確實要清空本機資料。備份檔與真實帳目不提交 Git。

## 驗證

```sh
pnpm build
pnpm typecheck
pnpm test
pnpm test:runtime
pnpm test:sites
pnpm test:migrations
```

CI 執行同樣的建置、型別檢查與測試。單元／API 測試使用記憶體 SQLite，同步控制另有獨立測試，test:runtime 另以真正的本機 D1 執行登入、寫入、快照、修改、刪除與餘額驗證，使用獨立暫存 DB，不碰使用者資料。無需真實帳目或密碼即可測試。

## Sites 部署

此專案已部署至 Sites，並提供本機與 Docker 執行方式。各環境使用獨立資料庫；修改原始碼不會自動更新正式站。

部署設定、建置、D1 初始化與 MCP 授權的完整流程統一記錄於 [SITES_DEPLOYMENT.md](SITES_DEPLOYMENT.md)。新使用者應建立自己的 Site 與秘密設定，不能沿用別人的正式資料庫或密碼。

## GitHub 展示

原始碼 repository：[empire5132/shared-ledger](https://github.com/empire5132/shared-ledger)。可提交原始碼、鎖定檔、規格與測試；不得提交 `.dev.vars`、`.wrangler`、正式資料或備份。公開展示使用獨立假資料帳本，避免把自用真實資料帶入 CI／展示環境。

### 本機設定與 MCP

執行初始化後不需手填六個環境設定：`APP_ORIGIN` 與 30 天期限有預設值，`SESSION_SECRET` 隨機產生；初次密碼隨機產生，`EDIT_PASSWORD_HASH` 是該密碼加上隨機 salt 的 PBKDF2 雜湊。真實稱呼只儲存在資料庫，正式三頁從 API 讀取設定，缺少稱呼時使用 Alice／Bob。測試使用虛構稱呼。

GitHub MCP 是 agent 操作 GitHub 的連線，不會開啟此帳本的 Sites MCP。`SITES_MCP_ENABLED` 在本機保持未設定或 false，`MCP_EDITOR_ID` 留空即可；只有在 Sites 已提供可信認證代理時才能開啟。

## 手動抓取外幣參考匯率

設定頁「自動抓取」需先解鎖，按一次才更新，之後持續沿用至下次手動調整或抓取。來源為中央銀行統計 API `https://cpx.cbc.gov.tw/API/DataAPI/Get?FileName=BP01D01`，不需帳號、API key 或新增環境秘密值。

只更新已新增且啟用的受支援外幣，不新增幣別；TWD 固定為 1。從欄位的報價方向換算成「1 外幣等於多少 TWD」，交叉換算以整數分數運算後取六位小數。使用最新有效台幣觀測日的同日資料，不以已停止報價幣別的古老資料補值；缺少資料的幣別保留原值並提示。

頁面顯示匯率來源、資料日期及抓取時間，超過七天會提醒；最新可取得日資料不保證是今日或即時報價。抓取逾時、來源失敗或格式異常時不更新資料。手動編輯仍可用，會清除央行來源標記及日期。更新匯率不重算舊帳，不改變現行欠款；之後新增帳目保存新的匯率快照。

新增欄位由 migration 建立；既有本機環境請重新執行啟動器（會自動套用 migrations），或執行 `pnpm db:migrate` 後重啟。備份保留來源欄位，舊版備份缺少欄位時以 NULL 還原。匯率失敗時保留原值；部署後的來源連線檢查見 SITES_DEPLOYMENT.md。

## 分類識別碼

分類 `categories.id` 使用 SQLite `INTEGER PRIMARY KEY AUTOINCREMENT`，由 DB 自動配發正整數。改名不改 ID，不重新排列或重用已刪除的編號；帳目的 `category_id` 為對應整數外鍵。API 回傳數字，表單送出的數字字串會正規化後驗證；MCP 的 category_id 使用 integer。

migration `0004_numeric_category_ids.sql` 依原分類順序建立數字映射，同步遷移全部帳目（含軟刪除）的分類關聯，保留歷史名稱、比例、金額及時間。原本的「某人全出」自動名稱改以 `name_mode`（custom／participant_a_full／participant_b_full）控制，不依賴 ID。自訂改名後採 custom，保留字面名稱。

新完整備份格式為 shared-ledger-v2，包含數字分類 ID 及 name_mode；還原仍接受舊版 v1，會轉換舊文字 ID 與帳目關聯，保留歷史快照。執行還原前須先套用全部 migrations。

## Sites 部署準備

Sites 的建置、正式 D1 schema、環境設定及維運限制見 [SITES_DEPLOYMENT.md](SITES_DEPLOYMENT.md)。本機與正式環境共同使用 `db/schema.ts` 與 `drizzle/`；本機既有 `migrations/` 保留供舊 DB 升級。執行 `pnpm build:sites` 建置，`pnpm test:sites` 驗證空的正式 schema 初始化及記帳流程。

## 搜尋新增幣別

設定頁新增幣別可用中文名稱、三碼代碼或常見別名（例如「韓幣」）搜尋內建 22 種外幣清單。選取後自動帶入代碼與名稱，已新增幣別不再列入選項；選「其他幣別」可手動輸入三碼代碼與名稱。匯率仍需填寫，新增後可視來源支援情況使用「自動抓取」。清單收錄不代表央行 API 一定提供該幣別匯率。既有幣別仍從列表調整，代碼固定；新增時輸入既有代碼會提示，避免覆寫既有設定。

## 新帳本預設分類

新帳本只建立「餐飲」「日用品」「房租」，不再預設建立兩個全出分類。既有分類與帳目不會刪除或停用，舊全出分類的自動名稱仍相容。需要時可自行新增 1：0 或 0：1 分攤的分類。Sites 首次初始化與全新本機／Docker DB 均採此預設；本機歷史 SQL 保持不變。`scripts/migrate-local.mjs` 對新 DB 直接套用共用的 `drizzle/`，初始資料與 Sites 一樣由 `ensureLedger()` 建立；舊 DB 先完成歷史 migration，核對欄位與外鍵後登記共用 schema 基準，再套用後續 migration，不刪除或重建應用資料。

## 重構後的共用邏輯

HTTP 與 MCP 共用 `getConfig()` 讀取及解析設定。份數驗證集中於 `src/shared/shares.ts`，供前後端共用。前端刷新由 `src/client/refresh.ts` 合併並行的背景讀取；儲存後若有舊讀取進行中，會排入下一次刷新，避免顯示儲存前的結果。`pnpm test:migrations` 使用獨立暫存 D1 驗證全新初始化、舊 DB 銜接及重跑時資料不變。
