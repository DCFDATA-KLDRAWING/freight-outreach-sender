import http from 'node:http';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(root, 'public');

// Tiny .env loader for local/company-PC use. Real secrets stay out of GitHub.
const envPath = path.join(root, '.env');
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^['"]|['"]$/g, '');
  }
}

const port = Number(process.env.PORT || 3000);
const appToken = process.env.APP_TOKEN || '';
const dryRun = String(process.env.DRY_RUN || 'true').toLowerCase() !== 'false';
const maxBatch = Math.min(Number(process.env.MAX_BATCH || 20), 50);
const dailyLimit = Math.min(Number(process.env.DAILY_LIMIT || 40), 100);
let sentToday = 0;
let sentDate = new Date().toISOString().slice(0, 10);
const mailProvider = (process.env.MAIL_PROVIDER || 'microsoft-graph').toLowerCase();
const tokenDir = path.join(root, 'data');
const tokenPath = path.join(tokenDir, 'microsoft-token.json');
const oauthStates = new Map();

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.csv': 'text/csv; charset=utf-8'
};

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
      if (data.length > 2_000_000) reject(new Error('Request too large'));
    });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function validEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim());
}

async function createTransporter() {
  const nodemailer = (await import('nodemailer')).default;
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) {
    throw new Error('SMTP is not configured in .env');
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE || 'false').toLowerCase() === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
}

function microsoftConfig(req) {
  const tenantId = process.env.MS_TENANT_ID || 'organizations';
  const clientId = process.env.MS_CLIENT_ID || '';
  const clientSecret = process.env.MS_CLIENT_SECRET || '';
  const origin = process.env.PUBLIC_BASE_URL || `http://${req.headers.host}`;
  const redirectUri = process.env.MS_REDIRECT_URI || `${origin.replace(/\/$/, '')}/auth/microsoft/callback`;
  return { tenantId, clientId, clientSecret, redirectUri };
}

function loadMicrosoftToken() {
  try { return JSON.parse(fs.readFileSync(tokenPath, 'utf8')); } catch { return null; }
}

function saveMicrosoftToken(token) {
  fs.mkdirSync(tokenDir, { recursive: true });
  fs.writeFileSync(tokenPath, JSON.stringify({ ...token, saved_at: new Date().toISOString() }, null, 2), { mode: 0o600 });
}

async function microsoftTokenRequest(req, params) {
  const config = microsoftConfig(req);
  if (!config.clientId) throw new Error('尚未設定 MS_CLIENT_ID');
  const body = new URLSearchParams({
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: 'openid profile offline_access https://graph.microsoft.com/User.Read https://graph.microsoft.com/Mail.Send',
    ...params
  });
  if (config.clientSecret) body.set('client_secret', config.clientSecret);
  const response = await fetch(`https://login.microsoftonline.com/${config.tenantId}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error_description || data.error || 'Microsoft 授權失敗');
  const previous = loadMicrosoftToken() || {};
  const token = { ...previous, ...data, expires_at: Date.now() + Number(data.expires_in || 3600) * 1000 };
  if (!token.refresh_token && previous.refresh_token) token.refresh_token = previous.refresh_token;
  saveMicrosoftToken(token);
  return token;
}

async function microsoftAccessToken(req) {
  let token = loadMicrosoftToken();
  if (!token?.access_token) throw new Error('Outlook 尚未授權，請先點「連結 Outlook」完成登入授權。');
  if (Number(token.expires_at || 0) < Date.now() + 60_000) {
    if (!token.refresh_token) throw new Error('Outlook 授權已過期，請重新連結 Outlook。');
    token = await microsoftTokenRequest(req, { grant_type: 'refresh_token', refresh_token: token.refresh_token });
  }
  return token.access_token;
}

async function sendWithMicrosoftGraph(req, messages) {
  const accessToken = await microsoftAccessToken(req);
  const results = [];
  for (const message of messages) {
    const response = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: {
          subject: message.subject,
          body: { contentType: 'Text', content: message.text },
          toRecipients: [{ emailAddress: { address: message.to } }],
          ...(process.env.MAIL_REPLY_TO ? { replyTo: [{ emailAddress: { address: process.env.MAIL_REPLY_TO } }] } : {})
        },
        saveToSentItems: true
      })
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      throw new Error(data.error?.message || `Microsoft Graph 寄送失敗（HTTP ${response.status}）`);
    }
    sentToday += 1;
    results.push({ to: message.to, provider: 'microsoft-graph' });
    await new Promise(resolve => setTimeout(resolve, 1200));
  }
  return results;
}

async function handleSend(req, res) {
  if (!appToken || req.headers['x-app-token'] !== appToken) {
    return json(res, 401, { ok: false, error: 'APP_TOKEN 不正確，或後端尚未設定 APP_TOKEN。' });
  }
  const body = await readBody(req);
  if (body.approved !== true) return json(res, 400, { ok: false, error: '寄送前必須人工確認名單與內容。' });

  const messages = Array.isArray(body.messages) ? body.messages : [];
  const suppression = new Set((body.suppression || []).map(x => String(x).trim().toLowerCase()).filter(Boolean));
  const today = new Date().toISOString().slice(0, 10);
  if (today !== sentDate) { sentDate = today; sentToday = 0; }

  if (!messages.length) return json(res, 400, { ok: false, error: '寄送佇列是空的。' });
  if (messages.length > maxBatch) return json(res, 400, { ok: false, error: `每批最多 ${maxBatch} 封，請分批寄送。` });
  if (sentToday + messages.length > dailyLimit) return json(res, 400, { ok: false, error: `超過每日上限 ${dailyLimit} 封。` });

  const seen = new Set();
  for (const message of messages) {
    const to = String(message.to || '').trim().toLowerCase();
    if (!validEmail(to)) return json(res, 400, { ok: false, error: `Email 格式不正確：${message.to || '(空白)'}` });
    if (seen.has(to)) return json(res, 400, { ok: false, error: `佇列中有重複 Email：${to}` });
    if (suppression.has(to)) return json(res, 400, { ok: false, error: `收件人在排除名單中：${to}` });
    if (!String(message.subject || '').trim() || !String(message.text || '').trim()) {
      return json(res, 400, { ok: false, error: `主旨或內容空白：${to}` });
    }
    seen.add(to);
  }

  if (dryRun) {
    return json(res, 200, {
      ok: true,
      dryRun: true,
      accepted: messages.map(m => m.to),
      message: `模擬寄送完成：${messages.length} 封。DRY_RUN=true，尚未真的寄出。`
    });
  }

  let results;
  if (mailProvider === 'microsoft-graph' || mailProvider === 'outlook') {
    results = await sendWithMicrosoftGraph(req, messages);
  } else if (mailProvider === 'smtp') {
    const transporter = await createTransporter();
    const fromName = process.env.MAIL_FROM_NAME || '';
    const from = process.env.MAIL_FROM || process.env.SMTP_USER;
    results = [];
    for (const message of messages) {
      const info = await transporter.sendMail({
        from: fromName ? `"${fromName.replaceAll('"', '')}" <${from}>` : from,
        replyTo: process.env.MAIL_REPLY_TO || from,
        to: message.to,
        subject: message.subject,
        text: message.text
      });
      sentToday += 1;
      results.push({ to: message.to, messageId: info.messageId });
      await new Promise(resolve => setTimeout(resolve, 1200));
    }
  } else {
    return json(res, 400, { ok: false, error: `不支援的 MAIL_PROVIDER：${mailProvider}` });
  }
  return json(res, 200, { ok: true, dryRun: false, accepted: results, message: `已送交郵件伺服器：${results.length} 封。` });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === '/api/health') {
      const token = loadMicrosoftToken();
      return json(res, 200, {
        ok: true, dryRun, maxBatch, dailyLimit, sentToday, mailProvider,
        microsoftConfigured: Boolean(process.env.MS_CLIENT_ID),
        microsoftAuthorized: Boolean(token?.refresh_token || token?.access_token)
      });
    }
    if (url.pathname === '/auth/microsoft/login') {
      const config = microsoftConfig(req);
      if (!config.clientId) return json(res, 400, { ok: false, error: '尚未設定 MS_CLIENT_ID，請先完成 Microsoft Entra App registration。' });
      const state = crypto.randomBytes(24).toString('hex');
      const verifier = crypto.randomBytes(48).toString('base64url');
      const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
      oauthStates.set(state, { verifier, createdAt: Date.now() });
      const authUrl = new URL(`https://login.microsoftonline.com/${config.tenantId}/oauth2/v2.0/authorize`);
      authUrl.search = new URLSearchParams({
        client_id: config.clientId,
        response_type: 'code',
        redirect_uri: config.redirectUri,
        response_mode: 'query',
        scope: 'openid profile offline_access https://graph.microsoft.com/User.Read https://graph.microsoft.com/Mail.Send',
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        prompt: 'select_account'
      }).toString();
      res.writeHead(302, { Location: authUrl.toString(), 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (url.pathname === '/auth/microsoft/callback') {
      const code = url.searchParams.get('code');
      const state = url.searchParams.get('state');
      const saved = state ? oauthStates.get(state) : null;
      if (state) oauthStates.delete(state);
      if (!code || !saved || Date.now() - saved.createdAt > 10 * 60_000) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end('<h1>Outlook 授權失敗</h1><p>授權連結已失效，請回到發送器重新點「連結 Outlook」。</p>');
      }
      await microsoftTokenRequest(req, { grant_type: 'authorization_code', code, code_verifier: saved.verifier });
      res.writeHead(302, { Location: '/?outlook=connected', 'Cache-Control': 'no-store' });
      return res.end();
    }
    if (url.pathname === '/api/send-batch' && req.method === 'POST') return await handleSend(req, res);

    const requested = url.pathname === '/' ? '/index.html' : url.pathname;
    const filePath = path.normalize(path.join(publicDir, requested));
    if (!filePath.startsWith(publicDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('Not found');
    }
    res.writeHead(200, { 'Content-Type': mime[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  } catch (error) {
    return json(res, 500, { ok: false, error: error.message || 'Server error' });
  }
});

server.listen(port, () => {
  console.log(`Freight outreach sender: http://localhost:${port}`);
  console.log(`DRY_RUN=${dryRun} MAX_BATCH=${maxBatch} DAILY_LIMIT=${dailyLimit}`);
});
