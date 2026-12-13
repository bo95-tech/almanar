/**
 * «نتائجي» — the attempts this device has finished, newest first.
 * Everything comes from localStorage; there is no account and no network call.
 */
const NS = 'almanar:quiz:v1';

const read = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};

const rows = (() => {
  const value = read(`${NS}:results`, []);
  return Array.isArray(value) ? value : [];
})();

const list = document.getElementById('resultsList');
const empty = document.getElementById('resultsEmpty');

const formatDate = (iso) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
};

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

if (!rows.length) {
  empty.hidden = false;
} else {
  list.replaceChildren(
    ...rows.map((row) => {
      const item = el('a', 'result-row');
      item.href = `quiz.html?id=${encodeURIComponent(row.modelId)}`;

      const head = el('span', 'result-row__title', row.modelTitle || row.modelId);
      const meta = el('span', 'result-row__meta');
      const score =
        row.score === null || row.score === undefined
          ? 'بلا مفتاح — راجعته بنفسك'
          : `${row.score} من ${row.total}`;
      const wrongCount = Array.isArray(row.wrong) ? row.wrong.length : 0;
      const graded = row.score !== null && row.score !== undefined;
      meta.textContent = [
        [row.name, row.section, row.group].filter(Boolean).join(' · '),
        formatDate(row.finishedAt),
        score,
        graded ? (wrongCount ? `${wrongCount} خطأ` : 'لا أخطاء') : '',
      ]
        .filter(Boolean)
        .join(' · ');

      item.append(head, meta);
      return item;
    }),
  );
}
