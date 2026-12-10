import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage, type RGB } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { reshapeArabic, visualRuns } from '../arabicText';
import { reasonLabel } from '../checks/score';
import type { BatchSummary, RowResult, Severity } from '../types';

export interface ReportInput {
  id: string;
  createdAt: string;
  kind: 'text' | 'audio';
  sourceName: string;
  summary: BatchSummary;
  /** Rows that need review. Pass every failing row; the report caps what it prints. */
  failures: RowResult[];
  failTotal: number;
}

const PAGE = { w: 595.28, h: 841.89 };
const M = 44;
const CONTENT_W = PAGE.w - M * 2;
const MAX_PRINTED_FAILURES = 120;

const ARABIC_LETTER = /[\u0600-\u06FF]/;

const INK = rgb(0.043, 0.067, 0.094);
const BODY = rgb(0.13, 0.17, 0.21);
const MUTED = rgb(0.52, 0.58, 0.57);
const LINE = rgb(0.86, 0.89, 0.88);
const CARD = rgb(0.972, 0.98, 0.976);
const MINT = rgb(0.02, 0.59, 0.41);
const MINT_SOFT = rgb(0.9, 0.96, 0.94);
const RED = rgb(0.84, 0.16, 0.16);
const AMBER = rgb(0.8, 0.45, 0.03);
const WHITE = rgb(1, 1, 1);

const SEVERITY_COLOR: Record<Severity, RGB> = {
  critical: RED,
  major: AMBER,
  minor: rgb(0.72, 0.58, 0.1),
  info: MUTED
};

const SEVERITY_LABEL: Record<Severity, string> = {
  critical: 'حرج',
  major: 'مهم',
  minor: 'بسيط',
  info: 'ملاحظة'
};

const CHECK_LABEL: Record<string, string> = {
  script: 'الشكل والترميز',
  language: 'اللغة',
  repetition: 'التكرار',
  shape: 'شكل الدفعة',
  audio: 'طول النص مقابل مدة الصوت',
  pii: 'بيانات شخصية',
  profanity: 'ألفاظ'
};

/** One concrete next step per finding code, so the report says what to do, not only what broke. */
const RECOMMENDATIONS: Record<string, string> = {
  'script.broken_encoding': 'شيل الرموز المكسورة (U+FFFD): الملف غالبًا اتفتح بترميز غلط، افتحه UTF-8 من جديد.',
  'script.invisible_chars': 'امسح الحروف غير المرئية (zero-width وBOM) قبل التسليم، بتتكسر في التدريب والبحث.',
  'script.tatweel': 'شيل التطويل (ـ) من النصوص، هو زينة مش حرف.',
  'script.diacritics': 'قلّل التشكيل الكثيف، أو خليه بنفس الشكل في كل الداتا.',
  'script.mixed_latin': 'راجع الكلمات اللي فيها حروف لاتينية جوّه العربي، دي غالبًا أخطاء كتابة.',
  'script.homoglyph': 'استبدل الحروف الكيريلية/اليونانية اللي شكلها عربي بالحرف العربي الصح.',
  'language.not_arabic': 'السطور اللي مش عربي: شيلها أو ترجمها قبل ما تدخل الداتا.',
  'language.mixed_row': 'افصل السطر المختلط: عربي في سطر والإنجليزي في سطر تاني.',
  'repetition.ngram': 'اختصر التكرار جوّه السطر، الجملة المكررة بتأثر على جودة التسجيل.',
  'repetition.padding': 'امسح الحشو المكرر (copy-paste) قبل التسليم.',
  'repetition.repeated_sentence': 'راجع السطور اللي فيها نفس الجملة أكتر من مرة.',
  'repetition.near_duplicate': 'شيل أو ادمج السطور شبه المكررة قبل التسليم.',
  'shape.length_outlier': 'راجع السطور الطويلة أو القصيرة الشاذة: غالبًا فيها قصّ أو دمج غلط.',
  'shape.empty': 'السطور الفاضية مالهاش لازمة في الداتا؛ شيلها قبل التسليم.',
  'shape.too_short': 'السطور القصيرة جدًا مش مفيدة للتدريب؛ شيلها أو كمّلها.',
  'audio.unreadable': 'الملفات الصوتية دي مش مقروءة: أعد تصديرها WAV أو MP3 قبل الفحص.',
  'audio.empty_transcript': 'السطور اللي الترانسكريبت بتاعها فاضي: اكتب النص أو اشيل الصوت.',
  'audio.transcript_short': 'النص أقصر من الصوت: اسمع المقطع وكمّل اللي ناقص.',
  'audio.transcript_long': 'النص أطول من الصوت: راجع إذا فيه كلام متكرر أو زيادة.',
  'audio.mostly_silence': 'أغلب الصوت سكوت: اقصّ السكوت أو استبعد الملف.',
  'audio.high_silence': 'نسبة السكوت عالية: راجع التسجيل قبل ما تعتمده.',
  'audio.mismatch': 'عدم تطابق نص/صوت: اسمع المقطع وحدّث الترانسكريبت.',
  'pii.email': 'فيه بريد إلكتروني: امسحه أو استبدله بقيمة وهمية قبل المشاركة.',
  'pii.phone': 'فيه رقم موبايل: امسحه أو استبدله بقيمة وهمية قبل المشاركة.',
  'pii.national_id': 'فيه رقم قومي: لازم يتشال قبل أي مشاركة للداتا.',
  'pii.card': 'فيه رقم كارت: لازم يتشال قبل أي مشاركة للداتا.',
  'pii.iban': 'فيه رقم IBAN: لازم يتشال قبل أي مشاركة للداتا.',
  'pii.person_name': 'فيه أسماء أشخاص محتملة: راجعها وامسحها لو الداتا هتتشارك.',
  'pii.address': 'فيه تفاصيل عنوان: راجعها وامسحها لو الداتا هتتشارك.',
  'profanity.word': 'راجع الألفاظ دي: لو الداتا للتدريب العام، شيلها أو وسمها.',
  'profanity.insult': 'راجع الإهانات الخفيفة: شيلها أو وسمها حسب استخدام الداتا.'
};

let cachedFonts: { regular: Uint8Array; bold: Uint8Array } | null = null;

async function loadFontBytes() {
  if (cachedFonts) return cachedFonts;
  const dir = path.join(process.cwd(), 'assets', 'fonts');
  const [regular, bold] = await Promise.all([
    readFile(path.join(dir, 'Amiri-Regular.ttf')),
    readFile(path.join(dir, 'Amiri-Bold.ttf'))
  ]);
  cachedFonts = { regular: new Uint8Array(regular), bold: new Uint8Array(bold) };
  return cachedFonts;
}

function latin(n: number): string {
  return n.toLocaleString('en-US');
}

function pct(value: number): string {
  return `${(Math.round(value * 10) / 10).toLocaleString('en-US')}%`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleString('ar-EG-u-nu-latn', {
      dateStyle: 'long',
      timeStyle: 'short',
      timeZone: 'Africa/Cairo'
    });
  } catch {
    return iso;
  }
}

/** Shortens a string until it fits, adding an ellipsis. */
function clip(text: string, maxWidth: number, measure: (s: string) => number): string {
  if (measure(text) <= maxWidth) return text;
  const chars = Array.from(text);
  let out = '';
  for (const ch of chars) {
    if (measure(`${out}${ch}…`) > maxWidth) break;
    out += ch;
  }
  return `${out}…`;
}

export async function buildBatchReport(input: ReportInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const bytes = await loadFontBytes();
  // Amiri must be embedded whole: pdf-lib's subsetter drops glyphs this font needs,
  // which renders most of the Arabic as blank space.
  const regular = await doc.embedFont(bytes.regular, { subset: false });
  const bold = await doc.embedFont(bytes.bold, { subset: false });
  // Latin identifiers (file names, ids) go in a Latin font: Amiri gives the period a wide
  // advance, which makes ".csv" read as ". csv" and pushes the line past the margin.
  const latinFont = await doc.embedFont(StandardFonts.Helvetica);

  const pages: PDFPage[] = [];
  const summary = input.summary;

  const runWidth = (font: PDFFont, text: string, size: number) =>
    text ? font.widthOfTextAtSize(reshapeArabic(text), size) : 0;

  const measure = (s: string, size: number, isBold = false) => {
    const font = isBold ? bold : regular;
    if (s && !ARABIC_LETTER.test(s)) return latinFont.widthOfTextAtSize(s, size);
    return visualRuns(s).reduce((total, run) => total + runWidth(font, run.text, size), 0);
  };

  const draw = (
    page: PDFPage,
    s: string,
    opts: {
      x?: number;
      right?: number;
      y: number;
      size?: number;
      bold?: boolean;
      color?: RGB;
      align?: 'right' | 'left' | 'center';
    }
  ) => {
    const size = opts.size ?? 10;
    const font = opts.bold ? bold : regular;
    const rightEdge = opts.right ?? PAGE.w - M;
    if (s && !ARABIC_LETTER.test(s)) {
      // A Latin-only string (file name, batch id, check code) is one left-to-right unit.
      // Run through the bidi algorithm inside a right-to-left paragraph, its leading
      // digits and its ".csv" extension move to the other side, so it is drawn as-is.
      const width = latinFont.widthOfTextAtSize(s, size);
      const left =
        opts.align === 'left' ? (opts.x ?? M) : opts.align === 'center' ? rightEdge - width / 2 : rightEdge - width;
      page.drawText(s, { x: left, y: opts.y, size, font: latinFont, color: opts.color ?? BODY });
      return width;
    }
    const runs = visualRuns(s);
    const widths = runs.map((run) => runWidth(font, run.text, size));
    const width = widths.reduce((total, part) => total + part, 0);
    let x =
      opts.align === 'left' ? (opts.x ?? M) : opts.align === 'center' ? rightEdge - width / 2 : rightEdge - width;
    runs.forEach((run, index) => {
      const shaped = reshapeArabic(run.text);
      if (shaped) page.drawText(shaped, { x, y: opts.y, size, font, color: opts.color ?? BODY });
      x += widths[index];
    });
    return width;
  };

  const wrap = (s: string, maxWidth: number, size: number, isBold = false): string[] => {
    const words = s.split(/\s+/).filter(Boolean);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const next = current ? `${current} ${word}` : word;
      if (measure(next, size, isBold) <= maxWidth || !current) {
        current = next;
      } else {
        lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines.length ? lines : [''];
  };

  const hairline = (page: PDFPage, y: number, from = M, to = PAGE.w - M, color = LINE) => {
    page.drawLine({ start: { x: from, y }, end: { x: to, y }, thickness: 0.7, color });
  };

  const footerBand = (page: PDFPage, index: number, total: number) => {
    hairline(page, 46, M, PAGE.w - M, LINE);
    draw(page, 'ميزان · تقرير آلي (قواعد ثابتة، من غير موديل لغوي)', {
      y: 34,
      size: 8,
      color: MUTED
    });
    draw(page, `صفحة ${latin(index)} من ${latin(total)}`, { y: 34, size: 8, color: MUTED, align: 'left' });
  };

  const runningHeader = (page: PDFPage) => {
    draw(page, 'ميزان', { y: PAGE.h - 40, size: 12, bold: true, color: INK });
    draw(page, 'تقرير جودة الدفعة', { y: PAGE.h - 40, size: 9, color: MUTED, align: 'left' });
    hairline(page, PAGE.h - 50, M, PAGE.w - M, MINT);
  };

  let page = doc.addPage([PAGE.w, PAGE.h]);
  pages.push(page);
  let y = PAGE.h;

  // ---- cover band -------------------------------------------------------
  page.drawRectangle({ x: 0, y: PAGE.h - 118, width: PAGE.w, height: 118, color: INK });
  draw(page, 'ميزان', { y: PAGE.h - 62, size: 26, bold: true, color: WHITE });
  draw(page, 'منصة ذكاء جودة للداتا العربية', { y: PAGE.h - 86, size: 10, color: rgb(0.2, 0.83, 0.6) });
  draw(page, 'تقرير آلي · قواعد ثابتة بدون موديلات مدفوعة', {
    y: PAGE.h - 62,
    size: 8,
    color: rgb(0.78, 0.83, 0.82),
    align: 'left'
  });
  draw(page, `batch ${input.id.slice(0, 12)}`, {
    y: PAGE.h - 78,
    size: 8,
    color: rgb(0.78, 0.83, 0.82),
    align: 'left'
  });

  y = PAGE.h - 156;
  draw(page, 'تقرير جودة الدفعة', { y, size: 19, bold: true, color: INK });
  y -= 24;
  draw(page, clip(input.sourceName || 'دفعة', CONTENT_W - 10, (s) => measure(s, 11)), { y, size: 11, color: BODY });
  y -= 16;
  const kindLabel = input.kind === 'audio' ? 'صوت وترانسكريبت' : 'نصوص';
  draw(page, `${kindLabel} · ${formatDate(input.createdAt)}`, { y, size: 9, color: MUTED });
  y -= 20;
  hairline(page, y, M, PAGE.w - M, MINT);
  y -= 26;

  // ---- stat cards -------------------------------------------------------
  const cardW = (CONTENT_W - 3 * 10) / 4;
  const cardH = 58;
  const cards: { label: string; value: string; color: RGB }[] = [
    { label: 'عدد السطور', value: latin(summary.total), color: INK },
    { label: 'عدّت', value: latin(summary.pass), color: MINT },
    { label: 'مراجعة بشرية', value: latin(summary.review ?? 0), color: AMBER },
    { label: 'راسبة', value: latin(summary.fail), color: RED },
    { label: 'نسبة العدّاد', value: pct(summary.passRate), color: INK }
  ];
  cards.forEach((card, i) => {
    const x = PAGE.w - M - cardW - i * (cardW + 10);
    page.drawRectangle({
      x,
      y: y - cardH,
      width: cardW,
      height: cardH,
      color: CARD,
      borderColor: LINE,
      borderWidth: 0.8
    });
    draw(page, card.value, { y: y - 30, size: 18, bold: true, color: card.color, align: 'center', right: x + cardW / 2 });
    draw(page, card.label, { y: y - cardH + 11, size: 8, color: MUTED, align: 'center', right: x + cardW / 2 });
  });
  y -= cardH + 12;

  const smallCards: { label: string; value: string }[] = [
    { label: 'متوسط الدرجة', value: String(Math.round(summary.avgScore * 10) / 10) },
    { label: 'وسيط الدرجة', value: String(Math.round(summary.medianScore * 10) / 10) },
    { label: 'وسيط طول السطر', value: latin(summary.length.median) },
    { label: 'أطول سطر', value: latin(summary.length.max) }
  ];
  const smallW = (CONTENT_W - 3 * 10) / 4;
  smallCards.forEach((card, i) => {
    const x = PAGE.w - M - smallW - i * (smallW + 10);
    page.drawRectangle({ x, y: y - 42, width: smallW, height: 42, color: WHITE, borderColor: LINE, borderWidth: 0.8 });
    draw(page, card.value, { y: y - 20, size: 13, bold: true, color: INK, align: 'center', right: x + smallW / 2 });
    draw(page, card.label, { y: y - 34, size: 7.5, color: MUTED, align: 'center', right: x + smallW / 2 });
  });
  y -= 42 + 28;

  const sectionTitle = (label: string) => {
    ensureSpace(90);
    draw(page, label, { y, size: 12, bold: true, color: INK });
    y -= 6;
    hairline(page, y, PAGE.w - M - 46, PAGE.w - M, MINT);
    y -= 16;
  };

  const ensureSpace = (needed: number) => {
    if (y - needed > 66) return;
    page = doc.addPage([PAGE.w, PAGE.h]);
    pages.push(page);
    runningHeader(page);
    y = PAGE.h - 74;
  };

  // ---- top reasons ------------------------------------------------------
  const reasons = summary.topReasons.slice(0, 8);
  if (reasons.length) {
    sectionTitle('أهم أسباب المراجعة');
    const failBase = Math.max(1, summary.fail);
    for (const reason of reasons) {
      ensureSpace(30);
      const share = Math.round((reason.count / failBase) * 1000) / 10;
      const label = reasonLabel(reason.code);
      const chipColor = SEVERITY_COLOR[reason.severity] ?? MUTED;
      page.drawRectangle({ x: PAGE.w - M - 8, y: y + 1, width: 6, height: 6, color: chipColor });
      const labelText = clip(label, CONTENT_W - 150, (s) => measure(s, 9.5));
      draw(page, labelText, { y, size: 9.5, right: PAGE.w - M - 14 });
      draw(page, `${latin(reason.count)} سطر · ${pct(share)} من الراسب · ${SEVERITY_LABEL[reason.severity]}`, {
        y,
        size: 8.5,
        color: MUTED,
        align: 'left'
      });
      y -= 8;
      hairline(page, y, M, PAGE.w - M, rgb(0.93, 0.95, 0.94));
      y -= 14;
    }
    y -= 6;
  }

  // ---- checks -----------------------------------------------------------
  const flaggedChecks = summary.checks.filter((c) => c.flagged > 0);
  if (flaggedChecks.length) {
    sectionTitle('الفحوصات اللي لقت مشاكل');
    ensureSpace(24);
    const line = flaggedChecks
      .map((c) => `${CHECK_LABEL[c.check] ?? c.check}: ${latin(c.flagged)}`)
      .join('   ·   ');
    for (const part of wrap(line, CONTENT_W, 9.5)) {
      ensureSpace(18);
      draw(page, part, { y, size: 9.5, color: BODY });
      y -= 15;
    }
    y -= 6;
  }

  // ---- audio ------------------------------------------------------------
  if (summary.audio) {
    sectionTitle('الصوت: تلات نتايج منفصلة');
    ensureSpace(24);
    const parts = [
      `سطور صوت: ${latin(summary.audio.rows)}`,
      `اتقاس فيها السكوت: ${latin(summary.audio.measuredSilence)}`,
      `اتعلّم عليها: ${latin(summary.audio.flagged)}`
    ];
    draw(page, parts.join('   ·   '), { y, size: 9.5, color: BODY });
    y -= 18;
    const layers = [
      '١ · فحص النص: الفحوصات النصية على الترانسكريبت، ودي اللي بتتعاد لو النص اتصلح.',
      '٢ · قياسات الصوت الأصلية: المدة ونسبة السكوت ومعدل العينة، مقاسة مرة واحدة على الملف وقت الرفع.',
      '٣ · طول النص مقابل مدة الصوت: حرف/ثانية وكلمة/ثانية مقارنة بمدة الملف، محسوبة على النص الأصلي. تصحيح النص مش بيعيد قياس الصوت.'
    ];
    for (const layer of layers) {
      const lines = wrap(layer, CONTENT_W - 12, 9);
      ensureSpace(lines.length * 13 + 4);
      lines.forEach((line, i) => {
        draw(page, line, { y: y - i * 13, size: 9, color: BODY, right: PAGE.w - M - 6 });
      });
      y -= lines.length * 13 + 3;
    }
    y -= 8;
  }

  // ---- recommendations --------------------------------------------------
  sectionTitle('التوصيات');
  const advice = summary.topReasons
    .map((reason) => RECOMMENDATIONS[reason.code])
    .filter((item): item is string => Boolean(item))
    .slice(0, 4);
  if (!advice.length) {
    ensureSpace(24);
    draw(page, 'الدفعة مفيهاش مشاكل مسجّلة، مفيش توصيات مطلوبة.', { y, size: 9.5, color: MINT });
    y -= 16;
  } else {
    advice.forEach((item, index) => {
      const lines = wrap(item, CONTENT_W - 20, 9);
      ensureSpace(lines.length * 13 + 8);
      draw(page, `${latin(index + 1)}.`, { y, size: 9, bold: true, color: MINT });
      lines.forEach((line, i) => {
        draw(page, line, { y: y - i * 13, size: 9, color: BODY, right: PAGE.w - M - 16 });
      });
      y -= lines.length * 13 + 6;
    });
  }

  // ---- limits -----------------------------------------------------------
  sectionTitle('اللي التقرير ده مش بيقيسه');
  const limits = [
    'الفحوصات آلية بقواعد ثابتة: مفيش موديل لغوي ولا LLM بيحكم على المعنى أو الصحة.',
    'التقرير مش بيقيّم صحة الكلام ولا الأسلوب ولا ملاءمة المحتوى للاستخدام اللي انت عايزه.',
    'في الصوت: التقرير بيقيس المدة ونسبة السكوت وعدد الحروف في الثانية، ومش بيعمل تعرّف صوتي (ASR) ولا بيقارن كلام بكلام. تصحيح الترانسكريبت بيعيد الفحص النصي بس، والصوت مش بيتقاس تاني.',
    'اللهجة بتتوقّع من كلمات مفتاحية، والنتيجة إشارة تقريبية مش حكم نهائي.'
  ];
  for (const limit of limits) {
    ensureSpace(24);
    page.drawCircle({ x: PAGE.w - M - 2.5, y: y + 3, size: 1.6, color: MINT });
    const lines = wrap(limit, CONTENT_W - 16, 9);
    lines.forEach((line, i) => {
      draw(page, line, { y: y - i * 13, size: 9, color: BODY, right: PAGE.w - M - 12 });
    });
    y -= lines.length * 13 + 7;
  }

  // ---- failures table ---------------------------------------------------
  const printed = input.failures.slice(0, MAX_PRINTED_FAILURES);
  if (printed.length) {
    sectionTitle('السطور اللي محتاجة مراجعة');
    ensureSpace(26);
    draw(page, `مرتبة بترتيب الدفعة · ${latin(input.failTotal)} سطر محتاج مراجعة`, { y, size: 9, color: MUTED });
    y -= 18;
    hairline(page, y, M, PAGE.w - M, MINT);
    y -= 16;

    const indexRight = PAGE.w - M;
    const scoreRight = PAGE.w - M - 34;
    const reasonsRight = PAGE.w - M - 82;
    const reasonsWidth = reasonsRight - M - 6;

    const columnHeader = () => {
      draw(page, 'السطر', { y, size: 8, color: MUTED });
      draw(page, 'الدرجة', { y, size: 8, color: MUTED, right: scoreRight });
      draw(page, 'الأسباب', { y, size: 8, color: MUTED, right: reasonsRight });
      y -= 6;
      hairline(page, y, M, PAGE.w - M, LINE);
      y -= 14;
    };
    columnHeader();

    for (const row of printed) {
      const labels = row.findings.map((f) => reasonLabel(f.code)).join(' · ');
      const reasonLines = wrap(labels || 'بدون تفاصيل', reasonsWidth, 8.5).slice(0, 2);
      const snippetSource = row.text.replace(/\s+/g, ' ').trim();
      const snippet = snippetSource ? clip(snippetSource, reasonsWidth, (s) => measure(s, 7.5)) : '';
      const height = 16 + reasonLines.length * 12 + (snippet ? 11 : 0) + 6;
      const before = y;
      ensureSpace(height + 8);
      if (y !== before) columnHeader();
      const top = y;
      draw(page, latin(row.index + 1), { y: top, size: 9, color: INK, right: indexRight });
      draw(page, String(row.score), {
        y: top,
        size: 9,
        bold: true,
        color: row.verdict === 'fail' ? RED : MINT,
        right: scoreRight
      });
      reasonLines.forEach((line, i) => {
        draw(page, line, { y: top - i * 12, size: 8.5, color: BODY, right: reasonsRight });
      });
      if (snippet) {
        draw(page, snippet, { y: top - reasonLines.length * 12, size: 7.5, color: MUTED, right: reasonsRight });
      }
      y = top - height + 8;
      hairline(page, y + 4, M, PAGE.w - M, rgb(0.93, 0.95, 0.94));
    }

    if (input.failTotal > printed.length) {
      ensureSpace(28);
      draw(
        page,
        `التقرير بيوري أول ${latin(printed.length)} سطر. باقي ${latin(input.failTotal - printed.length)} سطر موجودين في تصدير CSV/JSON.`,
        { y, size: 8.5, color: MUTED }
      );
      y -= 14;
    }
  } else {
    sectionTitle('السطور اللي محتاجة مراجعة');
    ensureSpace(24);
    draw(page, 'مفيش سطر محتاج مراجعة في الدفعة دي.', { y, size: 9.5, color: MINT });
    y -= 16;
  }

  pages.forEach((p, i) => footerBand(p, i + 1, pages.length));

  doc.setTitle(`Mizan · تقرير جودة دفعة ${input.id.slice(0, 8)}`);
  doc.setProducer('Mizan');
  doc.setCreator('Mizan');

  return doc.save();
}
