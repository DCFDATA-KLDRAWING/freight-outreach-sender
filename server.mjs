import http from 'node:http';
import fs from 'node:fs';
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

  const transporter = await createTransporter();
  const fromName = process.env.MAIL_FROM_NAME || '';
  const from = process.env.MAIL_FROM || process.env.SMTP_USER;
  const results = [];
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
    // Slow down slightly so sending looks and behaves like normal business mail.
    await new Promise(resolve => setTimeout(resolve, 1200));
  }
  return json(res, 200, { ok: true, dryRun: false, accepted: results, message: `已送交郵件伺服器：${results.length} 封。` });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname === '/api/health') {
      return json(res, 200, { ok: true, dryRun, maxBatch, dailyLimit, sentToday });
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
