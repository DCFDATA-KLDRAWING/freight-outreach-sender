# 船務承攬客戶開發管理

給進出口、三角貿易業者開發使用的第一版系統。介面是 PWA，可用 Chrome / Edge 安裝到公司電腦桌面，像 App 一樣開啟；寄信由後端 API 處理，公司 Email 密碼或授權資訊不放在前端，也不提交到 GitHub。

## 目前功能

- 客戶資料管理：新增、編輯、刪除、狀態、最後聯繫與下次跟進日期
- 匯入 CSV 名單並合併更新，欄位範例見 `sample-leads.csv`
- 匯出客戶 CSV、備份與還原 JSON
- 今日待跟進提醒
- 依進口、出口、三角貿易與 A/B/C 級篩選
- 去重、基本 Email 格式檢查、退訂名單排除
- 編輯開發信模板與變數預覽
- 建立寄送佇列，寄送前人工確認
- 後端預設 `DRY_RUN=true`，只模擬寄送，不會真的寄出
- 每批與每日數量上限，避免一次大量寄送
- PWA 安裝到桌面
- Outlook / Microsoft 365 使用 Microsoft Graph OAuth 授權寄信，不保存 Outlook 密碼
- 也可使用複製模式：逐筆複製 Email、主旨、內容，貼入 Outlook 手動寄送並標記已寄

## 本機啟動

需要 Node.js 20 以上。

```bash
npm install
cp .env.example .env
npm start
```

開啟 `http://localhost:3000`。

Windows PowerShell 複製環境檔：

```powershell
Copy-Item .env.example .env
```

## GitHub + 網頁版 VS Code

1. 在 GitHub 建立一個 Private repository，例如 `freight-outreach-sender`。
2. 把本專案檔案上傳到 repository。不要上傳 `.env`、客戶名單或 Email 密碼。
3. 在 repository 頁面按鍵盤 `.`，可用 github.dev 網頁版 VS Code 編輯。
4. 需要執行與預覽時，使用 GitHub Codespaces；github.dev 本身不能執行後端。
5. 前端可部署到 GitHub Pages；後端需部署到公司電腦、公司伺服器或雲端主機，因為 GitHub Pages 不能安全保存 Email 憑證，也不能執行寄信後端。

詳細步驟見 `docs/SETUP_GITHUB_VSCODE.md` 與 `docs/EMAIL_SETUP.md`。

## 安全原則

- `.env` 永遠不要提交到 GitHub。
- 先用自己的 Email 測試，再小批寄給已確認來源與合法利用依據的名單。
- 每封信清楚表明寄件者，並提供拒絕／退訂方式；對方拒絕後立即加入排除名單。
- 不要用公司主網域直接大量寄陌生開發信；先評估專用子網域、SPF、DKIM、DMARC 與暖機。
- 系統預設模擬寄送。正式寄送前，必須由使用者確認收件名單、內容、寄件者與數量。
