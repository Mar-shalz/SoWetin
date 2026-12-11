import { cookies } from 'next/headers';
import { getTranslations } from 'next-intl/server';
import { Decide } from '@/components/decide/decide';
import { BottomNav } from '@/components/nav/bottom-nav';
import { PersonalityCard } from '@/components/play/personality-card';
import { APP_CONFIG as C } from '@/lib/config/app.config';
import { mealTimeAt } from '@/lib/engine/time';
import { pictureUrl } from '@/lib/db/env';
import { catalogueForRequest } from '@/lib/plates/serve';

// S-001 Decide: the sentence, the house row, the craving field, Pick for me and the plate cards live in <Decide>.
export default async function DecidePage() {
  const t = await getTranslations();
  const greeting = t(`home.greeting.${mealTimeAt(new Date(), C.MEAL_WINDOWS, C.TIMEZONE)}`);
  const cut = greeting.search(/[.?!]\s/);
  const { cat } = await catalogueForRequest();
  // The question types itself once per browser session; Decide sets this cookie after the first load (Victor, 11 December 2026).
  const intro = !(await cookies()).has('sw_typed');
  return (
    <main className="mx-auto flex min-h-dvh max-w-app flex-col px-3.5 pt-3.5">

      <Decide
        house={cat?.house ?? { cooked: [], foodstuff: [], basic: [] }}
        intro={intro}
        promo={C.TASTE_GAME_ENABLED && <PersonalityCard />}
        reelItems={cat ? [...cat.display.values()].slice(0, C.REEL_NAMES_MAX).map((d) => ({ name: d.name, picture: pictureUrl(d.picture) })) : []}
        greeting={
          <h1>
            {cut > 0 && <span className="mb-1.5 block type-title-m font-medium text-ink-2">{greeting.slice(0, cut + 1)}</span>}
            <span className={`${intro ? 'sw-type ' : ''}block type-display-l`} aria-label={greeting.slice(cut + 1).trim()}>
              {[...greeting.slice(cut + 1).trim()].map((ch, i) => (
                <span key={i} aria-hidden>
                  {ch}
                </span>
              ))}
            </span>
          </h1>
        }
      />
      <BottomNav current="decide" />
    </main>
  );
}

