#!/usr/bin/env node
/**
 * build-pages.mjs
 * ---------------------------------------------------------------------------
 * Everything a crawler or an AI assistant can read WITHOUT running JavaScript.
 *
 * The home page builds its 301 cards in the browser, so the HTML a crawler
 * receives names no form at all. Google renders JavaScript eventually; most AI
 * crawlers (GPTBot, ClaudeBot, PerplexityBot) never do. This script writes the
 * same list as plain files, from the dataset build-data.mjs just produced:
 *
 *   forms.html     every form title on one static page, each linking to its
 *                  card on the home page (#exam-N), with the shortlist marked
 *   llms-full.txt  llms.txt + the FAQ of every page + the full list of titles,
 *                  for assistants that want the whole site in one request
 *
 * It also stamps the Hijri year of the last update into the home page — Saudi
 * students search by it («تجميعات اللفظي 1448»), and it must never be typed by
 * hand or it will be a year stale every Muharram.
 *
 * Run after build-data.mjs:  npm run build
 * The page chrome (head, header, footer, icons) is taken from about.html, so
 * forms.html can never drift from the rest of the site.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const TEMPLATE = 'about.html';
const FAQ_PAGES = ['index.html', 'teacher.html', 'about.html'];

const PLURAL = new Intl.PluralRules('ar');
const NOUNS = {
  exam: { zero: 'نماذج', one: 'نموذج', two: 'نموذجان', few: 'نماذج', many: 'نموذجًا', other: 'نموذج' },
  section: { zero: 'أقسام', one: 'قسم', two: 'قسمان', few: 'أقسام', many: 'قسمًا', other: 'قسم' },
};
const noun = (n, unit) => NOUNS[unit][PLURAL.select(n)] || NOUNS[unit].other;

const escapeHtml = (text) =>
  String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function formatDate(iso) {
  return new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));
}

/** The Umm al-Qura (official Saudi) year a Gregorian date falls in. */
function hijriYear(iso) {
  const text = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', {
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${iso}T00:00:00Z`));
  const year = Number(text.replace(/\D/g, ''));
  return year > 1300 && year < 1700 ? year : null;
}

/** Replace exactly one match, or fail loudly: a silent miss ships a stale page. */
function swap(html, pattern, replacement, label) {
  if (!pattern.test(html)) throw new Error(`build-pages: could not find ${label} in ${TEMPLATE}`);
  return html.replace(pattern, replacement);
}

function writeIfChanged(file, next, label) {
  const target = path.join(ROOT, file);
  const before = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
  if (before === next) {
    console.log(`${label.padEnd(12)}: already current`);
    return;
  }
  fs.writeFileSync(target, next, 'utf8');
  console.log(`${label.padEnd(12)}: written`);
}

const graphOf = (html) => {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  const data = JSON.parse(match[1]);
  return data['@graph'] ?? [data];
};

/* -------------------------------------------------------------------------- */
/* forms.html                                                                  */
/* -------------------------------------------------------------------------- */

function buildFormsPage({ meta, exams, batches = [] }) {
  let html = read(TEMPLATE);

  // Wherever the site lives: the placeholder locally, the real origin once
  // set-site-url.mjs has stamped the template.
  const base = html.match(/<link rel="canonical" href="([^"]*)about\.html"/)?.[1];
  if (base == null) throw new Error('build-pages: about.html has no canonical link');

  const total = meta.total;
  const key = meta.priority;
  const updated = meta.updated ?? meta.generated ?? meta.builtAt;
  const examNoun = noun(total, 'exam');

  const title = `فهرس تجميعات اللفظي: عناوين ${total} ${examNoun} — الأستاذ محمد داود`;
  const description =
    `فهرس كامل بعناوين ${total} ${examNoun} من تجميعات اللفظي لاختبار القدرات العامة، إعداد الأستاذ محمد داود — مدرب القدرات` +
    (key ? `، مع تمييز ${key.count} ${noun(key.count, 'section')} هي «${key.label}» في اختبارات قياس.` : '.');

  html = swap(html, /<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>`, '<title>');
  html = swap(
    html,
    /(<meta\s+name="description"\s+content=")[^"]*(")/,
    `$1${escapeHtml(description)}$2`,
    'meta description',
  );
  html = swap(html, /(<link rel="canonical" href="[^"]*)about\.html"/, '$1forms.html"', 'canonical');
  html = swap(
    html,
    /(<link rel="alternate" hreflang="ar-sa" href="[^"]*)about\.html"/,
    '$1forms.html"',
    'hreflang ar-sa',
  );
  html = swap(
    html,
    /(<link rel="alternate" hreflang="x-default" href="[^"]*)about\.html"/,
    '$1forms.html"',
    'hreflang x-default',
  );
  html = swap(html, /(<meta property="og:url" content="[^"]*)about\.html"/, '$1forms.html"', 'og:url');
  html = swap(html, /(<meta property="og:type" content=")[^"]*(")/, '$1website$2', 'og:type');
  html = swap(
    html,
    /(<meta property="og:title" content=")[^"]*(")/,
    `$1${escapeHtml(`فهرس تجميعات اللفظي — ${total} ${examNoun} من إعداد الأستاذ محمد داود`)}$2`,
    'og:title',
  );
  html = swap(
    html,
    /(<meta\s+property="og:description"\s+content=")[^"]*(")/,
    `$1${escapeHtml(description)}$2`,
    'og:description',
  );
  // This page is not «عن المنصة»; it is reached from the footer and the home page.
  html = swap(
    html,
    /<a href="about\.html" aria-current="page">/,
    '<a href="about.html">',
    'the current nav item',
  );

  /* ---- structured data: reuse the template's Person and WebSite nodes ---- */

  const templateGraph = graphOf(html);
  const person = templateGraph.find((node) => node['@type'] === 'Person');
  const website = templateGraph.find((node) => node['@type'] === 'WebSite');
  if (!person || !website) throw new Error('build-pages: about.html lacks a Person or WebSite node');

  const graph = [
    person,
    website,
    {
      '@type': 'CollectionPage',
      '@id': `${base}forms.html#webpage`,
      url: `${base}forms.html`,
      name: title,
      description,
      isPartOf: { '@id': website['@id'] },
      about: { '@id': person['@id'] },
      author: { '@id': person['@id'] },
      breadcrumb: { '@id': `${base}forms.html#breadcrumb` },
      mainEntity: { '@id': `${base}forms.html#list` },
      inLanguage: 'ar-SA',
      dateModified: updated,
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${base}forms.html#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: base },
        { '@type': 'ListItem', position: 2, name: 'فهرس النماذج', item: `${base}forms.html` },
      ],
    },
    {
      '@type': 'ItemList',
      '@id': `${base}forms.html#list`,
      name: `نماذج تجميعات اللفظي — ${total} ${examNoun}`,
      numberOfItems: total,
      itemListOrder: 'https://schema.org/ItemListOrderAscending',
      itemListElement: exams.map((exam) => ({
        '@type': 'ListItem',
        position: exam.n,
        name: exam.t,
        url: `${base}#exam-${exam.n}`,
      })),
    },
  ];
  // One line per node keeps the file reviewable without 1500 lines of JSON.
  const ld = `{\n        "@context": "https://schema.org",\n        "@graph": [\n${graph
    .map((node) => `          ${JSON.stringify(node)}`)
    .join(',\n')}\n        ]\n      }`;
  html = swap(
    html,
    /(<script type="application\/ld\+json">)[\s\S]*?(<\/script>)/,
    (_m, open, close) => `${open}\n      ${ld}\n    ${close}`,
    'structured data',
  );

  /* ---- the list ----------------------------------------------------------- */

  const item = (exam) =>
    `              <li><a href="./#exam-${exam.n}"><b>${exam.n}</b><span class="index-list__title">${escapeHtml(
      exam.t,
    )}</span>${
      exam.p && key ? `<span class="index-list__key">${escapeHtml(key.label)}</span>` : ''
    }</a></li>`;

  const groups = meta.ranges
    .map((range) => {
      const rows = exams.filter((exam) => exam.n >= range.from && exam.n <= range.to);
      const id = `forms-${range.from}-${range.to}`;
      return `          <section class="index-group" aria-labelledby="${id}">
            <h2 id="${id}">النماذج <bdi dir="ltr" class="tnum">${range.from}–${range.to}</bdi></h2>
            <ol class="index-list">
${rows.map(item).join('\n')}
            </ol>
          </section>`;
    })
    .join('\n\n');

  // New batches keep their own numbering; each row links to its row in the box
  // on the home page (#new-<batch>-<n>).
  const batchGroups = batches
    .map((batch) => {
      const id = `forms-new-${batch.id}`;
      const rows = batch.items
        .map(
          (item) =>
            `              <li><a href="./#new-${batch.id}-${item.n}"><b>${item.n}</b><span class="index-list__title">${escapeHtml(
              item.t,
            )}</span>${item.f || item.u ? '' : '<span class="index-list__file">في الملف فقط</span>'}</a></li>`,
        )
        .join('\n');
      return `          <section class="index-group" aria-labelledby="${id}">
            <h2 id="${id}">${escapeHtml(batch.t)}${batch.tag ? ` — ${escapeHtml(batch.tag)}` : ''}</h2>
            <ol class="index-list">
${rows}
            </ol>
          </section>`;
    })
    .join('\n\n');

  const perForm = meta.questionsPerForm ?? 13;
  const qmin = meta.questionsMin ?? perForm;
  const qmax = meta.questionsMax ?? perForm;
  const perFormNote =
    qmin === qmax
      ? `لكل نموذج <span class="tnum">${perForm}</span> سؤالًا.`
      : `لكل نموذج غالبًا <span class="tnum">${perForm}</span> سؤالًا، ومن <span class="tnum">${qmin}</span> إلى <span class="tnum">${qmax}</span> في بعضها.`;

  const keyNote = key
    ? `
            ومن بينها <span class="tnum">${key.count}</span> ${noun(key.count, 'section')} تحمل شارة
            «${escapeHtml(key.label)}»: اختارها الأستاذ من متابعته لتجميعات السنوات السابقة لتكرار
            ورودها في اختبارات قياس.`
    : '';

  const main = `<main id="main">
      <div class="page-head on-stage">
        <div class="container">
          <nav class="breadcrumb" aria-label="مسار التنقل">
            <ol>
              <li><a href="./">الرئيسية</a></li>
              <li><span aria-current="page">فهرس النماذج</span></li>
            </ol>
          </nav>
          <h1>فهرس نماذج تجميعات اللفظي</h1>
          <p class="page-head__lead">
            عناوين النماذج كلها في صفحة واحدة: <span class="tnum">${total}</span> ${examNoun} من
            تجميعات اللفظي لاختبار القدرات العامة، من إعداد
            <a href="teacher.html">الأستاذ محمد داود</a> — مدرب القدرات.
          </p>
        </div>
      </div>

      <div class="section container">
        <div class="index">
          <p class="index-note">
            اضغط على أي عنوان لفتح بطاقته في <a href="./#exams">قائمة النماذج</a>، ومنها تبدأ
            الاختبار. ${perFormNote}${keyNote}
            آخر تحديث: <time datetime="${updated}">${formatDate(updated)}</time>.
          </p>

${batchGroups ? `${batchGroups}\n\n` : ''}          <!-- forms:start (generated by tools/build-pages.mjs — do not edit by hand) -->
${groups}
          <!-- forms:end -->
        </div>
      </div>
    </main>`;
  html = swap(html, /<main id="main">[\s\S]*?<\/main>/, () => main, '<main>');

  writeIfChanged('forms.html', html, 'forms.html');
}

/* -------------------------------------------------------------------------- */
/* llms-full.txt                                                               */
/* -------------------------------------------------------------------------- */

function buildLlmsFull({ meta, exams }) {
  const brief = read('llms.txt').trimEnd();
  const key = meta.priority;

  // The FAQ is taken from each page's own FAQPage markup, which the tests keep
  // identical to the visible answers — so it is never retyped here.
  const seen = new Set();
  const faq = [];
  for (const page of FAQ_PAGES) {
    const node = graphOf(read(page)).find((n) => n['@type'] === 'FAQPage');
    for (const q of node?.mainEntity ?? []) {
      if (seen.has(q.name)) continue;
      seen.add(q.name);
      faq.push(`### ${q.name}\n\n${q.acceptedAnswer.text}`);
    }
  }

  const list = exams
    .map((exam) => `- ${exam.n}. ${exam.t}${exam.p && key ? ` — ${key.label}` : ''}`)
    .join('\n');

  const text = `${brief}

## أسئلة شائعة

${faq.join('\n\n')}

## قائمة النماذج الكاملة

${meta.total} ${noun(meta.total, 'exam')} من تجميعات اللفظي بترتيب أرقامها.${
    key ? ` ما يحمل عبارة «${key.label}» هو من القائمة التي اختارها الأستاذ محمد داود.` : ''
  }

${list}
`;
  writeIfChanged('llms-full.txt', text, 'llms-full');
}

/* -------------------------------------------------------------------------- */
/* Hijri year on the home page                                                 */
/* -------------------------------------------------------------------------- */

function stampHijriYear(meta) {
  const updated = meta.updated ?? meta.generated;
  const year = updated ? hijriYear(updated) : null;
  if (!year) {
    console.log('hijri year  : skipped (no usable date)');
    return;
  }
  const file = path.join(ROOT, 'index.html');
  const before = fs.readFileSync(file, 'utf8');
  let html = before;
  for (const [pattern, label] of [
    [/(<title>[^<]*?)\d{4}(هـ)/, 'the <title>'],
    [/(<span[^>]*data-hijri[^>]*>[^<\d]*)\d{4}(هـ<\/span>)/, 'the hero stat'],
  ]) {
    if (!pattern.test(html)) {
      console.warn(`   ! Hijri year marker not found in index.html: ${label}`);
      continue;
    }
    html = html.replace(pattern, `$1${year}$2`);
  }
  if (html !== before) fs.writeFileSync(file, html, 'utf8');
  console.log(`hijri year  : ${year}${html === before ? ' (already current)' : ' stamped into index.html'}`);
}

/* -------------------------------------------------------------------------- */

const data = JSON.parse(read('assets/data/exams.json'));
stampHijriYear(data.meta);
buildFormsPage(data);
buildLlmsFull(data);
