#!/usr/bin/env node
/**
 * Link checker for the published dataset.
 *
 *   node tools/check-links.mjs            every model link resolves to a model file
 *   node tools/check-links.mjs --offline  same check (kept for the old command)
 *
 * Since the quiz moved inside the site, a "link" is no longer an outside URL:
 * it is `quiz.html?id=<id>`, and the thing to validate is that the id exists in
 * data/models/index.json, that its file is there, and that it actually holds
 * questions. The second half of the check greps the built site for any leftover
 * link to the old Google Forms.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { exams, batches = [] } = JSON.parse(
  fs.readFileSync(path.join(ROOT, 'assets/data/exams.json'), 'utf8'),
);
const { models } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/models/index.json'), 'utf8'));
const known = new Map(models.map((model) => [model.id, model]));

const ROUTE = /^quiz\.html\?id=([A-Za-z0-9-]+)$/;
const problems = [];
const seen = new Set();

const links = [
  ...exams.map((exam) => ({ label: `#${exam.n}`, url: exam.u })),
  ...batches.flatMap((batch) =>
    (batch.items ?? []).map((item) => ({ label: `${batch.id} #${item.n}`, url: item.u })),
  ),
];

console.log(`checking ${links.length} model links\n`);

for (const { label, url } of links) {
  if (!url) {
    problems.push(`${label} has no link`);
    continue;
  }
  const match = ROUTE.exec(url);
  if (!match) {
    problems.push(`${label} does not point at the in-site quiz: ${url}`);
    continue;
  }
  const id = match[1];
  if (seen.has(id)) problems.push(`${label} repeats model ${id}`);
  seen.add(id);

  const entry = known.get(id);
  if (!entry) {
    problems.push(`${label} points at a model that is not in the index: ${id}`);
    continue;
  }
  const file = path.join(ROOT, 'data', 'models', `${id}.json`);
  if (!fs.existsSync(file)) {
    problems.push(`${label} has no model file: ${id}.json`);
    continue;
  }
  try {
    const model = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!Array.isArray(model.questions) || model.questions.length === 0) {
      problems.push(`${label} has a model file with no questions: ${id}.json`);
    } else if (model.questions.some((q) => !q.q || !Array.isArray(q.o) || q.o.length === 0)) {
      problems.push(`${label} has a malformed question: ${id}.json`);
    }
  } catch (error) {
    problems.push(`${label} model file does not parse: ${id}.json (${error.message})`);
  }
}

/* No page may still send a student to the old forms. */
const built = fs
  .readdirSync(ROOT)
  .filter((file) => /\.(html|txt|xml|json)$/.test(file))
  .map((file) => path.join(ROOT, file))
  .concat(
    ['assets/js', 'assets/data'].flatMap((dir) =>
      fs
        .readdirSync(path.join(ROOT, dir))
        .filter((file) => /\.(js|json)$/.test(file))
        .map((file) => path.join(ROOT, dir, file)),
    ),
  );

const FORBIDDEN = /docs\.google\.com|forms\.gle/i;
for (const file of built) {
  if (FORBIDDEN.test(fs.readFileSync(file, 'utf8'))) {
    problems.push(`${path.relative(ROOT, file)} still links to the old Google Forms`);
  }
}

if (problems.length) {
  console.log('problems:');
  problems.forEach((message) => console.log(`  ! ${message}`));
  process.exit(1);
}

console.log(`structure: every link opens the in-site quiz, ${seen.size} models on disk`);
console.log('no page or data file links to the old Google Forms');
