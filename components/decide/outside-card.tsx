'use client';

import { useTranslations } from 'next-intl';
import type { OutsideRecipe } from '@/lib/ai/outside';
import { HEAT } from '@/lib/plates/step-text';

// A craving that isn't on the menu (Victor, 10 December 2026): AI's way to make it, with no price. The two notes on
// top are fixed copy, never AI text: what this is, and the allergy check.
export function OutsideCard({ recipe }: { recipe: OutsideRecipe }) {
  const t = useTranslations();
  return (
    <article className="rounded-xl border-2 border-ink bg-surface p-3.5 shadow-button">
      <p className="w-fit rounded-pill bg-enamel-100 px-2.5 py-0.5 type-caption text-enamel">{t('craving.outside.badge')}</p>
      <h2 className="mt-2 type-title-l">{recipe.name}</h2>
      {recipe.description && <p className="mt-1 text-ink-2">{recipe.description}</p>}
      {!!recipe.total_minutes && <p className="mt-1 type-caption text-ink-2">{t('plate.why.time', { minutes: recipe.total_minutes })}</p>}
      <div role="note" className="mt-3 grid gap-1 rounded-md bg-sunken p-3 type-caption">
        <p>{t('craving.outside.note')}</p>
        <p className="text-scotch">{t('craving.outside.allergy')}</p>
      </div>
      <h3 className="mt-3.5 type-title-m">{t('craving.outside.ingredients')}</h3>
      <ul className="mt-2 grid gap-1">
        {recipe.ingredients.map((i, n) => (
          <li key={n} className="flex justify-between gap-3 border-b border-line pb-1">
            <span>{i.name}</span>
            <span className="text-ink-2">{i.amount}</span>
          </li>
        ))}
      </ul>
      <h3 className="mt-3.5 type-title-m">{t('recipe.steps')}</h3>
      <ol className="mt-2 grid gap-3">
        {recipe.steps.map((s, n) => (
          <li key={n}>
            <p>
              {n + 1}. {s.text}
            </p>
            {s.heat && <p className={`mt-1 w-fit rounded-pill px-2.5 py-0.5 type-caption ${HEAT[s.heat]}`}>{t(`recipe.heat.${s.heat}`)}</p>}
            {s.cue && <p className="mt-1 rounded-md border border-line bg-cream p-2 type-caption text-ink-2">{s.cue}</p>}
          </li>
        ))}
      </ol>
      {!!recipe.tips.length && (
        <>
          <h3 className="mt-3.5 type-title-m">{t('recipe.tips')}</h3>
          <ul className="mt-2 grid list-disc gap-1 pl-5">
            {recipe.tips.map((tip, n) => (
              <li key={n}>{tip}</li>
            ))}
          </ul>
        </>
      )}
      {/* A YouTube search for the dish, never a video we chose: we haven't checked this dish (Victor, 11 December 2026). */}
      <a
        href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${recipe.name} recipe`)}`}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3.5 flex min-h-12 items-center justify-center rounded-pill border-2 border-ink bg-surface px-3.5 type-label shadow-button"
      >
        {t('craving.outside.youtube')}
      </a>
      <p className="mt-1.5 type-caption text-ink-2">{t('videos.note.line')}</p>
    </article>
  );
}
