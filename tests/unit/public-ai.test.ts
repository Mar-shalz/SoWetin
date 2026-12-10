import { afterEach, describe, expect, it, vi } from 'vitest';
import { publicJson } from '@/lib/ai/public';

const call = { key: 'k', model: 'm', system: 's', prompt: 'p', schema: {}, timeoutMs: 1000 };
const groqOk = () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: '{"a":1}' } }] });

describe('public AI', () => {
  afterEach(() => vi.unstubAllEnvs());
  it('uses Groq when Gemini is out of quota', async () => {
    vi.stubEnv('GROQ_API_KEY', 'g');
    const f = vi.fn(async (url: string) => (url.includes('groq') ? groqOk() : new Response('quota', { status: 429 })));
    const r = await publicJson(call, f as unknown as typeof fetch);
    expect(r.ok && r.json).toEqual({ a: 1 });
    expect(f).toHaveBeenCalledTimes(2);
  });
  it('keeps the Gemini failure with no Groq key', async () => {
    vi.stubEnv('GROQ_API_KEY', '');
    const r = await publicJson(call, (async () => new Response('quota', { status: 429 })) as unknown as typeof fetch);
    expect(r).toMatchObject({ ok: false, reason: 'quota' });
  });
});
