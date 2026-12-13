/**
 * المنار — النتائج
 * ---------------------------------------------------------------------------
 * A Google Sheet plus this script is the whole backend:
 *
 *   POST  {kind:'attempt', token:INGEST, attempt:{…}}   → append a row + email
 *   POST  {kind:'key',     token:ADMIN,  model, keys}   → save the answer key
 *   GET   ?token=ADMIN                                  → {attempts, keys}
 *   GET   ?token=ADMIN|INGEST&mode=keys&model=<id>      → {keys}
 *   GET   …&callback=cb                                 → the same, as JSONP
 *
 * Two tokens, on purpose:
 *   INGEST  is public (it ships in the site) and can only append an attempt,
 *           and read the key of one model. It can never read results.
 *   ADMIN   never goes in the site. It is typed into admin.html by the teacher
 *           and is what reads the attempts and writes the keys.
 *
 * Set both below before deploying.
 */

var CONFIG = {
  ADMIN_TOKEN: 'CHANGE-ME-ADMIN',
  INGEST_TOKEN: 'CHANGE-ME-INGEST',
  ADMIN_EMAIL: 'www.bode95@gmail.com',
  ATTEMPTS_SHEET: 'النتائج',
  KEYS_SHEET: 'مفاتيح الإجابة',
};

var ATTEMPT_HEADERS = [
  'الوقت',
  'الاسم',
  'البريد',
  'رقم النموذج',
  'عنوان النموذج',
  'عدد الأسئلة',
  'أُجيب',
  'الدرجة',
  'الإجابات',
  'التقييم الذاتي',
  'الأخطاء',
];

/* -------------------------------------------------------------------------- */
/* Routing                                                                    */
/* -------------------------------------------------------------------------- */

function doPost(e) {
  var body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return out_({ ok: false, error: 'bad-json' });
  }

  if (body.kind === 'attempt') {
    if (body.token !== CONFIG.INGEST_TOKEN) return out_({ ok: false, error: 'forbidden' });
    var row = appendAttempt_(body.attempt || {});
    mailAttempt_(body.attempt || {}, row);
    return out_({ ok: true, row: row });
  }

  if (body.kind === 'key') {
    if (body.token !== CONFIG.ADMIN_TOKEN) return out_({ ok: false, error: 'forbidden' });
    saveKeys_(String(body.model || ''), body.keys || {});
    return out_({ ok: true });
  }

  return out_({ ok: false, error: 'unknown-kind' });
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  var isAdmin = p.token === CONFIG.ADMIN_TOKEN;
  var isIngest = p.token === CONFIG.INGEST_TOKEN;

  if (!isAdmin && !isIngest) return out_({ ok: false, error: 'forbidden' }, p.callback);

  // Grading happens here, in the Sheet, so the key never reaches the page.
  if (p.mode === 'grade' && p.model) {
    return out_(grade_(String(p.model), safeParse_(p.answers || '{}')), p.callback);
  }
  if (p.mode === 'keys' && p.model) {
    if (!isAdmin) return out_({ ok: false, error: 'forbidden' }, p.callback);
    return out_({ ok: true, keys: readKeys_(String(p.model)) }, p.callback);
  }
  if (!isAdmin) return out_({ ok: false, error: 'forbidden' }, p.callback);

  return out_({ ok: true, attempts: readAttempts_(), keys: readAllKeys_() }, p.callback);
}

/** JSON, or JSONP when a callback is asked for (the admin page is on GitHub Pages). */
function out_(data, callback) {
  var body = JSON.stringify(data);
  if (callback) {
    return ContentService.createTextOutput(callback + '(' + body + ');').setMimeType(
      ContentService.MimeType.JAVASCRIPT,
    );
  }
  return ContentService.createTextOutput(body).setMimeType(ContentService.MimeType.JSON);
}

/* -------------------------------------------------------------------------- */
/* Sheets                                                                     */
/* -------------------------------------------------------------------------- */

function sheet_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    sheet.appendRow(headers);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function attemptsSheet_() {
  return sheet_(CONFIG.ATTEMPTS_SHEET, ATTEMPT_HEADERS);
}

function keysSheet_() {
  return sheet_(CONFIG.KEYS_SHEET, ['رقم النموذج', 'السؤال', 'الاختيار الصحيح', 'آخر تحديث']);
}

function appendAttempt_(attempt) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = attemptsSheet_();
    var answers = attempt.answers || {};
    var marks = attempt.selfMarks || {};
    var total = Number(attempt.total || Object.keys(answers).length || 0);
    var graded = grade_(String(attempt.modelId || ''), answers, total);
    var score = graded.graded ? graded.score : null;
    var wrong = graded.wrong || [];

    var row = [
      new Date(),
      attempt.name || '',
      attempt.email || '',
      String(attempt.modelId || ''),
      attempt.modelTitle || '',
      total,
      Object.keys(answers).length,
      score === null ? '' : score,
      JSON.stringify(answers),
      JSON.stringify(marks),
      (wrong || []).join('، '),
    ];
    sheet.appendRow(row);
    return row;
  } finally {
    lock.releaseLock();
  }
}

function mailAttempt_(attempt, row) {
  try {
    var name = attempt.name || 'طالب';
    var title = attempt.modelTitle || ('النموذج ' + (attempt.modelId || ''));
    var score = row[7] === '' ? 'لم تُحدَّد مفاتيح هذا النموذج بعد' : row[7] + ' من ' + row[5];
    var wrong = row[10] ? 'الأسئلة الخطأ: ' + row[10] : 'لا أسئلة خطأ مسجّلة';
    var body = [
      'الاسم: ' + name,
      attempt.email ? 'البريد: ' + attempt.email : 'بلا بريد (دخول بالاسم فقط)',
      'النموذج: ' + title + ' (' + (attempt.modelId || '') + ')',
      'أُجيب: ' + row[6] + ' من ' + row[5],
      'الدرجة: ' + score,
      wrong,
      'الوقت: ' + new Date().toLocaleString('ar-EG'),
    ].join('\n');
    MailApp.sendEmail(CONFIG.ADMIN_EMAIL, 'نتيجة جديدة — ' + name + ' — ' + title, body);
  } catch (err) {
    // A failed mail must never fail the attempt: the row is already saved.
  }
}

/* -------------------------------------------------------------------------- */
/* Keys                                                                       */
/* -------------------------------------------------------------------------- */

function saveKeys_(model, keys) {
  if (!model) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = keysSheet_();
    var last = sheet.getLastRow();
    for (var r = last; r >= 2; r -= 1) {
      if (String(sheet.getRange(r, 1).getValue()) === model) sheet.deleteRow(r);
    }
    var now = new Date();
    var rows = [];
    Object.keys(keys)
      .sort(function (a, b) {
        return Number(a) - Number(b);
      })
      .forEach(function (question) {
        rows.push([model, Number(question) + 1, Number(keys[question]) + 1, now]);
      });
    if (rows.length) sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, 4).setValues(rows);
  } finally {
    lock.releaseLock();
  }
}

/**
 * The only place a score is computed. Returns graded:false when the model has no
 * key yet, so the site can fall back to the student's own marking instead of
 * inventing a number.
 */
function grade_(model, answers, total) {
  var keys = readKeys_(model);
  var count = Number(total || 0);
  if (!keys || !Object.keys(keys).length) {
    return { ok: true, graded: false, total: count, score: null, wrong: [] };
  }
  if (!count) {
    var highest = -1;
    Object.keys(keys).forEach(function (k) {
      highest = Math.max(highest, Number(k));
    });
    count = highest + 1;
  }
  var score = 0;
  var wrong = [];
  var answered = 0;
  for (var i = 0; i < count; i += 1) {
    var correct = keys[i];
    if (correct === undefined || correct === null || correct === '') continue;
    if (answers[i] === undefined || answers[i] === null || answers[i] === '') continue;
    answered += 1;
    if (Number(answers[i]) === Number(correct)) score += 1;
    else wrong.push(i + 1);
  }
  return { ok: true, graded: true, total: count, answered: answered, score: score, wrong: wrong };
}

function readKeys_(model) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.KEYS_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return {};
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getValues();
  var keys = {};
  values.forEach(function (row) {
    if (String(row[0]) !== model) return;
    var question = Number(row[1]) - 1;
    var option = Number(row[2]) - 1;
    if (question >= 0 && option >= 0) keys[question] = option;
  });
  return keys;
}

function readAllKeys_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.KEYS_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return {};
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getValues();
  var all = {};
  values.forEach(function (row) {
    var model = String(row[0]);
    var question = Number(row[1]) - 1;
    var option = Number(row[2]) - 1;
    if (!model || question < 0 || option < 0) return;
    if (!all[model]) all[model] = {};
    all[model][question] = option;
  });
  return all;
}

/* -------------------------------------------------------------------------- */
/* Reading attempts                                                           */
/* -------------------------------------------------------------------------- */

function readAttempts_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(CONFIG.ATTEMPTS_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var values = sheet.getRange(2, 1, sheet.getLastRow() - 1, ATTEMPT_HEADERS.length).getValues();
  return values
    .map(function (row) {
      return {
        at: row[0] instanceof Date ? row[0].toISOString() : String(row[0]),
        name: row[1],
        email: row[2],
        modelId: String(row[3]),
        modelTitle: row[4],
        total: Number(row[5]) || 0,
        answered: Number(row[6]) || 0,
        score: row[7] === '' ? null : Number(row[7]),
        answers: safeParse_(row[8]),
        selfMarks: safeParse_(row[9]),
        wrong: String(row[10] || ''),
      };
    })
    .reverse();
}

function safeParse_(value) {
  try {
    return JSON.parse(value || '{}');
  } catch (err) {
    return {};
  }
}
