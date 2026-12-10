'use server';

import { OUTCOME } from '@/lib/ai/gemini';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import type { Msg } from '@/components/admin/action-form';
import { requireStaff } from '@/lib/admin/guard';
import { DISH_ID, methodFromForm } from '@/lib/admin/method';
import { PICTURE_EXT, pictureType } from '@/lib/admin/picture';
import { t } from '@/lib/admin/t';
import { dishPicture } from '@/lib/ai/picture';
import { methodFromDraft, t3Draft, T3_PROMPT_VERSION, type T3Dish } from '@/lib/ai/t3';
import { APP_CONFIG as C } from '@/lib/config/app.config';
import { db, type Db } from '@/lib/db/server';
import { serviceDb } from '@/lib/db/service';

// Admin server actions. Every input is checked with Zod. Dish actions start with requireStaff, and the database
// checks the role and second factor again; the sign-in steps only ever touch the caller's own session.

export type SignInState = { error?: string };

// Market team: email and password.
export async function signIn(_: SignInState, form: FormData): Promise<SignInState> {
  const supabase = await db();
  if (!supabase) return { error: t('signIn.notConfigured') };
  const email = z
    .email()
    .max(254)
    .safeParse(
      String(form.get('email') ?? '')
        .trim()
        .toLowerCase(),
    );
  const password = z
    .string()
    .min(8)
    .max(200)
    .safeParse(String(form.get('password') ?? ''));
  if (!email.success || !password.success) return { error: t('signIn.wrong') };
  const { error } = await supabase.auth.signInWithPassword({ email: email.data, password: password.data });
  if (error) {
    console.error('signIn', error.status, error.code);
    // Only a credentials refusal reads as a wrong password; a captcha or rate limit says what really happened.
    return { error: error.status === 429 ? t('signIn.wait') : error.code === 'captcha_failed' ? t('signIn.captcha') : t('signIn.wrong') };
  }
  // Password sign-in is for the market team only (Victor, 10 December 2026). Staff use email and authenticator code.
  const [{ data: staff }, { data: agent }] = await Promise.all([
    supabase.from('user_roles').select('role').maybeSingle(),
    supabase.from('market_agents').select('active').maybeSingle(),
  ]);
  if (!staff && agent?.active) redirect('/admin/market');
  // Until the service role key is in Vercel, code-only sign-in can't run, so staff keep password plus code.
  if (staff && !serviceDb()) redirect('/admin/mfa');
  await supabase.auth.signOut();
  return { error: staff ? t('signIn.staffUseCode') : t('signIn.wrong') };
}

export type MfaState = { factorId?: string; qr?: string; secret?: string; error?: string };

// Without a code: start an authenticator setup. With one: check it, which lifts the session to aal2.
export async function mfa(state: MfaState, form: FormData): Promise<MfaState> {
  const supabase = await db();
  const user = supabase && (await supabase.auth.getUser()).data.user;
  if (!supabase || !user) redirect('/admin/sign-in');
  if (form.get('code') === null) {
    // Clear half-finished setups first, so reloading the page never piles them up.
    const { data } = await supabase.auth.mfa.listFactors();
    for (const f of data?.all ?? []) if (f.factor_type === 'totp' && f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data: e, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'SoWetin admin' });
    if (error || !e) return { error: t('mfa.setupFailed') };
    return { factorId: e.id, qr: e.totp.qr_code, secret: e.totp.secret };
  }
  const factorId = z.uuid().safeParse(form.get('factor'));
  const code = String(form.get('code')).replace(/\s/g, '');
  if (!factorId.success || !/^\d{6}$/.test(code)) return { ...state, error: t('mfa.codeInvalid') };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factorId.data, code });
  if (error) return { ...state, error: t('mfa.codeWrong') };
  redirect('/admin');
}

export async function signOut() {
  await (await db())?.auth.signOut();
  redirect('/admin/sign-in');
}

// The database's guard messages map to plain words; anything else is logged and shown as a generic failure.
function failed(e: { message: string }): Msg {
  if (e.message.startsWith('Not ready to publish')) return { error: t('errors.notReady') };
  if (e.message.startsWith('Unpublish')) return { error: t('errors.frozen') };
  console.error('admin', e.message);
  return { error: t('errors.save') };
}
const invalid = (field: string): Msg => ({ error: t('errors.invalid', { field }) });

export async function saveMethod(_: Msg, form: FormData): Promise<Msg> {
  const { supabase } = await requireStaff();
  const id = DISH_ID.safeParse(form.get('id'));
  if (!id.success) return invalid('id');
  const method = methodFromForm(form);
  if (!method.success) return invalid(method.error.issues[0]?.path.join(' ') || 'form');
  const { error } = await supabase.rpc('apply_method', { cid: id.data, m: method.data });
  if (error) return failed(error);
  revalidatePath(`/admin/dishes/${id.data}`);
  return { ok: t('review.saved') };
}

export async function markTested(_: Msg, form: FormData): Promise<Msg> {
  const { supabase } = await requireStaff();
  const id = DISH_ID.safeParse(form.get('id'));
  const day = z.iso.date().safeParse(form.get('tested_at'));
  if (!id.success) return invalid('id');
  if (!day.success || day.data > lagosToday()) return invalid(t('review.testedDate'));
  const { error } = await supabase.rpc('apply_method', { cid: id.data, m: { tested_at: day.data } });
  if (error) return failed(error);
  revalidatePath(`/admin/dishes/${id.data}`);
  return { ok: t('review.testedSaved') };
}

export async function setStatus(_: Msg, form: FormData): Promise<Msg> {
  const { supabase } = await requireStaff();
  const id = DISH_ID.safeParse(form.get('id'));
  const status = z.enum(['published', 'draft']).safeParse(form.get('status'));
  if (!id.success || !status.success) return invalid('status');
  const { data, error } = await supabase.from('components').update({ status: status.data }).eq('id', id.data).select('id');
  if (error) return failed(error);
  if (!data?.length) return { error: t('errors.save') };
  revalidatePath('/admin', 'layout');
  return { ok: status.data === 'published' ? t('review.published') : t('review.unpublished') };
}

const DISH_FOR_AI =
  'id, name, types, region, cuisine_family, local_names, aliases, total_minutes, batch_servings_min, equipment, component_ingredients(ingredient_id, optional, ingredients(name, canonical_unit))';
type DraftOutcome = 'ok' | 'quota' | 'failed' | 'not_configured';

// One T3 call for one dish: logged in ai_calls (doc 03, 7.0 rule 8); a valid answer is kept as a draft for review.
async function draftOne(supabase: Db, userId: string, id: string): Promise<DraftOutcome> {
  const key = process.env.GEMINI_API_KEY ?? '';
  const cloudflare = process.env.CLOUDFLARE_API_KEY && process.env.CLOUDFLARE_ACCOUNT_ID;
  const free = process.env.GROQ_API_KEY || process.env.CEREBRAS_API_KEY || cloudflare || process.env.MISTRAL_API_KEY;
  if (!key && !free) return 'not_configured';
  const { data: dish } = await supabase.from('components').select(DISH_FOR_AI).eq('id', id).maybeSingle();
  if (!dish) return 'failed';
  const r = await t3Draft(dish as unknown as T3Dish, { key, model: C.AI_MODEL_AUTHORING, timeoutMs: C.AI_DRAFT_TIMEOUT_MS });
  await supabase.from('ai_calls').insert({
    task: 'draft',
    model: C.AI_MODEL_AUTHORING,
    prompt_version: T3_PROMPT_VERSION,
    user_id: userId,
    input_tokens: r.usage?.input,
    output_tokens: r.usage?.output,
    latency_ms: r.latencyMs,
    stop_reason: r.stop,
    outcome: r.ok ? 'ok' : OUTCOME[r.reason],
  });
  if (!r.ok) return r.reason === 'quota' ? 'quota' : 'failed';
  const { error } = await supabase.from('content_drafts').insert({ component_id: id, kind: 'full_recipe', payload: r.draft, model: C.AI_MODEL_AUTHORING });
  return error ? 'failed' : 'ok';
}

const draftMsg = (r: DraftOutcome, count: number): Msg => (r === 'ok' ? { ok: t('drafts.ok', { count }) } : { error: t(`drafts.${r}`, { count }) });

export async function requestDraft(_: Msg, form: FormData): Promise<Msg> {
  const { supabase, user } = await requireStaff();
  const id = DISH_ID.safeParse(form.get('id'));
  if (!id.success) return invalid('id');
  const r = await draftOne(supabase, user.id, id.data);
  revalidatePath(`/admin/dishes/${id.data}`);
  return draftMsg(r, r === 'ok' ? 1 : 0);
}

// Drafts the next few dishes that have no method and no draft waiting, most popular first, one call at a time.
export async function requestDrafts(): Promise<Msg> {
  const { supabase, user } = await requireStaff();
  const { data } = await supabase
    .from('components')
    .select('id, component_steps(count), content_drafts(status)')
    .eq('status', 'draft')
    .order('popularity_prior', { ascending: false });
  const todo = ((data ?? []) as { id: string; component_steps: { count: number }[]; content_drafts: { status: string }[] }[])
    .filter((c) => !c.component_steps[0]?.count && !c.content_drafts.some((d) => d.status === 'needs_review'))
    .slice(0, C.AI_DRAFT_BATCH);
  let count = 0;
  for (const c of todo) {
    const r = await draftOne(supabase, user.id, c.id);
    if (r !== 'ok') {
      revalidatePath('/admin');
      return draftMsg(r, count);
    }
    count++;
  }
  revalidatePath('/admin');
  return draftMsg('ok', count);
}

// Copies a waiting AI draft into the dish. Names a person already wrote win; the draft only adds to them.
async function applyDraft(supabase: Db, userId: string, draftId: string): Promise<{ id: string } | { error: string }> {
  const { data: d } = await supabase
    .from('content_drafts')
    .select('component_id, payload, components(local_names, aliases)')
    .eq('id', draftId)
    .eq('status', 'needs_review')
    .maybeSingle();
  const method = d && methodFromDraft(d.payload);
  if (!d || !method) return { error: 'draft' };
  const current = d.components as unknown as { local_names: Record<string, string>; aliases: string[] };
  method.local_names = { ...method.local_names, ...current.local_names };
  method.aliases = [...new Set([...current.aliases, ...method.aliases])];
  const { error } = await supabase.rpc('apply_method', { cid: d.component_id, m: method });
  if (error) return { error: error.message };
  await supabase.from('content_drafts').update({ status: 'accepted', reviewed_by: userId }).eq('id', draftId);
  return { id: d.component_id as string };
}

export async function acceptDraft(_: Msg, form: FormData): Promise<Msg> {
  const { supabase, user } = await requireStaff();
  const draftId = z.uuid().safeParse(form.get('draft'));
  if (!draftId.success) return invalid('draft');
  const r = await applyDraft(supabase, user.id, draftId.data);
  if ('error' in r) return r.error === 'draft' ? invalid('draft') : { error: t('errors.save') };
  revalidatePath(`/admin/dishes/${r.id}`);
  return { ok: t('review.draftUsed') };
}

export type AutofillStep = {
  id?: string;
  name?: string;
  outcome: 'published' | 'blocked' | 'failed' | 'quota' | 'not_configured' | 'done';
  missing?: string[];
};

// D-39 (Victor, 10 November 2026): "Fill and publish with AI". One dish per call so the page can loop, pace itself for
// the free tier and show progress: use a waiting draft or ask the AI for one, copy it in, then publish if nothing is
// missing. Dishes already tried this run come in `skip`, so a dish that fails can't stop the run.
export async function autofillNext(skip: string[]): Promise<AutofillStep> {
  const { supabase, user } = await requireStaff();
  const done = z.array(DISH_ID).max(1000).safeParse(skip);
  if (!done.success) return { outcome: 'failed' };
  const { data } = await supabase
    .from('components')
    .select('id, name, illustration_path, component_steps(count), content_drafts(id, status)')
    .eq('status', 'draft')
    .order('popularity_prior', { ascending: false });
  const next = ((data ?? []) as { id: string; name: string; illustration_path: string | null; component_steps: { count: number }[]; content_drafts: { id: string; status: string }[] }[]).find(
    (c) => !done.data.includes(c.id),
  );
  if (!next) return { outcome: 'done' };
  const step = { id: next.id, name: next.name };
  if (!next.component_steps[0]?.count) {
    let draft = next.content_drafts.find((d) => d.status === 'needs_review')?.id;
    if (!draft) {
      const r = await draftOne(supabase, user.id, next.id);
      if (r !== 'ok') return { ...step, outcome: r === 'quota' ? 'quota' : r === 'not_configured' ? 'not_configured' : 'failed' };
      const { data: fresh } = await supabase
        .from('content_drafts')
        .select('id')
        .eq('component_id', next.id)
        .eq('status', 'needs_review')
        .limit(1)
        .maybeSingle();
      draft = fresh?.id as string | undefined;
    }
    if (!draft || 'error' in (await applyDraft(supabase, user.id, draft))) return { ...step, outcome: 'failed' };
  }
  if (!next.illustration_path) await aiPicture(supabase, next.id, next.name); // optional: publishing doesn't wait on it
  const { error } = await supabase.from('components').update({ status: 'published' }).eq('id', next.id);
  revalidatePath('/admin');
  if (error) return { ...step, outcome: 'blocked', missing: error.message.replace(/^Not ready to publish: /, '').split(', ') };
  return { ...step, outcome: 'published' };
}

export async function rejectDraft(_: Msg, form: FormData): Promise<Msg> {
  const { supabase, user } = await requireStaff();
  const draftId = z.uuid().safeParse(form.get('draft'));
  if (!draftId.success) return invalid('draft');
  const { data, error } = await supabase
    .from('content_drafts')
    .update({ status: 'rejected', reviewed_by: user.id })
    .eq('id', draftId.data)
    .select('component_id');
  if (error || !data?.length) return { error: t('errors.save') };
  revalidatePath(`/admin/dishes/${data[0].component_id}`);
  return { ok: t('review.draftRejected') };
}

function lagosToday() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: C.TIMEZONE }).format(new Date());
}

// Makes a picture with AI and stores it like an upload. Returns false when there's no key or the image call fails.
async function aiPicture(supabase: Db, id: string, name: string): Promise<boolean> {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return false;
  const bytes = await dishPicture(name, key, C.AI_IMAGE_MODEL);
  const type = bytes && pictureType(bytes);
  if (!bytes || !type || bytes.length > C.PICTURE_MAX_BYTES * 2) return false;
  const path = `${id}/${Date.now()}.${PICTURE_EXT[type]}`;
  const up = await supabase.storage.from('illustrations').upload(path, bytes, { contentType: type, upsert: false });
  if (up.error) return false;
  return !(await supabase.from('components').update({ illustration_path: path }).eq('id', id)).error;
}

export async function makePicture(_: Msg, form: FormData): Promise<Msg> {
  const { supabase } = await requireStaff();
  const id = DISH_ID.safeParse(form.get('id'));
  if (!id.success) return invalid('id');
  const { data } = await supabase.from('components').select('name').eq('id', id.data).maybeSingle();
  if (!data || !(await aiPicture(supabase, id.data, data.name as string))) return { error: t('review.pictureAiFailed') };
  revalidatePath(`/admin/dishes/${id.data}`);
  return { ok: t('review.pictureSaved') };
}

// BR-41 needs a picture of the actual dish. Stored under a new name each time, so nothing cached ever shows an old one.
export async function uploadPicture(_: Msg, form: FormData): Promise<Msg> {
  const { supabase } = await requireStaff();
  const id = DISH_ID.safeParse(form.get('id'));
  const file = form.get('picture');
  if (!id.success || !(file instanceof File) || !file.size) return invalid(t('review.pictureFile'));
  if (file.size > C.PICTURE_MAX_BYTES) return { error: t('review.pictureTooBig') };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = pictureType(bytes);
  if (!type) return { error: t('review.pictureType') };
  const path = `${id.data}/${Date.now()}.${PICTURE_EXT[type]}`;
  const up = await supabase.storage.from('illustrations').upload(path, bytes, { contentType: type, upsert: false });
  if (up.error) {
    console.error('uploadPicture', up.error.message);
    return { error: t('errors.save') };
  }
  const { error } = await supabase.from('components').update({ illustration_path: path }).eq('id', id.data);
  if (error) return failed(error);
  revalidatePath(`/admin/dishes/${id.data}`);
  return { ok: t('review.pictureSaved') };
}

// Staff: email and the authenticator code, nothing else (Victor, 10 December 2026). The server opens a session for the
// email with the service role key (no email is sent), then the code must lift it to the second factor; a wrong code
// signs it straight out. Wrong codes lock the email for a while, since the code is the only secret.
export async function codeSignIn(_: SignInState, form: FormData): Promise<SignInState> {
  const supabase = await db();
  const service = serviceDb();
  if (!supabase || !service) return { error: t('signIn.notConfigured') };
  const email = z.email().max(254).safeParse(String(form.get('email') ?? '').trim().toLowerCase());
  const code = String(form.get('code') ?? '').replace(/\s/g, '');
  if (!email.success || !/^\d{6}$/.test(code)) return { error: t('signIn.codeWrong') };
  const since = new Date(Date.now() - C.SIGN_IN_LOCK_MINUTES * 60_000).toISOString();
  const { count } = await service.from('sign_in_failures').select('id', { count: 'exact', head: true }).eq('email', email.data).gte('at', since);
  if ((count ?? 0) >= C.SIGN_IN_MAX_FAILS) return { error: t('signIn.locked', { minutes: C.SIGN_IN_LOCK_MINUTES }) };
  const fail = async () => {
    await supabase.auth.signOut();
    await service.from('sign_in_failures').insert({ email: email.data });
    return { error: t('signIn.codeWrong') };
  };

  // Not staff reads the same as a wrong code, so the form never tells anyone which emails have accounts.
  const { data: staffId } = await service.rpc('staff_id_by_email', { p_email: email.data });
  if (!staffId) return fail();
  const { data: link, error: e1 } = await service.auth.admin.generateLink({ type: 'magiclink', email: email.data });
  if (e1 || link.user?.id !== staffId) return fail();
  const { error: e2 } = await supabase.auth.verifyOtp({ type: 'magiclink', token_hash: link.properties.hashed_token });
  if (e2) {
    console.error('codeSignIn', e2.status, e2.code);
    return fail();
  }
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const totp = factors?.totp.find((f) => f.status === 'verified');
  if (!totp) {
    await supabase.auth.signOut();
    return { error: t('signIn.noAuthenticator') };
  }
  const { error: e3 } = await supabase.auth.mfa.challengeAndVerify({ factorId: totp.id, code });
  if (e3) return fail();
  redirect('/admin');
}
