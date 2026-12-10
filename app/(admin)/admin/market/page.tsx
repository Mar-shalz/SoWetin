import { ActionForm } from '@/components/admin/action-form';
import { Area, Field, Input } from '@/components/admin/fields';
import { AdminHeader } from '@/components/admin/header';
import { requireAgent } from '@/lib/admin/guard';
import { t } from '@/lib/admin/t';
import { formatNaira } from '@/lib/i18n/money';
import { sendPrice } from './actions';

type Unit = { id: string; label: string; ingredients: { name: string } | null };
type Sent = { id: string; ingredient_id: string; unit_label: string; price_ngn: number; description: string | null; status: 'pending' | 'approved' | 'rejected'; created_at: string };

// The market agent's one screen: send a price with a note, and see what you sent (Victor, 10 December 2026).
export default async function MarketPage() {
  const { supabase, user } = await requireAgent();
  const [{ data: units }, { data: sent }] = await Promise.all([
    supabase.from('market_units').select('id, label, ingredients(name)').eq('sellable', true),
    supabase.from('price_submissions').select('id, ingredient_id, unit_label, price_ngn, description, status, created_at').order('created_at', { ascending: false }).limit(30),
  ]);
  const options = ((units ?? []) as unknown as Unit[])
    .map((u) => ({ id: u.id, text: `${u.ingredients?.name ?? ''} · ${u.label}` }))
    .sort((a, b) => a.text.localeCompare(b.text));
  return (
    <>
      <AdminHeader email={user.email} market />
      <main className="mx-auto grid max-w-2xl gap-6">
        <div>
          <h1 className="type-display-l">{t('market.title')}</h1>
          <p className="mt-1 text-ink-2">{t('market.intro')}</p>
        </div>
        <section className="admin-card">
          <ActionForm action={sendPrice} submit={t('market.send')} pending={t('market.sending')}>
            <div className="grid gap-3">
              <Field label={t('market.item')}>
                <select name="unit" required defaultValue="" className="min-h-12 w-full rounded-md border border-ink-3 bg-sunken px-3 py-2 type-input">
                  <option value="" disabled>
                    {t('market.pick')}
                  </option>
                  {options.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.text}
                    </option>
                  ))}
                </select>
              </Field>
              <Input label={t('market.price')} name="price" inputMode="numeric" required autoComplete="off" placeholder="2500" />
              <Area label={t('market.description')} name="description" maxLength={300} placeholder={t('market.descriptionHint')} />
              <Input label={t('market.where')} name="market" maxLength={80} autoComplete="off" placeholder={t('market.whereHint')} />
            </div>
          </ActionForm>
        </section>
        <section className="admin-card">
          <h2 className="type-title-m">{t('market.sentTitle')}</h2>
          {!sent?.length && <p className="mt-2 text-ink-2">{t('market.none')}</p>}
          <ul className="mt-3 grid gap-2">
            {((sent ?? []) as Sent[]).map((s) => (
              <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
                <span>
                  <span className="type-label">{s.ingredient_id.replace(/_/g, ' ')}</span> · {s.unit_label} · {formatNaira(s.price_ngn)}
                  {s.description && <span className="block type-caption text-ink-2">{s.description}</span>}
                </span>
                <span className={`rounded-pill px-2 py-0.5 type-caption ${s.status === 'approved' ? 'bg-palm-100 text-ugu' : s.status === 'rejected' ? 'bg-sunken text-scotch' : 'bg-egusi-100'}`}>
                  {t(`submissions.status.${s.status}`)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </>
  );
}
