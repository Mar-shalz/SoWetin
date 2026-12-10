'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { Msg } from '@/components/admin/action-form';
import { requireAgent } from '@/lib/admin/guard';
import { t } from '@/lib/admin/t';
import { APP_CONFIG as C } from '@/lib/config/app.config';

// A market agent sends one price. It waits as pending until an admin approves it (Victor, 10 December 2026).
const Body = z.object({
  unit: z.uuid(),
  price: z.coerce.number().int().positive().max(9_999_999),
  description: z.string().trim().max(300),
  market: z.string().trim().max(80),
});

export async function sendPrice(_: Msg, form: FormData): Promise<Msg> {
  const { supabase, user } = await requireAgent();
  const b = Body.safeParse({
    unit: form.get('unit'),
    price: String(form.get('price') ?? '').replace(/[,\s₦]/g, ''),
    description: form.get('description') ?? '',
    market: form.get('market') ?? '',
  });
  if (!b.success) return { error: t('market.invalid') };
  // The unit comes from the market list, so its size is never typed in here.
  const { data: u } = await supabase.from('market_units').select('ingredient_id, area_id, label').eq('id', b.data.unit).maybeSingle();
  if (!u) return { error: t('market.invalid') };
  const { error } = await supabase.from('price_submissions').insert({
    agent_id: user.id,
    agent_email: user.email ?? '',
    ingredient_id: u.ingredient_id,
    area_id: u.area_id,
    unit_label: u.label,
    price_ngn: b.data.price,
    description: b.data.description || null,
    market: b.data.market || null,
    observed_on: new Intl.DateTimeFormat('en-CA', { timeZone: C.TIMEZONE }).format(new Date()),
  });
  if (error) {
    console.error('sendPrice', error.message);
    return { error: t('errors.save') };
  }
  revalidatePath('/admin/market');
  return { ok: t('market.sent') };
}
