'use client';

import { useEffect, useState } from 'react';

const SAMPLE = [
  'النهارده نزلت السوق الصبح وجبت طماطم وخيار وبطاطس، والأسعار كانت أرخص من الأسبوع اللي فات بشوية.',
  'هذا السطر مكتوب بالفصحى عشان نشوف إزاي اللهجة بتتقرا، والجملة طويلة شوية عن العادة.',
  'كلمني على 01012345678 أو ابعت على ahmed.test@example.com عشان نرتب الشغل.'
].join('\n');

const ENDPOINT = '/api/v1/batches';

// The server cannot know the browser's origin, so the first render (server and client alike)
// uses this canonical one and the effect swaps in the real origin after mount. Rendering
// window.location.origin during hydration is what caused React error #418.
const CANONICAL_ORIGIN = process.env.NEXT_PUBLIC_SITE_URL || 'https://mizan-arabic-data-quality.vercel.app';

interface RunLog {
  at: string;
  text: string;
  tone: 'ok' | 'bad' | 'info';
}

export function ApiPlayground() {
  const [apiKey, setApiKey] = useState('');
  const [texts, setTexts] = useState(SAMPLE);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<RunLog[]>([]);
  const [payload, setPayload] = useState<string | null>(null);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [origin, setOrigin] = useState(CANONICAL_ORIGIN);

  useEffect(() => {
    if (window.location.origin && window.location.origin !== origin) setOrigin(window.location.origin);
  }, [origin]);

  const rows = texts
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const curl = [
    `curl -X POST ${origin}${ENDPOINT} \\`,
    '  -H "Authorization: Bearer $MIZAN_KEY" \\',
    '  -H "content-type: application/json" \\',
    `  -d '{"texts": ${JSON.stringify(rows)} }'`
  ].join('\n');

  const note = (text: string, tone: RunLog['tone'] = 'info') =>
    setLog((current) => [...current, { at: new Date().toLocaleTimeString('ar-EG-u-nu-latn'), text, tone }]);

  const run = async () => {
    setBusy(true);
    setLog([]);
    setPayload(null);
    setBatchId(null);
    try {
      if (!apiKey.trim()) throw new Error('حط مفتاح API الأول (من صفحة حسابك).');
      if (!rows.length) throw new Error('اكتب سطر واحد على الأقل.');

      note(`POST ${ENDPOINT} · ${rows.length} سطر`);
      const created = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey.trim()}`, 'content-type': 'application/json' },
        body: JSON.stringify({ texts: rows })
      });
      const createdBody = await created.json().catch(() => null);
      if (!created.ok) {
        throw new Error(
          created.status === 401
            ? 'المفتاح مرفوض (401). اتأكد إنه شغال ومش ملغي.'
            : createdBody?.message || `الطلب فشل بـ ${created.status}.`
        );
      }
      const id: string | null = createdBody?.id ?? createdBody?.batch?.id ?? createdBody?.batchId ?? null;
      if (!id) throw new Error('السيرفر مردش بـ id للدفعة.');
      setBatchId(id);
      note(`اتعملت دفعة ${id} · ${created.status}`, 'ok');

      for (let attempt = 0; attempt < 10; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 1200));
        const res = await fetch(`${ENDPOINT}/${id}`, { headers: { authorization: `Bearer ${apiKey.trim()}` } });
        const body = await res.json().catch(() => null);
        setPayload(JSON.stringify(body, null, 2));
        const batch = body?.batch ?? body;
        const status = batch?.status;
        const processed = batch?.processed ?? batch?.processedRows;
        const total = batch?.total ?? batch?.totalRows;
        note(`GET ${ENDPOINT}/${id} · ${status}${total ? ` · ${processed}/${total}` : ''}`, status === 'ready' ? 'ok' : 'info');
        if (status === 'ready' || status === 'failed') {
          if (status === 'failed') note('الدفعة فشلت، شوف الرد تحت.', 'bad');
          break;
        }
      }
    } catch (error) {
      note((error as Error).message, 'bad');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="card p-4">
          <label className="text-[11px] text-sand-500" htmlFor="playground-key">
            مفتاح API (بيتبعت من المتصفح للسيرفر مباشرة، ومش بيتخزن في أي مكان)
          </label>
          <input
            id="playground-key"
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder="mz_live_..."
            dir="ltr"
            className="code mt-1.5 w-full rounded-lg border border-[#E2DACA] bg-ink-950 px-3 py-2 text-xs text-sand-100 outline-none focus:border-mint-500/50"
          />
          <label className="mt-3 block text-[11px] text-sand-500" htmlFor="playground-texts">
            السطور (سطر في كل سطر)
          </label>
          <textarea
            id="playground-texts"
            value={texts}
            onChange={(event) => setTexts(event.target.value)}
            rows={5}
            dir="auto"
            className="mt-1.5 w-full rounded-lg border border-[#E2DACA] bg-ink-950 p-3 text-xs leading-6 text-sand-100 outline-none focus:border-mint-500/50"
          />
          <div className="mt-3 flex items-center gap-2">
            <button onClick={run} disabled={busy} className="btn-primary text-xs disabled:opacity-60">
              {busy ? 'بيشتغل…' : 'شغّل الطلب'}
            </button>
            <span className="metric text-[11px] text-sand-500">{rows.length} سطر</span>
          </div>
          {log.length ? (
            <ul className="mt-3 space-y-1 text-[11px] leading-5">
              {log.map((entry, index) => (
                <li
                  key={`${entry.at}-${index}`}
                  className={entry.tone === 'ok' ? 'text-mint-400' : entry.tone === 'bad' ? 'text-red-300' : 'text-sand-400'}
                >
                  <span className="metric text-sand-500">{entry.at}</span> · {entry.text}
                </li>
              ))}
            </ul>
          ) : null}
          {batchId ? (
            <p className="mt-3 text-[11px] text-sand-400">
              التقرير الكامل:{' '}
              <a href={`/batches/${batchId}`} className="text-mint-400 hover:underline">
                /batches/{batchId}
              </a>
            </p>
          ) : null}
        </div>

        <div className="card p-4">
          <p className="text-[11px] text-sand-500">نفس الطلب من التيرمنال</p>
          <pre className="code mt-1.5 overflow-x-auto rounded-lg border border-[#E2DACA] bg-ink-950 p-3 text-[11px] leading-6 text-sand-200" dir="ltr">
            <code>{curl}</code>
          </pre>
          <p className="mt-3 text-[11px] text-sand-500">آخر رد</p>
          <pre className="code mt-1.5 max-h-72 overflow-auto rounded-lg border border-[#E2DACA] bg-ink-950 p-3 text-[11px] leading-6 text-sand-200" dir="ltr">
            <code>{payload ?? '// الرد بيظهر هنا'}</code>
          </pre>
        </div>
      </div>
      <p className="text-[11px] leading-6 text-sand-500">
        الطلب ده بيشتغل على السيرفر الحقيقي وبينشئ دفعة فعلية على حساب صاحب المفتاح. المعالجة بتتقدم مع كل طلب متابعة، عشان
        كده الشكل ده بيسأل أكتر من مرة بدل ما يستنى في طلب واحد.
      </p>
    </div>
  );
}
