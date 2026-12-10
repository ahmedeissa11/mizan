import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { listBatchesByOwner } from '@/lib/repo';
import { SignOutButton } from '@/components/SignOutButton';
import { ApiKeys } from '@/components/ApiKeys';
import { ChangePassword } from '@/components/ChangePassword';
import { DeleteAccountButton } from '@/components/DeleteButton';
import { VerifyBanner } from '@/components/VerifyBanner';
import { ResumePending } from '@/components/ResumePending';
import { mailerConfigured } from '@/lib/email';

export const dynamic = 'force-dynamic';

export default async function AccountPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  const batches = await listBatchesByOwner(user.id).catch(() => []);
  const ready = batches.filter((b) => b.status === 'ready');

  return (
    <div className="space-y-6">
      <ResumePending />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">حسابك</h1>
          <p className="mt-1 text-xs text-sand-400" dir="ltr">
            {user.email}
          </p>
          <p className="num mt-1 text-[11px] text-sand-500">
            عضو من {new Date(user.createdAt).toLocaleDateString('ar-EG', { dateStyle: 'medium' })}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href="/" className="btn-primary text-xs">
            دفعة جديدة
          </Link>
          <SignOutButton />
        </div>
      </div>

      {!user.emailVerifiedAt && mailerConfigured() && <VerifyBanner email={user.email} />}

      <div className="card p-4">
        <p className="text-xs font-semibold">الأمان</p>
        <p className="mt-1 mb-2 text-[11px] leading-6 text-sand-500">
          الباسورد متخزن مشفّر بـ scrypt. تغيير الباسورد بيقفل أي جلسة تانية على أجهزة تانية.
          {!mailerConfigured() && ' استرجاع الباسورد بالإيميل مش متاح على النسخة دي، فلو نسيت الباسورد مفيش استرجاع ذاتي: خليه في مدير باسوردات.'}
        </p>
        <ChangePassword />
        <DeleteAccountButton hasPassword={true} />
      </div>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="card p-4">
          <p className="text-xs text-sand-500">دفعاتك</p>
          <p className="num mt-1 text-2xl font-bold">{batches.length}</p>
        </div>
        <div className="card p-4">
          <p className="text-xs text-sand-500">أسطر مفحوصة</p>
          <p className="num mt-1 text-2xl font-bold">{ready.reduce((sum, b) => sum + b.rowCount, 0)}</p>
        </div>
        <div className="card col-span-2 p-4 sm:col-span-1">
          <p className="text-xs text-sand-500">متوسط النجاح</p>
          <p className="num mt-1 text-2xl font-bold text-accent-400">
            {ready.length ? `${(ready.reduce((sum, b) => sum + b.passRate, 0) / ready.length).toFixed(1)}%` : '—'}
          </p>
        </div>
      </section>

      <ApiKeys />

      <section className="space-y-3">
        <h2 className="text-sm font-bold">تاريخ الدفعات</h2>
        {batches.length === 0 ? (
          <p className="card p-5 text-sm text-sand-400">
            مفيش دفعات لسه.{' '}
            <Link href="/" className="text-accent-400 hover:underline">
              ابدأ بدفعة
            </Link>
          </p>
        ) : (
          <ul className="space-y-2">
            {batches.map((batch) => (
              <li key={batch.id}>
                <Link
                  href={`/batches/${batch.id}`}
                  className="card flex flex-wrap items-center justify-between gap-2 p-3.5 text-sm hover:border-accent-500/40"
                >
                  <span className="min-w-0 flex-1 truncate" dir="auto">
                    {batch.sourceName}
                  </span>
                  <span className="num shrink-0 text-[11px] text-sand-500">
                    {new Date(batch.createdAt).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short' })}
                  </span>
                  <span className="num shrink-0 text-xs text-sand-400">
                    {batch.status === 'processing'
                      ? `قيد المعالجة ${batch.processedRows}/${batch.totalRows}`
                      : `${batch.rowCount} سطر · ${batch.passRate}% ناجح`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
