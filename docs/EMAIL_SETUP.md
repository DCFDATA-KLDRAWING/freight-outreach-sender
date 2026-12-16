# 公司 Email 串接說明：Outlook / Microsoft 365

本系統使用 Microsoft Graph API + OAuth 授權寄信。使用者在 Microsoft 官方登入頁登入公司 Outlook 帳號並同意 `Mail.Send` 權限，系統不保存 Outlook 密碼。

## 先決定部署網址

OAuth 需要一個固定回呼網址（Redirect URI），而且必須與 Microsoft Entra 裡登記的完全一致。

- 公司電腦本機測試：`http://localhost:3000/auth/microsoft/callback`
- 雲端或公司伺服器正式版：`https://你的系統網址/auth/microsoft/callback`

Codespaces 網址會變，不適合當正式 Outlook 授權網址。

## Microsoft Entra App registration

需要公司 Microsoft 365 管理員或有權建立 App registration 的帳號協助。

1. 開啟 Microsoft Entra 系統管理中心或 Azure Portal。
2. 進入 **Microsoft Entra ID → App registrations → New registration**。
3. 名稱輸入 `Freight Outreach Sender`。
4. Supported account types 選 **Accounts in this organizational directory only**（只限本公司）。
5. Redirect URI 平台選 **Web**，填入上面的回呼網址。
6. 按 **Register**。
7. 在 Overview 記錄：
   - Application (client) ID → 後端 `MS_CLIENT_ID`
   - Directory (tenant) ID → 後端 `MS_TENANT_ID`
8. 進入 **API permissions → Add a permission → Microsoft Graph → Delegated permissions**，加入：
   - `Mail.Send`
   - `User.Read`
   - `offline_access`（若清單中可選）
9. 若公司政策要求管理員同意，請管理員按 **Grant admin consent**。
10. 若後端部署在雲端或公司伺服器，進入 **Certificates & secrets → Client secrets → New client secret**，建立密鑰並只存放在後端環境變數 `MS_CLIENT_SECRET`。不要貼到 GitHub 或聊天室。

## 後端環境變數

```env
MAIL_PROVIDER=microsoft-graph
PUBLIC_BASE_URL=https://你的系統網址
MS_TENANT_ID=公司 Directory tenant ID
MS_CLIENT_ID=Application client ID
MS_CLIENT_SECRET=只放在後端，不要提交 GitHub
MS_REDIRECT_URI=https://你的系統網址/auth/microsoft/callback
DRY_RUN=true
```

本機測試時 `PUBLIC_BASE_URL` 可留空，`MS_REDIRECT_URI=http://localhost:3000/auth/microsoft/callback`。

## 第一次授權與測試

1. 啟動後端，開啟發送器介面。
2. 點 **連結 Outlook**。
3. 在 Microsoft 官方頁面登入公司 Outlook 帳號並同意授權。
4. 回到發送器後，點 **檢查後端狀態**，應顯示 Outlook 已授權。
5. 保持 `DRY_RUN=true` 先模擬寄送。
6. 正式測試時才把 `DRY_RUN=false`，而且第一封只寄給自己的公司信箱。
7. 確認寄件者、Reply-To、主旨、內容、退訂方式與已寄出郵件匣都正確後，再小批寄給已確認來源與合法利用依據的名單。

## 注意事項

- 不要用 Outlook 密碼做 SMTP Basic Auth；Microsoft 正在淘汰這種登入方式。
- 不要把 `.env`、client secret、refresh token 或客戶名單提交到 GitHub。
- 後端 `data/microsoft-token.json` 含有授權 token，已被 `.gitignore` 排除，仍應限制檔案權限並備份加密。
- 不要用公司主網域直接大量寄陌生開發信；先評估專用子網域、SPF、DKIM、DMARC、暖機與公司 IT 政策。
