import { describe, expect, it } from 'vitest';
import { outsideRecipe } from '@/lib/ai/outside';

const ai = { key: 'k', model: 'm', timeoutMs: 1000 };
const answer = (json: object) =>
  (async () => new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(json) }] } }] }))) as unknown as typeof fetch;
const recipe = {
  is_food: true,
  name: 'Pad thai',
  description: 'Fried noodles.',
  total_minutes: 30,
  ingredients: [{ name: 'Rice noodles', amount: '100 g' }],
  steps: [{ text: 'Soak the noodles.', cue: 'They bend without breaking.' }],
  tips: [],
};

describe('outside recipe', () => {
  it('returns a recipe for food', async () => {
    const r = await outsideRecipe('pad thai', 1, ai, answer(recipe));
    expect(r.ok && r.recipe.name).toBe('Pad thai');
  });
  it('refuses what is not food', async () => {
    const r = await outsideRecipe('a car', 1, ai, answer({ ...recipe, is_food: false }));
    expect(r).toEqual({ ok: false, reason: 'not_food' });
  });
  it('fails cleanly on a bad answer', async () => {
    const r = await outsideRecipe('x', 1, ai, answer({ nope: 1 }));
    expect(r.ok).toBe(false);
  });
});
