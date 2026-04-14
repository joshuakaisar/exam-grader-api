export const adminHTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Exam Grader API — Admin</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    [x-cloak] { display: none !important; }
    .fade-in { animation: fadeIn 0.2s ease-in; }
    @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
  </style>
</head>
<body class="bg-gray-50 text-gray-900 min-h-screen">

<div id="app" class="max-w-6xl mx-auto px-4 py-6">
  <!-- Header -->
  <div class="flex items-center justify-between mb-6">
    <h1 class="text-2xl font-bold">Exam Grader API <span class="text-sm font-normal text-gray-500">Admin Harness</span></h1>
    <div id="mode-badge" class="text-sm px-3 py-1 rounded-full font-medium"></div>
  </div>

  <!-- Auth -->
  <div class="bg-white rounded-lg shadow p-4 mb-6">
    <label class="block text-sm font-medium mb-1">Bearer Token</label>
    <div class="flex gap-2">
      <input id="token" type="password" placeholder="Enter API_SECRET_KEY"
        class="flex-1 border rounded px-3 py-2 text-sm font-mono" />
      <button onclick="saveToken()" class="bg-blue-600 text-white px-4 py-2 rounded text-sm hover:bg-blue-700">Save</button>
    </div>
  </div>

  <!-- Tabs -->
  <div class="flex gap-1 mb-4 border-b">
    <button onclick="showTab('exams')" class="tab-btn px-4 py-2 text-sm font-medium" data-tab="exams">Exams</button>
    <button onclick="showTab('upload')" class="tab-btn px-4 py-2 text-sm font-medium" data-tab="upload">Upload</button>
    <button onclick="showTab('submissions')" class="tab-btn px-4 py-2 text-sm font-medium" data-tab="submissions">Submissions</button>
    <button onclick="showTab('results')" class="tab-btn px-4 py-2 text-sm font-medium" data-tab="results">Results</button>
  </div>

  <!-- EXAMS TAB -->
  <div id="tab-exams" class="tab-content">
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <!-- Create Exam -->
      <div class="bg-white rounded-lg shadow p-4">
        <h2 class="text-lg font-semibold mb-3">Create Exam</h2>
        <div class="space-y-3">
          <div>
            <label class="block text-sm font-medium mb-1">Title</label>
            <input id="exam-title" type="text" class="w-full border rounded px-3 py-2 text-sm" placeholder="e.g. Deacons Exam — March 2026" />
          </div>
          <div>
            <label class="block text-sm font-medium mb-1">External Exam ID (optional)</label>
            <input id="exam-ext-id" type="text" class="w-full border rounded px-3 py-2 text-sm font-mono" placeholder="e.g. exam-123" />
          </div>

          <!-- MC Questions -->
          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="text-sm font-medium">Multiple Choice Questions</label>
              <button onclick="addMcQuestion()" class="text-xs text-blue-600 hover:underline">+ Add MC</button>
            </div>
            <div id="mc-questions" class="space-y-2 max-h-60 overflow-y-auto"></div>
          </div>

          <!-- Open Questions -->
          <div>
            <div class="flex items-center justify-between mb-1">
              <label class="text-sm font-medium">Open-Ended Questions</label>
              <button onclick="addOpenQuestion()" class="text-xs text-blue-600 hover:underline">+ Add Open</button>
            </div>
            <div id="open-questions" class="space-y-2 max-h-60 overflow-y-auto"></div>
          </div>

          <button onclick="createExam()" class="w-full bg-green-600 text-white py-2 rounded text-sm hover:bg-green-700">Create Exam</button>
          <div id="create-exam-result" class="text-sm mt-2"></div>
        </div>
      </div>

      <!-- Exam List -->
      <div class="bg-white rounded-lg shadow p-4">
        <div class="flex items-center justify-between mb-3">
          <h2 class="text-lg font-semibold">Existing Exams</h2>
          <button onclick="loadExams()" class="text-xs text-blue-600 hover:underline">Refresh</button>
        </div>
        <div id="exam-list" class="space-y-2 max-h-[500px] overflow-y-auto">
          <p class="text-gray-400 text-sm">Loading...</p>
        </div>
      </div>
    </div>

    <!-- Exam Detail -->
    <div id="exam-detail" class="bg-white rounded-lg shadow p-4 mt-6 hidden">
      <div class="flex items-center justify-between mb-3">
        <h2 class="text-lg font-semibold">Exam Detail</h2>
        <button onclick="document.getElementById('exam-detail').classList.add('hidden')" class="text-gray-400 hover:text-gray-600">&times;</button>
      </div>
      <div id="exam-detail-content"></div>
    </div>
  </div>

  <!-- UPLOAD TAB -->
  <div id="tab-upload" class="tab-content hidden">
    <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <!-- Single Upload -->
      <div class="bg-white rounded-lg shadow p-4">
        <h2 class="text-lg font-semibold mb-3">Single Upload</h2>
        <div class="space-y-3">
          <div>
            <label class="block text-sm font-medium mb-1">Select Exam</label>
            <select id="upload-exam" class="w-full border rounded px-3 py-2 text-sm">
              <option value="">— Select —</option>
            </select>
          </div>
          <div>
            <label class="block text-sm font-medium mb-1">Student Name (optional)</label>
            <input id="upload-student" type="text" class="w-full border rounded px-3 py-2 text-sm" />
          </div>
          <div>
            <label class="block text-sm font-medium mb-1">External Student ID (optional)</label>
            <input id="upload-ext-student" type="text" class="w-full border rounded px-3 py-2 text-sm font-mono" />
          </div>
          <div>
            <label class="block text-sm font-medium mb-1">Scan Image</label>
            <input id="upload-file" type="file" accept="image/*,.pdf" class="w-full text-sm" />
            <p id="manual-hint" class="text-xs text-amber-600 mt-1 hidden">Manual Mode: scan will be discarded. You'll enter answers manually.</p>
          </div>
          <button onclick="uploadSingle()" class="w-full bg-blue-600 text-white py-2 rounded text-sm hover:bg-blue-700">Upload &amp; Process</button>
          <div id="upload-progress" class="text-sm"></div>
        </div>
      </div>

      <!-- Batch Upload -->
      <div class="bg-white rounded-lg shadow p-4">
        <h2 class="text-lg font-semibold mb-3">Batch Upload</h2>
        <div class="space-y-3">
          <div>
            <label class="block text-sm font-medium mb-1">Select Exam</label>
            <select id="batch-exam" class="w-full border rounded px-3 py-2 text-sm">
              <option value="">— Select —</option>
            </select>
          </div>
          <div>
            <label class="block text-sm font-medium mb-1">Scan Images (multiple)</label>
            <input id="batch-files" type="file" accept="image/*,.pdf" multiple class="w-full text-sm" />
          </div>
          <button onclick="uploadBatch()" class="w-full bg-blue-600 text-white py-2 rounded text-sm hover:bg-blue-700">Upload Batch</button>
          <div id="batch-progress" class="text-sm"></div>
        </div>
      </div>
    </div>

    <!-- Upload Result: Review Answers -->
    <div id="review-panel" class="bg-white rounded-lg shadow p-4 mt-6 hidden">
      <h2 class="text-lg font-semibold mb-3">Review Extracted Answers</h2>
      <p class="text-sm text-gray-500 mb-3" id="review-sub-info"></p>
      <div id="review-mc" class="mb-4"></div>
      <div id="review-open" class="mb-4"></div>
      <button onclick="confirmAnswers()" class="bg-green-600 text-white px-6 py-2 rounded text-sm hover:bg-green-700">Confirm Answers</button>
      <div id="confirm-result" class="text-sm mt-2"></div>
    </div>
  </div>

  <!-- SUBMISSIONS TAB -->
  <div id="tab-submissions" class="tab-content hidden">
    <div class="bg-white rounded-lg shadow p-4">
      <div class="flex items-center gap-3 mb-4">
        <select id="sub-exam" class="border rounded px-3 py-2 text-sm" onchange="loadSubmissions()">
          <option value="">— Select Exam —</option>
        </select>
        <button onclick="loadSubmissions()" class="text-xs text-blue-600 hover:underline">Refresh</button>
        <button onclick="batchGrade()" class="ml-auto bg-purple-600 text-white px-4 py-2 rounded text-sm hover:bg-purple-700">Grade All Confirmed</button>
      </div>
      <div id="sub-list" class="space-y-2">
        <p class="text-gray-400 text-sm">Select an exam to view submissions.</p>
      </div>
    </div>

    <!-- Submission Detail / Edit -->
    <div id="sub-detail-panel" class="bg-white rounded-lg shadow p-4 mt-6 hidden">
      <div class="flex items-center justify-between mb-3">
        <h2 class="text-lg font-semibold">Submission Detail</h2>
        <button onclick="document.getElementById('sub-detail-panel').classList.add('hidden')" class="text-gray-400 hover:text-gray-600">&times;</button>
      </div>
      <div id="sub-detail-content"></div>
    </div>
  </div>

  <!-- RESULTS TAB -->
  <div id="tab-results" class="tab-content hidden">
    <div class="bg-white rounded-lg shadow p-4">
      <div class="flex items-center gap-3 mb-4">
        <select id="results-exam" class="border rounded px-3 py-2 text-sm" onchange="loadResults()">
          <option value="">— Select Exam —</option>
        </select>
        <button onclick="loadResults()" class="text-xs text-blue-600 hover:underline">Refresh</button>
        <a id="csv-link" href="#" class="ml-auto text-sm text-blue-600 hover:underline hidden" download>Download CSV</a>
      </div>
      <div id="results-summary" class="mb-4"></div>
      <div id="results-list" class="space-y-2">
        <p class="text-gray-400 text-sm">Select an exam to view results.</p>
      </div>
    </div>
  </div>
</div>

<script>
// --- State ---
let config = { ai_enabled: false, ai_provider: null, ocr_enabled: false, ai_grading_enabled: false };
let currentReviewSubId = null;
let mcCounter = 0;
let openCounter = 0;

// --- API helpers ---
function getToken() {
  return document.getElementById('token').value || sessionStorage.getItem('api_token') || '';
}

function saveToken() {
  sessionStorage.setItem('api_token', document.getElementById('token').value);
  init();
}

async function api(path, opts = {}) {
  const token = getToken();
  const headers = { ...(opts.headers || {}) };
  if (token) headers['Authorization'] = 'Bearer ' + token;
  const res = await fetch(path, { ...opts, headers });
  if (!res.ok) {
    const body = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(body.error || res.statusText);
  }
  return res.json();
}

async function apiRaw(path, opts = {}) {
  const token = getToken();
  const headers = { ...(opts.headers || {}) };
  if (token) headers['Authorization'] = 'Bearer ' + token;
  return fetch(path, { ...opts, headers });
}

// --- Init ---
async function init() {
  const saved = sessionStorage.getItem('api_token');
  if (saved) document.getElementById('token').value = saved;

  try {
    config = await (await fetch('/api/v1/config')).json();
  } catch { /* ignore */ }

  const badge = document.getElementById('mode-badge');
  if (config.ai_enabled) {
    badge.textContent = 'AI Mode (' + config.ai_provider + ')';
    badge.className = 'text-sm px-3 py-1 rounded-full font-medium bg-green-100 text-green-800';
  } else {
    badge.textContent = 'Manual Mode';
    badge.className = 'text-sm px-3 py-1 rounded-full font-medium bg-amber-100 text-amber-800';
  }

  document.getElementById('manual-hint').classList.toggle('hidden', config.ai_enabled);

  if (getToken()) {
    loadExams();
  }
}

// --- Tabs ---
function showTab(name) {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
  document.querySelectorAll('.tab-btn').forEach(el => {
    el.classList.remove('border-b-2', 'border-blue-600', 'text-blue-600');
    el.classList.add('text-gray-500');
  });
  document.getElementById('tab-' + name).classList.remove('hidden');
  const btn = document.querySelector('[data-tab="' + name + '"]');
  btn.classList.add('border-b-2', 'border-blue-600', 'text-blue-600');
  btn.classList.remove('text-gray-500');

  if (name === 'upload' || name === 'submissions' || name === 'results') populateExamSelects();
}

// --- Exam Management ---
function addMcQuestion() {
  mcCounter++;
  const n = mcCounter;
  const div = document.createElement('div');
  div.className = 'border rounded p-2 text-xs space-y-1';
  div.id = 'mc-q-' + n;
  div.innerHTML = \`
    <div class="flex justify-between"><span class="font-medium">MC #\${n}</span><button onclick="this.closest('.border').remove()" class="text-red-500">Remove</button></div>
    <input data-field="question_text" placeholder="Question text" class="w-full border rounded px-2 py-1" />
    <div class="grid grid-cols-2 gap-1">
      <input data-field="option_a" placeholder="A)" class="border rounded px-2 py-1" />
      <input data-field="option_b" placeholder="B)" class="border rounded px-2 py-1" />
      <input data-field="option_c" placeholder="C)" class="border rounded px-2 py-1" />
      <input data-field="option_d" placeholder="D)" class="border rounded px-2 py-1" />
    </div>
    <select data-field="correct_answer" class="border rounded px-2 py-1">
      <option value="A">Correct: A</option><option value="B">Correct: B</option>
      <option value="C">Correct: C</option><option value="D">Correct: D</option>
    </select>
  \`;
  document.getElementById('mc-questions').appendChild(div);
}

function addOpenQuestion() {
  openCounter++;
  const n = openCounter;
  const div = document.createElement('div');
  div.className = 'border rounded p-2 text-xs space-y-1';
  div.id = 'open-q-' + n;
  div.innerHTML = \`
    <div class="flex justify-between"><span class="font-medium">Open #\${n}</span><button onclick="this.closest('.border').remove()" class="text-red-500">Remove</button></div>
    <input data-field="question_text" placeholder="Question text" class="w-full border rounded px-2 py-1" />
    <textarea data-field="model_answer" placeholder="Model answer / rubric" class="w-full border rounded px-2 py-1 h-16"></textarea>
    <input data-field="max_score" type="number" value="10" placeholder="Max score" class="border rounded px-2 py-1 w-24" />
  \`;
  document.getElementById('open-questions').appendChild(div);
}

function collectMcQuestions() {
  const items = [];
  let num = 1;
  document.querySelectorAll('#mc-questions > div').forEach(div => {
    const get = f => div.querySelector('[data-field="' + f + '"]').value;
    items.push({
      question_number: num++,
      question_text: get('question_text'),
      option_a: get('option_a'),
      option_b: get('option_b'),
      option_c: get('option_c'),
      option_d: get('option_d'),
      correct_answer: get('correct_answer'),
    });
  });
  return items;
}

function collectOpenQuestions() {
  const items = [];
  let num = 1;
  document.querySelectorAll('#open-questions > div').forEach(div => {
    const get = f => div.querySelector('[data-field="' + f + '"]').value;
    items.push({
      question_number: num++,
      question_text: get('question_text'),
      model_answer: get('model_answer'),
      max_score: parseInt(get('max_score')) || 10,
    });
  });
  return items;
}

async function createExam() {
  const el = document.getElementById('create-exam-result');
  el.textContent = 'Creating...';
  try {
    const data = await api('/api/v1/exams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: document.getElementById('exam-title').value,
        external_exam_id: document.getElementById('exam-ext-id').value || undefined,
        mc_questions: collectMcQuestions(),
        open_questions: collectOpenQuestions(),
      }),
    });
    el.innerHTML = '<span class="text-green-600">Created: ' + data.id + '</span>';
    loadExams();
  } catch (err) {
    el.innerHTML = '<span class="text-red-600">Error: ' + err.message + '</span>';
  }
}

async function loadExams() {
  try {
    const data = await api('/api/v1/exams');
    const list = document.getElementById('exam-list');
    if (!data.exams.length) {
      list.innerHTML = '<p class="text-gray-400 text-sm">No exams yet.</p>';
      return;
    }
    list.innerHTML = data.exams.map(e => \`
      <div class="border rounded p-2 flex items-center justify-between cursor-pointer hover:bg-gray-50" onclick="viewExam('\${e.id}')">
        <div>
          <span class="font-medium text-sm">\${esc(e.title)}</span>
          <span class="text-xs text-gray-400 ml-2">\${e.id.slice(0,8)}...</span>
          \${e.external_exam_id ? '<span class="text-xs text-blue-500 ml-2">' + esc(e.external_exam_id) + '</span>' : ''}
        </div>
        <div class="flex gap-2">
          <button onclick="event.stopPropagation(); deleteExam('\${e.id}')" class="text-xs text-red-500 hover:underline">Delete</button>
        </div>
      </div>
    \`).join('');
  } catch (err) {
    document.getElementById('exam-list').innerHTML = '<p class="text-red-500 text-sm">' + err.message + '</p>';
  }
}

async function viewExam(id) {
  try {
    const data = await api('/api/v1/exams/' + id);
    const el = document.getElementById('exam-detail');
    el.classList.remove('hidden');
    document.getElementById('exam-detail-content').innerHTML = \`
      <div class="text-sm space-y-2">
        <p><strong>ID:</strong> <span class="font-mono">\${data.id}</span></p>
        <p><strong>Title:</strong> \${esc(data.title)}</p>
        \${data.external_exam_id ? '<p><strong>External ID:</strong> ' + esc(data.external_exam_id) + '</p>' : ''}
        <h3 class="font-semibold mt-3">MC Questions (\${data.mc_questions.length})</h3>
        \${data.mc_questions.map(q => \`
          <div class="border rounded p-2 text-xs">
            <strong>Q\${q.question_number}:</strong> \${esc(q.question_text)}<br>
            A) \${esc(q.option_a)} &nbsp; B) \${esc(q.option_b)} &nbsp; C) \${esc(q.option_c)} &nbsp; D) \${esc(q.option_d)}<br>
            <span class="text-green-600">Correct: \${q.correct_answer}</span>
          </div>
        \`).join('')}
        <h3 class="font-semibold mt-3">Open Questions (\${data.open_questions.length})</h3>
        \${data.open_questions.map(q => \`
          <div class="border rounded p-2 text-xs">
            <strong>Q\${q.question_number}:</strong> \${esc(q.question_text)}<br>
            <em>Model answer:</em> \${esc(q.model_answer)}<br>
            <span class="text-gray-500">Max score: \${q.max_score}</span>
          </div>
        \`).join('')}
      </div>
    \`;
  } catch (err) {
    alert('Error: ' + err.message);
  }
}

async function deleteExam(id) {
  if (!confirm('Delete exam ' + id + '? This removes all related data.')) return;
  try {
    await api('/api/v1/exams/' + id, { method: 'DELETE' });
    loadExams();
  } catch (err) { alert('Error: ' + err.message); }
}

// --- Exam select dropdowns ---
async function populateExamSelects() {
  try {
    const data = await api('/api/v1/exams');
    const opts = '<option value="">— Select Exam —</option>' +
      data.exams.map(e => '<option value="' + e.id + '">' + esc(e.title) + ' (' + e.id.slice(0,8) + ')</option>').join('');
    ['upload-exam', 'batch-exam', 'sub-exam', 'results-exam'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = opts;
    });
  } catch { /* ignore */ }
}

// --- Upload ---
async function uploadSingle() {
  const el = document.getElementById('upload-progress');
  const examId = document.getElementById('upload-exam').value;
  if (!examId) { el.innerHTML = '<span class="text-red-600">Select an exam</span>'; return; }

  const fd = new FormData();
  const file = document.getElementById('upload-file').files[0];
  if (file) fd.append('scan', file);
  const name = document.getElementById('upload-student').value;
  if (name) fd.append('student_name', name);
  const extId = document.getElementById('upload-ext-student').value;
  if (extId) fd.append('external_student_id', extId);

  el.textContent = 'Uploading...';
  try {
    const data = await api('/api/v1/exams/' + examId + '/submissions', { method: 'POST', body: fd });
    el.innerHTML = '<span class="text-green-600">Submitted: ' + data.submission_id + ' (status: ' + data.status + ')</span>';
    showReviewPanel(data);
  } catch (err) {
    el.innerHTML = '<span class="text-red-600">Error: ' + err.message + '</span>';
  }
}

async function uploadBatch() {
  const el = document.getElementById('batch-progress');
  const examId = document.getElementById('batch-exam').value;
  if (!examId) { el.innerHTML = '<span class="text-red-600">Select an exam</span>'; return; }

  const files = document.getElementById('batch-files').files;
  if (!files.length) { el.innerHTML = '<span class="text-red-600">Select files</span>'; return; }

  const fd = new FormData();
  for (const f of files) fd.append('scans', f);

  el.textContent = 'Uploading ' + files.length + ' files...';
  try {
    const data = await api('/api/v1/exams/' + examId + '/submissions/batch', { method: 'POST', body: fd });
    el.innerHTML = '<span class="text-green-600">Batch done: ' + data.processed + '/' + data.total + ' processed, ' + data.failed + ' failed</span>';
    if (data.submissions.length > 0) {
      el.innerHTML += '<div class="mt-2 space-y-1">' + data.submissions.map(s =>
        '<div class="text-xs border rounded p-1 cursor-pointer hover:bg-gray-50" onclick=\\'showReviewPanel(' + JSON.stringify(s).replace(/'/g, "\\\\'") + ')\\'>' +
        s.submission_id.slice(0,8) + ' — ' + (s.student_name || 'unnamed') + ' — ' + s.status +
        '</div>'
      ).join('') + '</div>';
    }
  } catch (err) {
    el.innerHTML = '<span class="text-red-600">Error: ' + err.message + '</span>';
  }
}

// --- Review / Confirm ---
function showReviewPanel(submission) {
  currentReviewSubId = submission.submission_id;
  const panel = document.getElementById('review-panel');
  panel.classList.remove('hidden');
  document.getElementById('confirm-result').textContent = '';
  document.getElementById('review-sub-info').textContent =
    'Submission: ' + submission.submission_id + ' | Status: ' + submission.status + ' | Student: ' + (submission.student_name || '—');

  const ea = submission.extracted_answers || { mc_answers: [], open_answers: [] };

  // MC answers
  const mcDiv = document.getElementById('review-mc');
  if (ea.mc_answers.length > 0) {
    mcDiv.innerHTML = '<h3 class="text-sm font-semibold mb-1">MC Answers</h3>' +
      ea.mc_answers.map(a => \`
        <div class="flex items-center gap-2 mb-1">
          <span class="text-xs w-12">Q\${a.question_number}</span>
          <select data-mc-q="\${a.question_number}" class="border rounded px-2 py-1 text-xs">
            <option value="">—</option>
            <option value="A" \${a.answer === 'A' ? 'selected' : ''}>A</option>
            <option value="B" \${a.answer === 'B' ? 'selected' : ''}>B</option>
            <option value="C" \${a.answer === 'C' ? 'selected' : ''}>C</option>
            <option value="D" \${a.answer === 'D' ? 'selected' : ''}>D</option>
          </select>
        </div>
      \`).join('');
  } else {
    mcDiv.innerHTML = '<p class="text-xs text-gray-400">No MC questions</p>';
  }

  // Open answers
  const openDiv = document.getElementById('review-open');
  if (ea.open_answers.length > 0) {
    openDiv.innerHTML = '<h3 class="text-sm font-semibold mb-1">Open-Ended Answers</h3>' +
      ea.open_answers.map(a => \`
        <div class="mb-2">
          <label class="text-xs font-medium">Q\${a.question_number}</label>
          <textarea data-open-q="\${a.question_number}" class="w-full border rounded px-2 py-1 text-xs h-16">\${esc(a.answer || '')}</textarea>
        </div>
      \`).join('');
  } else {
    openDiv.innerHTML = '<p class="text-xs text-gray-400">No open-ended questions</p>';
  }
}

async function confirmAnswers() {
  if (!currentReviewSubId) return;
  const el = document.getElementById('confirm-result');
  el.textContent = 'Confirming...';

  const mcAnswers = [];
  document.querySelectorAll('[data-mc-q]').forEach(sel => {
    mcAnswers.push({ question_number: parseInt(sel.dataset.mcQ), answer: sel.value });
  });
  const openAnswers = [];
  document.querySelectorAll('[data-open-q]').forEach(ta => {
    openAnswers.push({ question_number: parseInt(ta.dataset.openQ), answer: ta.value });
  });

  try {
    const data = await api('/api/v1/submissions/' + currentReviewSubId + '/answers', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mc_answers: mcAnswers, open_answers: openAnswers }),
    });
    el.innerHTML = '<span class="text-green-600">Confirmed! Status: ' + data.status + '</span>';
  } catch (err) {
    el.innerHTML = '<span class="text-red-600">Error: ' + err.message + '</span>';
  }
}

// --- Submissions Tab ---
async function loadSubmissions() {
  const examId = document.getElementById('sub-exam').value;
  const el = document.getElementById('sub-list');
  if (!examId) { el.innerHTML = '<p class="text-gray-400 text-sm">Select an exam.</p>'; return; }

  try {
    const data = await api('/api/v1/exams/' + examId + '/submissions');
    if (!data.submissions.length) {
      el.innerHTML = '<p class="text-gray-400 text-sm">No submissions.</p>';
      return;
    }
    el.innerHTML = data.submissions.map(s => \`
      <div class="border rounded p-3 flex items-center justify-between hover:bg-gray-50">
        <div class="text-sm">
          <span class="font-mono text-xs">\${s.id.slice(0,8)}</span>
          <span class="ml-2 font-medium">\${esc(s.student_name || 'Unnamed')}</span>
          <span class="ml-2 px-2 py-0.5 rounded text-xs \${statusColor(s.status)}">\${s.status}</span>
          \${s.total_score !== null ? '<span class="ml-2 text-xs text-gray-600">Score: ' + s.total_score + '%</span>' : ''}
        </div>
        <div class="flex gap-2">
          \${s.status === 'confirmed' ? '<button onclick="gradeSingle(\\'' + s.id + '\\')" class="text-xs text-purple-600 hover:underline">Grade</button>' : ''}
          <button onclick="viewSubmission(\\'\${s.id}\\')" class="text-xs text-blue-600 hover:underline">View</button>
          <button onclick="showAssignPanel(\\'\${s.id}\\', \\'\${esc(s.student_name || '')}\\', \\'\${esc(s.external_student_id || '')}\\')" class="text-xs text-gray-600 hover:underline">Assign</button>
        </div>
      </div>
    \`).join('');
  } catch (err) {
    el.innerHTML = '<p class="text-red-500 text-sm">' + err.message + '</p>';
  }
}

async function gradeSingle(subId) {
  try {
    const data = await api('/api/v1/submissions/' + subId + '/grade', { method: 'POST' });
    alert('Graded! MC: ' + data.mc_score + '/' + data.mc_total + ', Total: ' + (data.total_score !== null ? data.total_score + '%' : 'pending open scores'));
    loadSubmissions();
  } catch (err) { alert('Error: ' + err.message); }
}

async function batchGrade() {
  const examId = document.getElementById('sub-exam').value;
  if (!examId) { alert('Select an exam'); return; }
  try {
    const data = await api('/api/v1/exams/' + examId + '/submissions/batch/grade', { method: 'POST' });
    alert('Graded ' + data.graded + ' submissions');
    loadSubmissions();
  } catch (err) { alert('Error: ' + err.message); }
}

async function viewSubmission(subId) {
  try {
    const data = await api('/api/v1/submissions/' + subId);
    const panel = document.getElementById('sub-detail-panel');
    panel.classList.remove('hidden');

    const isManual = !config.ai_enabled;
    const needsOpenScores = data.status === 'graded' && data.open_answers.some(a => a.ai_score === null);

    let html = \`
      <div class="text-sm space-y-2">
        <p><strong>ID:</strong> <span class="font-mono">\${data.submission_id}</span></p>
        <p><strong>Student:</strong> \${esc(data.student_name || '—')} \${data.external_student_id ? '(' + esc(data.external_student_id) + ')' : ''}</p>
        <p><strong>Status:</strong> <span class="\${statusColor(data.status)} px-2 py-0.5 rounded">\${data.status}</span></p>
        \${data.mc_score !== null ? '<p><strong>MC Score:</strong> ' + data.mc_score + '/' + data.mc_total + '</p>' : ''}
        \${data.open_score !== null ? '<p><strong>Open Score:</strong> ' + data.open_score + '/' + data.open_total + '</p>' : ''}
        \${data.total_score !== null ? '<p><strong>Total:</strong> ' + data.total_score + '%</p>' : ''}
    \`;

    // MC answers
    if (data.mc_answers.length > 0) {
      html += '<h3 class="font-semibold mt-3">MC Answers</h3><div class="space-y-1">';
      for (const a of data.mc_answers) {
        const icon = a.is_correct === 1 ? '&#10003;' : a.is_correct === 0 ? '&#10007;' : '—';
        const color = a.is_correct === 1 ? 'text-green-600' : a.is_correct === 0 ? 'text-red-600' : 'text-gray-400';
        html += '<div class="text-xs"><span class="' + color + '">' + icon + '</span> Q' + a.question_number + ': ' + (a.student_answer || '—') + (a.correct_answer ? ' (correct: ' + a.correct_answer + ')' : '') + '</div>';
      }
      html += '</div>';
    }

    // Open answers
    if (data.open_answers.length > 0) {
      html += '<h3 class="font-semibold mt-3">Open-Ended Answers</h3><div class="space-y-2">';
      for (const a of data.open_answers) {
        html += '<div class="border rounded p-2 text-xs">';
        html += '<strong>Q' + a.question_number + ':</strong> ' + esc(a.extracted_answer || '—') + '<br>';
        if (a.ai_score !== null) {
          html += '<span class="text-purple-600">Score: ' + a.ai_score + '</span> — ' + esc(a.ai_feedback || '');
        } else {
          html += '<span class="text-gray-400">Not scored</span>';
        }
        html += '</div>';
      }
      html += '</div>';
    }

    // Manual scoring form
    if ((isManual || needsOpenScores) && data.open_answers.length > 0 && (data.status === 'graded' || data.status === 'confirmed')) {
      html += '<h3 class="font-semibold mt-3">Manual Open-Ended Scoring</h3>';
      html += '<div class="space-y-2" id="manual-scores-form">';
      for (const a of data.open_answers) {
        html += \`
          <div class="flex items-center gap-2 text-xs">
            <span class="w-10">Q\${a.question_number}</span>
            <input type="number" data-score-q="\${a.question_number}" value="\${a.ai_score ?? ''}" placeholder="Score" class="border rounded px-2 py-1 w-20" min="0" />
            <input type="text" data-feedback-q="\${a.question_number}" value="\${esc(a.ai_feedback || '')}" placeholder="Feedback" class="border rounded px-2 py-1 flex-1" />
          </div>
        \`;
      }
      html += '</div><button onclick="submitManualScores(\\'' + subId + '\\')" class="mt-2 bg-purple-600 text-white px-4 py-1 rounded text-xs hover:bg-purple-700">Save Scores</button>';
      html += '<span id="manual-scores-result" class="text-xs ml-2"></span>';
    }

    html += '</div>';
    document.getElementById('sub-detail-content').innerHTML = html;
  } catch (err) {
    alert('Error: ' + err.message);
  }
}

async function submitManualScores(subId) {
  const scores = [];
  document.querySelectorAll('[data-score-q]').forEach(inp => {
    const q = parseInt(inp.dataset.scoreQ);
    const fbInp = document.querySelector('[data-feedback-q="' + q + '"]');
    scores.push({ question_number: q, score: parseFloat(inp.value) || 0, feedback: fbInp ? fbInp.value : '' });
  });

  const el = document.getElementById('manual-scores-result');
  el.textContent = 'Saving...';
  try {
    await api('/api/v1/submissions/' + subId + '/open-scores', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ scores }),
    });
    el.innerHTML = '<span class="text-green-600">Saved!</span>';
    loadSubmissions();
  } catch (err) {
    el.innerHTML = '<span class="text-red-600">' + err.message + '</span>';
  }
}

function showAssignPanel(subId, name, extId) {
  const newName = prompt('Student name:', name);
  if (newName === null) return;
  const newExtId = prompt('External Student ID:', extId);
  if (newExtId === null) return;

  api('/api/v1/submissions/' + subId, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ student_name: newName, external_student_id: newExtId }),
  }).then(() => loadSubmissions()).catch(err => alert('Error: ' + err.message));
}

// --- Results Tab ---
async function loadResults() {
  const examId = document.getElementById('results-exam').value;
  const el = document.getElementById('results-list');
  const summary = document.getElementById('results-summary');
  if (!examId) { el.innerHTML = '<p class="text-gray-400 text-sm">Select an exam.</p>'; summary.innerHTML = ''; return; }

  // CSV link
  const csvLink = document.getElementById('csv-link');
  csvLink.href = '/api/v1/exams/' + examId + '/report/csv';
  csvLink.classList.remove('hidden');

  try {
    const data = await api('/api/v1/exams/' + examId + '/report');

    summary.innerHTML = \`
      <div class="grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
        <div class="bg-blue-50 rounded p-3">
          <div class="text-2xl font-bold">\${data.total_submissions}</div>
          <div class="text-xs text-gray-500">Total</div>
        </div>
        <div class="bg-green-50 rounded p-3">
          <div class="text-2xl font-bold">\${data.graded_submissions}</div>
          <div class="text-xs text-gray-500">Graded</div>
        </div>
        <div class="bg-purple-50 rounded p-3">
          <div class="text-2xl font-bold">\${data.average_mc_score ?? '—'}</div>
          <div class="text-xs text-gray-500">Avg MC</div>
        </div>
        <div class="bg-amber-50 rounded p-3">
          <div class="text-2xl font-bold">\${data.average_total_score !== null ? data.average_total_score + '%' : '—'}</div>
          <div class="text-xs text-gray-500">Avg Total</div>
        </div>
      </div>
    \`;

    if (!data.submissions.length) {
      el.innerHTML = '<p class="text-gray-400 text-sm">No submissions.</p>';
      return;
    }

    el.innerHTML = data.submissions.map(s => \`
      <details class="border rounded">
        <summary class="p-3 cursor-pointer hover:bg-gray-50 flex items-center justify-between text-sm">
          <span>
            <span class="font-medium">\${esc(s.student_name || 'Unnamed')}</span>
            <span class="text-xs text-gray-400 ml-2">\${s.submission_id.slice(0,8)}</span>
            <span class="ml-2 px-2 py-0.5 rounded text-xs \${statusColor(s.status)}">\${s.status}</span>
          </span>
          <span class="font-mono">\${s.total_score !== null ? s.total_score + '%' : '—'}</span>
        </summary>
        <div class="p-3 pt-0 text-xs space-y-2 border-t">
          <p>MC: \${s.mc_score ?? '—'}/\${s.mc_total ?? '—'} | Open: \${s.open_score ?? '—'}/\${s.open_total ?? '—'}</p>
          \${s.mc_answers.length ? '<div><strong>MC:</strong>' + s.mc_answers.map(a => {
            const icon = a.is_correct === 1 ? '<span class="text-green-600">&#10003;</span>' : a.is_correct === 0 ? '<span class="text-red-600">&#10007;</span>' : '';
            return ' Q' + a.question_number + ': ' + (a.student_answer || '—') + ' ' + icon;
          }).join(',') + '</div>' : ''}
          \${s.open_answers.length ? '<div><strong>Open:</strong>' + s.open_answers.map(a =>
            '<div class="ml-2 mt-1 border-l-2 pl-2">Q' + a.question_number + ': ' + esc(a.extracted_answer || '—') +
            (a.ai_score !== null ? '<br><span class="text-purple-600">Score: ' + a.ai_score + '</span> — ' + esc(a.ai_feedback || '') : '<br><span class="text-gray-400">Not scored</span>') +
            '</div>'
          ).join('') + '</div>' : ''}
        </div>
      </details>
    \`).join('');
  } catch (err) {
    el.innerHTML = '<p class="text-red-500 text-sm">' + err.message + '</p>';
  }
}

// --- Helpers ---
function statusColor(s) {
  const m = {
    pending: 'bg-gray-100 text-gray-700',
    review: 'bg-blue-100 text-blue-700',
    manual_entry: 'bg-amber-100 text-amber-700',
    confirmed: 'bg-indigo-100 text-indigo-700',
    graded: 'bg-green-100 text-green-700',
    failed: 'bg-red-100 text-red-700',
  };
  return m[s] || 'bg-gray-100 text-gray-700';
}

function esc(s) {
  if (!s) return '';
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

// Boot
showTab('exams');
init();
</script>
</body>
</html>`;
