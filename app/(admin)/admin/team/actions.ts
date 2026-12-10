'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { Msg } from '@/components/admin/action-form';
import { requireStaff } from '@/lib/admin/guard';
import { t } from '@/lib/admin/t';
import { serviceDb } from '@/lib/db/service';

// Market agents (Victor, 10 December 2026). Admins only. The sign-in itself is made, banned and deleted with the
// service role key; the market_agents row is written through the admin's own session, so the database checks it too.
const FOREVER = '876000h'; // about 100 years: Supabase's way to switch a sign-in off until it is switched back on

async function admin() {
  const { supabase, user, role } = await requireStaff();
  if (role !== 'admin') return { error: t('team.adminOnly') } as const;
  const service = serviceDb();
  if (!service) return { error: t('team.noKey') } as const;
  return { supabase, user, service };
}
const id = (form: FormData) => z.uuid().safeParse(form.get('id'));

export async function createAgent(_: Msg, form: FormData): Promise<Msg> {
  const a = await admin();
  if ('error' in a) return a;
  const email = z.email().max(254).safeParse(String(form.get('email') ?? '').trim().toLowerCase());
  const password = z.string().min(10).max(200).safeParse(String(form.get('password') ?? ''));
  const name = z.string().trim().max(80).safeParse(String(form.get('name') ?? ''));
  if (!email.success) return { error: t('errors.invalid', { field: t('team.email') }) };
  if (!password.success) return { error: t('team.passwordShort') };
  if (!name.success) return { error: t('errors.invalid', { field: t('team.name') }) };
  const { data, error } = await a.service.auth.admin.createUser({ email: email.data, password: password.data, email_confirm: true });
  if (error || !data.user) {
    console.error('createAgent', error?.status, error?.code);
    return { error: error?.code === 'email_exists' ? t('team.exists') : t('errors.save') };
  }
  const { error: e2 } = await a.supabase
    .from('market_agents')
    .insert({ user_id: data.user.id, email: email.data, name: name.data || null, created_by: a.user.id });
  if (e2) {
    // Don't leave a sign-in with no access row behind.
    await a.service.auth.admin.deleteUser(data.user.id);
    console.error('createAgent', e2.message);
    return { error: t('errors.save') };
  }
  revalidatePath('/admin/team');
  return { ok: t('team.created', { email: email.data }) };
}

async function setActive(form: FormData, active: boolean): Promise<Msg> {
  const a = await admin();
  if ('error' in a) return a;
  const who = id(form);
  if (!who.success) return { error: t('errors.save') };
  const { error } = await a.service.auth.admin.updateUserById(who.data, { ban_duration: active ? 'none' : FOREVER });
  const { error: e2 } = error ? { error } : await a.supabase.from('market_agents').update({ active }).eq('user_id', who.data);
  if (e2) {
    console.error('setActive', e2.message);
    return { error: t('errors.save') };
  }
  revalidatePath('/admin/team');
  return { ok: t(active ? 'team.reactivated' : 'team.deactivated') };
}
export const deactivateAgent = async (_: Msg, form: FormData) => setActive(form, false);
export const reactivateAgent = async (_: Msg, form: FormData) => setActive(form, true);

// Deletes the sign-in; the access row goes with it. Prices they sent stay, with their email, for the record.
export async function deleteAgent(_: Msg, form: FormData): Promise<Msg> {
  const a = await admin();
  if ('error' in a) return a;
  const who = id(form);
  if (!who.success || form.get('confirm') !== 'DELETE') return { error: t('team.confirmDelete') };
  const { data: row } = await a.supabase.from('market_agents').select('user_id').eq('user_id', who.data).maybeSingle();
  if (!row) return { error: t('errors.save') }; // only agents, never staff, can be deleted here
  const { error } = await a.service.auth.admin.deleteUser(who.data);
  if (error) {
    console.error('deleteAgent', error.status, error.code);
    return { error: t('errors.save') };
  }
  revalidatePath('/admin/team');
  return { ok: t('team.deleted') };
}
