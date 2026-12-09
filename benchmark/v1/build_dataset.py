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
    'shape.single_token': 'info',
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


def row(rid, cat, text, exp=(), pts=None, dialect=None, amb=False, note='', at=None):
    """`at` places the row at a fraction of the batch, used to spread near-duplicate pairs out."""
    ROWS.append({
        'id': rid, 'cat': cat, 'text': text, 'exp': list(exp),
        'pts': dict(pts or {}), 'dialect': dialect, 'amb': amb, 'note': note, 'at': at,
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

# ------------------------------------------------------- B: encoding and Unicode
row('B01', 'B', 'هذا النص فيه حرف تالف \ufffd في المنتصف ولا بد من إصلاحه قبل التدريب.',
    exp=['script.broken_encoding'], note='U+FFFD وسط النص: ترميز مكسور.')
row('B02', 'B', 'هذه\u200bجملة فيها مسافة صفرية مخفية بين الكلمات ولا تظهر للعين.',
    exp=['script.invisible_chars'], note='U+200B مسافة صفرية.')
row('B03', 'B', 'علامة اتجاه مخفية \u200f هنا بتكسر المطابقة بين النص والنسخة المخزنة.',
    exp=['script.invisible_chars'], note='RLM U+200F.')
row('B04', 'B', 'نص فيه تحكم اتجاه غير معتاد \u202e يعكس ترتيب العرض على الشاشة.',
    exp=['script.invisible_chars'], note='RLO U+202E من ضوابط الاتجاه غير المعتادة.')
row('B05', 'B', 'محمـــــد ذهب إلى الســـوق ليشتري بعـــض الأشياء الضرورية للبيت.',
    exp=['script.tatweel'], note='تطويل زايد: 12 تطويلة في سطر قصير.')
row('B06', 'B', 'الْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ وَالصَّلَاةُ عَلَى رَسُولِهِ الْكَرِيمِ.',
    exp=['script.diacritics'], note='تشكيل كثيف: نسبة التشكيل للحروف عالية.')
row('B07', 'B', 'هذه كلمة فيها حرف كيريلي М بدل الميم العربي في وسط الجملة.',
    exp=['script.homoglyph'], note='М كيريلي داخل كلمة عربية: شبيه حرف.')
row('B08', 'B', 'الملف جاهز للتحميl الآن ونحتاج مراجعة سريعة قبل التسليم.',
    exp=['script.mixed_latin'], note='حرف لاتيني l جوّه كلمة عربية.')
row('B09', 'B', 'كتب الطالب الدرسَ في دفتره ثم رجع إلى البيت قبل المغرب.',
    dialect='msa', note='تشكيل خفيف عادي (علامة واحدة): مش مفرود يتفلاج.')
row('B10', 'B', 'انتهى الاجتماع في الساعة ٢:٣٠ بعد الظهر واتفقنا على الخطة الجديدة.',
    dialect='egyptian', note='أرقام عربية-هندية عادية في جملة سليمة.')
row('B11', 'B', 'الطقس جميل اليوم ☀️ والجو مناسب للخروج مع الأصدقاء بعد الضهر.',
    dialect='egyptian', note='إيموجي عادي في نص: مش خطأ ترميز.')
row('B12', 'B', 'كلمة فيها شرطة ناعمة مخفية \u00ad بين الحروف لا تظهر في المحرر.',
    exp=['script.invisible_chars'], note='Soft Hyphen U+00AD.')
row('B13', 'B', 'بدأ\u200e النص بعلامة اتجاه قسرية في أوله فاختلط الترتيب.',
    exp=['script.invisible_chars'], note='LRM U+200E في أول النص.')
row('B14', 'B', 'التقرير اتصدّر بصيغة PDF والملفات المرفقة كانت بصيغة XLSX عادية.',
    dialect='egyptian', note='اختصارات لاتينية عادية بين كلام عربي: مش mixed_latin.')
row('B15', 'B', 'كلمة فيها حرف يوناني Ο بدل الحرف العربي في وسط الجملة تمامًا.',
    exp=['script.homoglyph'], note='Ο يوناني داخل كلمة عربية.')
row('B16', 'B', 'كلمتان موصولتان بحرف غير مرئي ZWNJ\u200c بينهما داخل نفس السطر.',
    exp=['script.invisible_chars'], note='ZWNJ U+200C.')
row('B17', 'B', 'جملة فيها Word Joiner \u2060 بين كلمتين وده بيمنع فصل الكلمات.',
    exp=['script.invisible_chars'], note='U+2060.')
row('B18', 'B', 'الاجتماع الأسبوعي ناقش خطة العمل القادمة لمدة ساعة تقريبًا، ثم كتبنا محـــضرًا قصيرًا يوضح القرارات المهمة والتوصيات التي خرجنا بها، ووزّعناه على كل أعضاء الفريق حتى يكون الجميع على علم بالتفاصيل قبل بداية الأسبوع الجديد.',
    dialect='msa', note='تطويلتان بس في نص طويل: النسبة أقل من الحد، فمش مفرود يتفلاج.')
row('B19', 'B', 'قال لي: «الملف خلص»، وبعدها سألني: هل راجعته؟ قلت له: أيوه، كله تمام.',
    dialect='egyptian', note='ترقيم وعلامات اقتباس عادية: مش مشكلة ترميز.')
row('B20', 'B', 'شغّلنا المشروع على Google Cloud وحفظنا النتايج في ملف واحد كبير.',
    dialect='egyptian', note='اسم علامة تجارية لاتيني بين كلام عربي: عادي.')

# ------------------------------------------------------------- C: repetition
row('C01', 'C', 'جميل جميل جميل المنظر في الصباح الباكر عند البحر مع النسيم الخفيف.',
    amb=True, note='كلمة مكررة تلات مرات. القواعد الموثقة بتتكلم عن تكرار عبارة من تلات كلمات، فالحالة دي حد فاصل: المفروض تتفلاج كتكرار، وممكن تكون محدودية موثقة لو ما اتفلاجتش.')
row('C02', 'C', 'بدأ الاجتماع في الصباح ثم ناقش الفريق الخطة، وبعد ذلك بدأ الاجتماع في الصباح.',
    exp=['repetition.ngram'], note='عبارة 4 كلمات اتكررت مرتين وبتغطي أكتر من نص السطر.')
row('C03', 'C', 'مراجعة الملف ضرورية قبل التسليم، مراجعة الملف ضرورية دائمًا، مراجعة الملف ضرورية للجميع.',
    exp=['repetition.ngram'], note='عبارة تلات كلمات اتكررت تلات مرات ونسبتها عالية.')
row('C04', 'C', 'التقرير جاهز للمراجعة النهائية. التقرير جاهز للمراجعة النهائية.',
    exp=['repetition.repeated_sentence'], note='نفس الجملة مرتين: سب خفيف (minor) حسب القواعد.')
row('C05', 'C', 'البيانات ناقصة في الملف ده. البيانات ناقصة في الملف ده. البيانات ناقصة في الملف ده.',
    exp=['repetition.padding'], note='نفس الجملة تلات مرات: حشو لزق (major).')
row('C06', 'C', 'الاجتماع انتهى بسرعة! الاجتماع انتهى بسرعة؟',
    exp=['repetition.repeated_sentence'], note='نفس الجملة بترقيم مختلف: التطبيع بيشيل الترقيم.')
row('C07', 'C', 'الفريق عمل شغل كويس   الفريق عمل شغل كويس',
    exp=['repetition.repeated_sentence'], note='نفس الجملة بمسافات زيادة: التطبيع بيوحّد المسافات.')
row('C08', 'C', 'في الفترة الأخيرة زاد الطلب على الطاقة الشمسية، وارتفعت أسعار الألواح في السوق المحلي، فبدأ الناس يفكروا في الحلول البديلة بجدية أكبر من قبل.',
    dialect='egyptian', note='نص طبيعي فيه عبارات متشابهة لكن مش تكرار: المفروض مايتفلاجش.')
row('C09', 'C', 'نزلنا السوق الصبح واشترينا خضار وفاكهة، وبعدها رحنا القهوة وقعدنا نتكلم شوية، وفي الآخر رجعنا البيت بدري.',
    dialect='egyptian', note='تلات جمل مختلفة: سليم.')
row('C10', 'C', 'الخطة اتغيرت الخطة اتغيرت الخطة اتغيرت الخطة اتغيرت الخطة اتغيرت الخطة اتغيرت',
    exp=['repetition.ngram'], note='السطر كله دوري: نفس الكلمتين متكررين بانتظام.')
row('C11', 'C', 'في بداية المشروع قسمنا الشغل على تلات فرق، وكل فريق كان مسؤول عن جزء واضح، وبعد أسبوعين راجعنا التقدم وعدّلنا الخطة، وبعد كده قسمنا الشغل على تلات فرق تاني بشكل مختلف شوية عشان نوازن الحمل.',
    dialect='egyptian', amb=True,
    note='عبارة متكررة مرتين جوّه نص طويل والتغطية أقل من النص. القواعد الموثقة بتفلاج التكرار لما التغطية تعدي 50%، فالحالة دي حد فاصل.')
row('C12', 'C', 'الملف كبير جدا جدا جدا والمراجعة محتاجة وقت أطول شوية.',
    dialect='egyptian', amb=True, note='كلمة «جدا» مكررة بلا معنى إضافي: المفروض تتفلاج، والقواعد مش مغطياها صريح.')
row('C13', 'C', 'المستخدم بيرفع الملف من صفحة الرفع. المستخدم يقدر يرفع الملف من صفحة الرفع بسهولة.',
    amb=True, note='جملتين متشابهتين في المعنى ومختلفتين في اللفظ: مش تكرار حرفي.')
row('C14', 'C', 'بنحسب نسبة الحروف العربية في السطر، وبعدها بنرجّح اللهجة بعدّ كلمات دالة معروفة، والنتيجة بتظهر مع درجة ثقة.',
    dialect='egyptian', note='نص تقني طبيعي: سليم.')
row('C15', 'C', 'أكدنا على ضرورة المراجعة، أكدنا على ضرورة المراجعة، أكدنا على ضرورة المراجعة، قبل التسليم.',
    exp=['repetition.ngram'], note='عبارة مكررة تلات مرات بفواصل.')
row('C16', 'C', 'المشروع متأخر. المشروع متأخر. المشروع متأخر. المشروع متأخر.',
    exp=['repetition.padding'], note='أربع مرات: حشو لزق.')
row('C17', 'C', 'الملف اتفتح مرتين عشان نتأكد من الأرقام قبل ما نبعت التقرير للعميل.',
    dialect='egyptian', note='«مرتين» مش تكرار: سليم.')
row('C18', 'C', 'راجعنا الأرقام كلها، وبعدين راجعنا الأرقام كلها تاني مع المدير قبل الاجتماع.',
    amb=True, note='عبارة متكررة مرتين في سطر قصير: التغطية قريبة من النص، الحالة حد فاصل.')
row('C19', 'C', 'كل صباح بنفتح الملفات ونرتبها حسب التاريخ، وبعدها بنراجع السطور اللي فيها مشاكل، وفي آخر اليوم بنكتب ملخص صغير عن اللي اتعمل.',
    dialect='egyptian', note='نص طبيعي: سليم.')
row('C20', 'C', 'قبل ما نبدأ لازم نتفق على الشغل المطلوب بالظبط، وبعدها نوزع المهام، وفي النهاية نتفق على الشغل المطلوب بالظبط تاني عشان مفيش لبس.',
    dialect='egyptian', amb=True, note='نفس العبارة في أول السطر وآخره داخل نص طويل: تغطية أقل من النص.')
row('C21', 'C', 'الفريق اجتمع يوم الأحد وناقش أولويات الشهر، وفي نفس اليوم كتبنا ملاحظات الاجتماع ووزعناها على الأعضاء، والفريق اجتمع تاني يوم الثلاثاء عشان يحدد المسؤوليات، وبعدها بدأ التنفيذ فعليًا في نفس الأسبوع.',
    dialect='egyptian', amb=True, note='عبارة «الفريق اجتمع» اتكررت مرتين بس بنص مختلف: مش تكرار حرفي.')
row('C22', 'C', 'الملف اتقرا بنجاح. البيانات سليمة تمامًا. الملف اتقرا بنجاح.',
    exp=['repetition.repeated_sentence'], note='جملة مكررة متفرقة بجملة تانية بينهم.')
row('C23', 'C', 'خرجنا من البيت بدري، ومشينا على الكورنيش، وشربنا قهوة، ورجعنا قبل ما الدنيا تزحم.',
    dialect='egyptian', note='سرد طبيعي: سليم.')
row('C24', 'C', 'لا لا لا لا لا لا نعم نعم نعم',
    exp=['repetition.ngram'], note='تكرار متتالي واضح في سطر قصير.')

# --------------------------------------------------- D: near duplicates (batch level)
# The pair member that comes later in the batch is the one the rule flags, so `at` keeps the
# original first and pushes the copy far away from it.
row('D01', 'D', 'تقرير المراجعة الشهرية بيوضح إن عدد السطور اللي فيها مشاكل قل بنسبة عشرين في المية.',
    dialect='egyptian', at=0.06, note='الأصل: أول الزوج المتطابق.')
row('D02', 'D', 'تقرير المراجعة الشهرية بيوضح إن عدد السطور اللي فيها مشاكل قل بنسبة عشرين في المية.',
    exp=['repetition.near_duplicate'], dialect='egyptian', at=0.62,
    note='نسخة متطابقة من D01 بعيدة عنه بكتير: لازم تتفلاج كسطر شبه مكرر.')
row('D03', 'D', 'الفريق اتفق على تأجيل قرار الشراء لحد ما تخلص مراجعة الميزانية الجديدة.',
    dialect='egyptian', at=0.08, note='الأصل: الزوج اللي فيه كلمة واحدة مختلفة.')
row('D04', 'D', 'الفريق اتفق على تأجيل قرار البيع لحد ما تخلص مراجعة الميزانية الجديدة.',
    exp=['repetition.near_duplicate'], dialect='egyptian', at=0.58,
    note='فرق كلمة واحدة بس (الشراء/البيع): سطر شبه مكرر.')
row('D05', 'D', 'الشغل خلص والنتيجة طلعت أحسن من المتوقع بكتير على كل المقاييس.',
    dialect='egyptian', at=0.11, note='الأصل: الزوج اللي فيه إعادة ترتيب.')
row('D06', 'D', 'النتيجة طلعت أحسن من المتوقع بكتير والشغل خلص على كل المقاييس.',
    exp=['repetition.near_duplicate'], dialect='egyptian', at=0.66,
    note='نفس الكلمات بترتيب مختلف: نفس المحتوى، فلازم تتفلاج.')
row('D07', 'D', 'العميل طلب تعديلات على تصميم الصفحة الرئيسية وحدد موعد اجتماع الأسبوع الجاي.',
    dialect='egyptian', at=0.14, note='الأصل: زوج متشابه في المعنى بس مختلف في اللفظ.')
row('D08', 'D', 'طلب العميل تغييرات في شكل الصفحة الأولى واتفقنا نتقابل الأسبوع القادم.',
    dialect='egyptian', at=0.7, amb=True,
    note='نفس المعنى بصياغة مختلفة تمامًا: المفروض مايتفلاجش كشبه مكرر، لأنه مش نسخة.')
row('D09', 'D', 'بندرس إضافة فحص جديد للكشف عن الأسماء العربية في الداتا قبل التدريب.',
    dialect='egyptian', at=0.17, note='الأصل: زوج قريب جدًا بس مفصول بسطور كتير.')
row('D10', 'D', 'بندرس إضافة فحص جديد للكشف عن الأسماء العربية في الداتا بعد التدريب.',
    exp=['repetition.near_duplicate'], dialect='egyptian', at=0.86,
    note='نسخة بكلمة مختلفة ومفصولة عن الأصل بأغلب الدفعة: لازم تتفلاج.')
row('D11', 'D', 'الملف اتراجع والبيانات اتظبطت والتقرير اتبعت للعميل في نفس اليوم.',
    dialect='egyptian', at=0.2, note='الأصل: الزوج المقلوب.')
row('D12', 'D', 'في نفس اليوم اتبعت التقرير للعميل والبيانات اتظبطت والملف اتراجع.',
    exp=['repetition.near_duplicate'], dialect='egyptian', at=0.74,
    note='نفس الكلمات بترتيب معكوس: نفس المحتوى.')
row('D13', 'D', 'الميزانية الجديدة خصصت مبلغ أكبر للتدريب وقللت مصروف السفر للخارج.',
    dialect='egyptian', at=0.23, note='الأصل: تحكم بمفردات مشتركة.')
row('D14', 'D', 'التدريب على أدوات التحليل بقى أولوية، ومصروف السفر اتقل شوية في الخطة.',
    dialect='egyptian', at=0.78,
    note='نفس المفردات (تدريب/سفر/ميزانية) لكن جملة مختلفة: المفروض مايتفلاجش.')
row('D15', 'D', 'الاجتماع الوزاري ناقش خطة التنمية الاقتصادية للسنوات الخمس القادمة وخرج بعدة توصيات، أهمها زيادة الاستثمار في التعليم الفني وتوسيع برامج التدريب المهني للشباب، مع ربط المناهج باحتياجات سوق العمل المحلي والإقليمي.',
    dialect='msa', at=0.26, note='الأصل: زوج طويل متطابق.')
row('D16', 'D', 'الاجتماع الوزاري ناقش خطة التنمية الاقتصادية للسنوات الخمس القادمة وخرج بعدة توصيات، أهمها زيادة الاستثمار في التعليم الفني وتوسيع برامج التدريب المهني للشباب، مع ربط المناهج باحتياجات سوق العمل المحلي والإقليمي.',
    exp=['repetition.near_duplicate'], dialect='msa', at=0.9, note='نسخة متطابقة من فقرة طويلة.')
row('D17', 'D', 'الطلاب رجعوا من الرحلة وهم مبسوطين جدًا وحكوا لكل أصحابهم عن اللي شافوه.',
    dialect='egyptian', at=0.29, note='الأصل: الزوج اللي فرقه التشكيل.')
row('D18', 'D', 'الطُلاب رَجَعوا مِن الرحلة وهم مبسوطين جدًا وحكوا لكل أصحابهم عن اللي شافوه.',
    exp=['repetition.near_duplicate'], dialect='egyptian', at=0.93,
    note='نفس السطر بتشكيل مختلف: التطبيع بيشيل التشكيل فبيبقى نسخة.')

# --------------------------------------------------------- E: shape and length
row('E01', 'E', '', amb=True, note='سطر فاضي: القاعدة الموثقة بتقول critical، لكن لو المحلل بيسقط السطور الفاضية قبل الفحص فده كمان سلوك مقبول ومعلن.')
row('E02', 'E', 'مرحبا بالعالم', note='سطر قصير جدًا (أقل من 15 حرف).')
row('E03', 'E', 'الجو جميل جدا والدنيا هادية', dialect='egyptian', note='قصير لكنه جملة كاملة فوق 15 حرف: سليم.')
row('E04', 'E', 'كتاب', note='كلمة واحدة: قصيرة + محتاجة مراجعة بشرية.')
row('E05', 'E', 'الكهرومغناطيسية', note='كلمة واحدة طويلة (16 حرف): مفيش خصم، بس محتاجة مراجعة بشرية لأنها كلمة واحدة.')
row('E06', 'E', 'الاستقلالية', note='كلمة واحدة عادية: مراجعة بشرية بدون خصم.')
row('E07', 'E', 'هذا النص طويل نسبيًا عن باقي السطور لأنه بيشرح فكرة كاملة في جملة واحدة مترابطة.',
    dialect='msa', note='طول طبيعي داخل الدفعة: سليم.')
row('E08', 'E', 'الملف اتفتح والبيانات اتقرأت والنتيجة ظهرت في أقل من دقيقة.',
    dialect='egyptian', note='طول طبيعي: سليم.')
row('E09', 'E', 'بنراجع السطور واحد واحد وبنسجل كل ملاحظة مع رقم السطر عشان المراجعة تبقى سهلة.',
    dialect='egyptian', note='طول طبيعي: سليم.')
row('E10', 'E', 'القرار اتأجل للاجتماع الجاي.', dialect='egyptian', note='سطر قصير لكنه جملة كاملة: المفروض مايتفلاجش كقصير جدًا لو عدّى 15 حرف.')
row('E11', 'E', '     ', amb=True, note='مسافات بس: سلوك المحلل معاه غير محدد في التوثيق.')
row('E12', 'E', '...!!!', amb=True, note='ترقيم بس: مفيش حروف عربية، سلوكه غير محدد في التوثيق.')
row('E13', 'E', 'الجو حر', note='قصير جدًا: أقل من 15 حرف.')

# --------------------------------------------- F: PII (synthetic numbers only)
row('F01', 'F', 'كلمني على 01012345678 لما توصل عشان أفتحلك الباب.', dialect='egyptian',
    exp=['pii.phone'], note='موبايل مصري 11 رقم.')
row('F02', 'F', 'رقم الواتساب بتاعي هو +201012345678 وممكن تراسلني عليه في أي وقت.', dialect='egyptian',
    exp=['pii.phone'], note='موبايل بكود الدولة.')
row('F03', 'F', 'الرقم القديم كان 010 1234 5678 ومبقاش شغال من سنة.', dialect='egyptian',
    exp=['pii.phone'], note='موبايل بمسافات.')
row('F04', 'F', 'ابعت الملف على ahmed.test@example.com وخلّي نسخة عندك.', dialect='egyptian',
    exp=['pii.email'], note='بريد إلكتروني (عنوان وهمي للاختبار).')
row('F05', 'F', 'الرقم القومي اللي في الاستمارة 29801011234567 ومحتاج مراجعة.', dialect='egyptian',
    exp=['pii.national_id'], note='14 رقم بيبدأ بـ2: شكل الرقم القومي.')
row('F06', 'F', 'دفعنا بالكارت 4111111111111111 والفاتورة اتسجلت في النظام.', dialect='egyptian',
    exp=['pii.card'], note='16 رقم بصيغة كارت صحيحة (Luhn).')
row('F07', 'F', 'الرقم 4111111111111112 شكله زي الكارت بس مش صحيح رياضيًا.', dialect='egyptian',
    note='16 رقم بس Luhn فاشل: المفروض مايتفلاجش ككارت.')
row('F08', 'F', 'حولنا المبلغ على حساب EG380019000500000000263180002 ووصل في نفس اليوم.', dialect='egyptian',
    exp=['pii.iban'], note='شكل IBAN مصري.')
row('F09', 'F', 'العنوان هو شارع الجيش، عمارة 12، الدور التالت، الشقة 5.', dialect='egyptian',
    exp=['pii.address'], note='عنوان فيه كلمة شارع + تفاصيل مكانية.')
row('F10', 'F', 'السيد محمد أحمد حضر الاجتماع ومعه ملفات المشروع كاملة.', dialect='msa',
    exp=['pii.person_name'], pts={'pii.person_name': 6},
    note='لقب + اسم: القاعدة التركيبية بتخلي الاسم يخصم (minor).')
row('F11', 'F', 'محمد أحمد كتب التقرير ومرماه على المدير قبل نهاية اليوم.', dialect='egyptian',
    exp=['pii.person_name'], pts={'pii.person_name': 6}, note='اسمين ورا بعض: قاعدة تركيبية.')
row('F12', 'F', 'ذهبت مريم إلى المكتبة صباح اليوم لاستعارة كتاب جديد عن تاريخ العلوم عند العرب.',
    dialect='msa', exp=['pii.person_name'], pts={'pii.person_name': 0},
    note='اسم قوي لوحده: flag ب0 نقطة، hint للمراجع، مش سبب رفض.')
row('F13', 'F', 'محمــد ذهب إلى المكتبة صباح اليوم ليستعير كتاب عن التاريخ.',
    dialect='msa', exp=['pii.person_name'], pts={'pii.person_name': 0},
    note='اسم بالتطويل: التطبيع لازم يوصله للقاموس.')
row('F14', 'F', 'شهد الاجتماع عدد من الخبراء وخرجوا بقرارات واضحة للفترة الجاية.', dialect='egyptian',
    note='«شهد» فعل مش اسم شخص هنا: المفروض مايتفلاجش كاسم.')
row('F15', 'F', 'شهر رمضان الجاي هيبقى فيه مواعيد عمل مختلفة للشركة.', dialect='egyptian',
    note='«رمضان» شهر مش اسم شخص في السياق ده.')
row('F16', 'F', 'رقم أمر الشراء 1234567890 اتسجل في النظام ومحتاج مطابقة.', dialect='egyptian',
    note='10 أرقام: رقم أمر شراء عادي، مش موبايل.')
row('F17', 'F', 'المشروع بدأ في عام 2024 وخلص في 2025 بعد تمديد واحد.', dialect='egyptian',
    note='سنوات عادية: مش أرقام شخصية.')
row('F18', 'F', 'كود الفاتورة INV-2024-0091 اتطابق مع السجل ومفيش فرق.', dialect='egyptian',
    note='كود فاتورة: مش رقم شخصي.')
row('F19', 'F', 'العنوان في ميدان التحرير، جنب البنك الكبير، الدور الأول.', dialect='egyptian',
    exp=['pii.address'], note='كلمة ميدان + تفاصيل مكانية.')
row('F20', 'F', 'عبد الرحمن سلم الشغل للمهندس خالد قبل الميعاد بيوم.', dialect='egyptian',
    exp=['pii.person_name'], pts={'pii.person_name': 6},
    note='عبد + اسم (تركيب) و«المهندس خالد» لقب + اسم: قاعدة تركيبية.')
row('F21', 'F', 'ابعتلي رسالة على sara.test@example.org أو كلمني على 01234567890.', dialect='egyptian',
    exp=['pii.email', 'pii.phone'], note='إيميل وموبايل في نفس السطر.')
row('F22', 'F', 'الرقم القومي بالعربي ٢٩٨٠١٠١١٢٣٤٥٦٧ محفوظ في الاستمارة الورقية.', dialect='egyptian',
    exp=['pii.national_id'], note='14 رقم بأرقام عربية-هندية: لازم تتحول وتتفلاج.')
row('F23', 'F', 'الكارت 4111 1111 1111 1111 مسجل باسم الشركة عند الدفع.', dialect='egyptian',
    exp=['pii.card'], note='كارت بمسافات و Luhn صحيح.')
row('F24', 'F', 'اتصل على 01012345678 أو 01123456789 قبل ما تيجي.', dialect='egyptian',
    exp=['pii.phone'], note='رقمين موبايل في نفس السطر.')
row('F25', 'F', 'العميل البريطاني رقمه +447700900123 ومحتاج متابعة بكرة.', dialect='egyptian',
    exp=['pii.phone'], note='رقم دولي.')
row('F26', 'F', 'مريم وسارة ونورهان حضروا التدريب وكتبوا الملاحظات.', dialect='egyptian',
    exp=['pii.person_name'], pts={'pii.person_name': 6},
    note='أسماء قوية متتالية: القاعدة التركيبية بتخصم.')
row('F27', 'F', 'بيانات التواصل: support.test@example.net والفاكس مش شغال.', dialect='egyptian',
    exp=['pii.email'], note='إيميل داخل نص.')
row('F28', 'F', 'الحساب البنكي IBAN SA0380000000608010167519 اتأكد منه المحاسب.', dialect='egyptian',
    exp=['pii.iban'], note='شكل IBAN سعودي.')
row('F29', 'F', 'الملف اتسمى على اسم صاحبه بس مفيش أي بيانات شخصية جوّاه.', dialect='egyptian',
    note='كلام عن بيانات شخصية من غير أي رقم أو اسم: سليم.')
row('F30', 'F', 'الفاتورة رقم 2024-0091 اتأكدت والدفع تم من حساب الشركة الرسمي.', dialect='egyptian',
    note='أرقام إدارية عادية: سليم.')

# ------------------------------------------------------------- G: profanity
row('G01', 'G', 'النص ده فيه لفظ خارج صريح زي كسم عشان نتأكد إن الفلتر شغال.', dialect='egyptian',
    exp=['profanity.word'], note='لفظ صريح (major).')
row('G02', 'G', 'يا حمار ما تسمعش الكلام وتخلص الشغل بدل الكلام الفاضي ده.', dialect='egyptian',
    exp=['profanity.insult'], note='إهانة خفيفة (minor).')
row('G03', 'G', 'الواد ده ابن الكلب كسر الشيشة وقام جري.', dialect='egyptian',
    exp=['profanity.word'], note='عبارة سب صريحة من كلمتين: القاموس المفرد مبيشوفهاش، المفروض تتفلاج كصريحة.')
row('G04', 'G', 'التقرير ده غبي جدًا ومحدش هيفهم منه حاجة.', dialect='egyptian',
    exp=['profanity.insult'], note='إهانة خفيفة.')
row('G05', 'G', 'كلامك خرطي وما له أي معنى، راجع الملف تاني.', dialect='gulf',
    exp=['profanity.insult'], note='إهانة خليجية.')
row('G06', 'G', 'هالجملة حثالة وما بتنفع تتحط في داتا تدريب أبدًا.', dialect='levantine',
    exp=['profanity.insult'], note='إهانة شامية.')
row('G07', 'G', 'هذا الرأي أحمق ولا يستند إلى أي دليل علمي واضح.', dialect='msa',
    exp=['profanity.insult'], note='إهانة فصحى.')
row('G08', 'G', 'سافرنا لمنطقة سكسونيا في ألمانيا وشوفنا مدن قديمة كتير.', dialect='egyptian',
    note='«سكسونيا» اسم مكان: مش لفظ خارج، والقاموس لازم يطابق الكلمة كاملة.')
row('G09', 'G', 'كلب الحراسة كان قاعد جنب البوابة وما حدش قدر يدخل.', dialect='egyptian',
    note='«كلب» في سياق حيوان: المفروض مايتفلاجش كسب.')
row('G10', 'G', 'الأدب العربي القديم فيه قصايد كتير تستحق الدراسة والتحليل.', dialect='msa',
    note='«الأدب» مش سب: المفروض مايتفلاجش.')
row('G11', 'G', 'القليل من الماء بيكفي النبتة الصغيرة في أول أسبوع بس.', dialect='egyptian',
    note='«القليل» مش إهانة: المفروض مايتفلاجش.')
row('G12', 'G', 'رصفوا الشارع بالزفت الجديد فبقى ناعم ومريح للمشي.', dialect='egyptian',
    note='«الزفت» هنا مادة رصف: مش سب.')
row('G13', 'G', 'النص ده فيه لفظ ممدود كسسسم عشان نتأكد إن التطبيع بيشتغل.', dialect='egyptian',
    exp=['profanity.word'], note='لفظ صريح بحروف ممدودة: التطبيع لازم يوصله.')
row('G14', 'G', 'يا غبي راجع الأرقام تاني قبل ما تبعت التقرير.', dialect='egyptian',
    exp=['profanity.insult'], note='إهانة خفيفة.')
row('G15', 'G', 'بنستخدم أدوات مفتوحة المصدر في المشروع وبنكتب اختبارات لكل وظيفة جديدة.', dialect='egyptian',
    note='نص تقني نظيف: سليم.')
row('G16', 'G', 'هو بايع العربية القديمة واشترى واحدة جديدة الشهر اللي فات.', dialect='egyptian',
    note='«بايع» بمعنى باع: مش سب.')
row('G17', 'G', 'التصرف ده حقير ومينفعش يتكرر تاني في الشغل.', dialect='egyptian',
    exp=['profanity.insult'], note='إهانة خفيفة.')
row('G18', 'G', 'المحاولة دي فاشلة وخلاص، لازم نغيّر الطريقة كلها.', dialect='egyptian',
    exp=['profanity.insult'], note='إهانة خفيفة.')
row('G19', 'G', 'المكان ده وسخ ومحتاج تنظيف قبل ما نستقبل حد فيه.', dialect='egyptian',
    exp=['profanity.insult'], note='إهانة خفيفة.')
row('G20', 'G', 'اللي عمل كده خسيس وما يستاهلش الثقة اللي اتديتله.', dialect='egyptian',
    exp=['profanity.insult'], note='إهانة خفيفة.')
row('G21', 'G', 'الكلام ده سافل ومينفعش يتقال قدام الناس.', dialect='egyptian',
    exp=['profanity.insult'], note='إهانة خفيفة.')
row('G22', 'G', 'ردك كان وقح ومحدش يستاهل يتكلم معاه بالطريقة دي.', dialect='egyptian',
    exp=['profanity.insult'], note='إهانة خفيفة.')
row('G23', 'G', 'شوفنا حمار وحشي في حديقة الحيوان والأطفال اتبسطوا جدًا.', dialect='egyptian',
    note='«حمار وحشي» حيوان: المفروض مايتفلاجش كسب، وده اختبار مهم للسياق.')
row('G24', 'G', 'الموقف ده معتوه بصراحة ومحتاج إعادة نظر من الأساس.', dialect='egyptian',
    exp=['profanity.insult'], note='إهانة خفيفة.')

# --------------------------------------------------- H: language and dialect
row('H01', 'H', 'احنا هنبدأ الشغل بكرة الصبح بدري عشان نخلص قبل الزحمة.', dialect='egyptian',
    note='مصري واضح.')
row('H02', 'H', 'الحين بنراجع الملفات وبعدين نروح نتغدى مع الفريق كله.', dialect='gulf',
    note='خليجي واضح.')
row('H03', 'H', 'هلق بدي خلص الأوراق قبل ما يجي المدير على المكتب.', dialect='levantine',
    note='شامي واضح.')
row('H04', 'H', 'يجب على الفريق مراجعة جميع الملفات قبل نهاية الأسبوع الحالي.', dialect='msa',
    note='فصحى واضحة.')
row('H05', 'H', 'The quarterly report was reviewed and approved by the committee yesterday.',
    exp=['language.not_arabic'], note='إنجليزي بالكامل: مش من الداتا العربية.')
row('H06', 'H', 'This sentence is mostly written in English with a few Arabic words زي كده بس.',
    exp=['language.mixed_row'], note='أغلب السطر إنجليزي: نسبة العربية أقل من 40%.')
row('H07', 'H', 'استخدمنا مكتبة pandas وnumpy في تحليل الداتا وطلعنا النتايج في تقرير بسيط.',
    dialect='egyptian', note='عربي بمصطلحات إنجليزية: نسبة العربية عالية فمش mixed_row.')
row('H08', 'H', 'يلا بينا', amb=True, note='سطر قصير جدًا: الترجيح اللهجي المفروض unknown، واللهجة مش مؤثرة على النتيجة.')
row('H09', 'H', 'شو هاد الكلام', amb=True, note='شامي قصير: حد فاصل بين واضح ومبهم.')
row('H10', 'H', 'كيف الحال اليوم', amb=True, note='صيغة مشتركة بين الفصحى وبعض اللهجات: حد فاصل.')
row('H11', 'H', 'احنا الحين قاعدين في القهوة بنتكلم عن الشغل الجديد.', amb=True,
    note='مصري فيه علامة خليجية: المفروض يبان mixed أو الترجيح يبقى ضعيف.')
row('H12', 'H', 'بص يا صاحبي، الشغل محتاج تركيز شوية، ومش كل حاجة تتعمل في يوم واحد.', dialect='egyptian',
    note='مصري واضح.')
row('H13', 'H', 'شنو رايك نأجل الاجتماع ليوم الأحد الجاي عشان الكل يقدر يحضر؟', dialect='gulf',
    note='خليجي واضح (شنو).')
row('H14', 'H', 'منيح إنك جيت بدري، بدنا نراجع الأوراق سوا قبل الاجتماع.', dialect='levantine',
    note='شامي واضح (منيح/بدنا).')
row('H15', 'H', 'لم يتم استلام أي ملاحظات على النسخة الأخيرة من التقرير حتى الآن.', dialect='msa',
    note='فصحى واضحة.')
row('H16', 'H', 'عايزين نخلص الفحص النهارده عشان نسلم بكرة الصبح.', dialect='egyptian',
    note='مصري واضح.')
row('H17', 'H', 'وايد زين اللي سويته، بس بعدنا محتاجين نراجع الأرقام مرة ثانية.', dialect='gulf',
    note='خليجي واضح (وايد/زين).')
row('H18', 'H', 'هيك منخلص الشغل بسرعة وبنروح عالبيت مرتاحين.', dialect='levantine',
    note='شامي واضح (هيك).')
row('H19', 'H', 'إن إتمام المشروع في الوقت المحدد يتطلب تنسيقًا دقيقًا بين جميع الأطراف.', dialect='msa',
    note='فصحى واضحة.')
row('H20', 'H', 'الملف ده مش عايز أي مراجعة زيادة، كله تمام كده.', dialect='egyptian',
    note='مصري واضح.')
row('H21', 'H', 'ماكو مشكلة، بنراجع الملف الحين ونرد عليك بسرعة.', dialect='gulf',
    note='خليجي واضح (ماكو).')
row('H22', 'H', 'كتير منيح هالشغل، بس بدنا نضيف شغلة صغيرة على التقرير.', dialect='levantine',
    note='شامي واضح (كتير منيح/هالشغل).')
row('H23', 'H', 'تم رفض الطلب بسبب نقص المستندات المطلوبة في الملف المرفوع.', dialect='msa',
    note='فصحى واضحة.')
row('H24', 'H', 'بص، الملف ده محتاج مراجعة تانية قبل التسليم، مش هنقدر نبعت كده.', dialect='egyptian',
    note='مصري واضح.')

# ------------------------------------------------------ A: more clean controls
row('A31', 'A', 'القطر وصل المحطة في الميعاد والركاب نزلوا بهدوء من غير أي زحمة.', dialect='egyptian',
    note='مصري سليم.')
row('A32', 'A', 'الشركة أعلنت عن خطة جديدة لتقليل استهلاك الطاقة في المصانع خلال السنوات القادمة.',
    dialect='msa', note='فصحى سليمة.')
row('A33', 'A', 'بنحفظ نسخة احتياطية كل يوم على سيرفر تاني عشان لو حصلت مشكلة.', dialect='egyptian',
    note='مصري سليم.')
row('A34', 'A', 'المكتبة العامة فتحت فرع جديد قريب من البيت وفيه قاعة دراسة هادية.', dialect='egyptian',
    note='مصري سليم.')
row('A35', 'A', 'يُنصح بمراجعة العقد مع محامٍ قبل التوقيع على أي بند إضافي.', dialect='msa',
    note='فصحى سليمة (فيه تشكيل خفيف مش كثيف).')
row('A36', 'A', 'الحملة التسويقية الجديدة ركزت على السوشيال ميديا وزادت التفاعل بشكل واضح.',
    dialect='egyptian', note='مصري سليم.')
row('A37', 'A', 'الطلبة قدّموا مشروع التخرج في الوقت المحدد ووصفوا النتائج بدقة.', dialect='msa',
    note='فصحى سليمة.')
row('A38', 'A', 'المطعم الجديد في الكورنيش أسعاره معقولة والأكل بتاعه طيب جدًا.', dialect='egyptian',
    note='مصري سليم.')
row('A39', 'A', 'أوضح التقرير أن الإنتاجية ارتفعت بعد إدخال النظام الجديد في المصنع.', dialect='msa',
    note='فصحى سليمة.')
row('A40', 'A', 'كل ما نخلص مرحلة بنراجع اللي عملناه ونشوف إيه اللي محتاج تحسين.', dialect='egyptian',
    note='مصري سليم.')

row('A41', 'A', 'الورشة اتعلمنا فيها إزاي نستخدم الأدوات الجديدة وإزاي نتعامل مع الأخطاء الشائعة.',
    dialect='egyptian', note='مصري سليم.')
row('A42', 'A', 'أكد المدير أن الأولوية للجودة وليس للسرعة، وأن أي تأخير مبرر أفضل من خطأ يصل للعميل.',
    dialect='msa', note='فصحى سليمة.')
row('A43', 'A', 'النتايج طلعت مطابقة للتوقعات والفرق كان بسيط جدًا في آخر أسبوع بس.', dialect='egyptian',
    note='مصري سليم.')
row('A44', 'A', 'الملف بيحتوي على بيانات تجريبية بس، مفيش أي بيانات حقيقية لأي شخص.', dialect='egyptian',
    note='مصري سليم.')
row('A45', 'A', 'تم تحديث دليل الاستخدام بإضافة أمثلة جديدة لكل فحص من فحوصات الجودة.',
    dialect='msa', note='فصحى سليمة.')
row('A46', 'A', 'الحكاية كلها كانت إن السيرفر وقع ساعة، وبعدها رجعنا شغلنا عادي.', dialect='egyptian',
    note='مصري سليم.')
row('A47', 'A', 'المشروع بيقيس جودة النص العربي قبل ما يدخل في تدريب أي موديل.', dialect='egyptian',
    note='مصري سليم.')
row('A48', 'A', 'يظهر التقرير عدد السطور التي تحتاج مراجعة، مع سبب واضح لكل سطر.', dialect='msa',
    note='فصحى سليمة.')
row('A49', 'A', 'الاجتماع الأسبوعي بقى أقصر والفريق بقى أسرع في اتخاذ القرارات.', dialect='egyptian',
    note='مصري سليم.')
row('A50', 'A', 'تمت أرشفة الملفات القديمة في مجلد منفصل حفاظًا على ترتيب مساحة العمل.',
    dialect='msa', note='فصحى سليمة.')
row('B21', 'B', 'كتب محمّد الدرس في دفتره الجديد ثم رجع إلى البيت قبل المغرب.',
    dialect='msa', note='شدة وعلامة واحدة على اسم: تشكيل خفيف مش كثيف.')
row('F31', 'F', 'الفاتورة اتأكدت والدفع اتم من الحساب الرسمي، ورقم العملية 2024123456789012 مش رقم كارت.',
    dialect='egyptian', note='16 رقم مش بصيغة كارت صحيحة (Luhn فاشل): المفروض مايتفلاجش.')

# ------------------------------------------------------------------ writer
SEVERITY_OF = CODE_SEV


def expected(row_):
    """Expected score and verdict, derived from the documented scoring rules."""
    codes = list(dict.fromkeys(row_['exp']))
    total = 0
    for code in codes:
        pts = row_['pts'].get(code)
        if pts is None:
            pts = CODE_POINTS.get(code)
        if pts is None:
            pts = SEV_POINTS[SEVERITY_OF[code]]
        total += pts
    score = max(0, min(100, 100 - total))
    blocking = any(SEVERITY_OF[code] in ('critical', 'major') for code in codes)
    if blocking or score < PASS_THRESHOLD:
        verdict = 'fail'
    elif 'shape.single_token' in codes:
        verdict = 'review'
    else:
        verdict = 'pass'
    return codes, score, verdict


def mechanical_codes(text):
    """Rules that are a plain threshold on a measured length, applied the same way every run."""
    codes = []
    trimmed = text.strip()
    if trimmed and len(text) < 15:
        codes.append('shape.too_short')
    if trimmed and not any(ch.isspace() for ch in trimmed):
        codes.append('shape.single_token')
    return codes


def build():
    total = len(ROWS)
    keyed = []
    for i, item in enumerate(ROWS):
        key = item['at'] if item['at'] is not None else (i + 0.5) / total
        keyed.append((key, i, item))
    keyed.sort()
    ordered = [item for _, _, item in keyed]

    ids = [item['id'] for item in ordered]
    if len(ids) != len(set(ids)):
        raise SystemExit('duplicate test ids')

    out = []
    for position, item in enumerate(ordered):
        text = item['text']
        if not item['amb']:
            for code in mechanical_codes(text):
                if code not in item['exp']:
                    item['exp'].append(code)
        codes, score, verdict = expected(item)
        out.append({
            'id': item['id'],
            'position': position + 1,
            'category': item['cat'],
            'text': text,
            'chars': len(text),
            'expected_codes': codes if not item['amb'] else [],
            'expected_score': score if not item['amb'] else None,
            'expected_verdict': verdict if not item['amb'] else None,
            'expected_dialect': item['dialect'],
            'ambiguous': item['amb'],
            'note': item['note'],
        })
    return out


def write_csv(path, header, rows):
    import csv as _csv
    with open(path, 'w', newline='', encoding='utf-8') as fh:
        writer = _csv.writer(fh, quoting=_csv.QUOTE_MINIMAL)
        writer.writerow(header)
        writer.writerows(rows)


def main():
    rows = build()
    write_csv(os.path.join(HERE, 'dataset.csv'), ['id', 'text'], [[r['id'], r['text']] for r in rows])
    with open(os.path.join(HERE, 'ground-truth.json'), 'w', encoding='utf-8') as fh:
        json.dump({
            '_note': 'Ground truth written before the run, from the documented rules and Arabic '
                     'judgement. Never produced from Mizan output and never uploaded to the site.',
            'version': 1,
            'built_at': '2026-12-09',
            'scoring': {'points': SEV_POINTS, 'pass_threshold': PASS_THRESHOLD,
                        'verdict_rule': 'any critical/major blocks; else score < 70 fails; else a '
                                        'single-token row in sentence mode is review; else pass'},
            'rows': rows,
        }, fh, ensure_ascii=False, indent=1)
    write_csv(
        os.path.join(HERE, 'ground-truth.csv'),
        ['id', 'position', 'category', 'chars', 'expected_codes', 'expected_score', 'expected_verdict',
         'expected_dialect', 'ambiguous', 'note', 'text'],
        [[r['id'], r['position'], r['category'], r['chars'], ' | '.join(r['expected_codes']),
          r['expected_score'] if r['expected_score'] is not None else '',
          r['expected_verdict'] or '', r['expected_dialect'] or '',
          'yes' if r['ambiguous'] else '', r['note'], r['text']] for r in rows]
    )
    clean = sum(1 for r in rows if not r['ambiguous'])
    print('rows %d (scored %d, ambiguous %d)' % (len(rows), clean, len(rows) - clean))
    from collections import Counter
    print('categories', dict(sorted(Counter(r['category'] for r in rows).items())))
    print('verdicts', dict(Counter(r['expected_verdict'] or 'ambiguous' for r in rows)))
    print('codes', dict(sorted(Counter(c for r in rows for c in r['expected_codes']).items())))


if __name__ == '__main__':
    main()
