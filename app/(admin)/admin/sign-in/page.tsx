import Link from 'next/link';
import { t } from '@/lib/admin/t';
import { SignInForm } from './form';

export default function SignInPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center py-10">
      <h1 className="type-title-l">{t('signIn.title')}</h1>
      <p className="mt-2 text-ink-2">{t('signIn.intro')}</p>
      <SignInForm
        l={{
          email: t('signIn.email'),
          password: t('signIn.password'),
          submit: t('signIn.submit'),
          submitting: t('signIn.submitting'),
        }}
      />
      <Link href="/admin/forgot" className="mt-4 min-h-12 content-center self-start text-enamel underline">
        {t('signIn.forgot')}
      </Link>
    </main>
  );
}
