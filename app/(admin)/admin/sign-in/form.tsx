'use client';

import { useActionState } from 'react';
import { Input } from '@/components/admin/fields';
import { codeSignIn, signIn, type SignInState } from '../actions';

// Staff: email and authenticator code. Market team (?team=market): email and password.
export function SignInForm({ market, l }: { market: boolean; l: Record<'email' | 'password' | 'code' | 'submit' | 'submitting', string> }) {
  const [s, run, busy] = useActionState<SignInState, FormData>(market ? signIn : codeSignIn, {});
  return (
    <form action={run} className="mt-6 grid gap-4">
      <Input label={l.email} name="email" type="email" required autoComplete="email" />
      {market ? (
        <Input label={l.password} name="password" type="password" required autoComplete="current-password" />
      ) : (
        <Input label={l.code} name="code" inputMode="numeric" pattern="[0-9 ]{6,7}" maxLength={7} required autoComplete="one-time-code" />
      )}
      <button disabled={busy} className="min-h-12 rounded-pill border-2 border-ink bg-palm px-5 type-label disabled:opacity-60">
        {busy ? l.submitting : l.submit}
      </button>
      {s.error && (
        <p role="alert" className="text-scotch">
          {s.error}
        </p>
      )}
    </form>
  );
}
