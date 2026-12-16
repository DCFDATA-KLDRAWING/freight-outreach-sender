# GitHub + 網頁版 VS Code 設定步驟

## 第 1 步：建立 GitHub Repository

1. 登入 GitHub。
2. 右上角 `+` → `New repository`。
3. Repository name 輸入 `freight-outreach-sender`。
4. 選擇 **Private**。
5. 不要勾選自動建立 README，避免與本專案檔案衝突。
6. 按 `Create repository`。

## 第 2 步：上傳專案

在新 repository 頁面選 `uploading an existing file`，把專案資料夾內的檔案與資料夾拖進去。

不要上傳：

- `.env`
- 真實客戶名單 CSV
- Email 密碼、APP_TOKEN、API Key
- `node_modules`

`.gitignore` 已排除 `.env`、一般名單 CSV 與 `node_modules`，但上傳前仍要人工檢查。

## 第 3 步：用網頁版 VS Code 編輯

在 repository 頁面按鍵盤上的 `.`，會開啟 github.dev。它適合改 HTML、CSS、JavaScript 與文件，但不能執行 Node.js 後端。

## 第 4 步：用 Codespaces 執行

1. 回到 repository，點綠色 `Code`。
2. 切到 `Codespaces`。
3. 點 `Create codespace on main`。
4. 終端機執行：

```bash
npm install
cp .env.example .env
npm start
```

5. Codespaces 會提示開啟轉送的 3000 連接埠，點開即可預覽介面。

注意：Codespaces 是開發環境，不適合長期放公司 Email 憑證或正式大量寄送。

## 第 5 步：安裝到公司電腦桌面

正式使用時，把前端部署到 HTTPS 網址，再用 Chrome 或 Edge 開啟：

- Chrome：網址列右側安裝圖示，或選單 → `儲存並分享` → `安裝頁面為應用程式`
- Edge：選單 → `應用程式` → `將此網站安裝為應用程式`

安裝後桌面會出現圖示，開啟時像一般 App。前端若部署在 GitHub Pages，後端網址要填公司伺服器或雲端後端的 HTTPS 網址。

## 架構分工

- GitHub：保存程式碼與版本
- github.dev：網頁版 VS Code 編輯
- Codespaces：雲端開發與測試
- GitHub Pages 或公司網站：PWA 前端
- 公司電腦／公司伺服器／雲端主機：Node.js 後端與 Email 串接
- 公司 Email：Microsoft 365、Google Workspace 或 SMTP
