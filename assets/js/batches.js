/**
 * «الجديد» — batches of new sections, behind a switch like «الأكثر تكرارًا».
 *
 * A batch (the sections collected from the 6 December exam changes, say) keeps
 * the numbering of its own Word file, 1…N, so it never joins the numbered list.
 * It gets its own switch in the bar under «النماذج», next to the shortlist's:
 * pressing it shows the batch in place of the list, as the same cards; pressing
 * it again — or touching a control of the list (search, status, groups, the
 * shortlist switch, the quick tiles) — brings the list back.
 *
 * `#new` in the address opens the first batch (the header link, a shared
 * link); `#new-<batch>` opens that one and `#new-<batch>-<n>` also lights one
 * card (forms.html links there).
 *
 * app.js is not involved: while a batch is shown, the section carries
 * `is-batch` and the stylesheet hides the list's own parts. Ticks live in their
 * own localStorage entry, and every storage call is wrapped, as in store.js.
 */

const KEY = 'almanar-qudurat:batches:v1';

const PLURAL = new Intl.PluralRules('ar');
const number = (n) => new Intl.NumberFormat('ar-EG-u-nu-latn').format(n);
const NOUNS = {
  question: {
    zero: () => 'لا أسئلة',
    one: () => 'سؤال واحد',
    two: () => 'سؤالان',
    few: (n) => `${number(n)} أسئلة`,
    many: (n) => `${number(n)} سؤالًا`,
    other: (n) => `${number(n)} سؤال`,
  },
  exam: {
    zero: () => 'لا نماذج',
    one: () => 'نموذج واحد',
    two: () => 'نموذجان',
    few: (n) => `${number(n)} نماذج`,
    many: (n) => `${number(n)} نموذجًا`,
    other: (n) => `${number(n)} نموذج`,
  },
};
const phrase = (n, unit) => (NOUNS[unit][PLURAL.select(n)] || NOUNS[unit].other)(n);

/* ---- ticks ------------------------------------------------------------------ */

let memory = {};
function readTicks() {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return memory;
  }
}
function setTick(batch, n, on) {
  const all = readTicks();
  const own = all[batch] && typeof all[batch] === 'object' ? all[batch] : {};
  if (on) own[n] = Date.now();
  else delete own[n];
  all[batch] = own;
  memory = all;
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* blocked storage: the tick lasts for this visit only */
  }
}
const ticked = (batch, n) => Boolean(readTicks()[batch]?.[n]);

/* ---- links ------------------------------------------------------------------ */

function isSafeUrl(value) {
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}
function formUrl(item) {
  const url = item.u || null;
  return url && isSafeUrl(url) ? url : null;
}
function shortUrl(item) {
  const url = formUrl(item);
  if (!url) return null;
  try {
    return new URL(url, location.href).href;
  } catch {
    return null;
  }
}

/* ---- markup ----------------------------------------------------------------- */

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === false || value == null) continue;
    if (name === 'class') node.className = value;
    else if (name === 'text') node.textContent = value;
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}
function icon(id, extra = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', `icon ${extra}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#${id}`);
  svg.append(use);
  return svg;
}

/** Everything on a card that depends on its tick. */
function paintCard(node, batch, item) {
  const done = ticked(batch.id, item.n);
  const name = `القسم ${number(item.n)} من الأقسام الجديدة`;
  node.classList.toggle('card--done', done);

  const toggle = node.querySelector('.card__toggle');
  const toggleText = done ? 'إلغاء تحديد الإنجاز' : 'تحديد كمُنجز';
  toggle.setAttribute('aria-pressed', String(done));
  toggle.setAttribute('aria-label', `${toggleText} — ${name}`);
  toggle.title = toggleText;

  const status = node.querySelector('[data-meta="status"]');
  status.hidden = !done;
  status.classList.toggle('card__status--done', done);
  status.querySelector('use').setAttribute('href', '#i-check');
  status.querySelector('[data-field="status"]').textContent = 'مُنجز';

  const cta = node.querySelector('a.card__cta');
  if (cta) {
    const verb = done ? 'أعد الاختبار' : 'ابدأ الاختبار';
    cta.querySelector('.card__cta-label').textContent = verb;
    cta.setAttribute('aria-label', `${verb} — ${name}: ${item.t}`);
  }
}

function buildCard(template, batch, item) {
  const node = template.content.firstElementChild.cloneNode(true);
  const url = formUrl(item);
  node.classList.add('card--new');
  node.id = `new-${batch.id}-${item.n}`;

  // «جديد 7» rather than «نموذج 7»: the main list has a نموذج 7 of its own.
  const numberNode = node.querySelector('.card__number');
  const digits = numberNode.querySelector('b');
  digits.textContent = number(item.n);
  numberNode.replaceChildren('جديد ', digits);

  node.querySelector('.card__title').textContent = item.t;
  node.querySelector('.card__fav')?.remove(); // favourites belong to the main list

  const meta = node.querySelector('.card__meta');
  const flag = meta.querySelector('[data-meta="key"]');
  if (item.v) {
    flag.hidden = false;
    flag.classList.add('card__key--verify');
    flag.title = 'إجابة هذا السؤال تحتاج تأكيدًا في اللجنة، ومكتوب ذلك تحت السؤال داخل النموذج';
    flag.querySelector('use').setAttribute('href', '#i-alert');
    flag.querySelector('[data-field="key"]').textContent =
      item.v === 1 ? 'إجابة تحتاج تأكيدًا' : `${number(item.v)} إجابات تحتاج تأكيدًا`;
  } else {
    flag.remove();
  }

  const questions = meta.querySelector('[data-meta="questions"]');
  if (url && item.q) questions.querySelector('[data-field="questions"]').textContent = phrase(item.q, 'question');
  else questions.remove();

  if (item.pd) {
    meta.querySelector('[data-meta="status"]').before(
      h('span', { class: 'card__pending' }, icon('i-clock'), h('span', { text: 'جارٍ تجميعه' })),
    );
  }

  const cta = node.querySelector('.card__cta');
  const copy = node.querySelector('.card__copy');
  if (url) {
    cta.href = url;
    cta.removeAttribute('target');
    cta.removeAttribute('rel');
    const opened = () => {
      if (ticked(batch.id, item.n)) return;
      setTick(batch.id, item.n, true);
      paintCard(node, batch, item);
      refreshTiles();
    };
    cta.addEventListener('click', opened);
    cta.addEventListener('auxclick', (event) => {
      if (event.button === 1) opened();
    });
    copy.setAttribute('aria-label', `نسخ رابط القسم ${number(item.n)} من الأقسام الجديدة`);
    copy.title = 'نسخ رابط النموذج';
    copy.addEventListener('click', async () => {
      const link = shortUrl(item);
      if (!link) return;
      try {
        await navigator.clipboard.writeText(link);
        copy.classList.add('is-copied');
        copy.title = 'نُسخ الرابط';
        setTimeout(() => {
          copy.classList.remove('is-copied');
          copy.title = 'نسخ رابط النموذج';
        }, 1600);
      } catch {
        window.prompt('انسخ الرابط:', link);
      }
    });
  } else {
    // A section kept for its number only: no form yet.
    cta.replaceWith(h('span', { class: 'btn btn--secondary card__cta', text: 'في الملف فقط' }));
    copy.remove();
    node.querySelector('.card__toggle').remove();
    node.dataset.broken = 'true';
  }

  node.querySelector('.card__toggle')?.addEventListener('click', () => {
    setTick(batch.id, item.n, !ticked(batch.id, item.n));
    paintCard(node, batch, item);
    refreshTiles();
  });

  if (url) paintCard(node, batch, item);
  else node.querySelector('[data-meta="status"]').hidden = true;
  return node;
}

/* ---- the switch ------------------------------------------------------------- */

const ui = { section: null, view: null, toggles: [], tiles: [], panels: new Map(), hint: null, count: null, active: null, batches: [] };

function forms(batch) {
  return batch.items.filter((i) => formUrl(i)).length;
}

/** The tile's line: what the set is, then — once started — what is left. */
function tileMeta(batch) {
  const live = batch.items.filter((i) => formUrl(i));
  const done = live.filter((i) => ticked(batch.id, i.n)).length;
  if (!done) return batch.blurb || `${phrase(live.length, 'exam')} جديدة`;
  if (done === live.length) return `أنجزتها كلها — ${phrase(live.length, 'exam')}`;
  return `بقي لك ${phrase(live.length - done, 'exam')} من ${number(live.length)}`;
}

function refreshTiles() {
  for (const tile of ui.tiles) {
    const batch = ui.batches.find((b) => b.id === tile.dataset.batch);
    if (batch) tile.querySelector('.tile__meta').textContent = tileMeta(batch);
  }
}

function paintSwitch() {
  const active = ui.batches.find((b) => b.id === ui.active) || null;
  ui.section.classList.toggle('is-batch', Boolean(active));
  ui.view.hidden = !active;
  for (const [id, panel] of ui.panels) panel.hidden = id !== ui.active;
  for (const tile of ui.tiles) {
    const on = tile.dataset.batch === ui.active;
    tile.setAttribute('aria-pressed', String(on));
    tile.querySelector('.tile__state').textContent = on ? 'معروضة الآن' : 'اعرضها';
  }
  for (const toggle of ui.toggles) {
    const on = toggle.dataset.batch === ui.active;
    const label = toggle.dataset.label;
    toggle.setAttribute('aria-pressed', String(on));
    toggle.setAttribute('aria-label', on ? `إخفاء ${label} والرجوع إلى كل النماذج` : `اعرض ${label} وحدها`);
  }
  ui.hint.hidden = !active;
  ui.count.hidden = !active;
  if (active) {
    ui.hint.textContent = `معروضة وحدها الآن بترقيم ملفها — اضغط «${active.label || active.t}» مرة أخرى للرجوع إلى كل النماذج.`;
    const n = forms(active);
    const words = phrase(n, 'exam');
    const digits = /^[\d,.]+/.exec(words)?.[0];
    ui.count.replaceChildren(
      ...(digits ? [h('b', { text: digits }), words.slice(digits.length)] : [words]),
      ` — ${active.t}`,
    );
  }
}

function setAddress(id) {
  const next = id ? (id === ui.batches[0]?.id ? '#new' : `#new-${id}`) : '';
  if (!id && !/^#new(?:-|$)/.test(location.hash)) return;
  if (location.hash === next) return;
  history.replaceState(null, '', `${location.pathname}${location.search}${next}`);
}

function bringIntoView() {
  const top = ui.section.getBoundingClientRect().top;
  if (top < 0 || top > window.innerHeight * 0.6) ui.section.scrollIntoView({ block: 'start' });
}

function show(id, { scroll = false } = {}) {
  ui.active = id;
  paintSwitch();
  setAddress(id);
  if (scroll) bringIntoView();
}

function hide() {
  if (!ui.active) return;
  ui.active = null;
  paintSwitch();
  setAddress(null);
}

/** `#new`, `#new-<batch>`, `#new-<batch>-<n>` → open (and light a card). */
function openFromAddress() {
  const match = /^#new(?:-([a-z0-9]+(?:-[a-z0-9]+)*?))?(?:-(\d+))?$/.exec(location.hash);
  if (!match) return false;
  const batch = ui.batches.find((b) => b.id === match[1]) || ui.batches[0];
  show(batch.id);
  const card = match[2] ? document.getElementById(`new-${batch.id}-${match[2]}`) : null;
  requestAnimationFrame(() => {
    if (card) {
      card.scrollIntoView({ block: 'center' });
      card.classList.remove('card--flash');
      void card.offsetWidth;
      card.classList.add('card--flash');
    } else {
      ui.section.scrollIntoView({ block: 'start' });
    }
  });
  return true;
}

/** Build the switches and the cards; returns true if any batch is shown. */
export function initBatches(batches) {
  const section = document.getElementById('exams');
  const view = document.getElementById('batchView');
  const keyToggle = document.getElementById('keyToggle');
  const keyHint = document.getElementById('keyHint');
  const resultCount = document.getElementById('resultCount');
  const template = document.getElementById('examCardTemplate');
  if (!section || !view || !keyToggle || !keyHint || !resultCount || !template) return false;
  if (!Array.isArray(batches)) return false;

  ui.batches = batches.filter((b) => b && b.id && b.t && Array.isArray(b.items) && b.items.some(formUrl));
  if (!ui.batches.length) return false;
  Object.assign(ui, { section, view });

  // One switch per batch, right after the shortlist's, in the same style —
  // and a tile beside the shortlist's tile at the top of the page.
  let after = keyToggle;
  const quick = document.querySelector('.quick__grid');
  let afterTile = document.getElementById('tileKey');
  for (const batch of ui.batches) {
    const label = batch.label || batch.tag || batch.t;
    const toggle = h(
      'button',
      { type: 'button', class: 'keybar__toggle keybar__toggle--new', 'aria-pressed': 'false', 'aria-controls': 'batchView', 'data-batch': batch.id, 'data-label': label },
      icon('i-spark'),
      h('span', { class: 'keybar__label', text: label }),
      h('span', { class: 'keybar__count tnum', text: number(forms(batch)) }),
    );
    toggle.addEventListener('click', () => {
      if (ui.active === batch.id) hide();
      else show(batch.id, { scroll: true });
    });
    after.after(toggle);
    after = toggle;
    ui.toggles.push(toggle);

    if (quick && afterTile) {
      const tile = h(
        'button',
        { type: 'button', class: 'tile tile--key tile--new', 'aria-pressed': 'false', 'aria-controls': 'batchView', 'data-batch': batch.id },
        h('span', { class: 'tile__icon', 'aria-hidden': 'true' }, icon('i-spark', 'icon--lg')),
        h('span', { class: 'tile__body' }, h('span', { class: 'tile__label', text: label }), h('span', { class: 'tile__meta' })),
        h('span', { class: 'tile__state', 'aria-hidden': 'true', text: 'اعرضها' }),
      );
      tile.addEventListener('click', () => {
        if (ui.active === batch.id) hide();
        else show(batch.id, { scroll: true });
      });
      afterTile.after(tile);
      afterTile = tile;
      ui.tiles.push(tile);
      quick.classList.add('quick__grid--new');
    }

    const items = batch.items.slice().sort((a, b) => a.n - b.n);
    const head = h(
      'div',
      { class: 'batch-head' },
      h('p', { class: 'batch-head__title' }, icon('i-spark'), h('b', { text: batch.t }), batch.tag ? h('span', { class: 'batch-head__tag', text: batch.tag }) : null),
      batch.blurb || batch.note
        ? h('p', { class: 'batch-head__note', text: [batch.blurb, batch.note].filter(Boolean).join(' ') })
        : null,
    );
    const grid = h('div', { class: 'grid' }, ...items.map((item) => buildCard(template, batch, item)));
    const panel = h('div', { class: 'batch-view__panel', 'data-batch': batch.id, hidden: true }, head, grid);
    view.append(panel);
    ui.panels.set(batch.id, panel);
  }

  ui.hint = h('p', { class: 'keybar__hint keybar__hint--new', hidden: true, role: 'status' });
  keyHint.after(ui.hint);
  ui.count = h('p', { class: 'result-count result-count--new', hidden: true });
  resultCount.after(ui.count);

  document.querySelectorAll('[data-new-link]').forEach((link) => {
    link.hidden = false;
    // Same address twice fires no hashchange: open it here as well.
    link.addEventListener('click', () => {
      if (location.hash === link.getAttribute('href')) requestAnimationFrame(openFromAddress);
    });
  });
  window.addEventListener('hashchange', openFromAddress);

  // Any control of the main list brings the list back. Captured on the
  // document so it runs before app.js acts on the same press.
  const listControls = '#keyToggle, #tileKey, #tileTodo, #tileFav, #rangeChips, #statusGroup, #resetAll, [data-reset-proxy], a[href="#exams"]';
  document.addEventListener(
    'click',
    (event) => {
      if (!ui.active) return;
      const control = event.target.closest(listControls);
      if (!control) return;
      // Already on the shortlist: its switch should show it, not switch it off.
      const keyOn = document.getElementById('keyToggle')?.getAttribute('aria-pressed') === 'true';
      hide();
      if (keyOn && (control.id === 'keyToggle' || control.id === 'tileKey')) {
        event.stopPropagation();
        if (control.id === 'tileKey') ui.section.scrollIntoView({ block: 'start' });
      }
    },
    true,
  );
  document.getElementById('searchInput')?.addEventListener('input', hide);
  document.getElementById('sortSelect')?.addEventListener('change', hide);

  refreshTiles();
  paintSwitch();
  openFromAddress();
  return true;
}
