import type { DialectSignal, Finding } from '../types';
import { normalizeForCompare, tokenizeWithSpans } from './text';

/**
 * Lexicon based dialect lean. This is a heuristic: it counts known markers,
 * it does not identify a speaker or a region with certainty.
 */
const MARKERS: Record<string, string[]> = {
  egyptian: [
    'ازاي', 'ايه', 'ده', 'دي', 'دول', 'مش', 'عايز', 'عاوز', 'خالص', 'كويس', 'بتاع', 'حاجه',
    'اللي', 'لسه', 'بكره', 'دلوقتي', 'دلوقت', 'عشان', 'بقى', 'كده', 'فين', 'ليه', 'امتى',
    'مين', 'زي', 'بس', 'معلش', 'طيب', 'يلا', 'جامد', 'حتة', 'حته', 'خلاص', 'شوية', 'شويه',
    'اوي', 'قوي', 'كمان', 'برضه', 'عامل', 'هعمل', 'حضرتك', 'يابني', 'جماعة', 'جماعه',
    'منين', 'عندك', 'معاك', 'مفيش', 'فيه', 'كنت', 'هو', 'هي', 'احنا', 'انتو', 'بيقول',
    // Ordinary Egyptian words that a word list can carry, all of them distinctive.
    'لحد', 'بعدها', 'قبلها', 'بتاع', 'بتاعة', 'بتوع', 'محتاج', 'محتاجة', 'عايزين', 'عاوزين',
    'مبقاش', 'بقينا', 'خدنا', 'ادينا', 'كده', 'كدا', 'عليطول', 'دهب',
    // Everyday words that are Egyptian (or Egyptian and Levantine together) and never MSA.
    'النهارده', 'النهاردة', 'الضهر', 'الجاي', 'الجاية', 'الجايه', 'بدري', 'تيجي', 'جنب',
    'الشغل', 'حدش', 'برضو', 'عليا', 'مشوار'
  ],
  gulf: [
    'وش', 'شلون', 'وايد', 'ابي', 'أبي', 'الحين', 'زين', 'مو', 'ماكو', 'اكو', 'ترى',
    'يعطيك', 'العافيه', 'شخبارك', 'عساك', 'ابشر', 'خلني', 'شوي', 'هال', 'هذي', 'كذا',
    'بعدين', 'اجل', 'يبه', 'وشلون', 'مره', 'حيل', 'توه', 'سيدا', 'هقوه', 'درب',
    // The forms that actually show up in datasets: the pronoun endings and the common words.
    'شلونك', 'شلونج', 'شلونكم', 'شخبارك', 'خوي', 'خويا', 'هلا', 'شنو', 'عيل', 'چذي',
    'جذي', 'نبي', 'تبي', 'اقول', 'اقولك', 'يعطيك', 'انشالله', 'موب', 'ايش', 'وش'
  ],
  levantine: [
    'شو', 'هلق', 'هلأ', 'كتير', 'منيح', 'هيك', 'بدي', 'جد', 'كيفك', 'هون', 'ليش',
    'منشان', 'كرمال', 'تاني', 'بكرا', 'هالايام', 'زلمه', 'شريك', 'عن جد', 'شوي',
    'عنجد', 'هلقيت', 'هيك', 'منيحه', 'خلص', 'لك', 'شو بدك'
  ],
  // Only words that are distinctively formal. Ordinary connectors (في، من، على، هذا، كان)
  // appear in every Arabic sentence including Egyptian and Gulf ones, so counting them made
  // MSA win by default and pulled clear Egyptian rows into msa. A text with no dialect marker
  // at all still falls back to msa below, which is the honest place for that decision.
  msa: [
    'الذي', 'التي', 'الذين', 'ليس', 'ليست', 'يجب', 'حيث', 'سوف', 'لم', 'لن',
    'عندما', 'أيضا', 'بسبب', 'خلال', 'بشكل', 'جميع', 'وهو', 'وهي', 'وقد', 'كما',
    'ضمن', 'أنه', 'انه', 'إذ', 'إلا', 'حتى', 'لكن', 'بينما', 'فيما', 'عليه', 'إليها'
  ]
};

const MSA_WEIGHT = 0.5;

/**
 * Egyptian is carried by affixes as much as by words: اتـ on a passive («اتفتح»، «اتأجل») and
 * بـ on a present verb («بنستخدم»، «بيقيس»). A word list cannot see either, which is part of why
 * 43 clear Egyptian rows came back msa in the baseline. Both patterns collide with ordinary
 * words, so short forms and the nouns that share the shape are excluded by name below. The هـ
 * future prefix is not used: it collides with too many ordinary words (هذا، هدف، هلال).
 */
const EGYPTIAN_PREFIX_EXCEPTIONS = new Set(
  [
  // Words that begin with بـ but are not a present verb.
  'بعد', 'بعض', 'بس', 'بين', 'برضه', 'بني', 'برنامج', 'بناء', 'بنك', 'بنت', 'بيت', 'بياض',
  'بحر', 'بحث', 'بدأ', 'بدل', 'بسط', 'بطل', 'بقي', 'بكره', 'بلد', 'بنفس', 'بهارات',
  'بشكل', 'بسبب', 'بعيد', 'بمبلغ', 'بمقر', 'بمشاركة', 'بمستوى', 'بخصوص', 'بنتائج', 'بطريقة',
  'بجودة', 'بسرعة', 'بمدى', 'بفضل', 'بجانب', 'بمثابة', 'بموجب', 'بمعدل', 'بفترة', 'بتقرير',
  'بخطاب', 'بمذكرة', 'بطلب', 'برسالة', 'بزيارة', 'بموعد', 'بوقت', 'بحجم', 'بعدد', 'بصفة',
  'بدرجة', 'بمساحة', 'بموقع', 'بجلسة', 'بدورة', 'بشهادة', 'بمكافأة', 'براتب', 'بعقد',
  'باتفاق', 'بارتفاع', 'بانخفاض', 'بتوسع', 'بتحسن', 'بتراجع', 'بزيادة', 'بتطور', 'بجهود',
  'بتنسيق', 'بتعاون', 'بمساندة', 'بدعم', 'بتمويل', 'بضمان', 'بتأمين', 'بثلاثة', 'بأربعة',
  // Nouns that begin with اتـ and look like a passive verb.
  'اتحاد', 'اتصال', 'اتفاق', 'اجتماع', 'اتخاذ', 'اتهام', 'اتساع', 'اتجاه', 'اتحاديه',
  'اتفاقية', 'اتحادية', 'اتصالات', 'اجتماعات', 'اتجاهات', 'اتحادات', 'اتفاقيات',
  // Masdars of the إفعال form land on اتـ after the hamza is normalized: «إتمام» is «اتمام».
  'اتمام', 'اتقان', 'اتساق', 'اتصاف', 'اتقاد', 'اتساع'
  // Stored normalized, the same way the tokens arrive (ة becomes ه, ى becomes ي).
  ].map((word) => normalizeForCompare(word))
);

export function egyptianMorphologyHits(text: string): number {
  const tokens = normalizeForCompare(text).split(' ').filter(Boolean);
  let hits = 0;
  for (const token of tokens) {
    if (EGYPTIAN_PREFIX_EXCEPTIONS.has(token)) continue;
    const letters = token.replace(/[^\u0621-\u064A]/g, '');
    // A conjunction is glued to the verb («واتراجع») and the article is glued to the noun
    // («الاجتماع»), so the exception list is checked against every form of the token.
    const bare = letters.replace(/^[وف]/, '');
    if ([bare, bare.replace(/^ال/, ''), letters.replace(/^ال/, '')].some((form) => EGYPTIAN_PREFIX_EXCEPTIONS.has(form))) {
      continue;
    }
    // اتـ + a stem of three letters or more: «اتفتح»، «اتأجل»، «اتصدّر». The nouns that share the
    // shape are excluded above, which is what makes the short stems safe.
    const passive = [letters, bare].some((form) => /^ات[\u0621-\u064A]{3,}$/.test(form));
    // بـ + a stem of four letters or more is the Egyptian present («بنستخدم»، «بيقيس»). Shorter
    // forms are prepositions and nouns (بعيد، بسبب، بشكل), and the longer nouns are listed above.
    // A present verb stem does not end in ـة، ـات، ـين، ـون or a tanwin alef, so a بـ word that does
    // is a noun in a prepositional phrase («بمراجعة»، «بإضافة»، «بتنسيقًا») and is not counted.
    // The letter after بـ has to be a present-tense prefix (ي، ت، ن، أ), which is what separates
    // «بنستخدم»، «بيقيس»، «بتنفع» from the nouns that merely start with بـ («برامج»، «بمراجعة»).
    const present = [letters, bare].some(
      (form) =>
        /^ب[يتنا][\u0621-\u064A]{3,}$/.test(form) &&
        !/^ب(?:ي)?ال/.test(form) &&
        !/(?:ه|ات|ين|ون|ا)$/.test(form.slice(1))
    );
    if (passive || present) hits += 1;
  }
  return hits;
}

function countPhrase(haystack: string, needle: string): number {
  if (!needle) return 0;
  let count = 0;
  let idx = haystack.indexOf(needle);
  while (idx !== -1) {
    count += 1;
    idx = haystack.indexOf(needle, idx + needle.length);
  }
  return count;
}

export function detectDialect(text: string): DialectSignal {
  const normalized = normalizeForCompare(text);
  const tokens = normalized.split(' ').filter(Boolean);
  const words = new Set(tokens);
  // «وبعدين» and «ومش» carry the same marker as «بعدين» and «مش»: the conjunction is glued on
  // in ordinary writing, and dropping it is the difference between seeing the marker or not.
  const bare = new Set(tokens.map((word) => (word.length > 3 ? word.replace(/^[وف]/, '') : word)));
  // The article is glued on the same way: «والمشوار» and «الشغل» carry «مشوار» and «شغل» markers.
  const withoutArticle = new Set(tokens.map((word) => word.replace(/^[وف]?ال/, '')));
  const scores: Record<string, number> = { egyptian: 0, gulf: 0, levantine: 0, msa: 0 };
  let hits = 0;

  for (const [dialect, markers] of Object.entries(MARKERS)) {
    for (const rawMarker of markers) {
      const marker = normalizeForCompare(rawMarker);
      if (!marker) continue;
      const isPhrase = marker.includes(' ');
      let count = 0;
      if (isPhrase) {
        count = countPhrase(normalized, marker);
      } else if (words.has(marker) || bare.has(marker) || withoutArticle.has(marker)) {
        count = 1;
      }
      if (count > 0) {
        const weight = dialect === 'msa' ? MSA_WEIGHT : 1;
        scores[dialect] += count * weight;
        hits += count;
      }
    }
  }

  // Morphology is evidence of Egyptian specifically, capped so one long sentence cannot
  // outvote several clear markers of another dialect.
  const morphology = egyptianMorphologyHits(text);
  if (morphology > 0) {
    scores.egyptian += Math.min(2, morphology);
    hits += Math.min(2, morphology);
  }

  const entries = Object.entries(scores).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sum, [, v]) => sum + v, 0);
  const [topName, topScore] = entries[0];
  const secondScore = entries[1]?.[1] ?? 0;

  const wordCount = normalized.split(' ').filter(Boolean).length;

  if (wordCount < 4) {
    return {
      lean: 'unknown',
      confidence: 0.1,
      scores,
      hits,
      note: 'السطر قصير أوي (أقل من 4 كلمات)، فمفيش دليل كافي لأي ترجيح لهجي.'
    };
  }

  if (total < 3 || topScore < 2) {
    if (hits >= 1 && topScore >= 1 && topName !== 'msa') {
      // One clear dialect marker beats "nothing matched", which is the only evidence MSA has
      // here. Confidence stays low because one marker is one marker.
      return {
        lean: topName as DialectSignal['lean'],
        confidence: 0.2,
        scores,
        hits,
        note: 'علامة لهجية واحدة واضحة: ترجيح ضعيف، ومينفعش يتبني عليه قرار لوحده.'
      };
    }
    if (hits >= 2 && topScore >= 1) {
      return {
        lean: topName as DialectSignal['lean'],
        confidence: 0.25,
        scores,
        hits,
        note: 'إشارتين لهجيتين بس: ترجيح ضعيف جدًا ومينفعش يتبني عليه قرار.'
      };
    }
    if (wordCount >= 8) {
      return {
        lean: 'msa',
        confidence: 0.2,
        scores,
        hits,
        note: 'مفيش أي علامة لهجية واضحة: الأرجح فصحى أو نص محايد، والثقة منخفضة.'
      };
    }
    return {
      lean: 'unknown',
      confidence: 0.2,
      scores,
      hits,
      note: 'السطر قصير ومفيهوش إشارات لهجية، فمفيش ترجيح.'
    };
  }

  const share = topScore / total;
  let lean: DialectSignal['lean'] = topName as DialectSignal['lean'];
  let confidence = 0.35 + 0.55 * share + 0.1 * Math.min(1, total / 12);
  let note = 'ترجيح لهجي مبني على عدّ كلمات دالة، مش تصنيف قاطع.';

  if (topScore < 1.6 * secondScore) {
    lean = 'mixed';
    confidence = 0.3 + 0.3 * Math.min(1, total / 12);
    note = 'فيه إشارات من أكتر من لهجة، فالسطر مخلوط ومينفعش يُنسب لمتحدث واحد.';
  }

  confidence = Math.max(0.15, Math.min(0.95, confidence));

  return { lean, confidence: Math.round(confidence * 100) / 100, scores, hits, note };
}

export function analyzeLanguage(text: string, arabicRatio: number, letters: number): Finding[] {
  const findings: Finding[] = [];
  if (letters === 0) return findings;

  if (arabicRatio === 0) {
    findings.push({
      code: 'language.not_arabic',
      check: 'language',
      severity: 'major',
      points: 15,
      message: 'السطر مفيهوش حرف عربي واحد، فهو مش من الداتا العربية المطلوبة.'
    });
  } else if (arabicRatio < 0.4) {
    findings.push({
      code: 'language.mixed_row',
      check: 'language',
      severity: 'minor',
      points: 6,
      message: `أغلب السطر مش عربي: نسبة الحروف العربية ${(arabicRatio * 100).toFixed(0)}% بس.`
    });
  }
  return findings;
}

/** Kept for tests and for the UI tooltip: how many tokens the lexicon can see. */
export function markerTokenCount(text: string): number {
  const tokens = tokenizeWithSpans(normalizeForCompare(text));
  const all = new Set<string>();
  for (const list of Object.values(MARKERS)) {
    for (const m of list) all.add(normalizeForCompare(m));
  }
  return tokens.filter((t) => all.has(t.value)).length;
}
