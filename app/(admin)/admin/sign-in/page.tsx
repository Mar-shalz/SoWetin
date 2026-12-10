import Link from 'next/link';
import { t } from '@/lib/admin/t';
import { SignInForm } from './form';

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ team?: string }> }) {
  // shortcut: with no SUPABASE_SERVICE_ROLE_KEY the code-only form can't work, so everyone gets the password form
  // (staff then go on to the authenticator page). Goes away once Victor adds the key in Vercel.
  const codeReady = !!process.env.SUPABASE_SERVICE_ROLE_KEY;
  const team = (await searchParams).team === 'market';
  const market = !codeReady || team;
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center py-10">
      <h1 className="type-title-l">{t(team ? 'signIn.marketTitle' : 'signIn.title')}</h1>
      <p className="mt-2 text-ink-2">{t(team ? 'signIn.marketIntro' : codeReady ? 'signIn.intro' : 'signIn.introPassword')}</p>
      <SignInForm
        key={String(market)}
        market={market}
        l={{
          email: t('signIn.email'),
          password: t('signIn.password'),
          code: t('signIn.code'),
          submit: t('signIn.submit'),
          submitting: t('signIn.submitting'),
        }}
      />
      {codeReady && (
        <Link href={market ? '/admin/sign-in' : '/admin/sign-in?team=market'} className="mt-4 min-h-12 content-center self-start text-enamel underline">
          {t(market ? 'signIn.staffLink' : 'signIn.marketLink')}
        </Link>
      )}
    </main>
  );
}
