import type { Finding, Span } from '../types';
import { normalizeForCompare, tokenizeWithSpans } from './text';

/**
 * Rule based person name and street address detection.
 * There is no trained NER model here: this is a gazetteer of common Arabic given
 * names plus structural rules (honorific + name, two or more name tokens in a row,
 * street keyword + the words after it). It is a flag for review, not a verdict.
 */

const HONORIFICS = new Set([
  'السيد', 'السيده', 'الاستاذ', 'الاستاذه', 'المهندس', 'المهندسه', 'الدكتور', 'الدكتوره',
  'الشيخ', 'الحاج', 'الانسه', 'المعلم', 'المعلمه', 'سعاده', 'معالي'
]);

/** Names that are almost never ordinary words, so one token is enough. */
const STRONG_NAMES = new Set([
  'محمد', 'احمد', 'محمود', 'مصطفي', 'ابراهيم', 'يوسف', 'خالد', 'عبدالله', 'عبدالرحمن',
  'عبدالعزيز', 'عبدالفتاح', 'عبدالاله', 'فاطمه', 'عائشه', 'مريم', 'ساره', 'نورهان',
  'اسماء', 'هاجر', 'رقيه', 'سلمي', 'امنيه', 'اسماعيل', 'يعقوب', 'زكريا', 'يحيي', 'رمضان',
  'شعبان', 'فيصل', 'سعود', 'ناصر', 'منصور', 'مشعل', 'بندر', 'طلال', 'راشد', 'ماجد',
  'حمد', 'خليفه', 'سلطان', 'ريم', 'جواهر', 'لطيفه', 'نوال', 'هنوف', 'جمانه', 'دانيه',
  'رغد', 'شهد', 'رامي', 'سامر', 'غيث', 'ليث', 'مازن', 'سمير', 'نديم', 'ريما', 'لينا',
  'داليا', 'نسرين', 'هيفاء', 'رنا', 'سيرين', 'طوني', 'جورج', 'جوزيف', 'ميشال', 'ايلي',
  'ريتا', 'كارول', 'شريف', 'عمرو', 'تامر', 'هشام', 'مجدي', 'ايمن', 'اشرف', 'سامي',
  'هاله', 'مني', 'نهي', 'شيماء', 'دعاء', 'رحاب', 'سمر', 'نرمين', 'مروان', 'طارق',
  'عادل', 'عاطف', 'صلاح', 'رافت', 'حسام', 'اسلام', 'مصطفي', 'زينب', 'صفيه', 'خديجه',
  'سعاد', 'عفاف', 'ناديه', 'سميه', 'فايزه', 'ليلي', 'عبير', 'ايمان', 'بسمه',
  'مصطفي', 'بلال', 'انس', 'معاذ', 'زياد', 'حمزه', 'عثمان', 'عمر', 'عمار', 'سيف',
  'ياسر', 'شادي', 'اوس', 'ادهم', 'ابراهيم', 'عبدالرحيم', 'عبدالستار', 'عبدالحميد'
]);

/** Names that are also ordinary words, so they only count next to another name token. */
const WEAK_NAMES = new Set([
  'علي', 'حسن', 'حسين', 'كريم', 'سعيد', 'امين', 'سلام', 'امل', 'رجاء', 'نور', 'بدر',
  'جمال', 'كمال', 'فؤاد', 'صابر', 'حلمي', 'رمزي', 'عيد', 'صبري', 'فتحي', 'رشدي',
  'نادر', 'اسامه', 'مالك', 'ياسين', 'هدي', 'شمس', 'نجم', 'فارس', 'راضي', 'سالم',
  'فاضل', 'شريفه', 'زكي', 'سعد', 'منير', 'نبيل', 'وجدي', 'فكري', 'لطفي', 'عرفه',
  // «آية» normalizes to the same letters as the Egyptian «إيه» (what), so it only counts
  // next to another name token.
  'ايه'
]);

/**
 * Ordinary Egyptian/Gulf words that normalization can fold onto a name spelling.
 * They are never a name on their own, whatever the gazetteer says.
 */
const NEVER_NAME = new Set([
  'ايه', 'ليه', 'فين', 'ازاي', 'امتي', 'مين', 'كده', 'خلاص', 'طيب', 'بس', 'برضو',
  'يعني', 'عشان', 'علشان', 'دلوقتي', 'النهارده', 'بكرة', 'امبارح', 'حاجة', 'حاجات'
]);

const CONNECTORS = new Set(['بن', 'ابن', 'بنت', 'ابو']);

/**
 * Only words that are almost always part of a postal address. Ambiguous ones
 * (قسم = department, حي = alive, طريق = way, برج = zodiac sign, مدينة = city in general,
 * عنوان = title) are deliberately left out: a false address flag costs more trust than a miss.
 */
const STREET_WORDS = new Set([
  'شارع', 'ميدان', 'عماره', 'عقار', 'كورنيش', 'ممشي', 'كمبوند', 'مربع', 'دوار',
  'زقاق', 'حاره', 'نزله', 'عزبه', 'قريه', 'منطقه', 'محافظه'
]);

const ADDRESS_STOP = new Set([
  'في', 'من', 'علي', 'الي', 'عن', 'مع', 'او', 'هو', 'هي', 'ده', 'دي', 'ال',
  'قريب', 'بجانب', 'جنب', 'امام', 'خلف', 'عند', 'تحت', 'فوق', 'بعد', 'قبل', 'وساكن', 'ساكن'
]);

/** The second half of an عبد compound name, which is not in the given-name lists. */
const ABD_COMPOUNDS = new Set([
  'الله', 'الرحمن', 'الرحيم', 'العزيز', 'الفتاح', 'الحميد', 'الستار', 'السلام',
  'الكريم', 'المجيد', 'اللطيف', 'الاله', 'الوهاب', 'الرزاق', 'القادر', 'الغفار'
]);

export interface EntityHit {
  type: 'person_name' | 'address';
  start: number;
  end: number;
  text: string;
  /** high: structural rule fired (honorific, name chain, street keyword). low: a single strong name. */
  confidence: 'high' | 'low';
}

function isNameToken(normalized: string, position: number): boolean {
  if (!normalized) return false;
  if (NEVER_NAME.has(normalized)) return false;
  if (STRONG_NAMES.has(normalized) || WEAK_NAMES.has(normalized)) return true;
  return position > 0 && CONNECTORS.has(normalized);
}

function isAddressPart(normalized: string): boolean {
  if (!normalized) return false;
  if (/^[\d\u0660-\u0669]+$/.test(normalized)) return true;
  if (ADDRESS_STOP.has(normalized)) return false;
  return normalized.replace(/\s/g, '').length >= 2;
}

export function findEntities(text: string): EntityHit[] {
  const tokens = tokenizeWithSpans(text);
  const norm = tokens.map((t) => normalizeForCompare(t.value));
  const hits: EntityHit[] = [];

  const push = (type: EntityHit['type'], from: number, to: number, confidence: EntityHit['confidence']) => {
    const start = tokens[from].start;
    const end = tokens[to].end;
    hits.push({ type, start, end, text: text.slice(start, end), confidence });
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const n = norm[i];
    if (!n) continue;

    if (HONORIFICS.has(n)) {
      let j = i + 1;
      let taken = 0;
      while (j < tokens.length && taken < 3 && isNameToken(norm[j], taken)) {
        j += 1;
        taken += 1;
      }
      if (taken > 0) {
        push('person_name', i, j - 1, 'high');
        i = j - 1;
        continue;
      }
    }

    if (n === 'عبد' && i + 1 < tokens.length && (STRONG_NAMES.has(norm[i + 1]) || WEAK_NAMES.has(norm[i + 1]) || ABD_COMPOUNDS.has(norm[i + 1]))) {
      push('person_name', i, i + 1, 'high');
      i += 1;
      continue;
    }

    if (isNameToken(n, 0)) {
      let j = i + 1;
      let len = 1;
      while (j < tokens.length && len < 4 && isNameToken(norm[j], len)) {
        j += 1;
        len += 1;
      }
      if (len >= 2) {
        push('person_name', i, j - 1, 'high');
        i = j - 1;
        continue;
      }
      if (STRONG_NAMES.has(n) && !NEVER_NAME.has(n)) {
        push('person_name', i, i, 'low');
        continue;
      }
    }

    if (STREET_WORDS.has(n)) {
      let j = i + 1;
      let taken = 0;
      while (j < tokens.length && taken < 3 && isAddressPart(norm[j])) {
        j += 1;
        taken += 1;
      }
      if (taken > 0) {
        push('address', i, j - 1, 'high');
        i = j - 1;
      }
    }
  }

  return hits;
}

export function analyzeEntities(text: string): { findings: Finding[]; counts: Record<string, number> } {
  const hits = findEntities(text);
  const counts: Record<string, number> = {};
  const findings: Finding[] = [];

  for (const hit of hits) counts[hit.type] = (counts[hit.type] || 0) + 1;

  const nameHits = hits.filter((h) => h.type === 'person_name');
  const addressHits = hits.filter((h) => h.type === 'address');

  if (nameHits.length > 0) {
    const first = nameHits[0];
    const span: Span = { start: first.start, end: first.end, text: first.text };
    // A name on its own is a hint for the reviewer, not a defect: it costs no points unless
    // a structural rule fired (an honorific or a full name chain). A name inside ordinary
    // Arabic text is normal data, not a rejection reason.
    const structural = nameHits.some((hit) => hit.confidence === 'high');
    findings.push({
      code: 'pii.person_name',
      check: 'pii',
      severity: 'minor',
      points: structural ? 6 : 0,
      message: `اسم شخص محتمل${nameHits.length > 1 ? ` (${nameHits.length} اسم)` : ''}: «${first.text}». ده فلاج للمراجعة بمطابقة قاموس أسماء وقواعد تركيب، مش تعرّف أكيد على كيان.`,
      span
    });
  }

  if (addressHits.length > 0) {
    const first = addressHits[0];
    const span: Span = { start: first.start, end: first.end, text: first.text };
    findings.push({
      code: 'pii.address',
      check: 'pii',
      severity: 'major',
      points: 15,
      message: `عنوان أو تفصيل مكاني ظاهر${addressHits.length > 1 ? ` (${addressHits.length} موضع)` : ''}: «${first.text}». لازم يتشال قبل التدريب.`,
      span
    });
  }

  return { findings, counts };
}
