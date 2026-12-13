#!/usr/bin/env node
/**
 * extract-models.mjs
 * ---------------------------------------------------------------------------
 * Reads every public Google Form listed in the source export and writes one
 * normalised JSON file per model under data/models/, plus data/models/index.json.
 *
 * What comes out of a form page is FB_PUBLIC_LOAD_DATA_: the whole question list
 * and every option, readable without signing in. What does NOT come out is the
 * answer key — these forms are not quiz-mode, so there is none to read. The quiz
 * therefore never scores anything by itself; see assets/js/quiz.js.
 *
 * Polite by design: one request at a time, a pause between them, and every raw
 * page cached under CACHE so a re-run never asks Google twice.
 *
 *   node tools/extract-models.mjs [--refresh]
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = process.env.FORM_CACHE || '/tmp/almanar-raw-forms';
const OUT = path.join(ROOT, 'data', 'models');
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36';
const PAUSE_MS = 400;

const refresh = process.argv.includes('--refresh');
const argOf = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > -1 ? Number(process.argv[i + 1]) : fallback;
};
const from = argOf('--from', 0);
const count = argOf('--count', Number.POSITIVE_INFINITY);

/** The old owner's brand and name never reach the built site. */
const SCRUB = [
  /\s*[|—–-]\s*الزين في القدرات\s*/g,
  /الزين في القدرات/g,
  /الأستاذ\s*\/?\s*أحمد طلعت ربيع/g,
  /الأستاذ\s+أحمد طلعت/g,
  /أحمد طلعت ربيع/g,
  /أحمد طلعت/g,
];

const scrub = (text) => {
  if (!text) return '';
  let out = String(text);
  for (const pattern of SCRUB) out = out.replace(pattern, ' ');
  return out.replace(/\s{2,}/g, ' ').trim();
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function cached(url) {
  const key = crypto.createHash('sha1').update(url).digest('hex');
  return path.join(CACHE, `${key}.html`);
}

async function page(url) {
  fs.mkdirSync(CACHE, { recursive: true });
  const file = cached(url);
  if (!refresh && fs.existsSync(file) && fs.statSync(file).size > 1000) {
    return fs.readFileSync(file, 'utf8');
  }
  const res = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'ar,en;q=0.8' } });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const html = await res.text();
  fs.writeFileSync(file, html, 'utf8');
  await sleep(PAUSE_MS);
  return html;
}

function payload(html) {
  const m = html.match(/FB_PUBLIC_LOAD_DATA_\s*=\s*(.*?);\s*<\/script>/s);
  if (!m) return null;
  return JSON.parse(m[1]);
}

/** Every question, in order, with its options in order. */
function normalise(data) {
  const items = data?.[1]?.[1] ?? [];
  const questions = [];
  for (const item of items) {
    const type = item[3];
    // 0 short answer, 1 paragraph, 6 image/section text, 8 page break, 9/10 grids:
    // the site collects the student itself, so only choice questions survive.
    if (![2, 3, 4, 5].includes(type)) continue;
    const group = item[4]?.[0];
    const options = (group?.[1] ?? [])
      .map((opt) => scrub(Array.isArray(opt) ? opt[0] : opt))
      .filter(Boolean);
    const text = scrub(item[1]);
    if (!text || options.length === 0) continue;
    questions.push({ q: text, o: options });
  }
  return { title: scrub(data?.[1]?.[8] ?? ''), questions };
}

async function main() {
  const source = JSON.parse(
    fs.readFileSync(path.join(ROOT, 'data', 'source', 'روابط الفورمات 1-301.json'), 'utf8'),
  );
  const batchSource = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'source', 'batches.json'), 'utf8'));

  const jobs = [];
  for (const form of source.forms) {
    jobs.push({ id: String(form.section), kind: 'exam', n: form.section, title: form.title, url: form.url });
  }
  for (const batch of batchSource.batches) {
    for (const section of batch.sections) {
      jobs.push({
        id: `${batch.id}-${section.n}`,
        kind: 'batch',
        batch: batch.id,
        n: section.n,
        title: section.title,
        url: section.url,
      });
    }
  }

  fs.mkdirSync(OUT, { recursive: true });
  const index = [];
  let failures = 0;
  let totalQuestions = 0;

  const slice = jobs.slice(from, Number.isFinite(count) ? from + count : undefined);
  for (const [i, job] of slice.entries()) {
    process.stdout.write(`\r${i + 1}/${slice.length} ${job.id}`.padEnd(30));
    if (!job.url) {
      failures += 1;
      console.error(`\n  no url for ${job.id}`);
      continue;
    }
    try {
      const html = await page(job.url);
      const data = payload(html);
      if (!data) throw new Error('no FB_PUBLIC_LOAD_DATA_');
      const { title, questions } = normalise(data);
      if (questions.length === 0) throw new Error('no questions parsed');

      const record = {
        id: job.id,
        kind: job.kind,
        ...(job.batch ? { batch: job.batch } : {}),
        n: job.n,
        title: title || scrub(job.title),
        questions,
      };
      fs.writeFileSync(path.join(OUT, `${job.id}.json`), `${JSON.stringify(record)}\n`, 'utf8');
      index.push({
        id: job.id,
        kind: job.kind,
        ...(job.batch ? { batch: job.batch } : {}),
        n: job.n,
        title: record.title,
        q: questions.length,
      });
      totalQuestions += questions.length;
    } catch (error) {
      failures += 1;
      console.error(`\n  ${job.id}: ${error.message}`);
    }
  }

  const rebuilt = fs
    .readdirSync(OUT)
    .filter((file) => file.endsWith('.json') && file !== 'index.json')
    .map((file) => JSON.parse(fs.readFileSync(path.join(OUT, file), 'utf8')))
    .map((record) => ({
      id: record.id,
      kind: record.kind,
      ...(record.batch ? { batch: record.batch } : {}),
      n: record.n,
      title: record.title,
      q: record.questions.length,
    }));
  const index2 = rebuilt;
  index.length = 0;
  index.push(...index2);
  index.sort((a, b) => (a.kind === b.kind ? a.n - b.n : a.kind === 'exam' ? -1 : 1));
  fs.writeFileSync(path.join(OUT, 'index.json'), `${JSON.stringify({ models: index }, null, 0)}\n`, 'utf8');

  console.log(`\n\nmodels written : ${index.length}`);
  console.log(`questions      : ${totalQuestions}`);
  console.log(`failures       : ${failures}`);
  console.log(`index          : data/models/index.json`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
