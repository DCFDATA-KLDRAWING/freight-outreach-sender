const $ = id => document.getElementById(id);
const state = {
  leads: JSON.parse(localStorage.getItem('fos-leads') || '[]'),
  selected: new Set(JSON.parse(localStorage.getItem('fos-selected') || '[]')),
  queue: JSON.parse(localStorage.getItem('fos-queue') || '[]')
};

const defaults = {
  subject: '貴司近期 {{origin_port}}－{{destination_port}} 出貨安排',
  body: `{{contact}} 您好，我是 {{sender_company}} 的 {{sender_name}}。

看到貴司主要經營 {{product}}，想請教近期是否有 {{origin_port}}－{{destination_port}} 的 {{shipment_type}} 出貨需求。

如果方便提供起訖港、櫃型或重量材積、預計出貨日，我可以先整理一版包含海運費、附加費與當地費用的比較報價，讓您和現有承攬商對照，不需要先更換配合廠商。

若目前沒有需求，回覆「不用」即可，我不會再打擾。

{{sender_name}}
{{sender_company}}`
};

function save() {
  localStorage.setItem('fos-leads', JSON.stringify(state.leads));
  localStorage.setItem('fos-selected', JSON.stringify([...state.selected]));
  localStorage.setItem('fos-queue', JSON.stringify(state.queue));
  localStorage.setItem('fos-settings', JSON.stringify({
    senderName: $('senderName').value,
    senderCompany: $('senderCompany').value,
    subject: $('subjectTemplate').value,
    body: $('bodyTemplate').value,
    suppression: $('suppression').value,
    backendUrl: $('backendUrl').value
  }));
}

function loadSettings() {
  const saved = JSON.parse(localStorage.getItem('fos-settings') || '{}');
  $('senderName').value = saved.senderName || '';
  $('senderCompany').value = saved.senderCompany || '';
  $('subjectTemplate').value = saved.subject || defaults.subject;
  $('bodyTemplate').value = saved.body || defaults.body;
  $('suppression').value = saved.suppression || '';
  $('backendUrl').value = saved.backendUrl || '';
}

function validEmail(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || '').trim()); }
function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
}
function suppressionSet() {
  return new Set($('suppression').value.split(/\r?\n/).map(x => x.trim().toLowerCase()).filter(Boolean));
}
function filteredLeads() {
  const segment = $('segmentFilter').value;
  const grade = $('gradeFilter').value;
  const keyword = $('searchInput').value.trim().toLowerCase();
  return state.leads.filter(lead =>
    (!segment || lead.segment === segment) &&
    (!grade || lead.grade === grade) &&
    (!keyword || Object.values(lead).join(' ').toLowerCase().includes(keyword))
  );
}
function render(template, lead) {
  const values = {
    ...lead,
    sender_name: $('senderName').value || '我',
    sender_company: $('senderCompany').value || '本公司',
    contact: lead.contact || '負責人',
    product: lead.product || '貴司產品',
    origin_port: lead.origin_port || '起運港',
    destination_port: lead.destination_port || '目的港',
    shipment_type: lead.shipment_type || '海運'
  };
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => values[key] || '');
}
function setStatus(text) { $('status').textContent = text; }

function renderAll() {
  const leads = filteredLeads();
  const suppressed = suppressionSet();
  $('statTotal').textContent = state.leads.length;
  $('statValid').textContent = state.leads.filter(l => validEmail(l.email) && !suppressed.has(l.email.toLowerCase())).length;
  $('statSelected').textContent = state.selected.size;
  $('statQueue').textContent = state.queue.length;
  $('leadRows').innerHTML = leads.map(lead => `
    <tr>
      <td><input type="checkbox" data-email="${escapeHtml(lead.email)}" ${state.selected.has(lead.email.toLowerCase()) ? 'checked' : ''} ${!validEmail(lead.email) || suppressed.has(lead.email.toLowerCase()) ? 'disabled' : ''}></td>
      <td>${escapeHtml(lead.company)}</td><td>${escapeHtml(lead.contact)}<br><small>${escapeHtml(lead.title)}</small></td>
      <td>${escapeHtml(lead.email)}</td><td>${escapeHtml(lead.segment)}</td><td>${escapeHtml(lead.grade)}</td>
      <td>${escapeHtml(lead.product)}</td><td>${escapeHtml(lead.origin_port)} → ${escapeHtml(lead.destination_port)}</td><td>${escapeHtml(lead.shipment_type)}</td>
    </tr>`).join('') || '<tr><td colspan="9">尚無名單，請匯入 CSV 或載入範例。</td></tr>';

  document.querySelectorAll('#leadRows input[type="checkbox"]').forEach(box => {
    box.addEventListener('change', () => {
      const email = box.dataset.email.toLowerCase();
      box.checked ? state.selected.add(email) : state.selected.delete(email);
      save(); renderAll();
    });
  });

  const previewLead = state.leads.find(l => state.selected.has(l.email.toLowerCase())) || leads[0];
  $('previewSubject').textContent = previewLead ? render($('subjectTemplate').value, previewLead) : '尚無預覽';
  $('previewBody').textContent = previewLead ? render($('bodyTemplate').value, previewLead) : '匯入名單後，這裡會顯示套用變數後的信件。';
  $('queueRows').innerHTML = state.queue.map(item => `<tr><td>${escapeHtml(item.to)}</td><td>${escapeHtml(item.company)}</td><td>${escapeHtml(item.subject)}</td><td>${escapeHtml(item.status || '待寄送')}</td></tr>`).join('') || '<tr><td colspan="4">佇列是空的。</td></tr>';
  save();
}

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i], next = text[i + 1];
    if (quoted && ch === '"' && next === '"') { cell += '"'; i++; }
    else if (ch === '"') quoted = !quoted;
    else if (!quoted && ch === ',') { row.push(cell.trim()); cell = ''; }
    else if (!quoted && (ch === '\n' || ch === '\r')) {
      if (ch === '\r' && next === '\n') i++;
      row.push(cell.trim()); cell = '';
      if (row.some(Boolean)) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); }
  if (!rows.length) return [];
  const headers = rows[0].map(h => h.trim().toLowerCase());
  return rows.slice(1).map(values => Object.fromEntries(headers.map((h, i) => [h, values[i] || ''])));
}

function importLeads(leads) {
  const byEmail = new Map();
  for (const lead of leads) {
    const email = String(lead.email || '').trim().toLowerCase();
    if (!email || byEmail.has(email)) continue;
    byEmail.set(email, { ...lead, email });
  }
  state.leads = [...byEmail.values()];
  state.selected.clear();
  renderAll();
  setStatus(`已匯入 ${state.leads.length} 筆去重後名單。`);
}

$('csvFile').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  importLeads(parseCsv(await file.text()));
});
$('sampleBtn').addEventListener('click', () => importLeads([
  { company:'範例出口公司', contact:'王經理', title:'貿易部經理', email:'trade@example.com', segment:'出口', grade:'A', product:'機械零件', origin_port:'Keelung', destination_port:'Los Angeles', shipment_type:'FCL' },
  { company:'範例進口公司', contact:'陳小姐', title:'採購', email:'buyer@example.com', segment:'進口', grade:'B', product:'消費用品', origin_port:'Shanghai', destination_port:'Taichung', shipment_type:'LCL' },
  { company:'範例三角貿易公司', contact:'林先生', title:'業務經理', email:'sales@example.com', segment:'三角貿易', grade:'A', product:'電子零組件', origin_port:'Shenzhen', destination_port:'Rotterdam', shipment_type:'FCL' }
]));
$('clearBtn').addEventListener('click', () => { state.leads = []; state.selected.clear(); renderAll(); });
$('selectAll').addEventListener('change', event => {
  const suppressed = suppressionSet();
  for (const lead of filteredLeads()) {
    if (!validEmail(lead.email) || suppressed.has(lead.email.toLowerCase())) continue;
    event.target.checked ? state.selected.add(lead.email.toLowerCase()) : state.selected.delete(lead.email.toLowerCase());
  }
  renderAll();
});
['segmentFilter','gradeFilter','searchInput','senderName','senderCompany','subjectTemplate','bodyTemplate','suppression','backendUrl'].forEach(id => $(id).addEventListener('input', renderAll));

$('queueBtn').addEventListener('click', () => {
  const suppressed = suppressionSet();
  const existing = new Set(state.queue.map(x => x.to.toLowerCase()));
  let added = 0;
  for (const lead of state.leads) {
    const email = lead.email.toLowerCase();
    if (!state.selected.has(email) || existing.has(email) || suppressed.has(email) || !validEmail(email)) continue;
    state.queue.push({
      to: email,
      company: lead.company,
      subject: render($('subjectTemplate').value, lead),
      text: render($('bodyTemplate').value, lead),
      status: '待寄送'
    });
    added++;
  }
  renderAll();
  setStatus(added ? `已加入 ${added} 封到佇列。` : '沒有新增：請先選取名單，或檢查是否已在佇列／排除名單中。');
});
$('clearQueueBtn').addEventListener('click', () => { state.queue = []; renderAll(); });
$('exportBtn').addEventListener('click', () => {
  const csv = ['to,company,subject,status', ...state.queue.map(x => [x.to, x.company, x.subject, x.status].map(v => `"${String(v || '').replaceAll('"','""')}"`).join(','))].join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['\ufeff' + csv], { type:'text/csv;charset=utf-8' }));
  a.download = 'outreach-queue.csv';
  a.click();
  URL.revokeObjectURL(a.href);
});

function apiBase() { return $('backendUrl').value.trim().replace(/\/$/, ''); }
$('outlookBtn').addEventListener('click', () => {
  window.location.href = `${apiBase()}/auth/microsoft/login`;
});
$('healthBtn').addEventListener('click', async () => {
  try {
    const response = await fetch(`${apiBase()}/api/health`);
    const data = await response.json();
    const outlook = data.microsoftAuthorized ? 'Outlook 已授權' : (data.microsoftConfigured ? 'Outlook 尚未授權' : 'Outlook 尚未設定 App ID');
    setStatus(`後端正常：${data.dryRun ? '模擬寄送模式' : '正式寄送模式'}；${outlook}；每批上限 ${data.maxBatch}，每日上限 ${data.dailyLimit}。`);
  } catch { setStatus('連不到後端。請確認後端已啟動，或填入正確的後端網址。'); }
});
if (new URLSearchParams(window.location.search).get('outlook') === 'connected') {
  setStatus('Outlook 授權完成。正式寄送前請先檢查後端狀態，並只寄一封給自己測試。');
}
$('sendBtn').addEventListener('click', async () => {
  if (!$('approved').checked) return setStatus('請先勾選人工確認。');
  if (!state.queue.length) return setStatus('寄送佇列是空的。');
  if (!confirm(`即將送出 ${state.queue.length} 封。請再次確認收件名單與內容正確。`)) return;
  try {
    const response = await fetch(`${apiBase()}/api/send-batch`, {
      method:'POST',
      headers:{ 'Content-Type':'application/json', 'x-app-token':$('appToken').value },
      body:JSON.stringify({ approved:true, messages:state.queue, suppression:[...suppressionSet()] })
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || '寄送失敗');
    state.queue = state.queue.map(item => ({ ...item, status: data.dryRun ? '模擬完成' : '已送交郵件伺服器' }));
    renderAll();
    setStatus(data.message);
  } catch (error) { setStatus(`寄送未完成：${error.message}`); }
});

let installPrompt;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  installPrompt = event;
  $('installBtn').hidden = false;
});
$('installBtn').addEventListener('click', async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice;
  installPrompt = null;
  $('installBtn').hidden = true;
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

loadSettings();
renderAll();
