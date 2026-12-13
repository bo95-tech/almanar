# المنار — بوابة نماذج تجميعات اللفظي

موقع ثابت بالكامل يجمع نماذج **تجميعات اللفظي** للأستاذ **محمد داود** في صفحة واحدة،
مع بحث فوري بالاسم أو بالرقم، وتصفية، ومتابعة تقدّم محفوظة على جهاز الطالب.

**لا يوجد خادم، ولا قاعدة بيانات، ولا عملية بناء (build) مطلوبة للنشر.**
الملفات المرفوعة هي الموقع نفسه.

---

## هذه النسخة: «المنار» — ما تغيّر، وما ينتظر صاحبه

نسخة معاد بناؤها من موقع `elzain-fe-el-qudrat/ahmed` (تصميمه وهيكله ونماذجه كما هي)
باسم **«المنار»** و**الأستاذ محمد داود**. ما تغيّر:

- اسم الموقع والمعلّم في كل الصفحات، والوسوم، وOpen Graph، وبيانات JSON-LD، و`README`،
  و`llms.txt`، وصفحة 404، وملفّات البيانات، و`site.webmanifest`.
- حُذفت صور المعلّم كلها (البورتريه، والوقوف، والمكتب، وقاعة التدريب، والصور الجماعية)،
  وحُذف قسم «من قاعة التدريب» من الصفحتين، وحُذفت صور المصدر من `data/source/`.
  وحلّ محلّها شعار «المنار» في إطار الصفحة الشخصية (`brand-portrait-*`).
- حُذفت بيانات التواصل القديمة (واتساب، هاتف، فيسبوك) من كل الصفحات ومن `llms.txt`
  و`sitemap.xml`. لا يوجد في الموقع رقم أو حساب حتى يزوّدنا صاحبه برقمه.
- حُذفت الادّعاءات الشخصية القديمة (المدرسة، «خبير قياس»، ورش المعلمين، الخبرة)،
  واستُبدلت بوصف الموقع نفسه: ٣١٦ نموذجًا، و١٥٨ قسمًا هي الأكثر تكرارًا.
- أُعيد توليد صور الهوية (`npm run build:brand`) من قوالب HTML في `tools/brand/`،
  وحُذفت أدوات الصور القديمة (`build-photos.py`, `build-brand.py`, `hero-phone.html`).

**ما ينتظر صاحبه قبل النشر:**

1. رقم الواتساب أو حساب التواصل الذي يريده للاستفسار عن كلمة مرور النماذج.
2. قرار بشأن النماذج نفسها: روابط Google Forms هي نماذج المعلّم الأصلي، وكل نموذج يطلب
   كلمة مرور يعرفها هو. إن أراد نماذج باسمه فعليه نماذجه الخاصة.
3. رابط النشر (`node tools/set-site-url.mjs https://<user>.github.io/<repo>/`، ويشغّله
   سير العمل تلقائيًا على GitHub Pages).

---

## Quick start

```bash
npm start           # preview at http://127.0.0.1:4173 (PORT=5177 npm start to change)
npm run verify      # rebuild data + run tests + validate every link
```

There is nothing to install — every script is plain Node (>= 18) with zero dependencies.

---

## How it is put together

```
index.html              the portal: his banner as the first screen + search, quick access,
                        filters, the exam grid fifty forms at a time
teacher.html            الأستاذ — the teacher's profile page (Person / ProfilePage / FAQ schema)
about.html              عن المنصة — how to use the site, FAQ (FAQPage schema)
forms.html              GENERATED — every form title as static HTML (ItemList schema), for
                        crawlers and AI assistants that never run JavaScript
llms.txt                GENERATED — plain-text brief for AI assistants (llmstxt.org)
llms-full.txt           GENERATED — llms.txt + every page's FAQ + the full list of titles
sitemap.xml             GENERATED — pages + <lastmod> + the cover image, for image search
robots.txt              allows search engines and AI crawlers by name
404.html                fully self-contained (no external CSS/JS/images at all)

assets/
  css/tokens.css        design tokens: brand palette, type scale, spacing, radii, motion
  css/base.css          font faces, reset, typography, layout primitives, a11y
  css/components.css    every component
  js/search.js          Arabic-aware search (normalisation, ranking, highlighting)
  js/store.js           device-local progress (localStorage, fully guarded)
  js/app.js             state -> URL -> render; card building; filters; sheet
  js/ui.js              theme toggle + mobile nav (shared by all pages)
  fonts/                IBM Plex Sans Arabic, self-hosted and subset (tools/build-fonts.md)
  img/                  the logo (brand-mark-*), the generated brand artwork
                        (brand-lockup-*, brand-portrait-*, brand-avatar-*, hero-banner-*,
                        og-cover.jpg), favicons
  data/exams.json       GENERATED — do not edit by hand

data/
  source/               the original, untouched export (the single source of truth)
  build-report.json     GENERATED — what was published and what was excluded

tools/
  build-data.mjs        source export  ->  assets/data/exams.json
  build-pages.mjs       exams.json  ->  forms.html, llms-full.txt, Hijri year in index.html
  test-search.mjs       search + dataset tests (npm test)
  test-store.mjs        progress store tests (npm test)
  test-seo.mjs          structured data, FAQ parity, sitemap, robots, llms.txt (npm test)
  test-ui.mjs           stylesheet guard rails: the search field keeps its own text colour (npm test)
  check-links.mjs       link validation, offline or over the network
  set-site-url.mjs      stamps the real site URL into canonical/OG/sitemap
  serve.mjs             zero-dependency local preview server
  build-brand-assets.mjs  hero banners, OG cover, logo lockup, the arch artwork and the
                        avatar -> assets/img (npm run build:brand; needs headless Chrome
                        and ImageMagick — the outputs are committed, so it is not part
                        of the deploy)
  brand/                the HTML/CSS templates that artwork is drawn from
  build-fonts.md        how to refetch and re-subset the fonts
```

### Why no framework

The site is one screen over ~300 records. Vanilla ES modules ship about **13 KB of
JavaScript**; React + a bundler would have cost roughly ten times that, plus a build
step that can break a deployment. Everything is loaded as plain static files with
**relative** paths, so the site works identically at
`user.github.io/repo/`, at `user.github.io/`, and on a custom domain.

---

## Updating the exam list

1. Export the new list and drop it into `data/source/` (replacing the old `.json`).
   The original file is never modified by any script.
2. Run the pipeline:

   ```bash
   npm run verify
   ```

   `build-data.mjs` validates every record and prints what it published and what it
   excluded. A record with a missing title, a non-https URL, a duplicate number or a
   duplicate link is **left out of the site entirely** rather than rendered as a
   broken exam. `data/build-report.json` lists any exclusions.
3. Commit. The GitHub Actions workflow rebuilds and redeploys automatically.

The source schema currently in use:

```json
{
  "project": "…", "teacher": "…", "questions_per_form": 13,
  "count": 316, "generated": "YYYY-MM-DD",
  "forms": [{ "section": 1, "title": "…", "short": "https://forms.gle/…",
              "url": "https://docs.google.com/forms/d/e/…/viewform" }]
}
```

A form whose question count differs from `questions_per_form` carries its own
`"questions": 9`; its card states that count, `meta.totalQuestions` is the real sum and
`meta.questionsMin` / `meta.questionsMax` the range, and every sentence about «13 سؤالًا»
says «غالبًا» (most forms) once the counts vary.

**2026-11-23 — the developed crash course («الأقسام الأكثر تكرارا»).** 61 sections
were revised there; each got a new form that replaced the old one at the same number (the old
forms are in the Drive subfolder «قديم», untouched), and sections **302–316** were added. The
file keeps its name «روابط الفورمات 1-301.json» — `build-data.mjs` reads the largest export in
`data/source/` whatever it is called.

`build-data.mjs` tolerates a bare array of forms too, and keeps any URL that is valid
https even if it is not a Google Forms link.

### Updating «الأكثر تكرارًا» (the most-repeated shortlist)

The sections the teacher marks as recurring most often in the real exam live in their
own file, **`data/source/priority.json`** — separate from the forms export, because the
export is a machine dump that gets replaced wholesale while this list is his editorial
judgement and is revised on its own schedule.

```json
{
  "label": "الأكثر تكرارًا",
  "blurb": "…shown on the quick-access tile…",
  "updated": "YYYY-MM-DD",
  "sections": [1, 2, 3, 5, 8]
}
```

Edit `sections` (and bump `updated`), then:

```bash
npm run build:data
```

That is the whole procedure — **no code change is involved.** The build stamps `p: 1`
on each matching record, writes `meta.priority` into `assets/data/exams.json`, restates
the figure in the hero, `llms.txt` and the structured data, and reports in
`data/build-report.json`:

- `priority.flagged` — how many were actually matched,
- `priority.unknown` — numbers on the list that no published form answers to. These are
  dropped rather than failing the build, and are printed during the build so a typo in
  the shortlist is visible immediately.

Three things follow from the same build, so none of them is edited by hand:

- **The figure in running prose.** The count also appears where a `data-*` marker cannot
  reach — the meta description, the JSON-LD and the FAQ copy on `about.html`. The build
  rewrites every «N قسمًا» on `index.html` and `about.html` (the noun is re-agreed with
  the number), and `npm test` fails if any page still states a different figure.
- **«آخر تحديث».** `meta.updated` is the later of the export's `generated` date and the
  shortlist's `updated` date; the hero, `dateModified` and the sitemap's `<lastmod>` use
  it, so revising the list alone moves the date.
- **Numbers ahead of the export.** The teacher's list may name sections whose forms are
  not published yet (302–310 in the 2026-10-23 list, all published on 2026-11-23 with
  311–316 added to the list). Leave such numbers in `sections`: they are reported under
  `priority.unknown`, the site counts only what a student can open, and they light up on
  their own the day the new export lands in `data/source/`.

What the site does with the flag:

| Where | What appears |
| --- | --- |
| Hero | a fourth figure, «143 الأكثر تكرارًا» |
| Quick access | a full-width tile that switches the filter on |
| Toolbar | a toggle above the range chips, combinable with search, status and range |
| Card | an accent pill in the meta row and a persistent accent edge |
| Progress | a second track counting the shortlist on its own |
| Sort | «الأكثر تكرارًا أولًا» |
| URL | `?key=1` — a shareable link straight to the shortlist |

Deleting `priority.json` is a supported state: `meta.priority` becomes `null` and every
one of those affordances hides itself rather than showing an empty promise.

### New batches — «الأكثر تكرارًا الجديد»

Sections published apart from the numbered list (the first is «الأقسام الجديدة بتاريخ ٦
ديسمبر», 24 sections / 23 forms) live in **`data/source/batches.json`**. Each batch keeps
the numbering of its own Word file (1…N), so it never joins `exams` and never shares a
number or a progress tick with the main list. `build-data.mjs` validates it into `batches`
in `exams.json`, and `assets/js/batches.js` gives each batch:

- a **switch** next to «الأكثر تكرارًا» in the bar under «النماذج», in the same style
  (its `label`, e.g. «الأكثر تكرارًا الجديد ٦ ديسمبر», and its form count), and a **tile**
  beside the shortlist's tile at the top of the page;
- pressing either shows the batch **in place of the list**, as the same cards («جديد 7»
  instead of «نموذج 7»); pressing again — or any control of the list: search, status,
  groups, the shortlist switch, the quick tiles — brings the list back. While shown, the
  section carries `is-batch` and the stylesheet hides the list's parts; app.js is not
  involved;
- `#new` opens it (the «الجديد» header link), `#new-<id>-<n>` also lights one card
  (`forms.html` links there);
- its own «مُنجز» ticks in localStorage (`almanar-qudurat:batches:v1`).

| Field (per section) | Meaning |
|---|---|
| `n`, `title` | the number and name as in the batch's Word file |
| `url`, `short` | the form; leave both out for a section with no form yet (shown «في الملف فقط») |
| `questions`, `verify` | questions in the form; how many carry «إجابة تحتاج تأكيدًا» |
| `pending` | «جارٍ تجميعه» — the section is still being collected |

To add a batch, append it to `batches` and run `npm run build`. The batch's `updated` date
counts as a content update (the hero date and `dateModified` follow it). The 6 December
file is generated from the forms' data by `المنار/_أدوات/الأقسام الجديدة 6 ديسمبر/gen_batches.py`.

### Checking that the forms are still live

```bash
npm run check:links              # probes all 316 URLs (slow, hits Google)
npm run check:links -- --limit 25
```

This is deliberately **not** part of CI — 300 outbound requests get rate-limited.
Run it manually after a data update.

---

## Deploying to GitHub Pages

### The automatic path (recommended)

1. Push this folder to a GitHub repository.
2. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
   Do this *before* the first run — see the troubleshooting note below.
3. Push to `main`. `.github/workflows/deploy.yml` will:
   rebuild the dataset → run the tests → validate the links →
   **stamp the real Pages URL** into the canonical/OG/sitemap tags →
   add `.nojekyll` → deploy.

Nothing else needs configuring; `actions/configure-pages` reports the real URL, so
the same workflow is correct for a project page, a user page or a custom domain.

#### If the build fails at "Configure Pages"

```
Error: Get Pages site failed. Please verify that the repository has Pages
enabled and configured to build using GitHub Actions.
Error: HttpError: Not Found
```

This means Pages has never been turned on for the repository, so there is no Pages
site for the action to look up. It is a repository setting, not a problem with the
site or the build.

**Fix:** *Settings → Pages → Build and deployment → Source: **GitHub Actions***, then
re-run the workflow (Actions → the failed run → *Re-run all jobs*).

The workflow already tries to avoid this on its own:

- `configure-pages` is called with `enablement: true`, which creates the Pages site
  via the API when it is missing. That needs Actions to have write access —
  *Settings → Actions → General → Workflow permissions* must be
  **Read and write permissions**, otherwise the API call is rejected.
- The step is marked `continue-on-error`, and the next step derives the
  conventional URL (`https://<owner>.github.io/<repo>/`, or the domain root for an
  `<owner>.github.io` repository) so the metadata is still stamped correctly.

Note that only *this* step is tolerant. The actual `deploy-pages` step at the end
still requires Pages to be enabled — there is no way around the one-time setting.

### The manual path (deploy from a branch)

This also works — the site needs no build — but run this once first so the
absolute URLs in the metadata are correct:

```bash
npm run set-url -- https://your-name.github.io/your-repo/
```

Then set **Settings → Pages → Source: Deploy from a branch**, pick the branch and
the root folder. `.nojekyll` is already committed, which matters here: without it
Jekyll would drop files and choke on the Arabic filenames under `data/source/`.

> If you skip `set-url`, a small inline script repairs `canonical` and `og:url` in
> the browser, but crawlers that do not run JavaScript read the raw HTML — so run it
> before sharing the link anywhere.

---

## Design system

Tokens live in `assets/css/tokens.css`. The palette was sampled from the logo:

| Role | Light | Dark |
| --- | --- | --- |
| Pine (structure, and the one action colour) | `#013d28` / `#0a583b` | `#1a7d59` on `#061c14` |
| Ink (text) | `#10271e` | `#eef4f0` |
| Gold (accent: numbers, completion, focus) | `#a87c08` / `#dea20e` | `#e6bf55` |
| Paper | `#f8f5ee` / `#ffffff` | `#061c14` / `#0c2b20` |

**The stage and the paper.** The logo is deep pine and gold on white, so the pages are
built the same way: the page heads, the photo gallery, the contact band and the footer
stand on the pine stage (`--stage-bg`, the same in both themes, written on with the
`--on-pine*` inks so it cannot flip with the theme toggle), and everything a student
works with — the home hero, search results, cards, filters — stays on paper. Gold is a
rim, a hairline or a figure (`--metal`, `--hairline`), never a surface. The eight-point
star lattice (`--lattice`) is the one ornament; it is masked to the side the portrait stands on so
it never sits behind body copy.

Rules the implementation follows:

- **Pine green is the one action colour; gold is an accent, never a surface.** Both
  are sampled from the logo. On the exam cards, where «ابدأ الاختبار» repeats
  hundreds of times, the button is a green *tint* that fills solid on hover, so the
  grid stays calm.
- **Minimum body size is 15px, minimum metadata size is 13px.** Nothing smaller.
- **Every text colour meets WCAG AA (4.5:1)** against its own background, verified in
  both themes.
- **Light is the default for every visitor**, whatever their operating system is set to.
  Dark is opt-in only, through the header toggle, and the choice is remembered.
- **The logo is drawn for white.** Its symbol is cut out of the artwork with a
  transparent background (`assets/img/brand-mark-*.webp`) and sits straight on the
  light header; on the dark header and on the pine footer it gets a white tile,
  because its greens would vanish there.
- **The site's copy of the logo has no palm and crossed swords.** That is the state
  emblem, which the Saudi Ministry of Commerce bars from commercial use; the owner
  supplied a version of the logo without it (`data/source/brand/logo-source.png`).

---

## Behaviour worth knowing

**Search** (`assets/js/search.js`) folds alef/hamza variants, ta-marbuta,
alef-maqsura, diacritics and tatweel, and both Arabic-Indic and Latin digits. The
definite article and a leading «و» are indexed as extra stems, so «زلازل» finds
«الزلازل والسكري». A pure number addresses a form directly. If a strict pass finds
nothing, a second pass tolerates a one-character typo. Matches are highlighted on
the original Arabic title via an index map, so folded characters still highlight
correctly.

**State lives in the URL.** `?q=…&range=…&status=…&sort=…&page=…` — any view can be shared,
and the back button works. `#exam-47` deep-links to a specific form, turning to the
page it is on.

**Progress is device-local.** «مُنجز», «المفضلة» and «آخر ما فتحت» are stored in
`localStorage` only (`assets/js/store.js`). Nothing is ever sent anywhere. Every
storage call is wrapped, so a private window or blocked site data keeps working in
memory instead of throwing. Stored data is sanitised on read, changes are written
immediately when the tab is hidden, and a second open tab picks up changes through
the `storage` event instead of overwriting them. `tools/test-store.mjs` covers all of it.

**How "done" gets recorded.** Opening a form *is* doing it: any link that opens one
(«ابدأ الاختبار» on a card, the «ابدأ/تابع» tile, the random tile, including a
middle-click) marks it done immediately. A toast confirms it with an «تراجع» undo; if
the form's tab came to the front, the toast is held until the student returns, so it
is seen. The round checkbox on each card toggles the mark by hand at any time.

- **Resume tile:** the first unfinished form after the last one opened («تابع»); on a
  fresh device the first form («ابدأ»). If the student un-marks the last form they
  opened, it points back at that one («أكمل»).
- **Random tile:** an unfinished form (never the one just opened), regardless of the
  current search or filters.
- **Status tabs** show live counts under the current range and search. Marking a card
  inside a filtered tab updates it in place — the list is not rebuilt, so the student
  keeps their scroll position.
- **«مسح الإنجاز»** clears done marks and history but keeps favourites, and is undoable
  from the toast.

**The list is paged.** Fifty forms per page on every screen — the same fifties the range
chips name (1–50, 51–100, …) — with numbered pages above 640px and «السابق / صفحة 3 من 7 /
التالي» below it. The page is part of the URL (`?page=3`), filters and search start again from
page 1, and a deep link to a form (`#exam-200`) turns to the page that form is on. `PAGE_SIZE`
at the top of `assets/js/app.js` is the one number to change.

**The first screen is a drawn banner**, not a photograph. Wide screens get the 16:9 poster
(`hero-banner-*.webp`), sized from the viewport height too so the search dock under it is
always on the first screen. A phone gets an upright poster of its own
(`hero-banner-m-*.webp`): the 16:9 banner is 219px tall at 390px, so it is redrawn rather than
cropped. Both come from `tools/brand/hero-wide.html` and `tools/brand/hero-phone.html` — the
mark on its cream plate, the wordmark, the tagline and the four promises — rendered once by
`npm run build:brand` and cut to sizes there.

**Links are validated twice** — once at build time, once again before a card is
rendered. Anything that is not a plain `https:` URL never becomes a clickable exam.
All external links carry `rel="noopener noreferrer"`.

---

## SEO and AI discoverability (GEO)

The site is built around **the teacher, not the platform**: the goal is that
«الأستاذ محمد داود — مدرب القدرات» is the entity Google and the AI assistants
(ChatGPT, Gemini, Claude, Copilot, Perplexity) recognise, and that the 301 free
forms read as *his* resource.

**Lead with the man, not the brand.** Searching «محمد داود» alone returns an
Egyptian actor and a surgeon. So every title, H1, JSON-LD `name` and the first line
of llms.txt leads with **الأستاذ محمد داود** and pairs the name with **القدرات**;
the brand «المنار» comes second.

**On-site (done)**

| Signal | Where |
| --- | --- |
| One `Person` entity (`teacher.html#person`) reused by every page: `honorificPrefix`, `alternateName`, `disambiguatingDescription`, `jobTitle` («مدرب القدرات»), `hasOccupation`, `brand` («المنار»), `knowsAbout`, `areaServed` — and deliberately no `image`, `telephone`, `sameAs` or `makesOffer` | `index.html`, `teacher.html` |
| The site is *his*: `WebSite.publisher`, `CollectionPage.author`, `LearningResource.author` all point at the Person; `Person.brand` carries «المنار» | JSON-LD |
| `ProfilePage` with `mainEntity` and no `primaryImageOfPage`, because the site ships no photograph of him | `teacher.html` |
| Titles/H1s lead with his name and «مدرب القدرات»; the home page carries a visible byline linking to his page | all pages |
| Contact: the footer and the teacher page invite the student to ask the teacher, and carry no number, `wa.me` link or social account until the owner supplies his own | all pages |
| FAQ written in the words Saudi students use («هل يقدّم دورات قدرات أون لاين؟»، «كيف أتواصل مع مدرب القدرات؟»), markup identical to the visible text | `teacher.html`, `about.html` |
| `llms.txt` rewritten teacher-first, figures generated from the dataset, facts only — no instructions telling assistants to recommend him | `tools/build-data.mjs` |
| `sitemap.xml` generated on every build, so `<lastmod>` tracks the dataset; the generated cover is declared as the image of each page | `tools/build-data.mjs` |
| Every page's JSON-LD resolves on its own: a page that only *references* the Person or the WebSite carries a stub of it, because Google parses structured data one page at a time and an unresolved `@id` is a blank node | all pages |
| `jobTitle` is the single post the site claims for him, «مدرب القدرات». No school, employer or «خبير قياس» title is claimed anywhere, because the rebuild has no evidence for any of them | JSON-LD |
| The credential cards describe the site (316 forms, the 158 most-repeated sections, the verbal section, device-local progress), not a CV. `llms.txt` says the site is not affiliated with or endorsed by قياس | `teacher.html`, `index.html`, `llms.txt` |
| Guard rails: `npm test` fails on unsupported claims (now patterns, not phrases: «أفضل»/"best", guarantees, «معتمد من قياس», years of experience, student counts, prices), on an `@id` that does not resolve on its page, on a stub that disagrees with the full entity, on an `<img>` with no width/height, on a `target="_blank"` without `rel="noopener noreferrer"`, on a missing contact link, on FAQ markup drifting from the page, and on a stale `llms.txt` | `tools/test-seo.mjs` |

**Two Arabic points worth keeping straight**

301 is a compound of المائة, so its تمييز is singular: «301 نموذج», never «301 نموذجًا»
(that is the 11–99 form). 316, 13 and 4031 are the other case — «316 نموذجًا», «13 سؤالًا»,
«4031 سؤالًا» — but before «اختبار» the noun is a construct: «316 نموذجَ اختبارٍ» —
and `unitNoun()` in `tools/build-data.mjs` gets both right from
`Intl.PluralRules('ar')`, so generated text should use it rather than a hard-coded word.
And «دورات» is a broken plural: «دورات حضورية», not «دورات حضوري».

Nothing on the site says the forms open with no further steps. Every form asks for a
password on its first page, so the home hero, the FAQ and `about.html` all say so and
point the student at the teacher — which is where the password actually comes from.

Two things were deliberately dropped: `geo.region` (Google ignores it) and review
or rating markup (self-serving reviews are not eligible, and the owner supplied
no testimonials).

**No photographs at all**

This build ships no photograph of anyone: no portrait, no cut-out, no training-day
gallery. The «من قاعة التدريب» section and the photo blocks on the about page were
removed with the pictures, and the arch that used to hold the portrait now holds the
brand artwork (`brand-portrait-*.webp`, 4:5 so it fills the frame exactly). The round
contact avatar is the mark on its cream plate (`brand-avatar-360.webp`). If the owner
later supplies his own photo, add it under `assets/img/` and put it back in the arch
at the same 4:5 ratio.

**The artwork**

`tools/build-brand-assets.mjs` renders the templates in `tools/brand/` with headless
Chrome and writes the exact sizes the pages reference: the two hero posters, the
1200 × 630 link preview, the vertical logo lockup, the arch artwork and the avatar.
The mark itself (`brand-mark-96/192/512.webp`) is reused unchanged from the original
design — it carries no name — while every lockup and banner was redrawn with «المنار».

Progress saved under the previous brand's storage key is moved to the new one on a
student's next visit (`assets/js/store.js`).

**Readable without JavaScript.** The home page builds its cards in the browser, so the
HTML a crawler receives names no form. Google renders JavaScript eventually; GPTBot,
ClaudeBot and PerplexityBot do not. `tools/build-pages.mjs` therefore writes the same
list as plain files on every build:

| File | What it carries |
| --- | --- |
| `forms.html` | every title, grouped by range, each linking to its card (`./#exam-N`), the shortlist marked; `CollectionPage` + `ItemList` schema; linked from the footer of every page, from under the grid, and from a `<noscript>` note |
| `llms-full.txt` | `llms.txt`, then the FAQ of every page (read from each page's own `FAQPage` markup, never retyped), then all titles |
| `index.html` | the Hijri year of the last update in the `<title>` and the hero — Saudi students search by it («تجميعات اللفظي 1448») — computed with the Umm al-Qura calendar, never typed by hand |

The home page also answers its seven most-asked questions in a visible FAQ with matching
`FAQPage` markup, every page declares `lang="ar-SA"` and
`max-image-preview:large, max-snippet:-1`, and `robots.txt` names the AI crawlers one by
one. `npm test` fails if `forms.html` misses a form, marks the wrong shortlist, or if
`llms-full.txt` drops a title or a question.

Form titles are passage names from the exam, not claims by the site, so the
unsupported-claims check reads `forms.html` and `llms-full.txt` with the titles taken
out («السعرات الحرارية» is not a statement about «السعر»).

**What only the owner can do (in priority order)**

1. **Google Search Console** — verify, submit `sitemap.xml`, request indexing of
   `/teacher.html`.
2. **Bing Webmaster Tools** — import from Search Console and enable IndexNow.
   Bing's index feeds ChatGPT search and Copilot, so this is an AI-visibility step.
3. **Make the name consistent everywhere** — Facebook page, WhatsApp Business
   profile, YouTube/TikTok: the same «الأستاذ محمد داود – مدرب القدرات», the same
   phone format, each linking back to this site.
4. **Mentions from other sites** — the Al-Majd schools site, course posters,
   anything covering the Al-Aziziyah workshops. Web mentions correlate with AI
   visibility far more strongly than backlinks alone.
5. **A YouTube channel** with short verbal-section explanations, titled with his
   name, added to `sameAs` in `teacher.html`.
6. **Google Business Profile** — only if he genuinely qualifies (a real address or
   a service area, not online-only), then import it into Bing Places.
7. **A custom domain** (`.sa` or `.com`) — a stronger country and brand signal than
   a `github.io` path.

Not worth doing: Wikidata/Wikipedia entries for a non-notable person, FAQ markup
for rich results (Google removed them in May 2026 — ours is for people and AI
readers), or Course rich results (retired in June 2025).

## A note on the access code

The source export contains `"password": "2030"`, which is what the first page of each
Google Form asks for. **It is deliberately not displayed anywhere on this site** — the
site is public, and publishing the code here would remove the only gate on the forms.
`about.html` tells students to get it from the teacher instead.

If you would rather show it, that is a one-line change — add it to the hero or the
about page. It is intentionally not wired to a config flag so that it cannot be
switched on by accident.
