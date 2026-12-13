#!/usr/bin/env node
/**
 * link-models.mjs
 * ---------------------------------------------------------------------------
 * Rewrites the two source exports so every model points at the in-site quiz
 * instead of an outside Google Form, and carries the question count read from
 * data/models/index.json.
 *
 * Run after tools/extract-models.mjs and before tools/build-data.mjs
 * (`npm run build` does both in that order). It is idempotent: running it twice
 * changes nothing, and it never invents a link — a model with no extracted
 * questions simply has no link.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE_DIR = path.join(ROOT, 'data', 'source');
const INDEX = path.join(ROOT, 'data', 'models', 'index.json');

const { models } = JSON.parse(fs.readFileSync(INDEX, 'utf8'));
const byId = new Map(models.map((model) => [model.id, model]));
const route = (id) => `quiz.html?id=${encodeURIComponent(id)}`;

let exams = 0;
let sections = 0;

/* ---- the numbered list ---------------------------------------------------- */
const formsFile = fs
  .readdirSync(SOURCE_DIR)
  .filter((file) => file.endsWith('.json'))
  .map((file) => path.join(SOURCE_DIR, file))
  .find((file) => {
    try {
      const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
      return Array.isArray(raw?.forms);
    } catch {
      return false;
    }
  });

if (!formsFile) throw new Error('no forms export found in data/source');

const formsExport = JSON.parse(fs.readFileSync(formsFile, 'utf8'));
formsExport.note = 'كل نموذج يُفتح داخل الموقع نفسه (quiz.html)، ولا روابط خارجية.';
formsExport.forms = formsExport.forms.map((row) => {
  const model = byId.get(String(row.section));
  const next = { section: row.section, title: row.title };
  if (model) {
    next.url = route(model.id);
    next.questions = model.q;
    exams += 1;
  }
  return next;
});
fs.writeFileSync(formsFile, `${JSON.stringify(formsExport, null, 2)}\n`, 'utf8');

/* ---- the new-sections batches -------------------------------------------- */
const batchesFile = path.join(SOURCE_DIR, 'batches.json');
const batchesExport = JSON.parse(fs.readFileSync(batchesFile, 'utf8'));
batchesExport.batches = batchesExport.batches.map((batch) => ({
  ...batch,
  sections: batch.sections.map((row) => {
    const model = byId.get(`${batch.id}-${row.n}`);
    const next = { n: row.n, title: row.title };
    if (model) {
      next.url = route(model.id);
      next.questions = model.q;
      sections += 1;
    }
    if (row.pending) next.pending = true;
    return next;
  }),
}));
fs.writeFileSync(batchesFile, `${JSON.stringify(batchesExport, null, 2)}\n`, 'utf8');

console.log(`linked       : ${exams} models in the numbered list, ${sections} in batches`);
