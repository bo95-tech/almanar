#!/usr/bin/env python3
"""يستخرج نصوص القطع من نسخ الفورمات ويربط كل سؤال بقطعته.

    python3 tools/extract-passages.py [--cache /tmp/almanar-raw-forms]

المخرج: data/passages/<id>.json بالشكل
    {"passages": ["نص القطعة ١", ...], "map": {"0": 1, "1": 1, "2": 0, ...}}
حيث 1 و٢ أرقام القطع (تبدأ من ١) و٠ يعني لا قطعة لهذا السؤال.
كما يكتب نسخة مساعدة في data/suggested/passages.json للإجابات المقترحة.
"""
import glob
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / 'data/passages'
HELPER = ROOT / 'data/suggested/passages.json'
MIN_LEN = 300


def normalise_title(title):
    title = str(title).split('|')[0]
    title = re.sub(r'^الجديد[^:]*:\s*', '', title)
    title = title.replace('–', '—')
    return re.sub(r'\s+', ' ', title).strip()


def clean_text(text):
    text = re.sub(r'<br\s*/?>', '\n', str(text))
    text = re.sub(r'</div>\s*<div>', '\n', text)
    text = re.sub(r'<[^>]+>', '', text)
    text = text.replace('&nbsp;', ' ').replace('&amp;', '&')
    text = re.sub(r'[ \t]+', ' ', text)
    text = re.sub(r'\n{3,}', '\n\n', text)
    return text.strip()


def key_of(text):
    return re.sub(r'[^\w\u0600-\u06FF]+', '', text)[:120]


def strip_numbering(text):
    value = re.sub(r'^\s*\(?\d+\)?\s*[-.)]?\s*', '', str(text))
    return re.sub(r'^\s*\(?\s*[أ-يa-zA-Z]\s*\)?\s*[)\-.]\s*', '', value).strip()


def main():
    cache = Path(sys.argv[sys.argv.index('--cache') + 1]) if '--cache' in sys.argv else Path('/tmp/almanar-raw-forms')
    index = json.loads((ROOT / 'data/models/index.json').read_text(encoding='utf-8'))['models']
    by_title = {}
    for entry in index:
        model = json.loads((ROOT / f"data/models/{entry['id']}.json").read_text(encoding='utf-8'))
        by_title[normalise_title(model['title'])] = (entry['id'], model)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    helper = {}
    written = matched_questions = 0

    for path in sorted(glob.glob(str(cache / '*.html'))):
        raw = Path(path).read_text(encoding='utf-8', errors='ignore')
        found = re.search(r'FB_PUBLIC_LOAD_DATA_\s*=\s*(\[.*?\]);\s*</script>', raw, re.S)
        if not found:
            continue
        try:
            data = json.loads(found.group(1))
        except Exception:
            continue
        meta = data[1]
        model_id, model = by_title.get(normalise_title(meta[8]), (None, None))
        if not model_id:
            continue
        items = meta[1] or []

        # مرّر على البنود بالترتيب: كل وصف طويل قطعة، وكل بند فيه خيارات سؤال
        passages, seen, current = [], {}, None
        question_passage = {}
        for position, item in enumerate(items):
            if not isinstance(item, list) or len(item) < 5:
                continue
            description = item[2] if isinstance(item[2], str) else ''
            if len(description) >= MIN_LEN:
                text = clean_text(description)
                key = key_of(text)
                if key not in seen:
                    passages.append(text)
                    seen[key] = len(passages)
                current = seen[key]
            title = item[1] if isinstance(item[1], str) else ''
            if isinstance(item[4], list) and item[4]:
                question_passage[normalise_title(strip_numbering(title))[:80]] = current

        if not passages:
            continue

        mapping = {}
        for position, question in enumerate(model['questions']):
            text = normalise_title(strip_numbering(question['q']))[:80]
            number = question_passage.get(text)
            if number is None:
                # مطابقة مرنة: أول ٤٠ حرفًا
                for key, value in question_passage.items():
                    if key[:40] and key[:40] in text:
                        number = value
                        break
            if number:
                mapping[str(position)] = number
                matched_questions += 1

        payload = {'passages': passages, 'map': mapping}
        (OUT_DIR / f'{model_id}.json').write_text(json.dumps(payload, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
        helper[model_id] = passages
        written += 1

    HELPER.parent.mkdir(parents=True, exist_ok=True)
    HELPER.write_text(json.dumps(helper, ensure_ascii=False, indent=1, sort_keys=True) + '\n', encoding='utf-8')
    print(f'models written: {written} · questions linked to a passage: {matched_questions}')
    print(f'output: {OUT_DIR} · helper: {HELPER}')


if __name__ == '__main__':
    main()
