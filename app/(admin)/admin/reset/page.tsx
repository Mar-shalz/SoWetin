import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/admin/action-form';
import { Input } from '@/components/admin/fields';
import { t } from '@/lib/admin/t';
import { db } from '@/lib/db/server';
import { setPassword } from '../actions';

// Reached from the reset email (via /admin/auth/confirm). Then the authenticator step as usual.
export default async function ResetPage() {
  const supabase = await db();
  const user = supabase && (await supabase.auth.getUser()).data.user;
  if (!user) redirect('/admin/forgot?expired=1');
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center py-10">
      <h1 className="type-title-l">{t('reset.newTitle')}</h1>
      <p className="mt-2 text-ink-2">{t('reset.newIntro', { email: user.email ?? '' })}</p>
      <ActionForm action={setPassword} submit={t('reset.save')} pending={t('reset.saving')} className="mt-6">
        <div className="grid gap-4">
          <Input label={t('reset.password')} name="password" type="password" required minLength={10} autoComplete="new-password" />
          <Input label={t('reset.again')} name="again" type="password" required minLength={10} autoComplete="new-password" />
        </div>
      </ActionForm>
    </main>
  );
}
