# 公司 Email 串接說明

先確認公司 Email 類型，再選串接方式。不要把密碼貼到聊天室、GitHub 或前端程式碼。

## 方案 A：Microsoft 365

適合公司使用 Outlook / Microsoft 365 的情況。正式版建議使用 Microsoft Graph API + OAuth 授權，由使用者登入公司帳號授權寄信；不要保存個人密碼。

需要公司 IT 或管理員確認：

- 是否允許第三方應用程式寄信
- 是否需要管理員同意
- 是否限制外部寄送量
- 是否使用專用開發信箱或子網域

## 方案 B：Google Workspace

適合公司使用 Gmail / Google Workspace 的情況。正式版建議使用 Gmail API + OAuth 授權。不要把 Google 密碼放進 `.env`。

## 方案 C：一般公司郵件主機 SMTP

若公司 Email 是自架主機、虛擬主機或電信業者信箱，通常可用 SMTP。第一版後端已支援 SMTP，請在後端 `.env` 填：

```env
SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
MAIL_FROM_NAME=
MAIL_FROM=
MAIL_REPLY_TO=
```

常見連接埠：

- 587：STARTTLS，`SMTP_SECURE=false`
- 465：SSL/TLS，`SMTP_SECURE=true`

若公司信箱有兩步驟驗證，可能需要應用程式密碼或由 IT 開通 SMTP AUTH。

## 正式寄送前檢查

1. `DRY_RUN=true` 先模擬寄送。
2. 改成正式寄送前，先只寄一封給自己的公司信箱與私人信箱。
3. 檢查寄件者名稱、Reply-To、主旨、內容、退訂方式。
4. 檢查 SPF、DKIM、DMARC。
5. 不要用公司主網域直接大量寄陌生開發信；評估專用子網域與暖機。
6. 每批人工確認名單與內容；對方拒絕後立即加入排除名單。
7. 監控退信、垃圾郵件投訴、回覆與正面回覆。
