const $ = id => document.getElementById(id);
const state = {
  leads: JSON.parse(localStorage.getItem('fos-leads') || '[]').map((lead, i) => ({ id: lead.id || `lead-${Date.now()}-${i}`, status: lead.status || '未聯繫', ...lead })),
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
function todayString() { return new Date().toISOString().slice(0, 10); }
function isDue(lead) { return lead.next_followup && lead.next_followup <= todayString() && !['已成交','拒絕聯繫'].includes(lead.status); }
function filteredLeads() {
  const segment = $('segmentFilter').value;
  const grade = $('gradeFilter').value;
  const status = $('statusFilter').value;
  const keyword = $('searchInput').value.trim().toLowerCase();
  return state.leads.filter(lead =>
    (!segment || lead.segment === segment) &&
    (!grade || lead.grade === grade) &&
    (!status || (lead.status || '未聯繫') === status) &&
    (!$('dueOnly').checked || isDue(lead)) &&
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
  $('statDue').textContent = state.leads.filter(isDue).length;
  $('leadRows').innerHTML = leads.map(lead => `
    <tr>
      <td><input type="checkbox" data-email="${escapeHtml(lead.email)}" ${state.selected.has(lead.email.toLowerCase()) ? 'checked' : ''} ${!validEmail(lead.email) || suppressed.has(lead.email.toLowerCase()) ? 'disabled' : ''}></td>
      <td>${escapeHtml(lead.company)}</td><td>${escapeHtml(lead.contact)}<br><small>${escapeHtml(lead.title)}</small></td>
      <td>${escapeHtml(lead.email)}</td><td>${escapeHtml(lead.segment)}</td><td>${escapeHtml(lead.grade)}</td>
      <td>${escapeHtml(lead.product)}</td><td>${escapeHtml(lead.origin_port)} → ${escapeHtml(lead.destination_port)}</td><td>${escapeHtml(lead.shipment_type)}</td>
      <td>${escapeHtml(lead.status || '未聯繫')}</td><td>${escapeHtml(lead.next_followup || '')}</td>
      <td><div class="row" style="margin:0"><button class="secondary" data-customer-action="edit" data-id="${escapeHtml(lead.id)}">編輯</button><button class="danger" data-customer-action="delete" data-id="${escapeHtml(lead.id)}">刪除</button></div></td>
    </tr>`).join('') || '<tr><td colspan="12">尚無客戶資料，請新增、匯入 CSV 或載入範例。</td></tr>';

  document.querySelectorAll('#leadRows button[data-customer-action]').forEach(button => {
    button.addEventListener('click', () => handleCustomerAction(button.dataset.customerAction, button.dataset.id));
  });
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
  $('queueRows').innerHTML = state.queue.map((item, index) => `<tr>
    <td>${escapeHtml(item.to)}</td><td>${escapeHtml(item.company)}</td><td>${escapeHtml(item.subject)}</td><td>${escapeHtml(item.status || '待寄送')}</td>
    <td><div class="row" style="margin:0">
      <button class="secondary" data-action="copy-email" data-index="${index}">複製 Email</button>
      <button class="secondary" data-action="copy-subject" data-index="${index}">複製主旨</button>
      <button class="secondary" data-action="copy-body" data-index="${index}">複製內容</button>
      <button data-action="open-outlook" data-index="${index}">開啟 Outlook</button>
      <button class="secondary" data-action="mark-sent" data-index="${index}">標記已寄</button>
    </div></td></tr>`).join('') || '<tr><td colspan="5">佇列是空的。</td></tr>';
  document.querySelectorAll('#queueRows button[data-action]').forEach(button => {
    button.addEventListener('click', () => handleQueueAction(button.dataset.action, Number(button.dataset.index)));
  });
  save();
}

async function copyText(text, label) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    textarea.remove();
  }
  setStatus(`已複製${label}，請貼到 Outlook。`);
}

async function handleQueueAction(action, index) {
  const item = state.queue[index];
  if (!item) return;
  if (action === 'copy-email') return copyText(item.to, '收件者 Email');
  if (action === 'copy-subject') return copyText(item.subject, '主旨');
  if (action === 'copy-body') return copyText(item.text, '郵件內容');
  if (action === 'open-outlook') {
    const href = `mailto:${encodeURIComponent(item.to)}?subject=${encodeURIComponent(item.subject)}&body=${encodeURIComponent(item.text)}`;
    item.status = '已開啟 Outlook，待確認寄出';
    renderAll();
    window.location.href = href;
    return;
  }
  if (action === 'mark-sent') {
    item.status = `已寄出 ${new Date().toLocaleString('zh-TW')}`;
    const lead = state.leads.find(x => x.email?.toLowerCase() === item.to.toLowerCase());
    if (lead) { lead.status = '已寄信'; lead.last_contact = todayString(); if (!lead.next_followup) lead.next_followup = new Date(Date.now() + 3*86400000).toISOString().slice(0,10); }
    renderAll();
    setStatus(`已標記寄出：${item.company}（${item.to}）`);
  }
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

function customerKey(lead) {
  return String(lead.email || lead.tax_id || lead.company || '').trim().toLowerCase();
}
function importLeads(leads) {
  let added = 0, updated = 0, skipped = 0;
  for (const raw of leads) {
    const lead = { status:'未聯繫', ...raw, email:String(raw.email || '').trim().toLowerCase() };
    const key = customerKey(lead);
    if (!key || !lead.company) { skipped++; continue; }
    const existing = state.leads.find(x => customerKey(x) === key);
    if (existing) { Object.assign(existing, lead, { id: existing.id }); updated++; }
    else { state.leads.push({ id:`lead-${Date.now()}-${Math.random().toString(16).slice(2)}`, ...lead }); added++; }
  }
  renderAll();
  setStatus(`匯入完成：新增 ${added} 筆、更新 ${updated} 筆、略過 ${skipped} 筆。目前共 ${state.leads.length} 筆客戶資料。`);
}

$('csvFile').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  importLeads(parseCsv(await file.text()));
});
$('sampleBtn').addEventListener('click', () => importLeads([
  { company:'範例出口公司', contact:'王經理', title:'貿易部經理', email:'trade@example.com', segment:'出口', grade:'A', product:'機械零件', origin_port:'Keelung', destination_port:'Los Angeles', shipment_type:'FCL', status:'未聯繫' },
  { company:'範例進口公司', contact:'陳小姐', title:'採購', email:'buyer@example.com', segment:'進口', grade:'B', product:'消費用品', origin_port:'Shanghai', destination_port:'Taichung', shipment_type:'LCL', status:'未聯繫' },
  { company:'範例三角貿易公司', contact:'林先生', title:'業務經理', email:'sales@example.com', segment:'三角貿易', grade:'A', product:'電子零組件', origin_port:'Shenzhen', destination_port:'Rotterdam', shipment_type:'FCL', status:'未聯繫' }
]));
$('clearBtn').addEventListener('click', () => { if (!confirm('確定清除全部客戶資料？建議先備份。')) return; state.leads = []; state.selected.clear(); renderAll(); });
$('selectAll').addEventListener('change', event => {
  const suppressed = suppressionSet();
  for (const lead of filteredLeads()) {
    if (!validEmail(lead.email) || suppressed.has(lead.email.toLowerCase())) continue;
    event.target.checked ? state.selected.add(lead.email.toLowerCase()) : state.selected.delete(lead.email.toLowerCase());
  }
  renderAll();
});
['segmentFilter','gradeFilter','statusFilter','dueOnly','searchInput','senderName','senderCompany','subjectTemplate','bodyTemplate','suppression','backendUrl'].forEach(id => $(id).addEventListener('input', renderAll));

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


const customerFields = ['company','tax_id','contact','title','email','phone','website','address','segment','grade','status','product','origin_port','destination_port','shipment_type','current_forwarder','last_contact','next_followup','source','notes'];
function resetCustomerForm() {
  $('customerId').value = '';
  customerFields.forEach(field => { const el = $(`f_${field}`); if (el) el.value = field === 'segment' ? '出口' : field === 'grade' ? 'B' : field === 'status' ? '未聯繫' : ''; });
  $('customerFormTitle').textContent = '新增客戶';
}
function editCustomer(id) {
  const lead = state.leads.find(x => x.id === id);
  if (!lead) return;
  $('customerId').value = lead.id;
  customerFields.forEach(field => { const el = $(`f_${field}`); if (el) el.value = lead[field] || ''; });
  $('customerFormTitle').textContent = `編輯客戶：${lead.company}`;
  $('customerFormCard').scrollIntoView({ behavior:'smooth' });
}
function handleCustomerAction(action, id) {
  const lead = state.leads.find(x => x.id === id);
  if (!lead) return;
  if (action === 'edit') editCustomer(id);
  if (action === 'delete' && confirm(`確定刪除「${lead.company}」？`)) {
    state.leads = state.leads.filter(x => x.id !== id);
    state.selected.delete(String(lead.email || '').toLowerCase());
    renderAll();
    setStatus(`已刪除客戶：${lead.company}`);
  }
}
function downloadFile(filename, content, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}
$('newCustomerBtn').addEventListener('click', () => { resetCustomerForm(); $('customerFormCard').scrollIntoView({ behavior:'smooth' }); $('f_company').focus(); });
$('resetCustomerBtn').addEventListener('click', resetCustomerForm);
$('saveCustomerBtn').addEventListener('click', () => {
  const lead = Object.fromEntries(customerFields.map(field => [field, $(`f_${field}`).value.trim()]));
  lead.email = lead.email.toLowerCase();
  if (!lead.company) return setStatus('請輸入公司名稱。');
  if (lead.email && !validEmail(lead.email)) return setStatus('Email 格式不正確。');
  const id = $('customerId').value;
  const duplicate = state.leads.find(x => x.id !== id && customerKey(x) && customerKey(x) === customerKey(lead));
  if (duplicate && !confirm(`已有相同 Email／統編／公司的客戶「${duplicate.company}」，仍要儲存嗎？`)) return;
  if (id) {
    const existing = state.leads.find(x => x.id === id);
    Object.assign(existing, lead);
    setStatus(`已更新客戶：${lead.company}`);
  } else {
    state.leads.push({ id:`lead-${Date.now()}-${Math.random().toString(16).slice(2)}`, ...lead });
    setStatus(`已新增客戶：${lead.company}`);
  }
  resetCustomerForm();
  renderAll();
});
$('exportCustomersBtn').addEventListener('click', () => {
  const headers = customerFields;
  const csv = [headers.join(','), ...state.leads.map(lead => headers.map(h => `"${String(lead[h] || '').replaceAll('"','""')}"`).join(','))].join('\n');
  downloadFile(`customers-${todayString()}.csv`, '\ufeff' + csv, 'text/csv;charset=utf-8');
});
$('backupBtn').addEventListener('click', () => {
  downloadFile(`freight-crm-backup-${todayString()}.json`, JSON.stringify({ version:4, exportedAt:new Date().toISOString(), leads:state.leads, queue:state.queue, suppression:$('suppression').value }, null, 2), 'application/json;charset=utf-8');
  setStatus('已下載備份檔，請妥善保存。');
});
$('restoreFile').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.leads)) throw new Error('備份格式不正確');
    if (!confirm(`還原後將覆蓋目前 ${state.leads.length} 筆客戶資料，確定嗎？`)) return;
    state.leads = data.leads.map((lead, i) => ({ id: lead.id || `lead-${Date.now()}-${i}`, status: lead.status || '未聯繫', ...lead }));
    state.queue = Array.isArray(data.queue) ? data.queue : [];
    $('suppression').value = data.suppression || '';
    state.selected.clear();
    renderAll();
    setStatus(`已還原 ${state.leads.length} 筆客戶資料。`);
  } catch (error) { setStatus(`還原失敗：${error.message}`); }
  event.target.value = '';
});
resetCustomerForm();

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
