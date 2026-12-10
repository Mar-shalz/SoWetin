import { ActionForm } from '@/components/admin/action-form';
import { Input } from '@/components/admin/fields';
import { AdminHeader } from '@/components/admin/header';
import { requireStaff } from '@/lib/admin/guard';
import { t } from '@/lib/admin/t';
import { APP_CONFIG as C } from '@/lib/config/app.config';
import { createAgent, deactivateAgent, deleteAgent, reactivateAgent } from './actions';

type Agent = { user_id: string; email: string; name: string | null; active: boolean; created_at: string };

// Market agents: people at the market who send prices for approval (Victor, 10 December 2026). Admins only.
export default async function TeamPage() {
  const { supabase, user, role } = await requireStaff();
  const { data } = role === 'admin' ? await supabase.from('market_agents').select('user_id, email, name, active, created_at').order('created_at') : { data: [] };
  const agents = (data ?? []) as Agent[];
  const date = (iso: string) => new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'short', year: 'numeric', timeZone: C.TIMEZONE }).format(new Date(iso));
  return (
    <>
      <AdminHeader email={user.email} />
      <main className="grid gap-6">
        <div>
          <h1 className="type-display-l">{t('team.title')}</h1>
          <p className="mt-1 text-ink-2">{t('team.intro')}</p>
        </div>
        {role !== 'admin' ? (
          <p className="text-ink-2">{t('team.adminOnly')}</p>
        ) : (
          <>
            <section className="admin-card">
              <h2 className="type-title-m">{t('team.addTitle')}</h2>
              <ActionForm action={createAgent} submit={t('team.add')} pending={t('team.adding')}>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <Input label={t('team.name')} name="name" maxLength={80} autoComplete="off" />
                  <Input label={t('team.email')} name="email" type="email" required autoComplete="off" />
                  <Input label={t('team.password')} name="password" type="password" required minLength={10} autoComplete="new-password" />
                </div>
                <p className="mt-2 type-caption text-ink-2">{t('team.passwordHint')}</p>
              </ActionForm>
            </section>
            <section className="admin-card">
              <h2 className="type-title-m">{t('team.listTitle', { count: agents.length })}</h2>
              {!agents.length && <p className="mt-2 text-ink-2">{t('team.none')}</p>}
              <ul className="mt-3 grid gap-3">
                {agents.map((a) => (
                  <li key={a.user_id} className="grid gap-3 rounded-md border border-line p-3 sm:grid-cols-[1fr_auto] sm:items-center">
                    <div>
                      <p className="type-label">
                        {a.name || a.email}{' '}
                        <span className={`ml-1 rounded-pill px-2 py-0.5 type-caption ${a.active ? 'bg-palm-100 text-ugu' : 'bg-sunken text-ink-2'}`}>
                          {t(a.active ? 'team.active' : 'team.inactive')}
                        </span>
                      </p>
                      <p className="type-caption text-ink-2">
                        {a.name ? `${a.email} · ` : ''}
                        {t('team.since', { date: date(a.created_at) })}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-start gap-2">
                      <ActionForm action={a.active ? deactivateAgent : reactivateAgent} submit={t(a.active ? 'team.deactivate' : 'team.reactivate')} pending={t('team.saving')} quiet>
                        <input type="hidden" name="id" value={a.user_id} />
                      </ActionForm>
                      <details className="min-w-0">
                        <summary className="min-h-12 cursor-pointer content-center px-2 text-scotch underline">{t('team.delete')}</summary>
                        <ActionForm action={deleteAgent} submit={t('team.deleteForever')} pending={t('team.saving')} quiet>
                          <input type="hidden" name="id" value={a.user_id} />
                          <Input label={t('team.typeDelete')} name="confirm" required autoComplete="off" />
                        </ActionForm>
                      </details>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
      </main>
    </>
  );
}
