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
  /** Fire-and-forget: a failed post never blocks the student. */
  push(attempt) {
    if (!this.enabled) return;
    safe(() => {
      fetch(CONFIG.sheetEndpoint, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(attempt),
        keepalive: true,
      });
    });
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
};

const ui = {};

function newAttempt(student) {
  return {
    version: 1,
    modelId: state.model.id,
    modelTitle: state.model.title,
    studentId: student.id,
    name: student.name,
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

function renderQuestion() {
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

function renderFinish() {
  const questions = state.model.questions;
  const answers = state.attempt.answers;
  const marks = state.attempt.selfMarks;

  ui.summary.replaceChildren(
    ...questions.map((question, index) => {
      const row = document.createElement('div');
      row.className = 'quiz-row';

      const q = document.createElement('p');
      q.className = 'quiz-row__q';
      // The question text already carries its number («1) ثوب : جسم»).
      q.textContent = question.q;

      const answer = document.createElement('p');
      answer.className = 'quiz-row__a';
      const chosen = answers[index];
      answer.append('إجابتك: ');
      const strong = document.createElement('b');
      strong.textContent = chosen === undefined ? 'لم تُجب' : question.o[chosen];
      answer.append(strong);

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

      row.append(q, answer, markRow);
      return row;
    }),
  );

  const values = Object.values(marks);
  const right = values.filter((v) => v === 'right').length;
  const wrong = values.filter((v) => v === 'wrong').length;
  const open = questions.length - right - wrong;
  ui.tally.innerHTML = `تقييمك لنفسك: <b>${right}</b> صحيح · <b>${wrong}</b> خطأ · ${open} بلا حكم`;
  show('finish');
}

/* -------------------------------------------------------------------------- */
/* Actions                                                                     */
/* -------------------------------------------------------------------------- */

function startAttempt(event) {
  event?.preventDefault();
  const name = ui.nameInput.value.replace(/\s+/g, ' ').trim();
  if (name.length < 3) {
    ui.nameError.hidden = false;
    ui.nameError.textContent = 'اكتب اسمك الكامل قبل أن تبدأ.';
    ui.nameInput.focus();
    return;
  }
  ui.nameError.hidden = true;

  const previous = state.attempt;
  const student = state.student
    ? Student.save({ ...state.student, name })
    : Student.save({ id: Student.deviceId(), name, provider: 'local' });
  state.student = student;

  // Keep the answers of the same student on the same model; a different name on
  // the same device starts a fresh attempt.
  if (previous && previous.name === name) {
    state.attempt = previous;
    state.attempt.studentId = student.id;
    state.attempt.name = name;
  } else {
    Attempts.clear(student.id, state.model.id);
    state.attempt = newAttempt(student);
  }
  save();

  const firstUnanswered = state.model.questions.findIndex((_, index) => state.attempt.answers[index] === undefined);
  state.cursor = firstUnanswered === -1 ? 0 : firstUnanswered;
  renderQuestion();
}

function finishAttempt() {
  state.attempt.finishedAt = state.attempt.finishedAt || new Date().toISOString();
  save();
  Remote.push(state.attempt);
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

  document.title = `${state.model.title} — المنار`;
  renderHead();
  mountGoogleSignIn();

  if (state.student) {
    const saved = Attempts.load(state.student.id, state.model.id);
    if (saved && saved.name) {
      state.attempt = saved;
      state.resumed = true;
      if (saved.finishedAt) {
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
