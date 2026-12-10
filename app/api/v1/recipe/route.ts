import { z } from 'zod';
import { outsideRecipe } from '@/lib/ai/outside';
import { publicAi } from '@/lib/ai/public';
import { APP_CONFIG as C } from '@/lib/config/app.config';
import { error } from '@/lib/plates/request';

// POST /api/v1/recipe: how to make a craving that isn't in the catalogue. AI text only, never a price.
const Body = z
  .object({
    text: z.string().trim().min(1).max(C.CRAVING_MAX_CHARS),
    people: z.int().min(C.PEOPLE_MIN).max(C.PEOPLE_MAX),
  })
  .strict();
const reply = (body: object) => Response.json(body, { headers: { 'cache-control': 'no-store' } });

export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return error(400, 'VALIDATION_FAILED', 'Invalid request');
  const ai = C.CRAVING_AI_ENABLED ? publicAi(request.headers, C.AI_CHEF_TIMEOUT_MS) : null;
  if (!ai) return reply({ state: 'busy' });
  const r = await outsideRecipe(parsed.data.text, parsed.data.people, ai);
  return reply(r.ok ? { state: 'ok', recipe: r.recipe } : { state: r.reason });
}
