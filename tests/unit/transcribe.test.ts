import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/v1/transcribe/route';

const send = (blob: Blob) => {
  const f = new FormData();
  f.set('audio', blob);
  return POST(new Request('http://x/api/v1/transcribe', { method: 'POST', body: f }));
};

describe('transcribe', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  it('turns a clip into text', async () => {
    vi.stubEnv('GROQ_API_KEY', 'k');
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ text: ' I wan chop jollof ' })));
    expect(await (await send(new Blob(['x'], { type: 'audio/mp4' }))).json()).toEqual({ state: 'ok', text: 'I wan chop jollof' });
  });
  it('refuses what is not audio', async () => {
    vi.stubEnv('GROQ_API_KEY', 'k');
    expect((await send(new Blob(['x'], { type: 'text/html' }))).status).toBe(400);
  });
  it('says busy with no key', async () => {
    vi.stubEnv('GROQ_API_KEY', '');
    expect(await (await send(new Blob(['x'], { type: 'audio/webm' }))).json()).toEqual({ state: 'busy' });
  });
});
