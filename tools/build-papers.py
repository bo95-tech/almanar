#!/usr/bin/env python3
"""يبني ملفات Word لنماذج «المنار»: نسخة الطالب ونسخة المعلّم.

    python3 tools/build-papers.py [--out /downloads/papers] [--no-split]

- نسخة الطالب: العنوان والأسئلة والخيارات فقط.
- نسخة المعلّم: نفس التنسيق + سطر «الإجابة: ........» بعد كل سؤال.
- إن وُجد مفتاح للنموذج في data/keys.json سُطّر الخيار الصحيح تلقائيًا
  (وفي نسخة المعلّم امتلأ سطر الإجابة)، فإعادة التوليد بعد إدخال المفاتيح كافية.
"""
import json
import re
import sys
import zipfile
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

ROOT = Path(__file__).resolve().parent.parent
FONT = 'Noto Naskh Arabic'
ARABIC_NUMBERS = str.maketrans('0123456789', '٠١٢٣٤٥٦٧٨٩')
OPTION_LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و']
PLACEHOLDER = 'الإجابة: ........'


def arabic_number(value):
    return str(value).translate(ARABIC_NUMBERS)


def strip_numbering(text):
    """يزيل الترقيم من بداية النص («1) » أو «أ) ») حتى لا يتكرر."""
    value = re.sub(r'^\s*\(?\d+\)?\s*[-.)]?\s*', '', str(text))
    value = re.sub(r'^\s*\(?\s*[أ-يa-zA-Z]\s*\)?\s*[)\-.]\s*', '', value)
    return value.strip()


def set_rtl(paragraph, right=True):
    ppr = paragraph._p.get_or_add_pPr()
    ppr.append(OxmlElement('w:bidi'))
    if right:
        paragraph.alignment = WD_ALIGN_PARAGRAPH.RIGHT


def style_run(run, size, bold=False, colour=None, underline=False):
    run.font.size = Pt(size)
    run.bold = bold
    run.underline = underline
    if colour:
        run.font.color.rgb = colour
    rpr = run._element.get_or_add_rPr()
    rpr.append(OxmlElement('w:rtl'))
    fonts = rpr.get_or_add_rFonts()
    for name in ('w:ascii', 'w:hAnsi', 'w:cs', 'w:eastAsia'):
        fonts.set(qn(name), FONT)


def new_document():
    doc = Document()
    normal = doc.styles['Normal']
    normal.font.name = FONT
    normal.font.size = Pt(12)
    rpr = normal.element.get_or_add_rPr()
    fonts = rpr.get_or_add_rFonts()
    for name in ('w:ascii', 'w:hAnsi', 'w:cs', 'w:eastAsia'):
        fonts.set(qn(name), FONT)
    rpr.append(OxmlElement('w:rtl'))

    section = doc.sections[0]
    section.page_width = Cm(21)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(2)
    section.bottom_margin = Cm(2)
    section.left_margin = Cm(1.8)
    section.right_margin = Cm(1.8)
    return doc


def para(doc, text='', size=12, bold=False, colour=None, space_after=4, underline=False, indent=0.0):
    paragraph = doc.add_paragraph()
    set_rtl(paragraph)
    paragraph.paragraph_format.space_after = Pt(space_after)
    paragraph.paragraph_format.space_before = Pt(0)
    paragraph.paragraph_format.line_spacing = 1.05
    if indent:
        paragraph.paragraph_format.right_indent = Cm(indent)
    if text:
        style_run(paragraph.add_run(text), size, bold=bold, colour=colour, underline=underline)
    return paragraph


def add_model(doc, model, keys, teacher, first=False):
    if not first:
        doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)

    para(doc, model['title'], size=16, bold=True, space_after=2)
    count = len(model['questions'])
    para(doc, f"عدد الأسئلة: {arabic_number(count)}", size=10, colour=RGBColor(0x66, 0x66, 0x66), space_after=10)

    for index, question in enumerate(model['questions']):
        number = arabic_number(index + 1)
        para(doc, f"{number}) {strip_numbering(question['q'])}", size=11.5, bold=True, space_after=3)
        correct = keys.get(str(index), keys.get(index)) if keys else None
        for option_index, option in enumerate(question['o']):
            letter = OPTION_LETTERS[option_index] if option_index < len(OPTION_LETTERS) else str(option_index + 1)
            text = strip_numbering(option)
            is_correct = correct is not None and int(correct) == option_index
            para(
                doc,
                f"{letter}) {text}",
                size=10.5,
                space_after=1,
                indent=0.6,
                underline=bool(is_correct),
                bold=bool(is_correct),
            )
        if teacher:
            if correct is not None and int(correct) < len(question['o']):
                letter = OPTION_LETTERS[int(correct)]
                answer = f"الإجابة: {letter}) {strip_numbering(question['o'][int(correct)])}"
            else:
                answer = PLACEHOLDER
            para(doc, answer, size=10.5, bold=True, colour=RGBColor(0x8a, 0x1c, 0x1c), space_after=8, indent=0.6)
        else:
            doc.paragraphs[-1].paragraph_format.space_after = Pt(8)

    para(doc, model['title'], size=8, colour=RGBColor(0x88, 0x88, 0x88), space_after=0)


def build(models, keys_by_model, teacher, out_path, note=None, single=None):
    doc = new_document()
    if note:
        para(doc, note, size=10, colour=RGBColor(0x8a, 0x1c, 0x1c), space_after=18)
    started = False
    for model in models:
        add_model(doc, model, keys_by_model.get(model['id'], {}), teacher, first=not started)
        started = True
    doc.save(out_path)
    slim(out_path)
    return out_path



def slim(path):
    """يحذف أجزاء قالب Word غير الضرورية (stylesWithEffects والتصغير) فيصغر الملف كثيرًا.

    الأجزاء المحذوفة اختيارية في OOXML، ويُحذف معها سطر العلاقة وإعلان النوع حتى
    يبقى الملف سليمًا في Word وLibreOffice.
    """
    path = Path(path)
    drop = {'word/stylesWithEffects.xml', 'docProps/thumbnail.jpeg'}
    tmp = path.with_suffix('.slim')
    with zipfile.ZipFile(path) as source, zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as target:
        for item in source.infolist():
            if item.filename in drop:
                continue
            data = source.read(item.filename)
            if item.filename == '[Content_Types].xml':
                text = data.decode('utf-8')
                text = re.sub(r'<Override[^>]*PartName="/word/stylesWithEffects\.xml"[^>]*/>', '', text)
                text = re.sub(r'<Override[^>]*PartName="/docProps/thumbnail\.jpeg"[^>]*/>', '', text)
                data = text.encode('utf-8')
            elif item.filename == 'word/_rels/document.xml.rels':
                text = data.decode('utf-8')
                text = re.sub(r'<Relationship[^>]*Target="stylesWithEffects\.xml"[^>]*/>', '', text)
                data = text.encode('utf-8')
            elif item.filename == '_rels/.rels':
                text = data.decode('utf-8')
                text = re.sub(r'<Relationship[^>]*Target="docProps/thumbnail\.jpeg"[^>]*/>', '', text)
                data = text.encode('utf-8')
            target.writestr(item, data)
    tmp.replace(path)
    return path


def main():
    out_dir = Path('/downloads/papers')
    split = True
    args = sys.argv[1:]
    for i, arg in enumerate(args):
        if arg == '--out':
            out_dir = Path(args[i + 1])
        if arg == '--no-split':
            split = False

    index = json.loads((ROOT / 'data/models/index.json').read_text(encoding='utf-8'))['models']
    keys_path = ROOT / 'data/keys.json'
    keys_by_model = json.loads(keys_path.read_text(encoding='utf-8')) if keys_path.exists() else {}
    models = []
    for entry in index:
        model = json.loads((ROOT / f"data/models/{entry['id']}.json").read_text(encoding='utf-8'))
        models.append(model)

    out_dir.mkdir(parents=True, exist_ok=True)
    note = (
        'نسخة المعلّم: الإجابات غير مُدخلة في البيانات بعد، فبعد كل سؤال سطر «الإجابة: ........» '
        'يُكتب فيه الخيار الصحيح (أ/ب/ج/د). وعند إدخال مفاتيح الإجابة في data/keys.json يُسطَّر '
        'الخيار الصحيح تلقائيًا ويُملأ السطر عند إعادة توليد الملف.'
    )
    files = {}
    files['questions'] = build(models, keys_by_model, False, out_dir / 'almanar-questions.docx')
    files['teacher'] = build(models, keys_by_model, True, out_dir / 'almanar-teacher.docx', note=note)

    if split:
        split_dir = out_dir / 'models'
        split_dir.mkdir(exist_ok=True)
        for model in models:
            build([model], keys_by_model, False, split_dir / f"{model['id']}-questions.docx")
            build([model], keys_by_model, True, split_dir / f"{model['id']}-teacher.docx", note=note)

    for name, path in files.items():
        print(f"{name}: {path} {path.stat().st_size / 1024 / 1024:.2f} MB")


if __name__ == '__main__':
    main()
