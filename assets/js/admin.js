/**
 * admin.js — the teacher's page.
 *
 * Nothing here ships a secret: the admin token is typed in and kept in
 * sessionStorage for the tab's lifetime. Reads go through JSONP (the Sheet is
 * cross-origin); writes are fire-and-forget posts, and every write is confirmed
 * by reading back, never assumed.
 */

import { CONFIG } from './config.js';

const $ = (selector, root = document) => root.querySelector(selector);

const store = {
  get(key) {
    try {
      return sessionStorage.getItem(`almanar:admin:${key}`) || '';
    } catch {
      return '';
    }
  },
  set(key, value) {
    try {
      sessionStorage.setItem(`almanar:admin:${key}`, value);
    } catch {
      /* private mode: the fields simply do not remember */
    }
  },
};

const state = {
  attempts: [],
  keys: {},
  keysLoaded: false,
  models: [],
  filterModel: '',
  filterStudent: '',
  open: new Set(),
  endpoint: store.get('endpoint') || CONFIG.sheetEndpoint || '',
  token: store.get('token') || '',
};

const ui = {};

function jsonp(url) {
  return new Promise((resolve, reject) => {
    const name = `almanarAdmin${Math.random().toString(36).slice(2)}`;
    const script = document.createElement('script');
    const cleanup = () => {
      delete window[name];
      script.remove();
      clearTimeout(timer);
    };
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('انتهت المدة بلا رد من الخدمة'));
    }, 15000);
    window[name] = (data) => {
      cleanup();
      resolve(data);
    };
    script.onerror = () => {
      cleanup();
      reject(new Error('تعذّر الوصول إلى الخدمة'));
    };
    script.src = `${url}${url.includes('?') ? '&' : '?'}callback=${name}`;
    document.head.append(script);
  });
}

function post(payload) {
  return new Promise((resolve) => {
    try {
      fetch(state.endpoint, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ ...payload, token: state.token }),
      }).then(
        () => resolve(true),
        () => resolve(false),
      );
    } catch {
      resolve(false);
    }
  });
}

/* -------------------------------------------------------------------------- */
/* Loading                                                                     */
/* -------------------------------------------------------------------------- */

async function load() {
  await loadLocalKeys();
  if (!state.endpoint) {
    message('أضف عنوان الخدمة أولًا (رابط /exec من النشر في Apps Script).', 'error');
    return;
  }
  if (!state.token) {
    message('أدخل رمز الإدارة.', 'error');
    return;
  }
  message('جارٍ التحميل…');
  try {
    const data = await jsonp(
      `${state.endpoint}?token=${encodeURIComponent(state.token)}`,
    );
    if (!data || !data.ok) throw new Error(data?.error === 'forbidden' ? 'الرمز غير صحيح' : 'رد غير متوقع');
    state.attempts = data.attempts || [];
    state.keys = data.keys || {};
    message(`تم تحميل ${state.attempts.length} محاولة.`);
    renderTable();
    renderKeyPicker();
  } catch (error) {
    message(error.message, 'error');
  }
}

function message(text, kind) {
  ui.status.textContent = text;
  ui.status.dataset.kind = kind || 'info';
}

/* -------------------------------------------------------------------------- */
/* Attempts                                                                    */
/* -------------------------------------------------------------------------- */

function filtered() {
  return state.attempts.filter((attempt) => {
    if (state.filterModel && attempt.modelId !== state.filterModel) return false;
    if (state.filterStudent) {
      const needle = state.filterStudent.trim();
      if (!needle) return true;
      const hay = `${attempt.name} ${attempt.email}`.toLowerCase();
      if (!hay.includes(needle.toLowerCase())) return false;
    }
    return true;
  });
}

function renderFilters() {
  const models = [...new Set(state.attempts.map((a) => a.modelId))].sort((a, b) => Number(a) - Number(b));
  ui.filterModel.replaceChildren(
    Object.assign(document.createElement('option'), { value: '', textContent: 'كل النماذج' }),
    ...models.map((id) => {
      const attempt = state.attempts.find((a) => a.modelId === id);
      return Object.assign(document.createElement('option'), {
        value: id,
        textContent: `${id} — ${attempt?.modelTitle || ''}`,
        selected: id === state.filterModel,
      });
    }),
  );
}

function renderTable() {
  renderFilters();
  const rows = filtered();

  ui.table.replaceChildren(
    ...rows.map((attempt, index) => {
      const id = `${attempt.at}-${index}`;
      const open = state.open.has(id);

      const row = document.createElement('tr');
      row.className = 'admin-row';
      const score = attempt.score === null || attempt.score === undefined ? '—' : `${attempt.score}/${attempt.total}`;

      const cells = [
        new Date(attempt.at).toLocaleString('ar-EG'),
        attempt.name || '—',
        attempt.email || '—',
        `${attempt.modelId} — ${attempt.modelTitle || ''}`,
        `${attempt.answered}/${attempt.total}`,
        score,
        Array.isArray(attempt.wrong) ? attempt.wrong.join('، ') || '—' : attempt.wrong || '—',
      ];
      for (const value of cells) {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      }
      row.addEventListener('click', () => {
        if (open) state.open.delete(id);
        else state.open.add(id);
        renderTable();
      });
      row.style.cursor = 'pointer';

      if (!open) return row;

      const detail = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = cells.length;
      cell.className = 'admin-detail';
      cell.append(detailFor(attempt));
      detail.append(cell);
      return [row, detail];
    }).flat(),
  );

  ui.count.textContent = `${rows.length} من ${state.attempts.length}`;
}

function detailFor(attempt) {
  const wrap = document.createElement('div');
  wrap.className = 'admin-detail__body';
  wrap.textContent = 'جارٍ تحميل الأسئلة…';

  const model = state.models.find((m) => m.id === attempt.modelId);
  if (!model) return wrap;

  fetch(new URL(`../../data/models/${encodeURIComponent(attempt.modelId)}.json`, import.meta.url))
    .then((r) => r.json())
    .then((data) => {
      const keys = state.keys[attempt.modelId] || {};
      wrap.replaceChildren(
        ...data.questions.map((question, index) => {
          const line = document.createElement('p');
          line.className = 'admin-line';
          const chosen = attempt.answers[index];
          const correct = keys[index];
          const wrongList = Array.isArray(attempt.wrong)
            ? attempt.wrong
            : String(attempt.wrong ?? '')
                .split('،')
                .map((s) => s.trim())
                .filter(Boolean);
          const isWrong = wrongList.map(Number).includes(index + 1);
          line.dataset.mark = isWrong ? 'wrong' : 'right';
          line.textContent = `${index + 1}) ${question.q} — إجابته: ${
            chosen === undefined ? 'لم يُجب' : question.o[chosen]
          }${correct === undefined ? '' : ` · الصحيح: ${question.o[correct]}`}`;
          return line;
        }),
      );
    })
    .catch(() => {
      wrap.textContent = 'تعذّر تحميل أسئلة النموذج.';
    });

  return wrap;
}

/* -------------------------------------------------------------------------- */
/* Answer keys                                                                 */
/* -------------------------------------------------------------------------- */

function renderKeyPicker() {
  ui.keyModel.replaceChildren(
    Object.assign(document.createElement('option'), { value: '', textContent: 'اختر نموذجًا' }),
    ...state.models.map((model) =>
      Object.assign(document.createElement('option'), {
        value: model.id,
        textContent: `${model.id} — ${model.title}`,
        selected: model.id === ui.keyModel.value,
      }),
    ),
  );
}

/** The keys the site ships with, so the editor always starts from what is live. */
async function loadLocalKeys() {
  if (state.keysLoaded) return;
  state.keysLoaded = true;
  state.keys = await fetch(new URL('../../data/keys.json', import.meta.url))
    .then((response) => (response.ok ? response.json() : {}))
    .catch(() => ({}));
}

async function loadKeyEditor() {
  const id = ui.keyModel.value;
  if (!id) {
    ui.keyEditor.replaceChildren();
    return;
  }
  ui.keyEditor.textContent = 'جارٍ تحميل الأسئلة…';
  try {
    await loadLocalKeys();
    const model = await fetch(new URL(`../../data/models/${encodeURIComponent(id)}.json`, import.meta.url)).then((r) =>
      r.json(),
    );
    const keys = state.keys[id] || {};
    ui.keyEditor.replaceChildren(
      ...model.questions.map((question, index) => {
        const block = document.createElement('fieldset');
        block.className = 'admin-q';
        const legend = document.createElement('legend');
        legend.textContent = question.q;
        block.append(legend);
        question.o.forEach((option, optionIndex) => {
          const label = document.createElement('label');
          label.className = 'admin-opt';
          const input = document.createElement('input');
          input.type = 'radio';
          input.name = `k${index}`;
          input.value = String(optionIndex);
          input.checked = keys[index] === optionIndex;
          label.append(input, document.createTextNode(option));
          block.append(label);
        });
        return block;
      }),
    );
  } catch {
    ui.keyEditor.textContent = 'تعذّر تحميل أسئلة النموذج.';
  }
}

async function saveKey() {
  const id = ui.keyModel.value;
  if (!id) {
    message('اختر نموذجًا أولًا.', 'error');
    return;
  }
  const keys = {};
  ui.keyEditor.querySelectorAll('fieldset').forEach((block, index) => {
    const picked = block.querySelector('input:checked');
    if (picked) keys[index] = Number(picked.value);
  });
  if (!Object.keys(keys).length) {
    message('لم تحدد أي إجابة صحيحة.', 'error');
    return;
  }
  state.keys[id] = keys;
  message(
    `حُفظ المفتاح في هذه الصفحة: ${Object.keys(keys).length} سؤالًا للنموذج ${id}. ` +
      'نزّل الملف وضعه في المستودع باسم data/keys.json ليصبح التصحيح به على الموقع.',
  );
}

/* -------------------------------------------------------------------------- */
/* Boot                                                                        */
/* -------------------------------------------------------------------------- */

async function boot() {
  ui.endpoint = $('#endpoint');
  ui.token = $('#token');
  ui.status = $('#status');
  ui.table = $('#attempts');
  ui.count = $('#count');
  ui.filterModel = $('#filterModel');
  ui.filterStudent = $('#filterStudent');
  ui.keyModel = $('#keyModel');
  ui.keyEditor = $('#keyEditor');

  ui.endpoint.value = state.endpoint;
  ui.token.value = state.token;

  state.models = await fetch(new URL('../../data/models/index.json', import.meta.url))
    .then((r) => r.json())
    .then((data) => data.models || [])
    .catch(() => []);

  $('#loadBtn').addEventListener('click', () => {
    state.endpoint = ui.endpoint.value.trim();
    state.token = ui.token.value.trim();
    store.set('endpoint', state.endpoint);
    store.set('token', state.token);
    load();
  });
  ui.filterModel.addEventListener('change', () => {
    state.filterModel = ui.filterModel.value;
    renderTable();
  });
  ui.filterStudent.addEventListener('input', () => {
    state.filterStudent = ui.filterStudent.value;
    renderTable();
  });
  ui.keyModel.addEventListener('change', loadKeyEditor);
  $('#saveKey').addEventListener('click', saveKey);
  $('#downloadKeys').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state.keys, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement('a'), { href: url, download: 'keys.json' });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  });

  if (state.endpoint && state.token) load();
  else message('أدخل عنوان الخدمة ورمز الإدارة ثم اضغط «عرض النتائج».');
}

boot();
