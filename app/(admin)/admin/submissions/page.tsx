import { ActionForm } from '@/components/admin/action-form';
import { AdminHeader } from '@/components/admin/header';
import { requireStaff } from '@/lib/admin/guard';
import { t } from '@/lib/admin/t';
import { APP_CONFIG as C } from '@/lib/config/app.config';
import { formatNaira } from '@/lib/i18n/money';
import { reviewSubmission } from '../prices/actions';

type Row = {
  id: string;
  agent_email: string;
  unit_label: string;
  price_ngn: number;
  description: string | null;
  market: string | null;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  ingredients: { name: string } | null;
};
const LIMIT = 100;

// Prices market agents sent, waiting for an admin (Victor, 10 December 2026). Nothing reaches the app until approved.
export default async function SubmissionsPage() {
  const { supabase, user, role } = await requireStaff();
  const { data } =
    role === 'admin'
      ? await supabase
          .from('price_submissions')
          .select('id, agent_email, unit_label, price_ngn, description, market, status, created_at, ingredients(name)')
          .order('created_at', { ascending: false })
          .limit(LIMIT)
      : { data: [] };
  const rows = (data ?? []) as unknown as Row[];
  const pending = rows.filter((r) => r.status === 'pending');
  const done = rows.filter((r) => r.status !== 'pending');
  const when = (iso: string) => new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: C.TIMEZONE }).format(new Date(iso));
  const what = (r: Row) => (
    <div>
      <p className="type-label">
        {r.ingredients?.name ?? ''} · {r.unit_label} · <span className="text-ugu">{formatNaira(r.price_ngn)}</span>
      </p>
      {r.description && <p className="mt-0.5">“{r.description}”</p>}
      <p className="type-caption text-ink-2">{[r.market, r.agent_email, when(r.created_at)].filter(Boolean).join(' · ')}</p>
    </div>
  );
  return (
    <>
      <AdminHeader email={user.email} />
      <main className="grid gap-6">
        <div>
          <h1 className="type-display-l">{t('submissions.title')}</h1>
          <p className="mt-1 text-ink-2">{t('submissions.intro')}</p>
        </div>
        {role !== 'admin' ? (
          <p className="text-ink-2">{t('prices.adminOnly')}</p>
        ) : (
          <>
            <section className="admin-card">
              <h2 className="type-title-m">{t('submissions.pending', { count: pending.length })}</h2>
              {!pending.length && <p className="mt-2 text-ink-2">{t('submissions.none')}</p>}
              <ul className="mt-3 grid gap-3">
                {pending.map((r) => (
                  <li key={r.id} className="grid gap-2 rounded-md border border-line p-3 sm:grid-cols-[1fr_auto] sm:items-center">
                    {what(r)}
                    <div className="flex gap-2">
                      <ActionForm action={reviewSubmission} submit={t('submissions.approve')} pending={t('submissions.saving')}>
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="decision" value="approve" />
                      </ActionForm>
                      <ActionForm action={reviewSubmission} submit={t('submissions.reject')} pending={t('submissions.saving')} quiet>
                        <input type="hidden" name="id" value={r.id} />
                        <input type="hidden" name="decision" value="reject" />
                      </ActionForm>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
            {!!done.length && (
              <section className="admin-card">
                <h2 className="type-title-m">{t('submissions.doneTitle')}</h2>
                <ul className="mt-3 grid gap-2">
                  {done.map((r) => (
                    <li key={r.id} className="flex flex-wrap items-start justify-between gap-2 border-b border-line pb-2">
                      {what(r)}
                      <span className="type-caption">{t(`submissions.status.${r.status}`)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
    </>
  );
}
