import { NextResponse } from 'next/server';
import { db } from '@/lib/db/server';

// The password-reset email lands here with a one-time code; it becomes a session, then the new-password page.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const supabase = await db();
  if (code && supabase) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL('/admin/reset', url.origin));
    console.error('reset confirm', error.status, error.code);
  }
  return NextResponse.redirect(new URL('/admin/forgot?expired=1', url.origin));
}
