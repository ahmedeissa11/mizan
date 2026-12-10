import { CHECKS } from '@/lib/checks';
import { PASS_THRESHOLD } from '@/lib/checks/score';
import { SCORE_BANDS } from '@/lib/scoreBands';

export const metadata = { title: 'المنهجية — ميزان' };

export default function MethodologyPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">المنهجية: كل فحص بيقيس إيه، وحدوده إيه</h1>
        <p className="max-w-3xl text-sm leading-7 text-sand-300">
          كل الفحوصات حتمية: نفس الداتا بتطلع نفس النتيجة كل مرة، وكل خصم درجة له سبب مكتوب ومربوط بموضع في السطر. مفيش
          أي موديل لغوي أو API مدفوع داخل الحساب، فالأرقام قابلة للمراجعة سطر بسطر.
        </p>
      </header>

      <section className="card p-5">
        <h2 className="text-sm font-bold">إزاي الدرجة بتتحسب</h2>
        <ul className="mt-3 space-y-2 text-sm leading-7 text-sand-300">
          <li>
            كل سطر يبدأ من <span className="num font-semibold text-white">100</span>، وكل ملاحظة بتخصم وزن ثابت حسب خطورتها:
            critical <span className="num text-red-300">-40</span>، major <span className="num text-amber-300">-15</span>،
            minor <span className="num text-sand-300">-6</span>، وملاحظات استرشادية بدون خصم.
          </li>
          <li>
            الدرجة بتتوقف عند صفر كحد أدنى. الحكم «راسب» لو فيه أي ملاحظة critical أو major، أو لو الدرجة أقل من{' '}
            <span className="num font-semibold text-white">{PASS_THRESHOLD}</span>.
          </li>
          <li>الملاحظة الواحدة بتتحسب مرة واحدة لكل سطر حتى لو اتكررت، عشان سطر واحد ما يسحبش الدرجة لتحت أكتر من اللازم.</li>
          <li>فحوصات الدفعة (شبه المكرر، الطول الشاذ) بتتقاس على توزيع الدفعة نفسها، مش على عتبة ثابتة.</li>
        </ul>
      </section>

      <section className="card p-5">
        <h2 className="text-sm font-bold">كلمات الحكم على الدفعة، وعتباتها</h2>
        <p className="mt-2 text-xs leading-6 text-sand-300">
          درجة الدفعة رقم لوحده مش بيقول حاجة، فبينزلها كلمة حكم من تلات كلمات. العتبات دي مكتوبة هنا عشان أي حد يشوف
          فين الخط ويختلف معاه:
        </p>
        <ul className="mt-3 space-y-2 text-sm leading-7 text-sand-300">
          {SCORE_BANDS.map((band) => (
            <li key={band.key}>
              <span className="font-semibold text-white">{band.label}</span>{' '}
              <span className="num text-sand-500">({band.min}+)</span> — {band.meaning}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[11px] leading-5 text-sand-500">
          عتبة «مقبولة مع مراجعة» هي نفس عتبة نجاح السطر الواحد ({PASS_THRESHOLD})، عشان حكم الدفعة وحكم السطور ما يتناقضوش.
          لو العتبات اتغيرت، الصفحة دي بتتغير معاها.
        </p>
      </section>

      <section className="grid gap-3 lg:grid-cols-2">
        {CHECKS.map((check) => (
          <article key={check.id} className="card p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold">{check.title}</h2>
              <span className="text-[11px] text-sand-500" dir="ltr">
                {check.id}
              </span>
            </div>
            <p className="mt-2 text-xs leading-6 text-sand-300">{check.what}</p>
            <p className="mt-2 text-xs leading-6 text-amber-200/90">
              <span className="font-semibold">حدوده: </span>
              {check.limits}
            </p>
            <p className="mt-2 text-[11px] leading-5 text-sand-500">{check.weights}</p>
          </article>
        ))}
      </section>

      <section className="card p-5">
        <h2 className="text-sm font-bold">الحساب والإيميل</h2>
        <ul className="mt-3 list-inside list-disc space-y-1.5 text-sm leading-7 text-sand-300">
          <li>
            تأكيد الإيميل واسترجاع الباسورد بالإيميل <span className="font-semibold">مقفولين على النسخة المنشورة دي</span>،
            لأن مفيش خدمة إرسال إيميل متظبطة. الصفحات والأكواد موجودة ومتغطية باختبارات، وبتشتغل لما يتحط مفتاح
            الإرسال في إعدادات السيرفر.
          </li>
          <li>الطريقة الوحيدة لاسترجاع الحساب دلوقتي هي تغيير الباسورد وانت داخل من صفحة حسابك. لو الباسورد ضاع ومفيش جلسة مفتوحة، الحساب مش هينفع يترجع.</li>
          <li>الإيميلات متخزنة لكن مش متأكدة، والدفعات بتشتغل عادي قبل أي تأكيد وبتفضل شغالة لو التأكيد مش موجود.</li>
        </ul>
      </section>

      <section className="card p-5">
        <h2 className="text-sm font-bold">حاجات المنصة مش بتعملها</h2>
        <ul className="mt-3 list-inside list-disc space-y-1.5 text-sm leading-7 text-sand-300">
          <li>مش بتصلّح النص ولا بتحذف سطور تلقائيًا: كل حاجة فلاج للمراجعة، والقرار للمستخدم.</li>
          <li>
            مفيش أي تحليل صوتي: المنصة بتفحص نصوص بس، ومفيش رفع صوت ولا تفريغ ولا موديل بيتحمّل في المتصفح.
          </li>
          <li>
            كشف الأسماء والعناوين بقواعد وقائمة أسماء (gazetteer) مش موديل NER مدرّب: بيطلع إيجابيات كاذبة وممكن
            يفوّت حالات. الأسماء ملاحظة خفيفة، والعناوين ملاحظة كبيرة، والاتنين للمراجعة مش للحذف التلقائي.
          </li>
          <li>اللهجة ترجيح إحصائي على كلمات دالة، مش تحديد متحدث ولا بلد.</li>
        </ul>
      </section>


    </div>
  );
}
