import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { ChevronIcon, LogoMark } from '@/components/ui/icons';

// The way into the Chop Personality game: the same card on Decide and on Me (Victor, 10 November 2026).
export async function PersonalityCard() {
  const t = await getTranslations('persona.entry');
  return (
    <Link href="/play" className="flex items-center gap-3 rounded-lg border-2 border-ink bg-egusi-100 px-3 py-2 shadow-button">
      <span className="grid size-10 shrink-0 place-items-center rounded-pill border-2 border-ink bg-surface">
        <LogoMark size={26} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[clamp(0.75rem,3.6vw,1rem)] font-semibold leading-tight">{t('title')}</span>
        <span className="block truncate type-caption font-semibold text-ink-2">{t('body')}</span>
      </span>
      <span className="grid size-9 shrink-0 place-items-center rounded-pill border-2 border-ink bg-sunken">
        <span className="sr-only">{t('cta')}</span>
        <ChevronIcon size={16} />
      </span>
    </Link>
  );
}
