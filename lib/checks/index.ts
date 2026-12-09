import type { BatchResult, CheckId, Finding, RowMetrics, RowResult } from '../types';
import { analyzeScript } from './text';
import { analyzeLanguage, detectDialect } from './dialect';
import { analyzeRepetition, findNearDuplicates } from './repetition';
import { analyzePii, analyzeProfanity } from './pii';
import { analyzeEntities } from './entities';
import { analyzeAudio } from './audio';
import { lengthStats } from './shape';
import { scoreRow, summarize } from './score';

export interface BatchItem {
  text: string;
  fileName?: string;
  bytes?: Buffer;
  /** Pre-decoded PCM for compressed audio (MP3), decoded by the caller because it is async. */
  pcm?: { pcm: Float32Array; sampleRate: number } | null;
}

/** One row after the per-row checks, before any batch level comparison. */
export interface RowCore {
  text: string;
  fileName?: string;
  findings: Finding[];
  metrics: RowMetrics;
}

/** Batch level checks are recomputed on the whole batch, so they are always rebuilt from scratch. */
const BATCH_CODES = new Set(['repetition.near_duplicate', 'shape.length_outlier']);

/** Per row checks only: no comparison with other rows, so a chunk can be scored on its own. */
export function analyzeRow(item: BatchItem, kind: 'text' | 'audio'): RowCore {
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

  let audioMetrics: RowMetrics['audio'];
  if (kind === 'audio' && item.bytes) {
    const audio = analyzeAudio({ fileName: item.fileName || 'audio', text: item.text, bytes: item.bytes, pcm: item.pcm });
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
  cores.forEach((row, i) => {
    const z = stats.z[i] || 0;
    row.metrics.lengthZ = Math.round(z * 100) / 100;
    if (Math.abs(z) > 3.5 && lengths.length >= 5) {
      row.findings.push({
        code: 'shape.length_outlier',
        check: 'shape',
        severity: 'minor',
        points: 6,
        message: `طول السطر ${lengths[i]} حرف، بعيد ${Math.abs(z).toFixed(1)} انحراف عن وسيط الدفعة (${stats.median} حرف).`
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
export function analyzeBatch(items: BatchItem[], kind: 'text' | 'audio', sourceName: string): BatchResult {
  const cores = items.map((item) => analyzeRow(item, kind));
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
    limits: 'الانحراف بيتحسب على الدفعة نفسها، فدفعة كلها أسطر قصيرة مش هتتفلاج. محتاج 5 أسطر على الأقل عشان الإحصاء يبقى له معنى.',
    weights: 'طول شاذ: minor (-6). سطر أقل من 15 حرف: minor (-6).'
  },
  {
    id: 'audio',
    title: 'تطابق النص مع الصوت',
    what:
      'بنقرا مدة الملف ونسبة السكوت من WAV (PCM 16-bit) ومن MP3 بعد فك الترميز (mpg123 WASM)، وبنحسب حرف/ثانية وكلمة/ثانية، وبنفلاج لما الأرقام تخرج عن المدى الطبيعي للكلام (6–24 حرف/ثانية).',
    limits:
      'الصيغ المدعومة: WAV، MP3، OGG (Opus)، FLAC، وM4A (مدة بس من غير سكوت لأن مفيش ديكودر AAC مجاني). لو فك ترميز MP3 فشل بنرجع للمدة من هيدر الفريمات وبنقول إن السكوت مش مقاس. مش بنعمل تعرّف صوتي ولا بنقارن الكلام نفسه، فالنص ممكن يكون مطابق في الطول ومختلف في المضمون.',
    weights: 'ترانسكريبت فاضي: critical (-40). نص أقصر/أطول من الصوت، أو سكوت غالب: major (-15). سكوت عالي: minor (-6).'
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
