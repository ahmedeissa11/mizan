import type { RowResult } from '@/lib/types';
import { LAYER_COPY, audioLayers } from '@/lib/audioLayers';
import { reasonLabel } from '@/lib/checks/score';
import { SPEECH_VERDICT_LABEL, speechSummary } from '@/lib/speech';

const fmt = (value: number | null, suffix: string) =>
  value === null || value === undefined ? '—' : `${value}${suffix}`;

/** Three labelled blocks, so a reader can tell which result came from which source. */
export function AudioLayers({ row }: { row: RowResult }) {
  const layers = audioLayers(row);
  if (!layers) return null;
  const { text, measurements, alignment, rechecked } = layers;

  return (
    <div className="mt-2 grid gap-2 rounded-xl border border-[#E2DACA] bg-[#F7F2E6] p-2.5 text-[11px] leading-6 sm:grid-cols-3">
      <div>
        <p className="font-bold text-sand-200">١ · {LAYER_COPY.textTitle}</p>
        <p className="num text-sand-400">
          {text.score} / 100 · {text.findings.length ? `${text.findings.length} ملاحظة` : 'من غير ملاحظات'}
        </p>
        <p className="text-sand-500">{rechecked ? LAYER_COPY.textRechecked : LAYER_COPY.textOriginal}</p>
      </div>
      <div>
        <p className="font-bold text-sand-200">٢ · {LAYER_COPY.measurementsTitle}</p>
        <p className="num text-sand-400" dir="ltr">
          {fmt(measurements.durationSec, 's')} · {measurements.silenceRatio === null ? 'سكوت —' : `سكوت ${Math.round(measurements.silenceRatio * 100)}%`} ·{' '}
          {fmt(measurements.charsPerSecond, ' حرف/ث')}
        </p>
        <p className="text-sand-500">{LAYER_COPY.measurementsNote}</p>
      </div>
      <div>
        <p className="font-bold text-sand-200">٣ · {LAYER_COPY.alignmentTitle}</p>
        <p className="num text-sand-400">
          {measurements.speech
            ? `${SPEECH_VERDICT_LABEL[measurements.speech.verdict]} · ${speechSummary(measurements.speech)}`
            : SPEECH_VERDICT_LABEL.unchecked}
        </p>
        <p className="text-sand-500">
          {alignment.findings.length
            ? alignment.findings.map((finding) => reasonLabel(finding.code)).join(' · ')
            : 'مفيش تعارض في الطول أو السكوت'}
        </p>
        <p className={rechecked ? 'text-amber-300' : 'text-sand-500'}>
          {rechecked ? LAYER_COPY.alignmentStale : LAYER_COPY.alignmentOriginal}
        </p>
      </div>
    </div>
  );
}
