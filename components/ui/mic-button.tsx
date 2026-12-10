'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { APP_CONFIG as C } from '@/lib/config/app.config';

// Tap to talk, tap again to stop: the words land in the box for the person to check, never sent on their own.
// Hidden where the browser can't record.
export function MicButton({ onText, label }: { onText: (text: string) => void; label?: string }) {
  const t = useTranslations('voice');
  const [state, setState] = useState<'idle' | 'rec' | 'work' | 'error'>('idle');
  const [note, setNote] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const can = useSyncExternalStore(
    () => () => {},
    () => 'MediaRecorder' in window && !!navigator.mediaDevices?.getUserMedia,
    () => false,
  );
  useEffect(() => () => rec.current?.stream.getTracks().forEach((x) => x.stop()), []);
  if (!can) return null;

  async function start() {
    setNote(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      setState('error');
      return setNote(t('denied'));
    }
    const r = new MediaRecorder(stream);
    const parts: Blob[] = [];
    r.ondataavailable = (e) => e.data.size && parts.push(e.data);
    r.onstop = async () => {
      clearTimeout(timer.current);
      stream.getTracks().forEach((x) => x.stop());
      setState('work');
      const body = new FormData();
      body.set('audio', new Blob(parts, { type: r.mimeType.split(';')[0] || 'audio/webm' }));
      const res = await fetch('/api/v1/transcribe', { method: 'POST', body })
        .then((x) => x.json() as Promise<{ state: string; text?: string }>)
        .catch(() => null);
      if (res?.state === 'ok' && res.text) {
        onText(res.text);
        setState('idle');
      } else {
        setState('error');
        setNote(t(res?.state === 'empty' ? 'empty' : 'failed'));
      }
    };
    rec.current = r;
    r.start();
    setState('rec');
    timer.current = setTimeout(() => r.state === 'recording' && r.stop(), C.VOICE_MAX_SECONDS * 1000);
  }

  const on = state === 'rec';
  return (
    <>
      <button
        type="button"
        disabled={state === 'work'}
        onClick={() => (on ? rec.current?.stop() : void start())}
        aria-label={on ? t('stop') : (label ?? t('start'))}
        aria-pressed={on}
        className={`grid size-12 shrink-0 place-items-center rounded-pill border-2 border-ink ${on ? 'motion-safe:animate-pulse bg-scotch text-surface' : 'bg-surface'} disabled:opacity-60`}
      >
        {state === 'work' ? (
          <span className="size-5 rounded-pill border-2 border-ink border-t-transparent motion-safe:animate-spin" />
        ) : on ? (
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="3" y="3" width="10" height="10" rx="2" fill="currentColor" /></svg>
        ) : (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <rect x="9" y="3" width="6" height="11" rx="3" />
            <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
          </svg>
        )}
      </button>
      <span className="sr-only" aria-live="polite">
        {on ? t('listening') : state === 'work' ? t('working') : (note ?? '')}
      </span>
      {note && state === 'error' && (
        <span role="alert" className="basis-full px-1 pb-1 type-caption text-scotch">
          {note}
        </span>
      )}
    </>
  );
}
