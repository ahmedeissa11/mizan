import type { BatchMode, BatchResult, CheckId, Finding, RowMetrics, RowResult } from '../types';
import { analyzeScript } from './text';
import { analyzeLanguage, detectDialect } from './dialect';
import { analyzeRepetition, findNearDuplicates } from './repetition';
import { analyzePii, analyzeProfanity } from './pii';
import { analyzeEntities } from './entities';
import { analyzeAudio } from './audio';
import { MATCH_MAX_CER, MATCH_MAX_WER, MIN_REF_WORDS, MISMATCH_MIN_CER, MISMATCH_MIN_WER, SPEECH_MEASURED } from '../speech';
import { pct } from '../wer';
import { lengthStats, mad } from './shape';
import { scoreRow, summarize } from './score';

export interface BatchItem {
  text: string;
  fileName?: string;
  bytes?: Buffer;
  /** Pre-decoded PCM for compressed audio (MP3), decoded by the caller because it is async. */
  pcm?: { pcm: Float32Array; sampleRate: number } | null;
  /** What the local model heard in the file, when the browser ran the speech comparison. */
  speech?: { hypothesis: string; model?: string } | null;
}

/** The exact wording Ahmed approved for a one-word row that cannot be judged on its own. */
export const SINGLE_TOKEN_REASON = 'السطر قصير جدًا ولا يوفر سياقًا كافيًا لتقييم جودة المحتوى';

/** A row with no whitespace in it: one word, a number, or a single token. */
export function isSingleToken(text: string): boolean {
  const trimmed = text.trim();
  return trimmed.length > 0 && !/\s/.test(trimmed);
}

/**
 * Which mode a batch is in, decided from the rows themselves so the user does not have to
 * choose before seeing anything. A dictionary or terminology list is overwhelmingly one
 * token per row; ordinary text is not. The result is stored on the batch and shown in the
 * UI, where it can be changed, so this is never a hidden rule.
 */
export function detectBatchMode(texts: string[]): BatchMode {
  const filled = texts.filter((text) => text.trim().length > 0);
  if (filled.length < 5) return 'sentences';
  const single = filled.filter(isSingleToken).length;
  return single / filled.length >= 0.6 ? 'words' : 'sentences';
}

/** One row after the per-row checks, before any batch level comparison. */
export interface RowCore {
  text: string;
  fileName?: string;
  findings: Finding[];
  metrics: RowMetrics;
}

/**
 * How much length variation a batch may have before an outlier stops meaning anything.
 * 0.35 means the median absolute deviation is under a third of the median length: rows are
 * broadly the same size, so a row far from the median is genuinely anomalous.
 */
export const LENGTH_HOMOGENEOUS_SPREAD = 0.25;
/** How much longer than the batch median a row has to be before it is worth a warning. */
export const LENGTH_OUTLIER_RATIO = 4;
/** And how far out on the robust z-scale, so a tight batch with one long row is not noise. */
export const LENGTH_OUTLIER_Z = 6;

/** Batch level checks are recomputed on the whole batch, so they are always rebuilt from scratch. */
const BATCH_CODES = new Set(['repetition.near_duplicate', 'shape.length_outlier']);

/** Per row checks only: no comparison with other rows, so a chunk can be scored on its own. */
export function analyzeRow(item: BatchItem, kind: 'text' | 'audio', mode: BatchMode = 'sentences'): RowCore {
  const script = analyzeScript(item.text);
  const findings: Finding[] = [...script.findings];

  findings.push(...analyzeLanguage(item.text, script.metrics.arabicRatio, script.metrics.letters));
  const repetition = analyzeRepetition(item.text);
  findings.push(...repetition.findings);
  const pii = analyzePii(item.text);
  findings.push(...pii.findings);
  const entities = analyzeEntities(item.text);
  findings.push(...entities.findings);
  findings.push(...analyzeProfanity(item.text));

  if (kind === 'text' && item.text.trim().length === 0) {
    findings.push({
      code: 'shape.empty',
      check: 'shape',
      severity: 'critical',
      points: 40,
      message: 'السطر فاضي: مفيش أي نص نفحصه، شيله من الدفعة.'
    });
  } else if (script.metrics.chars < 15) {
    findings.push({
      code: 'shape.too_short',
      check: 'shape',
      severity: 'minor',
      points: 6,
      message: `السطر ${script.metrics.chars} حرف بس: قصير لدرجة إنه غالبًا مش جملة كاملة.`
    });
  }

  // One token in a sentence dataset cannot be judged: there is nothing to check the dialect,
  // the shape or the meaning against. It costs no points, it only moves the row to review.
  // In a word list this is the normal shape of a row, so the flag is not raised at all.
  if (kind === 'text' && mode === 'sentences' && item.text.trim().length > 0 && isSingleToken(item.text)) {
    findings.push({
      code: 'shape.single_token',
      check: 'shape',
      severity: 'info',
      points: 0,
      message: SINGLE_TOKEN_REASON
    });
  }

  let audioMetrics: RowMetrics['audio'];
  if (kind === 'audio' && item.bytes) {
    const audio = analyzeAudio({
      fileName: item.fileName || 'audio',
      text: item.text,
      bytes: item.bytes,
      pcm: item.pcm,
      speech: item.speech
    });
    audioMetrics = audio.metrics;
    findings.push(...audio.findings);
  }

  return {
    text: item.text,
    fileName: item.fileName,
    findings,
    metrics: {
      ...script.metrics,
      topNgramShare: Math.round(repetition.topNgramShare * 1000) / 1000,
      maxSentenceRepeat: repetition.maxSentenceRepeat,
      nearDupOf: null,
      nearDupScore: null,
      lengthZ: 0,
      piiCounts: { ...pii.counts, ...entities.counts },
      dialect: detectDialect(item.text),
      audio: audioMetrics
    }
  };
}

/**
 * Batch level checks: near duplicates and length outliers against the whole batch.
 * Safe to call again on the same rows: the batch findings are dropped and rebuilt first.
 * Returns the indexes of the rows whose findings changed.
 */
export function applyBatchChecks(cores: RowCore[]): Set<number> {
  const changed = new Set<number>();

  cores.forEach((core, i) => {
    const kept = core.findings.filter((f) => !BATCH_CODES.has(f.code));
    if (kept.length !== core.findings.length) {
      core.findings = kept;
      changed.add(i);
    }
    core.metrics.nearDupOf = null;
    core.metrics.nearDupScore = null;
    core.metrics.lengthZ = 0;
  });

  const duplicates = findNearDuplicates(cores.map((c) => c.text));
  for (const [row, hit] of duplicates) {
    const target = cores[row];
    target.metrics.nearDupOf = hit.of;
    target.metrics.nearDupScore = Math.round(hit.score * 100) / 100;
    target.findings.push({
      code: 'repetition.near_duplicate',
      check: 'repetition',
      severity: 'major',
      points: 15,
      message: `السطر ده شبه مكرر من السطر رقم ${hit.of + 1} (تشابه ${Math.round(hit.score * 100)}%). واحد منهم على الأقل لازم يتشال.`
    });
    changed.add(row);
  }

  const lengths = cores.map((c) => c.metrics.chars);
  const stats = lengthStats(lengths);
  // A row is only an outlier if the rest of the batch is comparable. When one-word rows sit next
  // to long paragraphs the spread is the data, not a defect, so nothing is flagged: the same
  // principle as the name rule, the detection stays available but does not fire on ordinary
  // content. Decided with the product owner on 9 Dec 2026 (recorded in the QA report).
  // Short rows already have their own rules (shape.too_short under 15 characters, and the
  // single-token review flag), so this check only looks at rows that are much longer than the
  // rest of the batch, and only when the rest really is one comparable body of text.
  const spread = stats.median > 0 ? mad(lengths) / stats.median : 0;
  const homogeneous = lengths.length >= 5 && spread <= LENGTH_HOMOGENEOUS_SPREAD;
  cores.forEach((row, i) => {
    const z = stats.z[i] || 0;
    row.metrics.lengthZ = Math.round(z * 100) / 100;
    const longEnough = lengths[i] >= LENGTH_OUTLIER_RATIO * stats.median;
    if (homogeneous && longEnough && z > LENGTH_OUTLIER_Z) {
      row.findings.push({
        code: 'shape.length_outlier',
        check: 'shape',
        severity: 'minor',
        points: 6,
        message: `طول السطر ${lengths[i]} حرف، أطول من وسيط الدفعة (${stats.median} حرف) بأكتر من ${LENGTH_OUTLIER_RATIO} أضعاف، والباقي متجانس في الطول.`
      });
      changed.add(i);
    }
  });

  return changed;
}

export function buildRowResults(cores: RowCore[]): RowResult[] {
  return cores.map((core, index) => {
    const scored = scoreRow(core.findings);
    return {
      index,
      text: core.text,
      score: scored.score,
      verdict: scored.verdict,
      findings: core.findings,
      metrics: core.metrics,
      audioFileName: core.fileName
    };
  });
}

/** Whole batch in one call. Used for the seeded demo, the audio path and the tests. */
export function analyzeBatch(
  items: BatchItem[],
  kind: 'text' | 'audio',
  sourceName: string,
  mode: BatchMode = 'sentences'
): BatchResult {
  const cores = items.map((item) => analyzeRow(item, kind, mode));
  applyBatchChecks(cores);
  const rows = buildRowResults(cores);
  return { kind, sourceName, rows, summary: summarize(rows, kind) };
}

export interface CheckDoc {
  id: CheckId;
  title: string;
  what: string;
  limits: string;
  weights: string;
}

export const CHECKS: CheckDoc[] = [
  {
    id: 'script',
    title: 'سلامة الحروف والترميز',
    what:
      'بندور على ترميز مكسور (U+FFFD)، حروف غير مرئية (ZWJ/RLM/BOM/Soft Hyphen)، تطويل زايد، تشكيل كثيف، حروف لاتينية أو كيريلية جوّه كلمة عربية.',
    limits:
      'مش بنصحّح النص، إحنا بنفلاج بس. التطويل والتشكيل مش أخطاء في حد ذاتهم، فبنفلاجهم لما نسبتهم تبقى عالية عن المعتاد في داتا التدريب.',
    weights: 'ترميز مكسور أو حروف كيريلية: critical (-40). حروف غير مرئية أو لاتينية مخلوطة: major (-15). تطويل/تشكيل: minor (-6).'
  },
  {
    id: 'language',
    title: 'اللغة واللهجة',
    what:
      'بنقيس نسبة الحروف العربية في السطر، وبنرجّح اللهجة (مصري/خليجي/شامي/فصحى) بعدّ كلمات دالة معروفة، وبنطلع درجة ثقة مع الترجيح.',
    limits:
      'الترجيح لهجي إحصائي على كلمات دالة، مش تصنيف قاطع ولا تحديد متحدث. السطور أقل من 4 كلمات بترجع unknown بدل ترجيح، والكلمات المشتركة بين لهجتين بتقلل الثقة. اللهجة مش بتأثر على النتيجة (معلومة استرشادية بس).',
    weights: 'سطر مش عربي: major (-15). سطر مختلط: minor (-6). اللهجة نفسها مش بتخصم درجات.'
  },
  {
    id: 'repetition',
    title: 'التكرار والنسخ المكرر',
    what:
      'تكرار تلات كلمات جوّه السطر، جملة مكررة، حشو لزق، وأسطر شبه مكررة جوّه نفس الدفعة (تشابه Jaccard على شingles).',
    limits:
      'التشابه محسوب على النص بعد التطبيع (تشكيل/همزات/ترقيم)، فسطرين مختلفين في الشكل ومتطابقين في المعنى ممكن يعدّوا. عتبة الشبه المكرر 80%.',
    weights: 'حشو/تكرار: major (-15). جملة مكررة مرة: minor (-6). سطر شبه مكرر: major (-15).'
  },
  {
    id: 'shape',
    title: 'الشكل والطول',
    what: 'طول السطر بالنسبة لتوزيع الدفعة (انحراف قوي عن الوسيط بـ MAD)، وأسطر قصيرة جدًا.',
    limits: 'الانحراف بيتحسب على الدفعة نفسها، والفلاج مش بيظهر غير لما الدفعة تبقى متجانسة في الطول (انحراف متوسط أقل من 25% من الوسيط) والسطر يبقى أطول من الوسيط 4 أضعاف على الأقل، لأن دفعة فيها كلمة واحدة وفقرة طويلة التشتت فيها هو طبيعة الداتا مش عيب. السطور القصيرة ليها قواعدها (أقل من 15 حرف، وكلمة واحدة). محتاج 5 أسطر على الأقل عشان الإحصاء يبقى له معنى. السطر اللي فيه كلمة واحدة في وضع الجمل مش حكم عليه: بيتحوّل لمراجعة بشرية من غير خصم، لأن كلمة واحدة مش كفاية للحكم على الجودة أو اللهجة أو المعنى. في وضع قائمة الكلمات (قاموس/مصطلحات) الكلمة الواحدة طبيعية ومش بتتحوّل لمراجعة.',
    weights: 'طول شاذ: minor (-6). سطر أقل من 15 حرف: minor (-6). كلمة واحدة في وضع الجمل: مراجعة بشرية (0 نقطة).'
  },
  {
    id: 'audio',
    title: 'مطابقة الكلام بالنص',
    what:
      'بنفرّغ الملف الصوتي جوّه المتصفح بموديل Whisper صغير (WASM، مجاني، ومفيش أي API مدفوع)، وبنقارن التفريغ بالنص اللي رفعته بحساب نسبة الكلمات والحروف الغلط. جنب ده بنقيس مدة الملف ونسبة السكوت (WAV من الـPCM، وMP3/OGG/FLAC بعد فك الترميز) وحرف/ثانية.',
    limits:
      `الموديل مش دقيق ١٠٠٪: على ${SPEECH_MEASURED.clips} مقطع من FLEURS ar_eg، whisper-small طلع ${pct(SPEECH_MEASURED.wer)}% خطأ كلمات و${pct(SPEECH_MEASURED.cer)}% خطأ حروف، وأسوأ مقطع ${pct(SPEECH_MEASURED.worstWer)}%. عشان كده الحكم تلات حالات: مطابق لو الخطأ تحت ${pct(MATCH_MAX_WER)}% كلمات و${pct(MATCH_MAX_CER)}% حروف، مش مطابق لو الخطأ عدّى ${pct(MISMATCH_MIN_WER)}% كلمات أو ${pct(MISMATCH_MIN_CER)}% حروف، وما بينهم «محتاج مراجعة» مش حكم. اللهجة والضجة بيزودوا غلط الموديل، فسطر مصري بعيد عن الفصحى ممكن يقع في خانة المراجعة وهو سليم. السطور اللي أقل من ${MIN_REF_WORDS} كلمة، أو الملفات اللي أغلبها سكوت، أو اللي التفريغ ماشتغلش عليها، بتتعلم «مش متحقق» ومش بتاخد حكم. المدة والسكوت لسه بيتقاسوا لوحدهم، والصيغ المدعومة: WAV، MP3، OGG (Opus)، FLAC، وM4A (مدة بس لأن مفيش ديكودر AAC مجاني).`,
    weights: `ترانسكريبت فاضي: critical (-40). كلام مش مطابق للنص: major (-15). نص أقصر/أطول من الصوت، أو سكوت غالب: major (-15). سكوت عالي: minor (-6). «مش متحقق» و«محتاج مراجعة»: بدون خصم (المراجعة بتغيّر الحكم بس).`
  },
  {
    id: 'pii',
    title: 'بيانات شخصية',
    what:
      'إيميل، موبايل مصري/دولي، رقم قومي 14 رقم، رقم كارت (بفحص Luhn)، IBAN، وأسماء أشخاص محتملة (قاموس أسماء + قواعد: لقب + اسم، أو اسمين ورا بعض، أو عبد + اسم)، وعناوين (شارع/ميدان/حي/عمارة + الكلمات اللي بعدها).',
    limits:
      'ديه فلاجات مش حذف. أرقام الكروت والرقم القومي بتتعرض مقنّعة. الأسماء والعناوين بمطابقة قاموس وقواعد، مش NER مدرّب: بتفلج كلام فيه اسم علم على إنه اسم شخص، وبتفوت أسماء مش في القاموس وعناوين من غير كلمة شارع/ميدان. الاسم لوحده فلاج minor، العنوان major.',
    weights: 'أرقام وكروت وإيميل: major (-15). عنوان: major (-15). اسم شخص محتمل: minor (-6).'
  },
  {
    id: 'profanity',
    title: 'ألفاظ خارج',
    what:
      'قاموس على مستويين: ألفاظ صريحة (major) وسب خفيف/إهانة (minor)، بمصري وخليجي وشامي وفصحى. بيتطابق على مستوى الكلمة بعد تطبيع الهمزات والتاء المربوطة وتقصير الحروف الممدودة (كسسسم ← كسم).',
    limits: 'القاموس صريح ومقصود، والتغطية جزئية: السب العربي بيتكتب بأشكال كتير وبيختلف بين اللهجات، والفلاچ مش حكم نهائي.',
    weights: 'لفظ صريح: major (-15). سب خفيف: minor (-6).'
  }
];
