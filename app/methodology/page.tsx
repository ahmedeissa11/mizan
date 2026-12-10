import { CHECKS } from '@/lib/checks';
import { PASS_THRESHOLD } from '@/lib/checks/score';
import { SCORE_BANDS } from '@/lib/scoreBands';
import {
  MATCH_MAX_CER,
  MATCH_MAX_WER,
  MIN_REF_WORDS,
  MISMATCH_MIN_CER,
  MISMATCH_MIN_WER,
  SPEECH_MEASURED
} from '@/lib/speech';
import { pct } from '@/lib/wer';

export const metadata = { title: 'المنهجية — ميزان' };

export default function MethodologyPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">المنهجية: كل فحص بيقيس إيه، وحدوده إيه</h1>
        <p className="max-w-3xl text-sm leading-7 text-sand-300">
          ستة من الفحوصات حتمية: نفس الداتا بتطلع نفس النتيجة كل مرة، وكل خصم درجة له سبب مكتوب ومربوط بموضع في السطر.
          فحص الصوت بيفرّغ الملف بموديل Whisper جوّه المتصفح: مجاني، وبينزل على جهازك مرة واحدة، ومفيش أي API مدفوع في
          المنصة كلها. الموديل نفسه مش دقيق ١٠٠٪، وعشان كده ليه عتبات معلنة وحالة «مش متحقق» بدل حكم مخترع.
        </p>
      </header>

      <section className="card p-5">
        <h2 className="text-sm font-bold">إزاي الدرجة بتتحسب</h2>
        <ul className="mt-3 space-y-2 text-sm leading-7 text-sand-300">
          <li>
            كل سطر يبدأ من <span className="num font-semibold text-sand-100">100</span>، وكل ملاحظة بتخصم وزن ثابت حسب خطورتها:
            critical <span className="num text-red-300">-40</span>، major <span className="num text-amber-300">-15</span>،
            minor <span className="num text-sand-300">-6</span>، وملاحظات استرشادية بدون خصم.
          </li>
          <li>
            الدرجة بتتوقف عند صفر كحد أدنى. الحكم «راسب» لو فيه أي ملاحظة critical أو major، أو لو الدرجة أقل من{' '}
            <span className="num font-semibold text-sand-100">{PASS_THRESHOLD}</span>.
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
              <span className="font-semibold text-sand-100">{band.label}</span>{' '}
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
            فحص الصوت بيفرّغ الملف محليًا وبيقارن الكلام بالنص، بس مش بيحكم على جودة التفريغ نفسه ولا بيصلّح النص:
            الموديل لو غلط في كلمة، الغلط ده بيتحسب على النص. عشان كده العتبات واسعة، والنتيجة اللي في النص الغلط
            والمطابقة الحقيقية بتقع في خانة «محتاج مراجعة» مش في خانة «راسب».
          </li>
          <li>
            كشف الأسماء والعناوين بقواعد وقائمة أسماء (gazetteer) مش موديل NER مدرّب: بيطلع إيجابيات كاذبة وممكن
            يفوّت حالات. الأسماء ملاحظة خفيفة، والعناوين ملاحظة كبيرة، والاتنين للمراجعة مش للحذف التلقائي.
          </li>
          <li>اللهجة ترجيح إحصائي على كلمات دالة، مش تحديد متحدث ولا بلد.</li>
        </ul>
      </section>

      <section className="card p-5">
        <h2 className="text-sm font-bold">التعرّف الصوتي: جودة النص اللي بيطلع، مش جودة الداتا</h2>
        <p className="mt-3 text-sm leading-7 text-sand-300">
          صفحة «تحويل الصوت لنص» بتشتغل بموديل Whisper جوّه المتصفح (WASM)، من غير سيرفر ومن غير API مدفوع. التطبيع
          قبل أي مقارنة: شيل التشكيل والتطويل وعلامات الاتجاه، توحيد الهمزات والياء والتاء المربوطة، تحويل الأرقام
          العربية لأرقام إنجليزية، شيل الترقيم، وضغط المسافات. مفيش تجريد للجذور ولا مطابقة معاني.
        </p>
                <p className="mt-3 text-sm leading-7 text-sand-300">
          <span className="font-semibold">اللي اتقاس فعلاً:</span> على 40 مقطع من مجموعة اختبار مستقلة (FLEURS ar_eg
          test، إجمالي 291 ثانية و509 كلمة مرجعية):
        </p>
        <ul className="mt-2 space-y-1 text-sm leading-7 text-sand-300">
          <li>
            small: <span className="metric text-sand-100">30.5%</span> كلمات غلط و
            <span className="metric text-sand-100">10.1%</span> حروف غلط
          </li>
          <li>
            base: <span className="metric text-sand-100">84.3%</span> كلمات غلط و
            <span className="metric text-sand-100">38.1%</span> حروف غلط — على نفس المقاطع، يعني مش صالح للاستخدام
          </li>
          <li>
            turbo (الافتراضي): <span className="metric text-sand-100">12.4%</span> كلمات غلط و
            <span className="metric text-sand-100">4.2%</span> حروف غلط على 12 مقطع من نفس المجموعة — بس بنسخة q4 من
            الموديل، مش النسخة q8 اللي بتشتغل في المتصفح
          </li>
        </ul>
        <p className="mt-2 text-sm leading-7 text-sand-300">
          الفرق بين small وbase مش بسيط: نفس المقاطع ونفس التطبيع، والنتيجة اتغيرت من خُمس الكلام غلط لتلات أرباعه. ده
          اللي بيخلي اختيار الموديل جزء من القرار مش تفصيلة. المراجع والدرجة بتاعة كل مقطع منشورين في{' '}
          <a className="underline" href="/measurement/fleurs-ar-eg/">
            /measurement/fleurs-ar-eg/
          </a>{' '}
          عشان أي حد يراجع الرقم. الصوت نفسه مش محفوظ في الريبو (الترخيص بيسمح، بس الصوت مكانه مش في git)، وبيتحمّل من
          FLEURS بأمر واحد مكتوب في نفس الصفحة، فإعادة القياس لسه ممكنة.
        </p>
        <ul className="mt-3 list-inside list-disc space-y-1.5 text-sm leading-7 text-sand-300">
          <li>
            موديل turbo (الافتراضي) <span className="font-semibold">لسه ماتقاسش</span> على مجموعة مستقلة. رقمه الحالي
            (14.8%) من مقطع تجريبي واحد طوله 24.3 ثانية، ومكتوب جنبه كده في صفحة التفريغ. تشغيله هنا محتاج ذاكرة أكبر من
            المتاحة في بيئة القياس، وكمان نسخة q8 بقت بتوقّع المتصفح (الصفحة بتقع وهي بتحمّل الموديل) على جهاز بذاكرة
            صغيرة، فالقياس اللي اتسجل لـturbo هنا بنسخة q4. النسخة q8 لسه محتاجة جهاز بذاكرة أكبر، ولحد ما تتقاس مفيش
            رقم ليها غير الـ14.8% بتاع المقطع الواحد.
          </li>
          <li>
            جودة التعرّف الصوتي حاجة، وجودة الداتا حاجة تانية: فحص الدفعة بيستخدم التفريغ للكشف عن ترانسكريبت مش بتاع
            الصوت ده، مش للحكم على دقة الترانسكريبت نفسه.
          </li>
        </ul>
      </section>

      <section className="card p-5">
        <h2 className="text-sm font-bold">إزاي بنحكم على مطابقة الكلام بالنص</h2>
        <p className="mt-2 text-sm leading-7 text-sand-300">
          الحكم بيتبني على خطأ الموديل نفسه، مش على رقم اخترناه. الموديل على كلام مطابق بيغلط في حدود{' '}
          <span className="num text-sand-100">{pct(SPEECH_MEASURED.wer)}%</span> من الكلمات، وأسوأ مقطع في الـ
          {SPEECH_MEASURED.clips} اللي اتقاسوا وصل <span className="num text-sand-100">{pct(SPEECH_MEASURED.worstWer)}%</span>.
          فالتلات حالات:
        </p>
        <ul className="mt-3 space-y-2 text-sm leading-7 text-sand-300">
          <li>
            <span className="font-semibold text-sand-100">مطابق</span> — الخطأ تحت{' '}
            <span className="num">{pct(MATCH_MAX_WER)}%</span> كلمات و<span className="num">{pct(MATCH_MAX_CER)}%</span>{' '}
            حروف: الفرق اللي اتلاقى هو غلط الموديل العادي، فمفيش خصم.
          </li>
          <li>
            <span className="font-semibold text-sand-100">مش مطابق</span> — الخطأ عدّى{' '}
            <span className="num">{pct(MISMATCH_MIN_WER)}%</span> كلمات أو{' '}
            <span className="num">{pct(MISMATCH_MIN_CER)}%</span> حروف: الموديل مايغلطش للدرجة دي في كلام مطابق، فالنص
            غالبًا مش للصوت ده. خصم major.
          </li>
          <li>
            <span className="font-semibold text-sand-100">محتاج مراجعة</span> — بين الاتنين: مالوش خصم، وبيتحوّل لمراجعة
            بشرية بدل ما ناخد قرار على بيانات مش كفاية. اللهجة والضجة بترفع النسبة، فالسطر السليم ممكن يقع هنا.
          </li>
          <li>
            <span className="font-semibold text-sand-100">مش متحقق</span> — مفيش تفريغ، أو النص أقل من{' '}
            <span className="num">{MIN_REF_WORDS}</span> كلمة، أو أغلب الملف سكوت. السطر بيتعلّم كده ومش بياخد حكم على
            المطابقة، بدل ما يعدّي بحكم مش مبني على حاجة.
          </li>
        </ul>
        <p className="mt-3 text-[11px] leading-5 text-sand-500">
          الحساب: خطأ الكلمات = (استبدال + إضافة + حذف) ÷ عدد كلمات النص، بعد تطبيع عربي معلن فوق (شيل التشكيل
          والتطويل، توحيد الهمزات والياء والتاء المربوطة، شيل الترقيم). خطأ الحروف بنفس الطريقة على الحروف. الأرقام دي
          بتتخزن مع كل سطر، فتقدر تراجعها.
        </p>
      </section>
    </div>
  );
}
