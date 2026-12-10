import Link from 'next/link';
import { ApiPlayground } from '@/components/ApiPlayground';

export const metadata = {
  title: 'ميزان API — التوثيق',
  description: 'ميزان، منصة ذكاء جودة للداتا العربية: ابعت دفعة نصوص عربية واستلم تقرير جودة كامل بأرقام وأسباب لكل سطر.'
};

const CODE_BLOCK = 'overflow-x-auto rounded-xl border border-[#E2DACA] bg-ink-950 p-3 text-[11px] leading-6 text-sand-200';

function Code({ children }: { children: string }) {
  return (
    <pre className={CODE_BLOCK} dir="ltr">
      <code>{children}</code>
    </pre>
  );
}

export default function DocsPage() {
  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <span className="chip border-mint-500/30 bg-mint-500/10 text-mint-400">API v1</span>
        <h1 className="text-2xl font-bold sm:text-3xl">توثيق ميزان API</h1>
        <p className="max-w-2xl text-sm leading-7 text-sand-300">
          نفس محرّك الفحص اللي في الموقع، من غير واجهة: بتبعت دفعة نصوص عربية، وبترجعلك درجة وسبب لكل سطر وتقرير للدفعة
          كلها. الـ API للنصوص بس، وفحوصاته كلها حتمية (deterministic) وبتشتغل على السيرفر: مفيش أي موديل مدفوع في الطريق.
        </p>
      </header>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">جرّبها من هنا</h2>
        <p className="max-w-2xl text-sm leading-7 text-sand-300">
          حط مفتاحك واكتب سطور، والطلب بيتنفذ فعليًا على السيرفر وبيعمل دفعة حقيقية على حسابك. الرد بيظهر جنب الطلب نفسه
          بالـ curl عشان تنسخه وتستخدمه في الكود.
        </p>
        <ApiPlayground />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">1. المفتاح</h2>
        <p className="text-sm leading-7 text-sand-300">
          اعمل مفتاح من <Link href="/account" className="text-mint-400 hover:underline">صفحة حسابك</Link> (قسم «مفاتيح
          API»). المفتاح بيظهر مرة واحدة، وبعدها بنحفظ الهاش بس، فلو ضاع اعمل واحد جديد والغي القديم. بتبعته في الهيدر:
        </p>
        <Code>{`Authorization: Bearer mz_live_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx`}</Code>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">2. نقاط النهاية</h2>
        <div className="card overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="border-b border-[#E2DACA] text-sand-400">
              <tr>
                <th className="p-3">الطلب</th>
                <th className="p-3">الوصف</th>
              </tr>
            </thead>
            <tbody className="text-sand-200">
              <tr className="border-b border-[#EDE5D4]">
                <td className="p-3 font-mono" dir="ltr">POST /api/v1/batches</td>
                <td className="p-3">ينشئ دفعة ويعالج أول دفعة أسطر. بيرجع 202 و id.</td>
              </tr>
              <tr className="border-b border-[#EDE5D4]">
                <td className="p-3 font-mono" dir="ltr">GET /api/v1/batches/:id</td>
                <td className="p-3">حالة الدفعة + التقرير لما تخلص (قراءة بس).</td>
              </tr>
              <tr className="border-t border-[#EDE5D4]">
                <td className="p-3 font-mono" dir="ltr">POST /api/v1/batches/:id/process</td>
                <td className="p-3">بيقدّم المعالجة خطوة. كرره لحد ما status=ready.</td>
              </tr>
              <tr className="border-b border-[#EDE5D4]">
                <td className="p-3 font-mono" dir="ltr">GET /api/v1/batches/:id/export?format=csv|json</td>
                <td className="p-3">تنزيل كل الأسطر بدرجاتها وأسبابها.</td>
              </tr>
              <tr>
                <td className="p-3 font-mono" dir="ltr">GET /api/v1/batches</td>
                <td className="p-3">آخر 50 دفعة على حسابك.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">3. ابعت دفعة</h2>
        <p className="text-sm leading-7 text-sand-300">
          الـ body لازم يكون JSON فيه <span dir="ltr" className="font-mono text-xs">rows</span> (مصفوفة نصوص) أو مصفوفة
          كائنات فيها <span dir="ltr" className="font-mono text-xs">text</span>.
        </p>
        <Code>{`curl -X POST https://mizan-arabic-data-quality.vercel.app/api/v1/batches \\
  -H "Authorization: Bearer $MIZAN_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "name": "batch-2026-12",
    "rows": [
      "النهاردة الجو حلو في القاهرة",
      "هذا النص مكتوب بالفصحى وليس فيه لهجة محلية",
      "اتصل بي على 01012345678"
    ]
  }'`}</Code>
        <Code>{`{
  "id": "420b30e861ff44609b8c997a3e196fa6",
  "status": "processing",
  "total": 3,
  "processed": 0,
  "passRate": null,
  "urls": {
    "self": "/api/v1/batches/420b30e861ff44609b8c997a3e196fa6",
    "report": "/batches/420b30e861ff44609b8c997a3e196fa6",
    "export": "/api/v1/batches/420b30e861ff44609b8c997a3e196fa6/export?format=csv"
  }
}`}</Code>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">4. استنى النتيجة</h2>
        <p className="text-sm leading-7 text-sand-300">
          الدفعات الكبيرة بتتعالج على دفعات عشان مفيش request يعلّق. الـ <span dir="ltr" className="font-mono text-xs">GET</span>{' '}
          للقراءة بس ومبيغيّرش حاجة. لتقديم المعالجة ابعت <span dir="ltr" className="font-mono text-xs">POST /api/v1/batches/:id/process</span>{' '}
          وكرره لحد ما <span dir="ltr" className="font-mono text-xs">status</span>{' '}
          يبقى <span dir="ltr" className="font-mono text-xs">ready</span> (أو <span dir="ltr" className="font-mono text-xs">failed</span>). دفعة 900 سطر بتخلص في 3 طلبات تقريبًا.
        </p>
        <Code>{`const BASE = 'https://mizan-arabic-data-quality.vercel.app';
const headers = { Authorization: \`Bearer \${process.env.MIZAN_KEY}\` };

const created = await fetch(\`\${BASE}/api/v1/batches\`, {
  method: 'POST',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify({ name: 'nightly', rows: myArabicRows })
}).then((r) => r.json());

let report = created;
while (report.status === 'processing') {
  await fetch(\`\${BASE}/api/v1/batches/\${created.id}/process\`, { method: 'POST', headers });
  report = await fetch(\`\${BASE}/api/v1/batches/\${created.id}\`, { headers }).then((r) => r.json());
}

console.log(report.passRate, report.summary.topReasons);`}</Code>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">5. شكل التقرير</h2>
        <p className="text-sm leading-7 text-sand-300">
          لما الدفعة تخلص، الاستجابة بتبقى فيها <span dir="ltr" className="font-mono text-xs">summary</span> (نسبة النجاح،
          أكتر أسباب الرسوب بأعدادها، توزيع الفحوصات، اللهجات) و<span dir="ltr" className="font-mono text-xs">rows</span>{' '}
          (أول 200 سطر: درجة، حكم، أكواد الأسباب، اللهجة). الأسطر الكاملة بتتنزّل من الـ export.
        </p>
        <Code>{`{
  "id": "...", "status": "ready", "total": 900, "processed": 900,
  "passRate": 62.7,
  "summary": { "total": 900, "pass": 564, "fail": 336, "passRate": 62.7, "topReasons": [ ... ] },
  "rows": [
    { "row": 1, "score": 85, "verdict": "pass", "reasons": [], "dialect": "egyptian", "text": "..." },
    { "row": 2, "score": 45, "verdict": "fail", "reasons": ["pii.phone"], "dialect": "msa", "text": "..." }
  ],
  "rowsTruncated": true
}`}</Code>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">6. الحدود</h2>
        <ul className="space-y-2 text-sm leading-7 text-sand-300">
          <li>• 20,000 سطر في الدفعة، و5,000 حرف للسطر الواحد.</li>
          <li>• 60 طلب في الدقيقة لكل مفتاح. الردود فيها <span dir="ltr" className="font-mono text-xs">x-ratelimit-remaining</span>، والـ 429 فيها <span dir="ltr" className="font-mono text-xs">retry-after</span>.</li>
          <li>• 5 مفاتيح شغالة كحد أقصى للحساب الواحد.</li>
          <li>• الـ API للدفعات النصية. دفع الصوت والترانسكريبت موجودة في الواجهة بس دلوقتي.</li>
          <li>• كل دفعة مربوطة بالحساب اللي عمل المفتاح، ومفيش حساب تاني يقدر يقراها.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold">7. الأخطاء</h2>
        <div className="card overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="border-b border-[#E2DACA] text-sand-400">
              <tr>
                <th className="p-3">الكود</th>
                <th className="p-3">المعنى</th>
              </tr>
            </thead>
            <tbody className="text-sand-200">
              <tr className="border-b border-[#EDE5D4]"><td className="p-3 font-mono" dir="ltr">401</td><td className="p-3">مفتاح ناقص أو ملغي.</td></tr>
              <tr className="border-b border-[#EDE5D4]"><td className="p-3 font-mono" dir="ltr">400</td><td className="p-3">الـ body مش صالح أو مفيش أسطر.</td></tr>
              <tr className="border-b border-[#EDE5D4]"><td className="p-3 font-mono" dir="ltr">404</td><td className="p-3">الدفعة مش موجودة أو مش على حسابك.</td></tr>
              <tr className="border-b border-[#EDE5D4]"><td className="p-3 font-mono" dir="ltr">409</td><td className="p-3">الدفعة لسه بتتعالج (في الـ export).</td></tr>
              <tr className="border-b border-[#EDE5D4]"><td className="p-3 font-mono" dir="ltr">413</td><td className="p-3">أكتر من 20,000 سطر.</td></tr>
              <tr><td className="p-3 font-mono" dir="ltr">429</td><td className="p-3">تعديت 60 طلب في الدقيقة.</td></tr>
            </tbody>
          </table>
        </div>
        <p className="text-[11px] leading-6 text-sand-500">
          ملاحظة: مفيش SDK رسمي دلوقتي، وكل الأمثلة فوق شغالة بـ fetch العادي. لو حصل خطأ في السيرفر بيرجع 500 وفيه رسالة
          نصية، ومش بيتحسب في حد الطلبات.
        </p>
      </section>
    </div>
  );
}
