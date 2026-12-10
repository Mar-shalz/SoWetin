import Link from 'next/link';
import { ActionForm } from '@/components/admin/action-form';
import { Input } from '@/components/admin/fields';
import { t } from '@/lib/admin/t';
import { sendReset } from '../actions';

export default async function ForgotPage({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  const { expired } = await searchParams;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center py-10">
      <h1 className="type-title-l">{t('reset.forgotTitle')}</h1>
      <p className="mt-2 text-ink-2">{t(expired ? 'reset.expired' : 'reset.forgotIntro')}</p>
      <ActionForm action={sendReset} submit={t('reset.send')} pending={t('reset.sending')} className="mt-6">
        <Input label={t('signIn.email')} name="email" type="email" required autoComplete="email" />
      </ActionForm>
      <Link href="/admin/sign-in" className="mt-4 min-h-12 content-center self-start text-enamel underline">
        {t('reset.back')}
      </Link>
    </main>
  );
}
