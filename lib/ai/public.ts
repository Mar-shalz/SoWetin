import { APP_CONFIG as C } from '@/lib/config/app.config';
import { chatJson } from './draft-chain';
import { geminiJson, type GeminiCall, type GeminiResult } from './gemini';

// Tap-time AI for app users (craving parse, Ask Chef) on Gemini's free tier (D-31, D-36).
// - Its own key, GEMINI_PUBLIC_API_KEY, from a separate Google project: app traffic can't use up the admin key's daily
//   quota, and a project with no billing account can never run up a bill.
// - Google's free tier may not serve people in the EEA, Switzerland or the UK, so they get the no-AI path.
// shortcut: no per-person daily quota (BR-64) yet; it needs anonymous profiles or Upstash. Until then Google's own free
// limit is the cap, and every caller falls back cleanly when it's reached.
const NO_FREE_AI = new Set('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO CH GB'.split(' '));

export function publicAi(headers: Headers, timeoutMs: number = C.AI_PARSE_TIMEOUT_MS) {
  const key = process.env.GEMINI_PUBLIC_API_KEY;
  // Vercel sets the country header; with none on Vercel we can't tell where someone is, so no AI.
  const country = headers.get('x-vercel-ip-country');
  if (!key || (country ? NO_FREE_AI.has(country) : process.env.VERCEL === '1')) return null;
  return { key, model: C.AI_MODEL_RUNTIME, timeoutMs, thinking: C.AI_RUNTIME_THINKING };
}

// Gemini first; when it fails (its free tier stops at 20 requests a day), Groq's free tier answers the same call
// (Victor, 10 December 2026). Callers still check the answer with Zod, whichever model gave it.
export async function publicJson(c: GeminiCall, fetchFn: typeof fetch = fetch): Promise<GeminiResult> {
  const r = await geminiJson(c, fetchFn);
  const groq = process.env.GROQ_API_KEY;
  if (r.ok || !groq) return r;
  const g = await chatJson('https://api.groq.com/openai/v1/chat/completions', groq, C.AI_GROQ_MODEL, c, fetchFn);
  return g.ok ? g : r;
}
