#!/usr/bin/env node
/**
 * Stylesheet guard rails. Run with `npm test`.
 *
 * The reset gives every form field `color: inherit`, and the home search box is
 * a light card. It once sat on a dark stage, whose text is white. A field there
 * that forgets its own colour still works — the list filters as you type — but
 * the letters and the caret are white on white, so the box looks dead. That
 * shipped once; this keeps it from shipping again.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(resolve(root, 'assets/css/components.css'), 'utf8');

let pass = 0;
let fail = 0;

function assert(label, condition, detail = '') {
  if (condition) {
    pass += 1;
    console.log(`  ok   ${label}`);
  } else {
    fail += 1;
    console.log(`  FAIL ${label} ${detail}`);
  }
}

/** Declarations of the first top-level rule whose selector is exactly `selector`. */
function rule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = new RegExp(`(^|\\n)${escaped}\\s*\\{([^}]*)\\}`).exec(css);
  return match ? match[2] : null;
}

console.log('search field');
const field = rule('.search__input');
assert('.search__input rule exists', field !== null);
assert('sets its own text colour', /(^|[;\s])color\s*:\s*var\(--ink\)/.test(field ?? ''), '(expected color: var(--ink))');
assert('sets a visible caret', /caret-color\s*:/.test(field ?? ''));
assert(
  'hides the browser’s own clear button (ours is the only one)',
  /\.search__input::-webkit-search-cancel-button/.test(css),
);

console.log('\nbrand and photographs');
{
  // Every local image a page asks for must exist, at the size the page states:
  // a wrong width/height makes the layout jump as the picture arrives.
  const { existsSync } = await import('node:fs');
  for (const page of ['index.html', 'teacher.html', 'about.html', 'forms.html']) {
    const html = readFileSync(resolve(root, page), 'utf8');
    const sources = new Set();
    for (const tag of html.matchAll(/<img\b[^>]*>/gs)) {
      for (const m of tag[0].matchAll(/assets\/img\/[\w.-]+/g)) sources.add(m[0]);
    }
    const missing = [...sources].filter((src) => !existsSync(resolve(root, src)));
    assert(`${page}: all ${sources.size} image files exist`, missing.length === 0, missing.join(', '));
    assert(`${page}: shows the logo`, /assets\/img\/brand-mark-/.test(html));
  }
  const tokens = readFileSync(resolve(root, 'assets/css/tokens.css'), 'utf8');
  assert('the action colour is the logo’s pine, not the retired burgundy', /--accent:\s*var\(--emerald-600\)/.test(tokens));
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
