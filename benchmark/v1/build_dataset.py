#!/usr/bin/env python3
"""Builds the Mizan benchmark dataset and its ground truth.

The dataset (dataset.csv) is what gets uploaded through the website. The ground truth
(ground-truth.json / ground-truth.csv) is written here, independently of Mizan's output,
and is never uploaded. Each row states what a careful Arabic reviewer says should be
flagged; the expected score and verdict are then derived from the documented scoring
rules (critical -40, major -15, minor -6, pass threshold 70, any critical/major blocks),
which is why they are exact where the expected findings are exact.

Run:  python3 benchmark/v1/build_dataset.py
"""
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))

SEV_POINTS = {'critical': 40, 'major': 15, 'minor': 6, 'info': 0}
PASS_THRESHOLD = 70

# Documented severity per finding code (lib/checks/*.ts and the methodology page).
CODE_SEV = {
    'script.broken_encoding': 'critical',
    'script.homoglyph': 'critical',
    'script.invisible_chars': 'major',
    'script.mixed_latin': 'major',
    'script.tatweel': 'minor',
    'script.diacritics': 'minor',
    'language.not_arabic': 'major',
    'language.mixed_row': 'minor',
    'repetition.ngram': 'major',
    'repetition.padding': 'major',
    'repetition.repeated_sentence': 'minor',
    'repetition.near_duplicate': 'major',
    'shape.length_outlier': 'minor',
    'shape.too_short': 'minor',
    'shape.empty': 'critical',
    'pii.email': 'major',
    'pii.phone': 'major',
    'pii.national_id': 'major',
    'pii.card': 'major',
    'pii.iban': 'major',
    'pii.address': 'major',
    'pii.person_name': 'minor',
    'profanity.word': 'major',
    'profanity.insult': 'minor',
}

# Codes that are hints on purpose: they carry their own points, not the severity default.
CODE_POINTS = {'pii.person_name': 0}

ROWS = []


def row(rid, cat, text, exp=(), pts=None, dialect=None, amb=False, note=''):
    ROWS.append({
        'id': rid, 'cat': cat, 'text': text, 'exp': list(exp),
        'pts': dict(pts or {}), 'dialect': dialect, 'amb': amb, 'note': note,
    })


# ---------------------------------------------------------------- A: clean Arabic
row('A01', 'A', 'ذهبت إلى المكتبة صباح اليوم لاستعارة كتاب جديد عن تاريخ العلوم عند العرب.',
    dialect='msa', note='فصحى سليمة، مفيش أي حاجة المفروض تتفلاج.')
row('A02', 'A', 'الاجتماع الوزاري ناقش خطة التنمية الاقتصادية للسنوات الخمس القادمة وخرج بعدة توصيات.',
    dialect='msa', note='فصحى، كلمات طويلة، مفيش تكرار.')
row('A03', 'A', 'بدأت الشركة في تطوير نظام جديد لإدارة المخزون يعتمد على قراءة الباركود لحظيًا.',
    dialect='msa', note='فصحى تقنية سليمة.')
row('A04', 'A', 'هذا النص يشرح كيفية إعداد خادم بريد إلكتروني آمن داخل شبكة محلية صغيرة.',
    dialect='msa', note='فصحى تقنية.')
row('A05', 'A', 'إحنا كنا قاعدين في القهوة بنتكلم عن الشغل الجديد اللي هنبدأ فيه الأسبوع الجاي.',
    dialect='egyptian', note='مصري واضح، سليم.')
row('A06', 'A', 'مش عارف ليه الناس بتستعجل على حاجة لسه محتاجة وقت عشان تظبط صح من أول مرة.',
    dialect='egyptian', note='مصري سليم.')
row('A07', 'A', 'النهارده الجو حر شوية، فخلينا نأجل المشوار للبكرة الصبح بدري قبل الزحمة.',
    dialect='egyptian', note='مصري سليم.')
row('A08', 'A', 'شلونك يا طيب؟ اليوم بنراجع ملفات المشروع وبعدين نطلع نتغدى مع الفريق كله.',
    dialect='gulf', note='خليجي واضح، سليم.')
row('A09', 'A', 'الحين صار لازم نرتب الشغل قبل نهاية الأسبوع عشان ما يتأخر التسليم على العميل.',
    dialect='gulf', note='خليجي سليم.')
row('A10', 'A', 'كيفك اليوم؟ بدي رتب الأوراق قبل ما نروح على الاجتماع بكير شوي عن الموعد.',
    dialect='levantine', note='شامي واضح، سليم.')
row('A11', 'A', 'هلق صار لازم نخلص الشغل منيح قبل ما يجي المدير ويتأكد من كل الأرقام.',
    dialect='levantine', note='شامي سليم.')
row('A12', 'A', 'المشروع ده اتأخر أسبوعين بسبب مشاكل في السيرفر، والحل كان زيادة عدد النسخ الاحتياطية.',
    dialect='egyptian', note='مصري فيه مصطلحات تقنية عربية، سليم.')
row('A13', 'A', 'استخدمنا مكتبة pandas في تحليل البيانات، وبعدها طلعنا النتايج على شكل تقرير بسيط.',
    dialect='egyptian', note='عربي فيه مصطلح إنجليزي عادي، المفروض مايتفلاجش.')
row('A14', 'A', 'الفريق كتب unit tests للدوال الجديدة قبل ما يعمل deploy على السيرفر.',
    dialect='egyptian', note='عربي بمصطلحات إنجليزية عادية، سليم.')
row('A15', 'A', 'بنستخدم Docker في التشغيل، وبنحفظ الـ logs في ملف منفصل لكل يوم.',
    dialect='egyptian', note='عربي بمصطلحات إنجليزية، سليم.')
row('A16', 'A', 'التقرير السنوي بيوضح إن الإيرادات زادت خمسة وعشرين في المية عن السنة اللي فاتت.',
    dialect='egyptian', note='مصري سليم.')
row('A17', 'A', 'المحاضرة اتكلمت عن تاريخ الأندلس وازاي انتقلت العلوم من قرطبة لباقي أوروبا.',
    dialect='egyptian', note='مصري سليم.')
row('A18', 'A', 'الطقس جميل النهارده والجو مناسب للخروج مع الأصدقاء بعد الضهر.',
    dialect='egyptian', note='مصري قصير لكن كامل، طوله فوق 15 حرف.')
row('A19', 'A', 'الزراعة في الوادي تعتمد على مياه النيل منذ آلاف السنين وتطورت أدواتها كثيرًا.',
    dialect='msa', note='فصحى سليمة.')
row('A20', 'A', 'تتطلب إدارة المشاريع الكبيرة تنسيقًا دقيقًا بين الفرق وتواصلًا مستمرًا مع أصحاب المصلحة.',
    dialect='msa', note='فصحى سليمة.')
row('A21', 'A', 'قررت اللجنة تأجيل القرار النهائي حتى تتوفر نتائج الدراسة الميدانية كاملة.',
    dialect='msa', note='فصحى سليمة.')
row('A22', 'A', 'المستخدم يقدر يرفع ملف CSV من صفحة الرفع، وبعد كده يشوف النتيجة سطر بسطر.',
    dialect='egyptian', note='مصري تقني سليم.')
row('A23', 'A', 'لو النت قطع في نص الرفع، الموقع بيرجع يكمل من المكان اللي وقف عنده.',
    dialect='egyptian', note='مصري سليم.')
row('A24', 'A', 'بنتعلم من الأخطاء اللي بنعملها، وكل مرة بنحاول نعمل حاجة أحسن من اللي قبلها.',
    dialect='egyptian', note='مصري سليم.')
row('A25', 'A', 'الماء عنصر أساسي في حياة الكائنات الحية، ولا يمكن لأي كائن أن يستغني عنه.',
    dialect='msa', note='فصحى سليمة.')
row('A26', 'A', 'الشمس تشرق من الشرق وتغرب في الغرب، وهي مصدر الضوء والحرارة لكوكب الأرض.',
    dialect='msa', note='فصحى سليمة.')
row('A27', 'A', 'التعليم الجيد يحتاج معلمين مدربين ومناهج محدثة وبيئة مدرسية آمنة للطلاب.',
    dialect='msa', note='فصحى سليمة.')
row('A28', 'A', 'خلصنا المراجعة الأسبوعية وطلعنا بثلاث نقاط محتاجة متابعة الأسبوع الجاي.',
    dialect='egyptian', note='مصري سليم.')
row('A29', 'A', 'البرنامج بيراجع الملف كله في ثواني وبيقولك أنهي سطور محتاجة مراجعة بشرية.',
    dialect='egyptian', note='مصري سليم.')
row('A30', 'A', 'سافرنا القاهرة بالقطر الصبح ووصلنا قبل الظهر، والمشوار كان مريح جدًا.',
    dialect='egyptian', note='مصري سليم.')
