'use strict';

const $ = id => document.getElementById(id);
const endpoint = window.INSPECTION_API;
const local = location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(location.hostname);
let access = '';
let data;
let current;
let line = '';
let busy = false;
let requestKey;
let requestBody;
let qrUrl;

function node(tag, content, className) {
  const el = document.createElement(tag);
  if (content) el.textContent = content;
  if (className) el.className = className;
  return el;
}

function message(id, text = '', error = false) {
  $(id).textContent = text;
  $(id).classList.toggle('error', error);
}

function refreshSummary() {
  $('today').textContent = data.today.replaceAll('-', '.');
  $('total').textContent = data.assets.length;
  $('done').textContent = data.assets.filter(asset => asset.status).length;
  $('issues').textContent = data.assets.filter(asset => asset.status === '이상').length;
}

function renderList() {
  const query = $('search').value.trim().toLowerCase();
  const matches = data.assets.filter(asset => (!line || asset.line === line) &&
    (asset.id + ' ' + asset.name).toLowerCase().includes(query));
  $('list-count').textContent = matches.length + '대';
  $('equipment-list').replaceChildren(...matches.map(asset => {
    const button = node('button', '', 'machine');
    button.type = 'button';
    button.disabled = busy;
    button.setAttribute('aria-current', String(current?.id === asset.id));
    const label = node('span');
    label.append(node('strong', asset.name), node('small', [asset.id, asset.line, asset.interval].filter(Boolean).join(' · ')));
    const status = node('span', asset.status || '오늘 미점검', 'tag');
    status.classList.toggle('issue', asset.status === '이상');
    status.classList.toggle('ok', asset.status === '정상');
    button.append(label, status);
    button.addEventListener('click', () => selectAsset(asset, true));
    return button;
  }));
  if (!matches.length) $('equipment-list').append(node('p', '검색 조건에 맞는 설비가 없습니다.', 'meta'));
}

function renderFilters() {
  $('filters').replaceChildren(...['', ...new Set(data.assets.map(asset => asset.line).filter(Boolean))].map(value => {
    const button = node('button', value || '전체');
    button.type = 'button';
    button.setAttribute('aria-pressed', String(line === value));
    button.addEventListener('click', () => {
      line = value;
      for (const item of $('filters').children) item.setAttribute('aria-pressed', String(item === button));
      renderList();
    });
    return button;
  }));
}

function selectedResults() {
  return Object.fromEntries(
    [...$('checks').querySelectorAll('input:checked')].map(input => [input.name.slice(5), input.value])
  );
}

function updateProgress() {
  const results = Object.values(selectedResults());
  const issue = results.includes('issue');
  $('progress').textContent = results.length + ' / ' + current.items.length + ' 완료';
  $('note').required = issue;
  $('note-hint').textContent = issue ? '· 이상 내용 필수' : '(선택)';
}

function selectAsset(asset, navigate) {
  if (!asset || busy) return;
  if (current?.id !== asset.id || !navigate) {
    const inspector = $('inspector').value;
    $('record').reset();
    $('inspector').value = inspector;
    current = asset;
    $('detail-code').textContent = asset.id;
    $('inspection-title').textContent = asset.name;
    $('equipment-meta').textContent = [
      asset.line, asset.interval, asset.owner && '담당 ' + asset.owner, asset.last && '최근 점검 ' + asset.last
    ].filter(Boolean).join(' · ');
    $('date').max = data.today;
    $('date').value = data.today;
    $('criteria-note').hidden = asset.type !== '공용' || !asset.items.length;
    $('criteria-note').textContent = '공용 점검 기준 적용';
    $('selection-alert').hidden = Boolean(asset.items.length);
    $('selection-alert').textContent = '등록된 점검 항목이 없습니다.';
    $('record').hidden = !asset.items.length;
    $('qr-open').disabled = local;
    $('checks').replaceChildren(...asset.items.map(item => {
      const row = node('div', '', 'check');
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', item.label);
      const prompt = node('div');
      prompt.append(node('strong', item.label), node('small', item.criterion));
      const choices = node('div', '', 'choice');
      for (const [value, label] of [['ok', '정상'], ['issue', '이상']]) {
        const wrapper = node('label');
        const input = node('input');
        input.type = 'radio';
        input.name = 'item-' + item.id;
        input.value = value;
        input.required = true;
        wrapper.append(input, node('span', label));
        choices.append(wrapper);
      }
      row.append(prompt, choices);
      return row;
    }));
    requestBody = '';
    message('save-message');
    updateProgress();
  }
  if (navigate) {
    const url = new URL(location.href);
    url.searchParams.set('asset', asset.id);
    history.replaceState(null, '', url);
    if (innerWidth <= 780) $('inspection-title').focus();
  }
  renderList();
}

function renderHistory() {
  $('history-list').replaceChildren(...data.recent.map(record => {
    const details = node('details');
    const title = node('summary');
    title.append(document.createTextNode([record.date, record.name, record.inspector].join(' · ') + ' '));
    title.append(node('span', record.result, 'tag ' + (record.result === '이상' ? 'issue' : 'ok')));
    details.append(title);
    if (record.note) details.append(node('p', record.note));
    const list = node('ul');
    for (const item of record.items || []) {
      list.append(node('li', item.label + ' — ' + (item.result === 'issue' ? '이상' : '정상') + ' (' + item.criterion + ')'));
    }
    details.append(list);
    return details;
  }));
  if (!data.recent.length) $('history-list').append(node('p', '아직 저장된 점검이 없습니다.', 'meta'));
}

function showDashboard(snapshot) {
  data = snapshot;
  $('login').hidden = true;
  $('dashboard').hidden = false;
  $('logout').hidden = local;
  $('connection').textContent = local ? '이 브라우저에서 미리보기' : 'Google Sheets 연결됨';
  refreshSummary();
  renderFilters();
  renderHistory();
  const selected = new URLSearchParams(location.search).get('asset');
  const matching = data.assets.find(asset => asset.id === selected);
  selectAsset(matching || data.assets[0], false);
  if (selected && !matching) {
    $('selection-alert').hidden = false;
    $('selection-alert').textContent = 'QR의 설비 코드를 찾지 못했습니다. 목록에서 설비를 선택하세요.';
  }
  if (matching && innerWidth <= 780) $('inspection-title').focus();
}

async function send(action, record) {
  if (local) {
    if (action === 'load') return demoSnapshot();
    const asset = data.assets.find(item => item.id === record.asset);
    const items = asset.items.map(item => ({ ...item, result: record.results[item.id] }));
    const result = items.some(item => item.result === 'issue') ? '이상' : '정상';
    const logs = demoLogs();
    if (!logs.some(row => row.id === record.id)) {
      logs.unshift({ ...record, name: asset.name, items, result });
      localStorage.setItem('inspection-preview', JSON.stringify(logs));
    }
    return demoSnapshot();
  }
  const response = await fetch(endpoint, {
    method: 'POST',
    body: JSON.stringify({ action, record, access }),
    credentials: 'omit',
    signal: AbortSignal.timeout(30000)
  });
  if (!response.ok) throw new Error('Apps Script 연결을 확인하세요.');
  const json = await response.json().catch(() => null);
  if (!json) throw new Error('Apps Script 응답을 확인할 수 없습니다.');
  if (!json.ok) throw new Error(json.error);
  return json.data;
}

function demoLogs() {
  try { return JSON.parse(localStorage.getItem('inspection-preview')) || []; }
  catch (_) { return []; }
}

function demoSnapshot() {
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(new Date());
  const logs = demoLogs();
  const assets = window.INSPECTION_PREVIEW.map(asset => {
    const matches = logs.filter(row => row.asset === asset.id);
    const todayLogs = matches.filter(row => row.date === today);
    return {
      ...asset,
      last: [asset.last, ...matches.map(row => row.date)].sort().pop(),
      status: todayLogs.some(row => row.result === '이상') ? '이상' : todayLogs[0]?.result || ''
    };
  });
  return { today, assets, recent: logs.slice(0, 30) };
}

$('checks').addEventListener('change', updateProgress);
$('search').addEventListener('input', renderList);
$('login').addEventListener('submit', async event => {
  event.preventDefault();
  const button = event.submitter;
  button.disabled = true;
  access = $('access').value.trim();
  message('login-message', '점검 데이터를 불러오는 중…');
  try {
    showDashboard(await send('load'));
    $('access').value = '';
  } catch (error) {
    access = '';
    message('login-message', error.message, true);
  } finally {
    button.disabled = false;
  }
});
$('logout').addEventListener('click', () => { if (!busy) location.reload(); });

$('record').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  const record = {
    asset: current.id,
    inspector: $('inspector').value.trim(),
    date: $('date').value,
    results: selectedResults(),
    note: $('note').value.trim()
  };
  if (!record.inspector || ($('note').required && !record.note)) {
    message('save-message', '점검자와 필수 메모를 입력하세요.', true);
    return;
  }
  const body = JSON.stringify(record);
  if (requestBody !== body) {
    requestKey = crypto.randomUUID();
    requestBody = body;
  }
  record.id = requestKey;
  busy = true;
  const controls = [...$('record').elements];
  controls.forEach(control => { control.disabled = true; });
  renderList();
  message('save-message', '저장 중…');
  try {
    data = await send('save', record);
    busy = false;
    refreshSummary();
    renderHistory();
    selectAsset(data.assets.find(asset => asset.id === record.asset), false);
    message('save-message', local ? '미리보기 기록에 저장했습니다.' : 'Google Sheets에 저장했습니다.');
  } catch (error) {
    message('save-message', error.message + ' 같은 양식으로 다시 저장할 수 있습니다.', true);
  } finally {
    busy = false;
    controls.forEach(control => { control.disabled = false; });
    renderList();
  }
});

$('qr-open').addEventListener('click', () => {
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set('asset', current.id);
  const qr = qrcode(0, 'M');
  qr.addData(url.href);
  qr.make();
  if (qrUrl) URL.revokeObjectURL(qrUrl);
  qrUrl = URL.createObjectURL(new Blob([qr.createSvgTag({ scalable: false, cellSize: 6, margin: 24 })], { type: 'image/svg+xml' }));
  $('qr-label').textContent = current.name + ' · ' + current.id;
  $('qr-image').src = qrUrl;
  $('qr-download').href = qrUrl;
  $('qr-download').download = current.id + '-QR.svg';
  $('qr-dialog').showModal();
});

if (local) {
  const preview = node('script');
  preview.src = './preview-data.js';
  preview.onload = () => showDashboard(demoSnapshot());
  preview.onerror = () => {
    $('connection').textContent = '연결 전';
    $('setup-message').hidden = false;
  };
  document.head.append(preview);
} else if (endpoint && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(endpoint)) {
  $('connection').textContent = '접속 코드 필요';
  $('login').hidden = false;
} else {
  $('connection').textContent = '연결 전';
  $('setup-message').hidden = false;
}
