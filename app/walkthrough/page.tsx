import Link from 'next/link';

export const metadata = {
  title: 'ميزان — مثال حقيقي من الرفع للتقرير',
  description: 'مشاهدة خطوة بخطوة: دفعة داتا عربية بتترفع، بتتفحص، وبتطلع تقرير بأرقام وأسباب لكل سطر.'
};

const STEPS = [
  {
    n: '1',
    title: 'ترفع الدفعة',
    body:
      'ملف CSV أو JSONL فيه عمود نص، أو ملفات صوت مع ترانسكريبتها. الدفعة التجريبية اللي في الموقع 55 سطر من داتا عربية حقيقية الشكل: جمل مصرية وفصحى، شوية تكرار، شوية بيانات شخصية، وحاجات مكسورة بالقصد.',
    link: { href: '/', label: 'ارفع دفعتك' }
  },
  {
    n: '2',
    title: 'بتتفحص سطر بسطر',
    body:
      'كل سطر بيعدي على سبع فحوصات حتمية: سلامة الترميز، اللغة واللهجة، التكرار، الشكل والطول، تطابق الصوت مع النص، البيانات الشخصية (بما فيها أسماء وعناوين محتملة)، والألفاظ. مفيش أي موديل مدفوع في الطريق، فالنتيجة بتتكرر بنفس الأرقام كل مرة.',
    link: { href: '/methodology', label: 'المنهجية بالتفصيل' }
  },
  {
    n: '3',
    title: 'بتستلم تقرير بالأرقام',
    body:
      'في الدفعة التجريبية: 78.2% نسبة نجاح، متوسط درجة 94.9 من 100، وأكتر أسباب الرسوب كانت أطوال شاذة عن الدفعة، وأسماء أشخاص محتملة، وأسطر شبه مكررة. كل سبب من دول جنبه عدد الأسطر وأرقامها، وتقدر تنزل النتيجة كلها CSV أو JSON.',
    link: { href: '/batches/demo', label: 'افتح تقرير الدفعة التجريبية' }
  }
];

export default function WalkthroughPage() {
  return (
    <div className="space-y-8">
      <header className="space-y-3">
        <span className="chip border-mint-500/30 bg-mint-500/10 text-mint-400">مثال حقيقي</span>
        <h1 className="text-2xl font-bold sm:text-3xl">من الرفع للتقرير، على دفعة حقيقية</h1>
        <p className="max-w-2xl text-sm leading-7 text-sand-300">
          الدفعة التجريبية مفتوحة لأي حد من غير تسجيل: نفس الأرقام اللي تحت هي نفس الأرقام اللي هتشوفها لما تفتح التقرير.
          مفيش لقطات معدّلة ولا أرقام من ورق.
        </p>
      </header>

      <section className="grid gap-3 lg:grid-cols-3">
        {STEPS.map((step) => (
          <article key={step.n} className="card flex flex-col p-5">
            <span className="num text-xs text-mint-400">خطوة {step.n}</span>
            <h2 className="mt-1 text-base font-bold">{step.title}</h2>
            <p className="mt-2 flex-1 text-xs leading-6 text-sand-300">{step.body}</p>
            <Link href={step.link.href} className="mt-3 text-xs text-mint-400 hover:underline">
              {step.link.label} ←
            </Link>
          </article>
        ))}
      </section>

      <section className="card space-y-3 p-5">
        <h2 className="text-sm font-bold">شكل التقرير</h2>
        <p className="text-xs leading-6 text-sand-400">
          نفس الشاشة دي بتفتح من غير حساب، وبتشتغل على الموبايل زي الديسكتوب من غير سكرول أفقي.
        </p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/walkthrough/report.png" alt="تقرير الدفعة التجريبية على الديسكتوب" className="w-full rounded-xl border border-white/10" />
        <div className="grid gap-3 sm:grid-cols-[220px_1fr] sm:items-start">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/walkthrough/report-mobile.png" alt="تقرير الدفعة التجريبية على الموبايل" className="w-full rounded-xl border border-white/10 sm:w-[220px]" />
          <div className="text-xs leading-7 text-sand-300">
            <p className="font-semibold text-sand-100">اللي بيتكرر في كل سطر:</p>
            <ul className="mt-1 space-y-1">
              <li>• درجة من 100 وحكم ناجح/راسب.</li>
              <li>• كل سبب نزّل الدرجة، بكوده ووزنه، ومكانه في النص.</li>
              <li>• اللهجة كترجيح بدرجة ثقة، مش كحقيقة.</li>
              <li>• أرقام الصوت لو الدفعة صوتية: حرف/ثانية ونسبة السكوت.</li>
            </ul>
          </div>
        </div>
      </section>

      <section className="card p-5">
        <h2 className="text-sm font-bold">بتفرق معاك إزاي</h2>
        <p className="mt-2 text-xs leading-7 text-sand-300">
          قبل ما تدفع فلوس على داتا عربية، التقرير ده بيوريك نسبة اللي يستاهل منها، وأكتر حاجة بتكسر الداتا عندك، والأسطر
          اللي محتاجة مراجعة بشرية. ولو بتشتغل على pipeline، نفس الحاجة متاحة من الـ API بمفتاح من حسابك.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/batches/demo" className="btn-primary text-xs">
            افتح الدفعة التجريبية
          </Link>
          <Link href="/docs" className="btn-ghost text-xs">
            توثيق الـ API
          </Link>
        </div>
      </section>
    </div>
  );
}
