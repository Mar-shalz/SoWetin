import { APP_CONFIG as C } from '@/lib/config/app.config';
import { error } from '@/lib/plates/request';

// POST /api/v1/transcribe: a short voice clip from the mic button, turned into text the person checks before sending
// (Victor, 10 December 2026, from his Aria app). Whisper on Groq's free tier; the clip is not stored here.
// shortcut: no per-person limit yet; Groq's free limit is the cap, and the phone falls back to typing when it's hit.
const TYPES: Record<string, string> = { 'audio/webm': 'webm', 'audio/mp4': 'mp4', 'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-m4a': 'm4a' };
const reply = (body: object) => Response.json(body, { headers: { 'cache-control': 'no-store' } });

export async function POST(request: Request) {
  const key = process.env.GROQ_API_KEY;
  if (!key || !C.VOICE_ENABLED) return reply({ state: 'busy' });
  const form = await request.formData().catch(() => null);
  const clip = form?.get('audio');
  if (!(clip instanceof Blob) || !clip.size || clip.size > C.VOICE_MAX_BYTES) return error(400, 'VALIDATION_FAILED', 'Invalid audio');
  const ext = TYPES[clip.type.split(';')[0]];
  if (!ext) return error(400, 'VALIDATION_FAILED', 'Invalid audio');

  const body = new FormData();
  body.set('file', clip, `clip.${ext}`);
  body.set('model', C.VOICE_MODEL);
  body.set('response_format', 'json');
  // English only (Victor, 10 December 2026): no Pidgin or other languages from the mic.
  body.set('language', 'en');
  body.set('temperature', '0');
  // An English sentence in the style we expect, with the dish names Whisper often misspells (Victor, 11 December 2026).
  body.set('prompt', 'I want jollof rice and fried plantain. Maybe egusi soup with pounded yam, efo riro and amala, or beans and bread.');
  const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: { authorization: `Bearer ${key}` },
    body,
    signal: AbortSignal.timeout(C.VOICE_TIMEOUT_MS),
  }).catch(() => null);
  if (!res?.ok) {
    if (res) console.error('transcribe', res.status, (await res.text().catch(() => '')).slice(0, 300));
    return reply({ state: res?.status === 429 ? 'quota' : 'busy' });
  }
  const text = String(((await res.json().catch(() => ({}))) as { text?: unknown }).text ?? '').trim();
  return reply(text ? { state: 'ok', text: text.slice(0, C.CRAVING_MAX_CHARS) } : { state: 'empty' });
}
