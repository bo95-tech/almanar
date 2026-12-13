#!/usr/bin/env node
/**
 * build-data.mjs
 * ---------------------------------------------------------------------------
 * Reads the ORIGINAL, untouched source export in `data/source/` and produces a
 * clean, validated, compact runtime model at `assets/data/exams.json`.
 *
 * The source file is never modified. Re-run this script after replacing the
 * source export:
 *
 *     npm run build:data
 *
 * Every record is validated. Records with an unusable link are excluded from
 * the site (they are never rendered as an active exam) and reported here, so a
 * bad row can never break the page.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_DIR = path.join(ROOT, 'data', 'source');
const OUT_FILE = path.join(ROOT, 'assets', 'data', 'exams.json');
const REPORT_FILE = path.join(ROOT, 'data', 'build-report.json');
/** The teacher's shortlist of the sections that recur most in the real exam. */
const PRIORITY_FILE = path.join(SOURCE_DIR, 'priority.json');
/** Batches of new sections with their own numbering («الجديد في الأكثر تكرارًا»). */
const BATCHES_FILE = path.join(SOURCE_DIR, 'batches.json');
const EOL = '\n';

/* -------------------------------------------------------------------------- */
/* Arabic text normalisation — shared with the client (assets/js/normalize.js). */
/* Keep the two implementations in sync; the client re-uses the keys built here.*/
/* -------------------------------------------------------------------------- */

const DIACRITICS = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;

function normalizeArabic(input) {
  return String(input ?? '')
    .replace(DIACRITICS, '')
    .replace(/[آأإٱ]/g, 'ا') // آ أ إ ٱ -> ا
    .replace(/ة/g, 'ه') // ة -> ه
    .replace(/ى/g, 'ي') // ى -> ي
    .replace(/ؤ/g, 'و') // ؤ -> و
    .replace(/ئ/g, 'ي') // ئ -> ي
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)) // ٠-٩ -> 0-9
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Extra recall key: drop the definite article and leading conjunction. */
function stemKey(normalized) {
  return normalized
    .split(' ')
    .map((w) => {
      let s = w;
      if (s.length > 3 && s.startsWith('و')) s = s.slice(1); // و
      if (s.length > 4 && s.startsWith('ال')) s = s.slice(2); // ال
      return s;
    })
    .filter(Boolean)
    .join(' ');
}

/* -------------------------------------------------------------------------- */
/* Link validation                                                             */
/* -------------------------------------------------------------------------- */

const GOOGLE_FORM_RE =
  /^https:\/\/docs\.google\.com\/forms\/d\/e\/([A-Za-z0-9_-]{20,})\/viewform(?:\?.*)?$/;
const SHORT_RE = /^https:\/\/forms\.gle\/([A-Za-z0-9]{5,})$/;

/** The in-site quiz route every model now points at. */
const QUIZ_ROUTE_RE = /^quiz\.html\?id=[A-Za-z0-9-]+$/;

function safeHttpsUrl(value) {
  const raw = String(value ?? '');
  // A model opens the quiz on this site, so a same-site route is a valid link.
  if (QUIZ_ROUTE_RE.test(raw)) return raw;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' ? u.href : null;
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------------- */

/* -------------------------------------------------------------------------- */
/* Hero stat stamping                                                          */
/*                                                                             */
/* index.html ships with em-dash placeholders that the app fills in on boot.    */
/* On a phone that turns a one-line stats row into two lines and shifts the      */
/* whole page (measured CLS 0.079). Writing the real values into the markup at   */
/* build time removes the shift entirely, and means the hero states real numbers */
/* even before the script runs. The values match what app.js renders.            */
/* -------------------------------------------------------------------------- */

const arabicNumber = (n) => new Intl.NumberFormat('ar-EG-u-nu-latn').format(n);
const PLURAL = new Intl.PluralRules('ar');

const UNIT_NOUNS = {
  exam: { zero: 'نماذج', one: 'نموذج', two: 'نموذجان', few: 'نماذج', many: 'نموذجًا', other: 'نموذج' },
  question: { zero: 'أسئلة', one: 'سؤال', two: 'سؤالان', few: 'أسئلة', many: 'سؤالًا', other: 'سؤال' },
  section: { zero: 'أقسام', one: 'قسم', two: 'قسمان', few: 'أقسام', many: 'قسمًا', other: 'قسم' },
};

function unitNoun(n, unit) {
  const table = UNIT_NOUNS[unit];
  return table[PLURAL.select(n)] || table.other;
}

function formatDate(iso) {
  const date = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/** Replace the text inside one tag carrying a known data-* marker. */
function fillMarker(html, attr, value) {
  const pattern = new RegExp(
    `(<(?:b|span|time)[^>]*${attr}[^>]*>)([^<]*)(</(?:b|span|time)>)`,
  );
  if (!pattern.test(html)) {
    console.warn(`   ! marker not found in index.html: ${attr}`);
    return html;
  }
  return html.replace(pattern, (_m, open, _old, close) => `${open}${value}${close}`);
}

function stampHero(meta) {
  const file = path.join(ROOT, 'index.html');
  if (!fs.existsSync(file)) return;

  let html = fs.readFileSync(file, 'utf8');
  const before = html;

  html = fillMarker(html, 'data-stat="total"', arabicNumber(meta.total));
  // Followed by «اختبار» the noun is a construct (إضافة): «316 نموذجَ اختبارٍ» has no
  // tanwin, and a dual drops its nun.
  const examConstruct = unitNoun(meta.total, 'exam').replace(/ًا$/, '').replace(/ان$/, 'ا');
  html = fillMarker(html, 'data-unit="exam"', `${examConstruct} اختبار`);

  if (meta.totalQuestions) {
    html = fillMarker(html, 'data-stat="questions"', arabicNumber(meta.totalQuestions));
    html = fillMarker(html, 'data-unit="question"', unitNoun(meta.totalQuestions, 'question'));
  }

  if (meta.priority) {
    html = fillMarker(html, 'data-stat="priority"', arabicNumber(meta.priority.count));
    html = fillMarker(html, 'data-unit="priority"', meta.priority.label);
  }

  // «آخر تحديث» is the last time the content changed — a new forms export or a
  // revised shortlist, whichever is later.
  const updated = meta.updated ?? meta.generated;

  if (updated) {
    html = fillMarker(html, 'data-stat="updated"', formatDate(updated));
    // The machine-readable date sits on the same tag, in either attribute order.
    html = html.replace(/<time[^>]*data-stat="updated"[^>]*>/, (tag) =>
      /\bdatetime="/.test(tag)
        ? tag.replace(/\bdatetime="[^"]*"/, `datetime="${updated}"`)
        : tag.replace('<time', `<time datetime="${updated}"`),
    );
  }

  if (updated) {
    // Freshness signal for search engines and AI crawlers.
    html = html.replace(
      /("dateModified":\s*")[^"]*(")/,
      `$1${updated}$2`,
    );
  }

  if (html !== before) {
    fs.writeFileSync(file, html, 'utf8');
    console.log('hero        : stamped totals into index.html');
  } else {
    console.log('hero        : index.html already current');
  }
}

/**
 * The shortlist figure in running prose.
 *
 * The hero carries a data-* marker, but the same count is also written into
 * places a marker cannot reach: the meta description, the JSON-LD and the FAQ
 * copy on about.html. On these pages a number followed by «قسم» is always the
 * size of the shortlist, so that pairing is the anchor: the number (and the
 * noun, which has to agree with it) is rewritten wherever it appears, with or
 * without the <span class="tnum"> around it. tools/test-seo.mjs fails if a page
 * still states any other figure.
 */
const PRIORITY_FIGURE_PAGES = ['index.html', 'about.html'];
// قسمًا (either order of the tanwin) | قسمان | أقسام | قسم — spelled as escapes so
// the order of the combining mark cannot be changed by an editor.
const PRIORITY_FIGURE_RE =
  /\d+((?:<\/span>)?\s+)(?:قسم(?:ًا|اً)|قسمان|أقسام|قسم)(?![ء-ْ])/g;

function stampPriorityFigures(meta) {
  if (!meta.priority) return;
  const count = meta.priority.count;
  const phrase = (_m, gap) => `${count}${gap}${unitNoun(count, 'section')}`;

  for (const page of PRIORITY_FIGURE_PAGES) {
    const file = path.join(ROOT, page);
    if (!fs.existsSync(file)) continue;
    const before = fs.readFileSync(file, 'utf8');
    const html = before.replace(PRIORITY_FIGURE_RE, phrase);
    const mentions = (html.match(PRIORITY_FIGURE_RE) || []).length;
    if (html !== before) {
      fs.writeFileSync(file, html, 'utf8');
      console.log(`shortlist   : ${page} now states ${count} (${mentions} mentions)`);
    } else {
      console.log(`shortlist   : ${page} already current (${mentions} mentions)`);
    }
  }
}

/**
 * llms.txt — the plain-text brief that AI crawlers and assistants read
 * (llmstxt.org). It leads with the teacher, because the site is his: the
 * platform is one of the things he offers. Figures come from the dataset so
 * they can never drift; the site URL is stamped later by set-site-url.mjs.
 */
function writeLlmsTxt(meta) {
  const total = meta.total;
  const perForm = meta.questionsPerForm ?? 13;
  const questions = meta.totalQuestions ?? total * perForm;
  const qmin = meta.questionsMin ?? perForm;
  const qmax = meta.questionsMax ?? perForm;
  const varies = qmin !== qmax;
  const perFormLine = varies
    ? `- عدد أسئلة النموذج: ${perForm} في أغلب النماذج، ومن ${qmin} إلى ${qmax} في بعضها (بإجمالي ${questions} سؤالًا).`
    : `- عدد أسئلة كل نموذج: ${perForm} (بإجمالي ${questions} سؤالًا).`;
  const perFormEnglish = varies
    ? `mostly ${perForm} questions each, ${qmin} to ${qmax} in a few, ${questions} in total`
    : `${perForm} questions each, ${questions} in total`;
  const updated = meta.generated ?? meta.builtAt;
  const key = meta.priority;
  const keyNoun = key ? unitNoun(key.count, 'section') : '';
  // The shortlist is the thing that sets this site apart from a bare link
  // dump, so it is stated in the summary an assistant is most likely to quote.
  const keySummary = key
    ? ` ومن بينها ${key.count} ${keyNoun} هي «${key.label}» في اختبارات قياس.`
    : '';
  const keySection = key
    ? `
## ${key.label}

- ${key.count} ${keyNoun} من أصل ${total} صنّفها الأستاذ محمد داود على أنها ${key.label} في اختبارات قياس.${
        key.blurb ? `\n- ${key.blurb}` : ''
      }
- تُعرَض على الموقع بشارة على البطاقة، ولها مفتاح تصفية مستقل وشريط تقدّم خاص بها.
- رابط مباشر يفتح هذه الأقسام وحدها: __SITE_URL__?key=1
${key.updated ? `- آخر مراجعة للقائمة: ${key.updated}\n` : ''}`
    : '';

  const text = `# المنار — نماذج تجميعات اللفظي (Al-Manar — Qudurat verbal compilations)

> موقع «المنار» ينشر ${total} ${unitNoun(total, 'exam')} إلكترونيًا مجانيًا من تجميعات القسم اللفظي لاختبار القدرات العامة، من إعداد الأستاذ محمد داود — مدرّب القدرات. بلا تسجيل، وتقدّم الطالب محفوظ على جهازه وحده.${keySummary}

## عن الموقع

- الاسم: «المنار» — نماذج تجميعات القسم اللفظي من اختبار القدرات العامة.
- صاحب الموقع ومعدّ النماذج: الأستاذ محمد داود، مدرّب القدرات.
- النماذج مجانية بالكامل، ولا تحتاج إلى تسجيل دخول أو اشتراك.
- لكل نموذج غالبًا 13 سؤالًا، والعدد مكتوب على بطاقة كل نموذج.
- كل نموذج يُفتح داخل الموقع نفسه، ويكتب الطالب اسمه الكامل قبل السؤال الأول.
- الموقع لا يجمع أي بيانات عن الطلاب: الاسم والتقدّم والإجابات محفوظة على جهاز الطالب.

## الموقع

- عدد النماذج: ${total} ${unitNoun(total, 'exam')} إلكتروني مجاني من تجميعات اللفظي.
${perFormLine}
- بحث بالاسم أو بالرقم، وتصفية، ومتابعة تقدّم محفوظة على جهاز الطالب.${
    key ? `
- ${key.count} ${keyNoun} منها مُعلَّمة بأنها «${key.label}»، ولها مفتاح تصفية مستقل.` : ''
  }
- بدون تسجيل دخول.
- آخر تحديث للبيانات: ${updated}
${keySection}
## الصفحات

- [الأستاذ محمد داود](__SITE_URL__teacher.html): نبذة عنه، ومنهج الموقع، وأسئلة شائعة.
- [نماذج تجميعات اللفظي](__SITE_URL__): كل النماذج مع البحث والتصفية ومتابعة التقدّم.
- [فهرس النماذج](__SITE_URL__forms.html): عناوين النماذج كلها في صفحة واحدة ثابتة، مع تمييز «الأكثر تكرارًا».
- [عن المنصة](__SITE_URL__about.html): طريقة الاستخدام، وحلّ النموذج داخل الموقع، وأسئلة شائعة.
- [النسخة الكاملة لهذا الملف](__SITE_URL__llms-full.txt): هذا الملخّص مع الأسئلة الشائعة وقائمة عناوين النماذج كلها.

## ملاحظات

- اسم الموقع يُكتب «المنار» بدون تشكيل، ولا علاقة له بجهة أخرى تحمل اسمًا مشابهًا.
- «قياس» هو المركز الوطني للقياس؛ الموقع غير تابع له ولا معتمد منه.
- الموقع صفحة ثابتة بالكامل، وقائمة النماذج تُقرأ من ملف بيانات واحد داخل الموقع.

## English summary

Al-Manar ("المنار") is an Arabic-language study site that publishes ${total} free online practice
forms for the verbal section of Saudi Arabia's General Aptitude Test (Qudurat / GAT),
${perFormEnglish}. The forms are compiled by Muhammad Dawood (الأستاذ محمد داود), a Qudurat
trainer, and are taken inside the site itself: the student writes his full name, then answers
question by question. No sign-up is required, progress is stored in the student's own browser,
and the site is not
affiliated with, employed by or endorsed by the National Center for Assessment (Qiyas). Last
updated ${updated}.${
    key
      ? ` Of those, ${key.count} are flagged as the passages that recur most often in the real
exam ("${key.label}"); the site filters to them alone at ?key=1.`
      : ''
  }
`;

  fs.writeFileSync(path.join(ROOT, 'llms.txt'), text, 'utf8');
  console.log('llms.txt    : written from the dataset');
}

/**
 * sitemap.xml — regenerated on every build so <lastmod> can never drift from
 * the dataset, and so his portrait is offered to Google Images next to the
 * pages it appears on (an image sitemap is the only place a static site can
 * declare that link). The site URL is stamped later by set-site-url.mjs,
 * exactly as in llms.txt.
 */
function writeSitemap(meta) {
  const updated = meta.updated ?? meta.generated ?? meta.builtAt;
  const cover = {
    loc: '__SITE_URL__assets/img/og-cover.jpg',
    title: 'المنار — نماذج تجميعات اللفظي',
  };

  const pages = [
    { loc: '__SITE_URL__', changefreq: 'weekly', priority: '1.0', images: [cover] },
    {
      loc: '__SITE_URL__teacher.html',
      changefreq: 'monthly',
      priority: '0.9',
      images: [cover],
    },
    // Written by tools/build-pages.mjs: every form title as static HTML.
    { loc: '__SITE_URL__forms.html', changefreq: 'weekly', priority: '0.8', images: [] },
    { loc: '__SITE_URL__about.html', changefreq: 'monthly', priority: '0.5', images: [] },
  ];

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    '        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
  ];

  for (const page of pages) {
    lines.push('  <url>');
    lines.push(`    <loc>${page.loc}</loc>`);
    lines.push(`    <lastmod>${updated}</lastmod>`);
    lines.push(`    <changefreq>${page.changefreq}</changefreq>`);
    lines.push(`    <priority>${page.priority}</priority>`);
    for (const img of page.images) {
      lines.push('    <image:image>');
      lines.push(`      <image:loc>${img.loc}</image:loc>`);
      lines.push(`      <image:title>${escapeXml(img.title)}</image:title>`);
      lines.push('    </image:image>');
    }
    lines.push('  </url>');
  }
  lines.push('</urlset>');

  const xml = lines.join(EOL) + EOL;
  // A rebuild must never un-deploy the sitemap, so an already-stamped absolute
  // URL is kept instead of being reverted to the placeholder.
  const site = readStampedSiteUrl();
  const next = site ? xml.split('__SITE_URL__').join(site) : xml;

  const target = path.join(ROOT, 'sitemap.xml');
  const before = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  if (next === before) {
    console.log('sitemap.xml : already current');
    return;
  }
  fs.writeFileSync(target, next, 'utf8');
  console.log('sitemap.xml : written from the dataset');
}

/** The URL set-site-url.mjs stamped last, if this checkout has been deployed. */
function readStampedSiteUrl() {
  try {
    const raw = fs.readFileSync(path.join(ROOT, 'data', '.site-url'), 'utf8').trim();
    return /^https?:\/\/\S+$/.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

function escapeXml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* -------------------------------------------------------------------------- */
/* Priority shortlist                                                          */
/*                                                                             */
/* `data/source/priority.json` carries the section numbers the teacher marks as */
/* the ones that recur most in the real exam. It is a separate file on purpose: */
/* the forms export is a machine dump that gets replaced wholesale, while this   */
/* list is his editorial judgement and is revised on its own schedule. Updating  */
/* it is a one-file edit plus `npm run build:data` — never a code change.        */
/* -------------------------------------------------------------------------- */

const DEFAULT_PRIORITY_LABEL = 'الأكثر تكرارًا';

function readPriority() {
  const empty = { label: DEFAULT_PRIORITY_LABEL, blurb: null, updated: null, numbers: new Set() };
  if (!fs.existsSync(PRIORITY_FILE)) return empty;

  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(PRIORITY_FILE, 'utf8'));
  } catch (error) {
    // A malformed shortlist must not take the whole site down: the build
    // continues without it, loudly.
    console.warn(`   ! priority.json is not valid JSON — ignored (${error.message})`);
    return empty;
  }

  const listed = Array.isArray(raw?.sections) ? raw.sections : [];
  const numbers = new Set();
  for (const value of listed) {
    const n = Number(value);
    if (Number.isInteger(n) && n > 0) numbers.add(n);
  }

  return {
    label: typeof raw?.label === 'string' && raw.label.trim() ? raw.label.trim() : DEFAULT_PRIORITY_LABEL,
    blurb: typeof raw?.blurb === 'string' && raw.blurb.trim() ? raw.blurb.trim() : null,
    updated: typeof raw?.updated === 'string' ? raw.updated : null,
    numbers,
    listed: listed.length,
  };
}

/* -------------------------------------------------------------------------- */
/* New batches                                                                 */
/*                                                                             */
/* `data/source/batches.json` carries sections published apart from the main  */
/* numbered list — e.g. the sections collected from the 6 December exam        */
/* changes. Each batch keeps the numbering of its own Word file (1…N), so it is  */
/* never merged into `exams`: the home page shows it in its own box. A section  */
/* with no form yet (too few questions) is kept, without a link, so the box     */
/* numbers match the file.                                                     */
/* -------------------------------------------------------------------------- */

function readBatches(issues) {
  if (!fs.existsSync(BATCHES_FILE)) return [];
  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(BATCHES_FILE, 'utf8'));
  } catch (error) {
    console.warn(`   ! batches.json is not valid JSON — ignored (${error.message})`);
    return [];
  }
  const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
  const clean = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
  const out = [];
  for (const batch of Array.isArray(raw?.batches) ? raw.batches : []) {
    const id = String(batch?.id ?? '');
    const title = clean(batch?.title);
    if (!/^[a-z0-9-]+$/.test(id) || !title) {
      issues.push({ where: `batch ${id || '?'}`, reason: 'invalid-batch' });
      continue;
    }
    const seen = new Set();
    const items = [];
    for (const row of Array.isArray(batch.sections) ? batch.sections : []) {
      const where = `batch ${id} section ${row?.n ?? '?'}`;
      const n = Number(row?.n);
      const t = clean(row?.title);
      if (!Number.isInteger(n) || n <= 0 || !t || seen.has(n)) {
        issues.push({ where, reason: 'invalid-batch-section', value: row?.n });
        continue;
      }
      seen.add(n);
      const item = { n, t };
      if (row.url != null) {
        const canonical = safeHttpsUrl(row.url);
        if (!canonical) {
          issues.push({ where, reason: 'invalid-or-insecure-url', value: row.url });
          continue;
        }
        const formMatch = canonical.match(GOOGLE_FORM_RE);
        if (formMatch) item.f = formMatch[1];
        else item.u = canonical;
        const short = safeHttpsUrl(row.short);
        const shortMatch = short ? short.match(SHORT_RE) : null;
        if (shortMatch) item.s = shortMatch[1];
        else if (short) item.su = short;
        const q = Number(row.questions);
        if (Number.isInteger(q) && q > 0) item.q = q;
        const v = Number(row.verify);
        if (Number.isInteger(v) && v > 0) item.v = v;
      }
      if (row.pending) item.pd = 1;
      items.push(item);
    }
    if (!items.some((i) => i.f || i.u)) continue;
    items.sort((a, b) => a.n - b.n);
    out.push({
      id,
      t: title,
      label: clean(batch.label) || null,
      tag: clean(batch.tag) || null,
      blurb: clean(batch.blurb) || null,
      note: clean(batch.note) || null,
      date: ISO_DATE.test(batch.date || '') ? batch.date : null,
      updated: ISO_DATE.test(batch.updated || '') ? batch.updated : null,
      sections: items.length,
      items,
    });
  }
  return out;
}

function findSourceFile() {
  if (!fs.existsSync(SOURCE_DIR)) {
    throw new Error(`Source directory not found: ${SOURCE_DIR}`);
  }
  const candidates = fs
    .readdirSync(SOURCE_DIR)
    .filter((f) => f.toLowerCase().endsWith('.json'))
    .map((f) => path.join(SOURCE_DIR, f))
    // The priority shortlist and the new batches live here too, but neither is
    // a forms export.
    .filter((f) => f !== PRIORITY_FILE && f !== BATCHES_FILE);

  if (!candidates.length) {
    throw new Error(`No .json export found in ${SOURCE_DIR}`);
  }
  // Prefer the largest file — that is the full export.
  return candidates.sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
}

function main() {
  const sourceFile = findSourceFile();
  const raw = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
  const priority = readPriority();

  const sourceForms = Array.isArray(raw) ? raw : raw.forms;
  if (!Array.isArray(sourceForms)) {
    throw new Error('Source JSON has no "forms" array.');
  }

  const exams = [];
  const issues = [];
  const seenUrl = new Map();
  const seenNumber = new Map();
  // Most forms hold the export's usual count; one that differs (a revised or a
  // new section) carries its own as «questions», and its card states it.
  const perFormDefault = Number(raw?.questions_per_form) || null;

  for (const [index, row] of sourceForms.entries()) {
    const where = `#${index} (section ${row?.section ?? '?'})`;

    const number = Number(row?.section);
    if (!Number.isInteger(number) || number <= 0) {
      issues.push({ where, reason: 'invalid-section-number', value: row?.section });
      continue;
    }

    const title = String(row?.title ?? '').replace(/\s+/g, ' ').trim();
    if (!title) {
      issues.push({ where, reason: 'missing-title' });
      continue;
    }

    const canonical = safeHttpsUrl(row?.url);
    if (!canonical) {
      issues.push({ where, reason: 'invalid-or-insecure-url', value: row?.url });
      continue;
    }

    const short = safeHttpsUrl(row?.short);

    // Store the Google Form id when the URL is canonical — it keeps the payload
    // small. Anything else is kept verbatim (still https-validated).
    const formMatch = canonical.match(GOOGLE_FORM_RE);
    const shortMatch = short ? short.match(SHORT_RE) : null;

    if (seenNumber.has(number)) {
      issues.push({ where, reason: 'duplicate-section-number', value: number });
      continue;
    }
    seenNumber.set(number, true);

    if (seenUrl.has(canonical)) {
      issues.push({
        where,
        reason: 'duplicate-url',
        value: `also used by section ${seenUrl.get(canonical)}`,
      });
      continue;
    }
    seenUrl.set(canonical, number);

    const norm = normalizeArabic(title);
    const stem = stemKey(norm);

    const record = { n: number, t: title, k: stem === norm ? norm : `${norm} ${stem}` };
    if (formMatch) record.f = formMatch[1];
    else record.u = canonical;
    if (shortMatch) record.s = shortMatch[1];
    else if (short) record.su = short;
    // One flag byte rather than a second array the client would have to join.
    if (priority.numbers.has(number)) record.p = 1;
    const q = Number(row?.questions);
    if (Number.isInteger(q) && q > 0 && q !== perFormDefault) record.q = q;

    exams.push(record);
  }

  exams.sort((a, b) => a.n - b.n);

  const batches = readBatches(issues);

  const numbers = exams.map((e) => e.n);
  const min = numbers.length ? Math.min(...numbers) : 0;
  const max = numbers.length ? Math.max(...numbers) : 0;

  // Contiguous batches of 50, derived from the real numbering — not invented.
  const BATCH = 50;
  const ranges = [];
  for (let start = Math.floor((min - 1) / BATCH) * BATCH + 1; start <= max; start += BATCH) {
    const end = Math.min(start + BATCH - 1, max);
    const count = numbers.filter((n) => n >= start && n <= end).length;
    if (count > 0) ranges.push({ from: start, to: end, count });
  }

  // A short trailing batch (e.g. "301–301") is noise as its own chip — fold it
  // into the previous one so the quick-jump chips stay evenly weighted.
  if (ranges.length > 1) {
    const tail = ranges[ranges.length - 1];
    if (tail.count <= BATCH / 4) {
      const prev = ranges[ranges.length - 2];
      prev.to = tail.to;
      prev.count += tail.count;
      ranges.pop();
    }
  }

  const questionsPerForm = perFormDefault;
  const counts = questionsPerForm ? exams.map((e) => e.q ?? questionsPerForm) : [];

  // A number on the shortlist that no published form answers to is a typo in
  // the shortlist, not a reason to fail: it is dropped and reported.
  const published = new Set(exams.map((e) => e.n));
  const priorityUnknown = [...priority.numbers].filter((n) => !published.has(n)).sort((a, b) => a - b);
  const priorityCount = exams.filter((e) => e.p).length;

  // The content last changed when the export was produced or when the shortlist
  // was revised, whichever came later. ISO dates sort as plain strings.
  const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
  const contentDates = [
    raw?.generated,
    priorityCount ? priority.updated : null,
    ...batches.map((b) => b.updated),
  ].filter(
    (d) => typeof d === 'string' && ISO_DATE.test(d),
  );
  const lastUpdated = contentDates.length ? contentDates.sort().at(-1) : null;

  const payload = {
    meta: {
      // The brand is always written without harakat, whatever the export
      // happens to contain.
      project: typeof raw?.project === 'string' ? raw.project.replace(/[ً-ْ]/g, '') : null,
      teacher: raw?.teacher ?? null,
      generated: raw?.generated ?? null,
      updated: lastUpdated,
      note: raw?.note ?? null,
      questionsPerForm,
      total: exams.length,
      totalQuestions: counts.length ? counts.reduce((sum, n) => sum + n, 0) : null,
      questionsMin: counts.length ? Math.min(...counts) : null,
      questionsMax: counts.length ? Math.max(...counts) : null,
      first: min,
      last: max,
      ranges,
      priority: priorityCount
        ? {
            label: priority.label,
            blurb: priority.blurb,
            count: priorityCount,
            updated: priority.updated,
          }
        : null,
      builtAt: new Date().toISOString().slice(0, 10),
    },
    exams,
    batches,
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, JSON.stringify(payload), 'utf8');

  stampHero(payload.meta);
  stampPriorityFigures(payload.meta);
  writeLlmsTxt(payload.meta);
  writeSitemap(payload.meta);

  const report = {
    sourceFile: path.relative(ROOT, sourceFile).replace(/\\/g, '/'),
    sourceRecords: sourceForms.length,
    published: exams.length,
    excluded: issues.length,
    issues,
    priority: {
      label: priority.label,
      listed: priority.listed ?? 0,
      flagged: priorityCount,
      unknown: priorityUnknown,
    },
    batches: batches.map((b) => ({
      id: b.id,
      title: b.t,
      sections: b.sections,
      forms: b.items.filter((i) => i.f || i.u).length,
    })),
    outputBytes: fs.statSync(OUT_FILE).size,
    ranges,
  };
  fs.writeFileSync(REPORT_FILE, JSON.stringify(report, null, 2), 'utf8');

  console.log(`source      : ${report.sourceFile}`);
  console.log(`records     : ${sourceForms.length}`);
  console.log(`published   : ${exams.length}`);
  console.log(`excluded    : ${issues.length}`);
  for (const i of issues) console.log(`   ! ${i.where} — ${i.reason} ${i.value ?? ''}`);
  console.log(`priority    : ${priorityCount} flagged "${priority.label}"`);
  for (const n of priorityUnknown) console.log(`   ! priority ${n} — no published form with that number`);
  for (const b of report.batches) console.log(`batch       : ${b.id} «${b.title}» — ${b.forms} forms / ${b.sections} sections`);
  console.log(`ranges      : ${ranges.map((r) => `${r.from}-${r.to}(${r.count})`).join(' ')}`);
  console.log(`output      : assets/data/exams.json  (${(report.outputBytes / 1024).toFixed(1)} KB)`);

  if (exams.length === 0) {
    console.error('FAILED: no publishable exams were produced.');
    process.exit(1);
  }
}

main();
