#!/usr/bin/env python3
"""أدوات الإجابات المقترحة — لا تلمس data/keys.json.

    python3 tools/suggest-answers.py batch --from 1 --count 5
    python3 tools/suggest-answers.py merge /tmp/answers.txt
    python3 tools/suggest-answers.py review --out /downloads/papers/review.docx
    python3 tools/suggest-answers.py stats
    python3 tools/suggest-answers.py export-keys --out /tmp/keys-candidate.json

صيغة أسطر الدمج، سطر لكل سؤال:
    <رقم النموذج> <رقم السؤال من 0> <رقم الخيار من 0> <high|medium|low>
والملف المقترح يُحفظ في data/suggested/answers.json، ولا يُكتب في data/keys.json إلا
بأمر export-keys ومراجعة الأستاذ.
"""
import json
import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

ROOT = Path(__file__).resolve().parent.parent
STORE = ROOT / 'data/suggested/answers.json'
LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و']


def strip_numbering(text):
    value = re.sub(r'^\s*\(?\d+\)?\s*[-.)]?\s*', '', str(text))
    return re.sub(r'^\s*\(?\s*[أ-يa-zA-Z]\s*\)?\s*[)\-.]\s*', '', value).strip()
CONFIDENCE = ('high', 'medium', 'low')
CONF_LABEL = {'high': 'عالية', 'medium': 'متوسطة', 'low': 'منخفضة'}


def load_index():
    return json.loads((ROOT / 'data/models/index.json').read_text(encoding='utf-8'))['models']


def load_model(model_id):
    return json.loads((ROOT / f'data/models/{model_id}.json').read_text(encoding='utf-8'))


def load_store():
    if STORE.exists():
        return json.loads(STORE.read_text(encoding='utf-8'))
    return {}


def save_store(store):
    STORE.parent.mkdir(parents=True, exist_ok=True)
    STORE.write_text(json.dumps(store, ensure_ascii=False, indent=1, sort_keys=True) + '\n', encoding='utf-8')


def load_passages():
    path = ROOT / 'data/suggested/passages.json'
    if path.exists():
        return json.loads(path.read_text(encoding='utf-8'))
    return {}


def cmd_batch(args):
    start = int(args[args.index('--from') + 1]) if '--from' in args else 1
    count = int(args[args.index('--count') + 1]) if '--count' in args else 5
    index = load_index()
    passages = load_passages()
    for entry in index[start - 1:start - 1 + count]:
        model = load_model(entry['id'])
        print(f"# model {entry['id']} | {model['title']}")
        for number, passage in enumerate(passages.get(entry['id'], []), start=1):
            print(f"@ passage {number}: {passage}")
        for i, q in enumerate(model['questions']):
            print(f"[{entry['id']} {i}] {q['q']}")
            for j, option in enumerate(q['o']):
                print(f"    {j}: {option}")
        print()


def cmd_merge(args):
    path = Path(args[args.index('merge') + 1])
    store = load_store()
    added = updated = skipped = 0
    for line in path.read_text(encoding='utf-8').splitlines():
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        parts = line.split()
        if len(parts) < 4:
            skipped += 1
            continue
        model_id, q_index, answer, confidence = parts[0], int(parts[1]), int(parts[2]), parts[3]
        if confidence not in CONFIDENCE:
            skipped += 1
            continue
        model = load_model(model_id)
        if q_index >= len(model['questions']) or answer >= len(model['questions'][q_index]['o']):
            skipped += 1
            continue
        bucket = store.setdefault(model_id, {})
        if str(q_index) in bucket:
            updated += 1
        else:
            added += 1
        bucket[str(q_index)] = {'a': answer, 'c': confidence}
    save_store(store)
    print(f'added {added}, updated {updated}, skipped {skipped}, models {len(store)}')


def cmd_stats(args):
    index = load_index()
    store = load_store()
    total = sum(len(load_model(entry['id'])['questions']) for entry in index)
    answered = sum(len(v) for v in store.values())
    counts = {c: 0 for c in CONFIDENCE}
    for bucket in store.values():
        for item in bucket.values():
            counts[item['c']] = counts.get(item['c'], 0) + 1
    print(f'questions total {total}')
    print(f'answered {answered} ({answered / total:.1%})')
    for c in CONFIDENCE:
        print(f'  {c}: {counts[c]}')


def cmd_export(args):
    out = Path(args[args.index('--out') + 1]) if '--out' in args else Path('/tmp/keys-candidate.json')
    store = load_store()
    keys = {model: {q: item['a'] for q, item in bucket.items()} for model, bucket in store.items()}
    out.write_text(json.dumps(keys, ensure_ascii=False, indent=1, sort_keys=True) + '\n', encoding='utf-8')
    print(f'wrote {out} with {sum(len(v) for v in keys.values())} answers — not applied to data/keys.json')


def rtl(paragraph):
    paragraph._p.get_or_add_pPr().append(OxmlElement('w:bidi'))
    paragraph.alignment = WD_ALIGN_PARAGRAPH.RIGHT


def styled(run, size=10.5, bold=False, colour=None):
    run.font.size = Pt(size)
    run.bold = bold
    if colour:
        run.font.color.rgb = colour
    rpr = run._element.get_or_add_rPr()
    rpr.append(OxmlElement('w:rtl'))
    fonts = rpr.get_or_add_rFonts()
    for name in ('w:ascii', 'w:hAnsi', 'w:cs', 'w:eastAsia'):
        fonts.set(qn(name), 'Noto Naskh Arabic')


def line(doc, text, size=10.5, bold=False, colour=None, after=2, indent=0.0):
    paragraph = doc.add_paragraph()
    rtl(paragraph)
    paragraph.paragraph_format.space_after = Pt(after)
    paragraph.paragraph_format.space_before = Pt(0)
    paragraph.paragraph_format.line_spacing = 1.05
    if indent:
        paragraph.paragraph_format.right_indent = Cm(indent)
    if text:
        styled(paragraph.add_run(text), size, bold, colour)
    return paragraph


def cmd_review(args):
    out = Path(args[args.index('--out') + 1]) if '--out' in args else Path('/downloads/papers/review.docx')
    store = load_store()
    doc = Document()
    normal = doc.styles['Normal']
    normal.font.name = 'Noto Naskh Arabic'
    normal.font.size = Pt(10.5)
    section = doc.sections[0]
    section.page_width, section.page_height = Cm(21), Cm(29.7)
    section.top_margin = section.bottom_margin = Cm(1.8)
    section.left_margin = section.right_margin = Cm(1.6)

    line(doc, 'مراجعة الإجابات المقترحة — المنار', size=16, bold=True, after=4)
    line(doc,
         'هذه إجابات آلية مقترحة، ليست مفتاحًا رسميًا. ضع علامة في خانة «✔» أمام كل إجابة توافق عليها، '
         'وإن خالفتها اكتب الحرف الصحيح في الخانة المجاورة. الأسئلة منخفضة الثقة مجموعة في آخر الملف.',
         size=9.5, colour=RGBColor(0x8a, 0x1c, 0x1c), after=10)

    low = []
    index = load_index()
    for entry in index:
        bucket = store.get(entry['id'])
        if not bucket:
            continue
        model = load_model(entry['id'])
        line(doc, model['title'], size=13, bold=True, after=4)
        for i, question in enumerate(model['questions']):
            item = bucket.get(str(i))
            if not item:
                continue
            answer = item['a']
            confidence = item['c']
            if confidence == 'low':
                low.append((model, i, question, item))
            mark = 'مقترحة: ' + LETTERS[answer]
            line(doc, f"{i + 1}) {strip_numbering(question['q'])}", size=10.5, bold=True, after=2)
            for j, option in enumerate(question['o']):
                prefix = '✓ ' if j == answer else '   '
                colour = RGBColor(0x0f, 0x6b, 0x4f) if j == answer else None
                line(doc, f"{prefix}{option}", size=10, indent=0.5, after=1, colour=colour, bold=(j == answer))
            line(doc, f"{mark} · الثقة: {CONF_LABEL[confidence]}    ✔ موافق: ........    ✎ الصحيح: ........",
                 size=9.5, indent=0.5, after=8, colour=RGBColor(0x66, 0x66, 0x66))

    if low:
        doc.add_paragraph().add_run().add_break()
        line(doc, 'أسئلة تحتاج مراجعة أولًا (ثقة منخفضة)', size=15, bold=True, after=6)
        for model, i, question, item in low:
            line(doc, f"{model['title']} — سؤال {i + 1}", size=10, bold=True, after=1,
                 colour=RGBColor(0x8a, 0x1c, 0x1c))
            line(doc, strip_numbering(question['q']), size=10, after=1)
            for j, option in enumerate(question['o']):
                prefix = '✓ ' if j == item['a'] else '   '
                line(doc, f"{prefix}{option}", size=9.5, indent=0.5, after=1)
            line(doc, '✔ موافق: ........    ✎ الصحيح: ........', size=9.5, indent=0.5, after=8,
                 colour=RGBColor(0x66, 0x66, 0x66))

    doc.save(out)
    print(f'wrote {out} ({out.stat().st_size / 1024:.0f} KB), low confidence {len(low)}')


def main():
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        return
    command = args[0]
    {'batch': cmd_batch, 'merge': cmd_merge, 'stats': cmd_stats,
     'export-keys': cmd_export, 'review': cmd_review}[command](args)


if __name__ == '__main__':
    main()
