# Sites + D1 部署

本專案保留原生 TypeScript Worker 架構，不需要改成 Next.js 或引入前端框架。正式三頁模板仍在 public/，共用片段在 public/partials/，Worker 與 dist/client/ 完整頁面由 scripts/build.mjs 建置。

## 資料庫與本機的差異

- `migrations/`：舊本機 Wrangler migration 歷史，保留且不重寫。既有 DB 完成歷史升級後，會核對 schema 與外鍵並登記 `drizzle/` 初始基準；不重跑建表、不修改應用資料。`pnpm setup`、`pnpm db:migrate` 仍只操作本機。
- `db/schema.ts`、`drizzle.config.ts`、`drizzle/`：本機與 Sites 共用的建表定義、SQL 與 journal/snapshot。新本機 DB 直接採用這組 migration。修改 schema 後執行 `pnpm db:generate`，審查產物並提交，不重寫已套用檔案。
- Sites 工作流程將 `drizzle/` 包成 `dist/.openai/drizzle/`，由平台在 Worker 上傳前套用。不要把本機舊 migration 也套用到正式 DB。
- `src/server/initialize.ts`：首次 API/MCP 請求在 schema 已存在的前提下，以 atomic D1 batch 建立預設資料。settings 最後插入作為完成標記；重複或併發請求不覆寫既有設定，不在請求內建表。
- 正式 DB 從零帳目、零期初、Alice/Bob 開始，不複製本機 DB、sessions 或測試帳目。初次使用先修改稱呼、分類與匯率，再在第一筆帳目前設定期初欠款。

## 正式設定

`.openai/hosting.json` 保存平台回傳的 project_id，宣告 d1=DB、r2=null 及 MCP capability，不放任何秘密值。不要將這個 Site 的 project_id 用於他人的新部署。

透過 Sites 原生環境設定工具保存：

| Key | 設定 |
|---|---|
| APP_ORIGIN | 正式 HTTPS 網址的 origin，無尾端斜線；網址改變時同步更新 |
| EDIT_PASSWORD_HASH | 正式共用密碼的 PBKDF2 雜湊，標記 secret，不沿用測試設定 |
| SESSION_SECRET | 正式環境另產生一次並持續保留，標記 secret |
| SESSION_TTL_DAYS | 30 |
| SITES_MCP_ENABLED | 只在 Sites 認證代理後方設 true |
| MCP_EDITOR_ID | 未綁定前不設定，MCP 只能讀取 |

MCP 的 get_identity 工具回傳 Sites 驗證過的 caller_id；由擁有者確認後，再用伺服器秘密設定指定 MCP_EDITOR_ID。不要以 GitHub ID、未驗證的瀏覽器輸入或別的 Site ID 代替。更新環境設定後需要部署版本才會生效。

## 建置與發布

```sh
pnpm install --frozen-lockfile
pnpm build:sites
pnpm typecheck
pnpm test
pnpm test:runtime
pnpm test:sites
pnpm test:migrations
```

`build:sites` 驗證正式 manifest 並建立 Worker。部署時使用 Sites 技能的 source workflow helper，將精確來源 commit 推送到該 Site 的來源庫，打包 Worker、manifest 與 drizzle migration，再保存版本並部署。來源憑證只經 stdin 傳遞，不寫入檔案、Git 或 shell arguments。GitHub 公開原始碼庫與 Sites 的部署來源庫是不同用途，更新其中一方不表示另一方已發布。

公開檢視與共用密碼寫入是本帳本的使用模式；網站 audience 需設 public 才能供匿名訪客瀏覽。GitHub 公開不會自動設定網站 audience，也不會發布本機資料。

## 上線驗證與維運

- 驗證三頁、公開讀取、匿名拒絕寫入、正確密碼解鎖、HTTPS Cookie、重新整理同步。
- 驗證新建分類數字 ID、舊帳快照、全部歷史餘額及匯率來源連線。
- 驗證重新發布不清除 D1 設定與帳目；SESSION_SECRET 不應隨發布更換。
- 定期下載 `/api/backup` 的完整 JSON 到 repo 之外並妥善保存。依既定公開檢視模式，備份與匯出本身也公開可讀；密碼與 sessions 不在備份內。
- 現有 `pnpm restore ... --replace-local` 只還原本機，不能當作遠端還原指令。正式事故還原須另由管理流程規劃及驗證，不可直接刪除或重新建立正式 D1。
- 正式 Site 的 MCP 連線由 Sites 建立的私人 plugin 提供；GitHub MCP 不等於帳本 MCP。需要時透過 get_site(include_mcp_connection=true) 取得連線資訊。
