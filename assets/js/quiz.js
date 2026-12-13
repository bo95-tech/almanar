/**
 * quiz.js — a model solved inside the site.
 *
 * Flow: the student writes his full name, answers one question at a time with
 * back/forward, and the last screen lists every question with his answer so he
 * can mark each one صحيح / خطأ himself.
 *
 * The site does NOT hold the answer key. The forms behind this content are not
 * quiz-mode, so no key was ever published; nothing here computes a score and
 * nothing pretends to. The tally on the last screen counts only the student's
 * own marks.
 *
 * Everything is stored on the device, in one namespace, through `Attempts` and
 * `Student`. A Google Sheet endpoint slots into `Remote` without touching the
 * rest: set `sheetEndpoint` in config.js and finished attempts are posted there
 * as well as saved locally.
 */

import { CONFIG } from './config.js';

const NS = 'almanar:quiz:v1';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const safe = (fn, fallback) => {
  try {
    return fn();
  } catch {
    return fallback;
  }
};

const readJSON = (key, fallback) => safe(() => JSON.parse(localStorage.getItem(key)) ?? fallback, fallback);
const writeJSON = (key, value) => safe(() => localStorage.setItem(key, JSON.stringify(value)), undefined);
const drop = (key) => safe(() => localStorage.removeItem(key), undefined);

/* -------------------------------------------------------------------------- */
/* Identity                                                                    */
/* -------------------------------------------------------------------------- */

const Student = {
  load() {
    return readJSON(`${NS}:student`, null);
  },
  save(student) {
    writeJSON(`${NS}:student`, student);
    return student;
  },
  deviceId() {
    const existing = safe(() => localStorage.getItem(`${NS}:device`), null);
    if (existing) return existing;
    const id = safe(() => crypto.randomUUID(), null) || `d-${Date.now().toString(36)}`;
    safe(() => localStorage.setItem(`${NS}:device`, id));
    return id;
  },
};

/* -------------------------------------------------------------------------- */
/* Attempts — device first, remote optional                                    */
/* -------------------------------------------------------------------------- */

const Remote = {
  get enabled() {
    return Boolean(CONFIG.sheetEndpoint);
  },

  /** A finished attempt is queued first, so a failed post can never lose it. */
  queue(attempt) {
    if (!this.enabled) return;
    const pending = readJSON(`${NS}:queue`, []);
    const id = `${attempt.studentId}:${attempt.modelId}:${attempt.finishedAt}`;
    if (pending.some((item) => item.id === id)) return;
    pending.push({ id, attempt });
    writeJSON(`${NS}:queue`, pending);
  },

  /** Send everything queued; whatever fails stays queued for the next visit. */
  async flush() {
    if (!this.enabled) return 0;
    const pending = readJSON(`${NS}:queue`, []);
    if (!pending.length) return 0;
    const left = [];
    for (const item of pending) {
      const sent = await this.post({ kind: 'attempt', token: CONFIG.ingestToken, attempt: item.attempt });
      if (!sent) left.push(item);
    }
    writeJSON(`${NS}:queue`, left);
    return pending.length - left.length;
  },

  post(payload) {
    return new Promise((resolve) => {
      try {
        // text/plain keeps it a simple request; Apps Script answers without CORS
        // headers, so an opaque response that resolves means "sent".
        fetch(CONFIG.sheetEndpoint, {
          method: 'POST',
          mode: 'no-cors',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify(payload),
          keepalive: true,
        }).then(
          () => resolve(true),
          () => resolve(false),
        );
      } catch {
        resolve(false);
      }
    });
  },

};

/**
 * Grading is local: the teacher's keys live in data/keys.json next to the model
 * data, so a finished attempt needs no round trip. No key for this model means
 * no score - never a made-up one.
 */
const Keys = {
  cache: null,
  async forModel(modelId) {
    if (this.cache === null) {
      this.cache = await fetch(new URL('../../data/keys.json', import.meta.url))
        .then((response) => (response.ok ? response.json() : {}))
        .catch(() => ({}));
    }
    return this.cache?.[modelId] ?? null;
  },
  grade(keys, answers, total) {
    if (!keys) return null;
    let score = 0;
    const wrong = [];
    let graded = 0;
    for (let index = 0; index < total; index += 1) {
      const correct = keys[index];
      if (correct === undefined || correct === null) continue;
      graded += 1;
      if (answers[index] === undefined) wrong.push(index + 1);
      else if (Number(answers[index]) === Number(correct)) score += 1;
      else wrong.push(index + 1);
    }
    if (!graded) return null;
    return { graded: true, score, total: graded, wrong };
  },
};


/**
 * The results log: one row per finished attempt, kept on this device only.
 * Nothing here needs an account, a number or a server.
 */
const Results = {
  key: `${NS}:results`,
  all() {
    const rows = readJSON(this.key, []);
    return Array.isArray(rows) ? rows : [];
  },
  add(row) {
    const rows = this.all().filter(
      (item) => !(item.modelId === row.modelId && item.finishedAt === row.finishedAt),
    );
    rows.push(row);
    rows.sort((a, b) => String(b.finishedAt).localeCompare(String(a.finishedAt)));
    writeJSON(this.key, rows.slice(0, 300));
    return rows;
  },
};

const Attempts = {
  key(studentId, modelId) {
    return `${NS}:attempt:${studentId}:${modelId}`;
  },
  load(studentId, modelId) {
    return readJSON(this.key(studentId, modelId), null);
  },
  save(attempt) {
    attempt.updatedAt = new Date().toISOString();
    writeJSON(this.key(attempt.studentId, attempt.modelId), attempt);
    return attempt;
  },
  clear(studentId, modelId) {
    drop(this.key(studentId, modelId));
  },
};

/* -------------------------------------------------------------------------- */
/* State                                                                       */
/* -------------------------------------------------------------------------- */

const state = {
  modelId: new URLSearchParams(location.search).get('id'),
  model: null,
  student: Student.load(),
  attempt: null,
  cursor: 0,
  resumed: false,
  passages: null,
  passageShown: null,
};

const ui = {};

function newAttempt(student) {
  return {
    version: 1,
    modelId: state.model.id,
    modelTitle: state.model.title,
    studentId: student.id,
    name: student.name,
    section: student.section ?? null,
    group: student.group ?? null,
    email: student.email ?? null,
    provider: student.provider,
    answers: {},
    selfMarks: {},
    startedAt: new Date().toISOString(),
    updatedAt: null,
    finishedAt: null,
  };
}

const answeredCount = () => Object.keys(state.attempt?.answers ?? {}).length;

function save() {
  if (state.attempt) Attempts.save(state.attempt);
}

/* -------------------------------------------------------------------------- */
/* Views                                                                       */
/* -------------------------------------------------------------------------- */

function show(view) {
  for (const [name, node] of Object.entries(ui.views)) node.hidden = name !== view;
  ui.root.dataset.state = view;
  document.documentElement.dataset.quizView = view;
}

function renderHead() {
  ui.title.textContent = state.model.title;
  ui.metaCount.textContent = `${state.model.questions.length} سؤالًا`;
}

function renderStart() {
  ui.resumeNote.hidden = true;
  if (state.attempt && answeredCount() > 0) {
    ui.resumeNote.hidden = false;
    ui.resumeNote.textContent = `لديك محاولة محفوظة على هذا الجهاز (${answeredCount()} من ${state.model.questions.length}). اضغط «ابدأ» لتكمل من حيث توقّفت.`;
  }
  if (state.student) {
    ui.nameInput.value = state.student.name || '';
    paintSignedIn();
  }
  show('start');
  safe(() => ui.nameInput.focus({ preventScroll: true }));
}

function paintSignedIn() {
  if (!state.student || state.student.provider !== 'google') return;
  ui.signed.hidden = false;
  ui.signedName.textContent = state.student.email || state.student.name;
}

/**
 * نص القطعة الخاص بالسؤال الحالي. يبقى مفتوحًا كما تركه القارئ ما دام السؤال من
 * القطعة نفسها، ويُفتح تلقائيًا عند الانتقال إلى قطعة أخرى.
 */
function renderPassage() {
  if (!ui.passageBox) return;
  const data = state.passages;
  const number = data?.map ? data.map[String(state.cursor)] : null;
  const text = number && data.passages[number - 1] ? data.passages[number - 1] : '';
  if (!text) {
    ui.passageBox.hidden = true;
    ui.passageText.textContent = '';
    state.passageShown = null;
    return;
  }
  ui.passageBox.hidden = false;
  if (state.passageShown !== number) {
    ui.passageText.textContent = text;
    ui.passageBox.open = true;
    state.passageShown = number;
  }
}

function renderQuestion() {
  renderPassage();
  const questions = state.model.questions;
  const index = Math.min(Math.max(state.cursor, 0), questions.length - 1);
  state.cursor = index;
  const question = questions[index];

  ui.qLegend.textContent = question.q;
  ui.qOptions.replaceChildren(
    ...question.o.map((option, optionIndex) => {
      const id = `q${index}-o${optionIndex}`;
      const label = document.createElement('label');
      label.className = 'quiz-option';
      label.setAttribute('for', id);

      const input = document.createElement('input');
      input.type = 'radio';
      input.name = `q${index}`;
      input.id = id;
      input.value = String(optionIndex);
      input.checked = state.attempt.answers[index] === optionIndex;
      input.addEventListener('change', () => {
        state.attempt.answers[index] = optionIndex;
        save();
        paintProgress();
      });

      const mark = document.createElement('span');
      mark.className = 'quiz-option__mark';
      mark.setAttribute('aria-hidden', 'true');
      mark.textContent = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'][optionIndex] || String(optionIndex + 1);

      const text = document.createElement('span');
      text.className = 'quiz-option__text';
      text.textContent = option;

      label.append(input, mark, text);
      return label;
    }),
  );

  const last = index === questions.length - 1;
  ui.prevBtn.disabled = index === 0;
  ui.nextBtn.hidden = last;
  ui.finishBtn.hidden = !last;

  paintProgress();
  show('question');
  safe(() => ui.qLegend.scrollIntoView({ block: 'center', behavior: 'smooth' }));
}

function paintProgress() {
  const total = state.model.questions.length;
  const done = answeredCount();
  ui.progressFill.style.width = `${Math.round((done / total) * 100)}%`;
  ui.progressText.textContent = `السؤال ${state.cursor + 1} من ${total}`;
  ui.progressDone.textContent = `أُجيب ${done}`;
}

/**
 * Sharing the result is a device-to-device action: the phone's own share sheet
 * when it has one, otherwise the clipboard. No account and no number involved.
 */
function resultMessage() {
  const name = state.attempt?.name || '';
  const grade = state.grade;
  const keys = state.keys || {};
  const questions = state.model.questions;
  const answers = state.attempt.answers;

  const head = [
    name || 'طالب',
    state.attempt?.section || '',
    state.attempt?.group || '',
    state.model.title,
    grade ? `${grade.score} من ${grade.total}` : 'مراجعة ذاتية (لا مفتاح لهذا النموذج)',
  ]
    .filter(Boolean)
    .join(' · ');

  const lines = [head];
  const wrong = grade ? grade.wrong : [];
  if (wrong.length) {
    lines.push('');
    for (const number of wrong.slice(0, 10)) {
      const question = questions[number - 1];
      const chosen = answers[number - 1];
      const correct = keys[number - 1];
      const qText = String(question.q).replace(/^\s*\(?\d+\)?\s*[-.)]?\s*/, '');
      lines.push(`س${number}: ${qText}`);
      lines.push(`إجابتك: ${chosen === undefined ? 'لم تُجب' : question.o[chosen]}`);
      if (correct !== undefined && correct !== null) lines.push(`الصحيح: ${question.o[correct]}`);
    }
    if (wrong.length > 10) lines.push(`و${wrong.length - 10} سؤالًا آخر في صفحة النتيجة.`);
  }
  lines.push('');
  lines.push('المنار — نماذج تجميعات اللفظي، الأستاذ محمد داود');
  return lines.join('\n');
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older browsers: select the text in a hidden field and copy it.
    try {
      const box = document.createElement('textarea');
      box.value = text;
      box.setAttribute('readonly', '');
      box.style.position = 'fixed';
      box.style.opacity = '0';
      document.body.append(box);
      box.select();
      const ok = document.execCommand('copy');
      box.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

async function shareResult() {
  const text = resultMessage();
  ui.shareStatus.hidden = false;

  // A configured number opens WhatsApp directly with the text ready to send.
  if (CONFIG.whatsappNumber) {
    const digits = String(CONFIG.whatsappNumber).replace(/[^\d]/g, '');
    if (digits) {
      window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
      ui.shareStatus.textContent = 'فُتح واتساب بنص النتيجة، أرسله من هناك.';
      return;
    }
  }

  if (navigator.share) {
    try {
      await navigator.share({ title: 'نتيجتي في المنار', text });
      ui.shareStatus.textContent = 'فُتحت قائمة المشاركة على جهازك، ويمكنك إرسال النتيجة الآن.';
      return;
    } catch (error) {
      if (error && error.name === 'AbortError') {
        ui.shareStatus.textContent = 'أُلغيت المشاركة.';
        return;
      }
    }
  }
  const copied = await copyText(text);
  ui.shareStatus.textContent = copied
    ? 'هذا الجهاز لا يعرض قائمة مشاركة، فنُسخ نص النتيجة — الصقه في واتساب أو تلجرام أو أي تطبيق.'
    : `تعذّر النسخ تلقائيًا. هذا نص النتيجة لتنسخه بنفسك:\n${text}`;
}

function renderFinish() {
  const questions = state.model.questions;
  const answers = state.attempt.answers;
  const marks = state.attempt.selfMarks;
  const grade = state.grade;
  const wrong = new Set((grade?.wrong ?? []).map((n) => Number(n) - 1));

  ui.summary.replaceChildren(
    ...questions.map((question, index) => {
      const row = document.createElement('div');
      row.className = 'quiz-row';

      const q = document.createElement('p');
      q.className = 'quiz-row__q';
      q.textContent = question.q;

      const answer = document.createElement('p');
      answer.className = 'quiz-row__a';
      const chosen = answers[index];
      answer.append('إجابتك: ');
      const strong = document.createElement('b');
      strong.textContent = chosen === undefined ? 'لم تُجب' : question.o[chosen];
      answer.append(strong);

      row.append(q, answer);

      if (grade) {
        const verdict = document.createElement('p');
        verdict.className = 'quiz-row__verdict';
        const isWrong = wrong.has(index);
        verdict.dataset.mark = isWrong ? 'wrong' : 'right';
        verdict.textContent = chosen === undefined ? 'بلا إجابة' : isWrong ? 'خطأ' : 'صحيح';
        row.append(verdict);
        return row;
      }

      const markRow = document.createElement('div');
      markRow.className = 'quiz-row__mark';
      const label = document.createElement('span');
      label.textContent = 'قيّم إجابتك:';
      markRow.append(label);

      for (const [value, text] of [
        ['right', 'صحيح'],
        ['wrong', 'خطأ'],
      ]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'quiz-mark';
        button.dataset.mark = value;
        button.textContent = text;
        button.setAttribute('aria-pressed', String(marks[index] === value));
        button.addEventListener('click', () => {
          if (state.attempt.selfMarks[index] === value) delete state.attempt.selfMarks[index];
          else state.attempt.selfMarks[index] = value;
          save();
          renderFinish();
        });
        markRow.append(button);
      }

      row.append(markRow);
      return row;
    }),
  );

  ui.note.hidden = false;
  show('finish');
  if (grade) {
    ui.tally.innerHTML =
      `درجتك من مفاتيح الأستاذ: <b>${grade.score}</b> من ${grade.total}` +
      (grade.wrong?.length ? ` · الأسئلة الخطأ: ${grade.wrong.join('، ')}` : ' · لا أخطاء');
    ui.note.textContent = 'صُحّح هذا النموذج على مفاتيح الإجابة التي وضعها الأستاذ لهذا النموذج.';
    return;
  }

  const values = Object.values(marks);
  const right = values.filter((v) => v === 'right').length;
  const incorrect = values.filter((v) => v === 'wrong').length;
  const open = questions.length - right - incorrect;
  ui.tally.innerHTML = `تقييمك لنفسك: <b>${right}</b> صحيح · <b>${incorrect}</b> خطأ · ${open} بلا حكم`;
  ui.note.textContent =
    'لم يضع الأستاذ مفتاحًا لهذا النموذج بعد، فلا يحسب الموقع درجة من عنده. تقييمك هنا لنفسك، والدرجة النهائية من الأستاذ.';
}

/* -------------------------------------------------------------------------- */
/* Actions                                                                     */
/* -------------------------------------------------------------------------- */

function startAttempt(event) {
  event?.preventDefault();
  const clean = (input) => input.value.replace(/\s+/g, ' ').trim();
  const name = clean(ui.nameInput);
  const section = clean(ui.sectionInput);
  const group = clean(ui.groupInput);

  const missing = !name || name.length < 3
    ? [ui.nameInput, 'اكتب اسمك الكامل قبل أن تبدأ.']
    : !section
      ? [ui.sectionInput, 'اكتب فصلك قبل أن تبدأ.']
      : !group
        ? [ui.groupInput, 'اكتب المجمع قبل أن تبدأ.']
        : null;
  if (missing) {
    ui.nameError.hidden = false;
    ui.nameError.textContent = missing[1];
    missing[0].focus();
    return;
  }
  ui.nameError.hidden = true;

  const previous = state.attempt;
  const student = state.student
    ? Student.save({ ...state.student, name, section, group })
    : Student.save({ id: Student.deviceId(), name, section, group, provider: 'local' });
  state.student = student;

  // Keep the answers of the same student on the same model; a different name on
  // the same device starts a fresh attempt.
  if (previous && previous.name === name) {
    state.attempt = previous;
    state.attempt.studentId = student.id;
    state.attempt.name = name;
    state.attempt.section = section;
    state.attempt.group = group;
  } else {
    Attempts.clear(student.id, state.model.id);
    state.attempt = newAttempt(student);
  }
  save();

  const firstUnanswered = state.model.questions.findIndex((_, index) => state.attempt.answers[index] === undefined);
  state.cursor = firstUnanswered === -1 ? 0 : firstUnanswered;
  renderQuestion();
}

async function finishAttempt() {
  state.attempt.finishedAt = state.attempt.finishedAt || new Date().toISOString();
  save();

  // Queued before anything goes over the network: a dead connection or a
  // closed tab cannot lose the attempt, and the next visit retries it.
  Remote.queue(state.attempt);
  ui.tally.textContent = 'جارٍ إرسال النتيجة…';

  await Remote.flush();
  const keys = await Keys.forModel(state.model.id).catch(() => null);
  state.keys = keys;
  state.grade = Keys.grade(keys, state.attempt.answers, state.model.questions.length);
  if (state.grade) {
    state.attempt.score = state.grade.score;
    state.attempt.wrong = state.grade.wrong;
    save();
    Remote.queue(state.attempt);
    await Remote.flush();
  }
  Results.add({
    name: state.attempt.name || '',
    section: state.attempt.section || '',
    group: state.attempt.group || '',
    modelId: state.model.id,
    modelTitle: state.model.title,
    finishedAt: state.attempt.finishedAt,
    score: state.grade ? state.grade.score : null,
    total: state.grade ? state.grade.total : state.model.questions.length,
    wrong: state.grade ? state.grade.wrong : [],
  });
  ui.shareStatus.hidden = true;
  renderFinish();
}

function restart() {
  if (state.student) Attempts.clear(state.student.id, state.model.id);
  state.attempt = null;
  state.cursor = 0;
  renderStart();
}

/* -------------------------------------------------------------------------- */
/* Google sign-in (dormant until a client ID exists)                           */
/* -------------------------------------------------------------------------- */

function decodeJwt(token) {
  const part = token.split('.')[1] || '';
  const padded = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
  const json = decodeURIComponent(
    atob(padded)
      .split('')
      .map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`)
      .join(''),
  );
  return JSON.parse(json);
}

function mountGoogleSignIn() {
  if (!CONFIG.googleClientId) return;
  ui.signin.hidden = false;

  const script = document.createElement('script');
  script.src = 'https://accounts.google.com/gsi/client';
  script.async = true;
  script.defer = true;
  script.onload = () => {
    safe(() => {
      window.google.accounts.id.initialize({
        client_id: CONFIG.googleClientId,
        callback: ({ credential }) => {
          const claims = decodeJwt(credential);
          state.student = Student.save({
            id: claims.email || Student.deviceId(),
            name: claims.name || '',
            email: claims.email || null,
            provider: 'google',
          });
          ui.nameInput.value = claims.name || '';
          paintSignedIn();
        },
      });
      window.google.accounts.id.renderButton(ui.googleSlot, {
        theme: 'outline',
        size: 'large',
        text: 'signin_with',
        locale: 'ar',
      });
    });
  };
  document.head.append(script);
}

/* -------------------------------------------------------------------------- */
/* Boot                                                                        */
/* -------------------------------------------------------------------------- */

async function loadModel(id) {
  const index = await fetch(new URL('../../data/models/index.json', import.meta.url)).then((r) => r.json());
  const entry = index.models.find((model) => model.id === id);
  if (!entry) throw new Error('model-not-found');
  const model = await fetch(new URL(`../../data/models/${encodeURIComponent(id)}.json`, import.meta.url)).then(
    (r) => r.json(),
  );
  return model;
}

function bind() {
  ui.root = $('#quiz');
  ui.title = $('#modelTitle');
  ui.metaCount = $('#modelQuestions');
  ui.views = {
    start: $('#quizStart'),
    question: $('#quizQuestion'),
    finish: $('#quizFinish'),
  };
  ui.nameInput = $('#studentName');
  ui.sectionInput = $('#studentSection');
  ui.groupInput = $('#studentGroup');
  ui.nameError = $('#nameError');
  ui.resumeNote = $('#resumeNote');
  ui.signed = $('#signedIn');
  ui.signedName = $('#signedName');
  ui.signin = $('#googleSignIn');
  ui.googleSlot = $('#googleButton');
  ui.qLegend = $('#qText');
  ui.qOptions = $('#qOptions');
  ui.progressFill = $('#progressFill');
  ui.progressText = $('#progressText');
  ui.progressDone = $('#progressDone');
  ui.prevBtn = $('#prevBtn');
  ui.nextBtn = $('#nextBtn');
  ui.finishBtn = $('#finishBtn');
  ui.summary = $('#summary');
  ui.tally = $('#tally');
  ui.note = $('#quizNote');
  ui.passageBox = $('#passageBox');
  ui.passageText = $('#passageText');
  ui.shareBtn = $('#shareBtn');
  ui.shareStatus = $('#shareStatus');

  $('#startForm').addEventListener('submit', startAttempt);
  ui.prevBtn.addEventListener('click', () => {
    state.cursor = Math.max(0, state.cursor - 1);
    renderQuestion();
  });
  ui.nextBtn.addEventListener('click', () => {
    state.cursor = Math.min(state.model.questions.length - 1, state.cursor + 1);
    renderQuestion();
  });
  ui.finishBtn.addEventListener('click', finishAttempt);
  ui.shareBtn.addEventListener('click', shareResult);
  $('#restartBtn').addEventListener('click', restart);
}

async function boot() {
  bind();
  if (!state.modelId) {
    ui.title.textContent = 'النموذج غير محدّد';
    show('start');
    ui.nameInput.disabled = true;
    return;
  }
  try {
    state.model = await loadModel(state.modelId);
  } catch {
    ui.title.textContent = 'لم نجد هذا النموذج';
    ui.nameInput.disabled = true;
    show('start');
    return;
  }

  state.passages = await fetch(new URL(`../../data/passages/${encodeURIComponent(state.model.id || state.modelId)}.json`, import.meta.url))
    .then((response) => (response.ok ? response.json() : null))
    .catch(() => null);

  document.title = `${state.model.title} — المنار`;
  renderHead();
  safe(() => Remote.flush());
  mountGoogleSignIn();

  if (state.student) {
    const saved = Attempts.load(state.student.id, state.model.id);
    if (saved && saved.name) {
      state.attempt = saved;
      state.resumed = true;
      if (saved.finishedAt) {
        // Reopening a finished attempt shows the same grade it got the first time.
        const keys = await Keys.forModel(state.model.id).catch(() => null);
        state.keys = keys;
        state.grade = Keys.grade(keys, saved.answers, state.model.questions.length);
        renderFinish();
        return;
      }
      const next = state.model.questions.findIndex((_, index) => saved.answers[index] === undefined);
      state.cursor = next === -1 ? state.model.questions.length - 1 : next;
      renderQuestion();
      return;
    }
  }
  renderStart();
}

boot();
