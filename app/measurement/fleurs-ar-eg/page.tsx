import data from '@/data/fleurs-ar-eg.json';

export const metadata = { title: 'مجموعة القياس: FLEURS ar_eg — ميزان' };

type ClipScore = { wer: number; cer: number } | null;
type Clip = {
  id: string;
  file: string;
  seconds: number;
  reference: string;
  small: ClipScore;
  base: ClipScore;
  turbo: ClipScore;
};

const clips = data.clips as Clip[];

function Cell({ score }: { score: ClipScore }) {
  if (!score) return <span className="text-sand-500">—</span>;
  return (
    <span className="num" dir="ltr">
      {score.wer}%
    </span>
  );
}

export default function FleursPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">مجموعة القياس: 40 مقطع من FLEURS (عربي مصري)</h1>
        <p className="max-w-3xl text-sm leading-7 text-sand-300">
          دي المقاطع اللي اتقاس عليها رقم التعرّف الصوتي في صفحة المنهجية: {data.totals.clips} مقطع من مجموعة اختبار
          مستقلة، {data.totals.audioSeconds} ثانية، و{data.totals.refWords} كلمة مرجعية. المرجع بتاع كل مقطع ودرجته
          منشورين هنا، عشان أي حد يقدر يراجع الرقم أو يعيده.
        </p>
      </header>

      <section className="card p-5">
        <h2 className="text-sm font-bold">المصدر والترخيص</h2>
        <ul className="mt-3 space-y-2 text-sm leading-7 text-sand-300">
          <li>
            المجموعة: FLEURS، إعداد <span dir="ltr" className="num">ar_eg</span>، تقسيمة{' '}
            <span dir="ltr" className="num">test</span>. المصدر:{' '}
            <a className="underline" href={data.sourceUrl} target="_blank" rel="noreferrer">
              google/fleurs
            </a>
            ، والورقة البحثية:{' '}
            <a className="underline" href={data.paperUrl} target="_blank" rel="noreferrer">
              arXiv 2205.12446
            </a>
            .
          </li>
          <li>
            الترخيص: {data.license} — بيتسمح بإعادة النشر بشرط ذكر المصدر والرابط وتوضيح التغيير. اتأكدنا منه من كارت
            المجموعة نفسه مش من الذاكرة:{' '}
            <a className="underline" href={data.licenseUrl} target="_blank" rel="noreferrer">
              نص الترخيص
            </a>
            .
          </li>
          <li>
            الاختيار: {data.selection}. المجموعة الكاملة فيها 427 مقطع، وإحنا استخدمنا 40 بس.
          </li>
          <li>
            <span className="font-semibold">الصوت مش محفوظ في الريبو.</span> المرجع والنتايج محفوظين، والصوت بيتحمّل من
            مصدره بأمر واحد: <span dir="ltr" className="num">node scripts/asr-measurement/fetch-clips.mjs</span>
          </li>
        </ul>
      </section>

      <section className="card p-5">
        <h2 className="text-sm font-bold">النتايج على المجموعة دي</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="text-xs text-sand-500">
              <tr>
                <th className="py-2 font-normal">الموديل</th>
                <th className="py-2 font-normal">النسخة</th>
                <th className="py-2 font-normal">مقاطع</th>
                <th className="py-2 font-normal">كلمات غلط</th>
                <th className="py-2 font-normal">حروف غلط</th>
                <th className="py-2 font-normal">البيئة</th>
              </tr>
            </thead>
            <tbody>
              {data.runs.map((run) => (
                <tr key={run.model + run.quantization} className="border-t border-[#EDE5D4]">
                  <td className="py-2" dir="ltr">
                    {run.model}
                  </td>
                  <td className="num py-2" dir="ltr">
                    {run.quantization}
                  </td>
                  <td className="num py-2">{run.clips}</td>
                  <td className="metric py-2 text-sand-100">{run.wer}%</td>
                  <td className="metric py-2 text-sand-100">{run.cer}%</td>
                  <td className="py-2 text-xs text-sand-500" dir="ltr">
                    {run.environment}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs leading-6 text-sand-500">
          النسخة اللي بتشتغل في المتصفح هي turbo q8، ودي <span className="font-semibold text-sand-100">لسه ماتقاسش</span>{' '}
          على المجموعة دي: محتاجة ذاكرة أكبر من اللي كانت متاحة وقت القياس. الرقم اللي فوق لـturbo بنسخة q4 وعلى 12 مقطع،
          مش 40.
        </p>
      </section>

      <section className="card p-5">
        <h2 className="text-sm font-bold">المقاطع والمراجع والدرجات</h2>
        <p className="mt-2 text-xs leading-6 text-sand-500">
          الدرجة لكل مقطع لوحدها (كلمات غلط). الشرطة يعني المقطع ماتقاسش على الموديل ده.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-right text-sm">
            <thead className="text-xs text-sand-500">
              <tr>
                <th className="py-2 font-normal">#</th>
                <th className="py-2 font-normal">المقطع</th>
                <th className="py-2 font-normal">ثواني</th>
                <th className="py-2 font-normal">small</th>
                <th className="py-2 font-normal">base</th>
                <th className="py-2 font-normal">turbo q4</th>
                <th className="py-2 font-normal">النص المرجعي</th>
              </tr>
            </thead>
            <tbody>
              {clips.map((clip, index) => (
                <tr key={clip.file} className="border-t border-[#EDE5D4] align-top">
                  <td className="num py-2 text-sand-500">{index + 1}</td>
                  <td className="py-2 text-xs text-sand-500" dir="ltr">
                    {clip.file.replace('.wav', '')}
                  </td>
                  <td className="num py-2">{clip.seconds}</td>
                  <td className="py-2">
                    <Cell score={clip.small} />
                  </td>
                  <td className="py-2">
                    <Cell score={clip.base} />
                  </td>
                  <td className="py-2">
                    <Cell score={clip.turbo} />
                  </td>
                  <td className="py-2 text-sand-300">{clip.reference}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-sm font-bold">إزاي تعيد القياس</h2>
        <pre dir="ltr" className="mt-3 overflow-x-auto rounded bg-black/30 p-3 text-xs leading-6 text-sand-300">
{`node scripts/asr-measurement/fetch-clips.mjs
ASR_MODEL=onnx-community/whisper-small OUT_DIR=asr-audio/fleurs-ar-eg \\
  node scripts/asr-measurement/transcribe.mjs \\
  scripts/asr-measurement/selection40.json /tmp/results-small.json
npx tsc lib/wer.ts --outDir /tmp/werjs --module es2022 --target es2022 --skipLibCheck
node scripts/asr-measurement/score.mjs /tmp/results-small.json \\
  onnx-community/whisper-small scripts/asr-measurement/selection40.json \\
  > scripts/asr-measurement/score-small40.json
node scripts/asr-measurement/build-results.mjs`}
        </pre>
        <p className="mt-3 text-xs leading-6 text-sand-500">
          التطبيع قبل أي مقارنة زي ما هو في <span dir="ltr" className="num">lib/wer.ts</span>: شيل التشكيل والتطويل
          وعلامات الاتجاه، توحيد الهمزات والياء والتاء المربوطة، أرقام إنجليزية، شيل الترقيم، وضغط المسافات. تفاصيل
          الترخيص والتغيير على الداتا في <span dir="ltr" className="num">scripts/asr-measurement/DATA_CARD.md</span>.
        </p>
      </section>
    </div>
  );
}
