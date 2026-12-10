import Link from 'next/link';
import { signOut } from '@/app/(admin)/admin/actions';
import { LogoMark } from '@/components/ui/icons';
import { t } from '@/lib/admin/t';
import { NavLinks } from './nav-links';

const LINKS = [
  ['/admin', 'dishes'],
  ['/admin/prices', 'prices'],
  ['/admin/submissions', 'submissions'],
  ['/admin/ingredients', 'ingredients'],
  ['/admin/pairings', 'pairings'],
  ['/admin/videos', 'videos'],
  ['/admin/ai', 'ai'],
  ['/admin/team', 'team'],
  ['/admin/settings', 'settings'],
] as const;

// A sticky top bar: logo, the sections as pills (the current one filled), and who is signed in.
// Market agents see only their own page, so their bar has no section links.
export function AdminHeader({ email, market }: { email?: string; market?: boolean }) {
  return (
    <header className="sticky top-0 z-20 -mx-6 mb-8 border-b-2 border-ink bg-cream/95 px-6 py-3 backdrop-blur">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={market ? '/admin/market' : '/admin'} className="flex items-center gap-2 type-title-m">
          <LogoMark size={28} />
          {t(market ? 'market.bar' : 'meta.title')}
        </Link>
        <form action={signOut} className="flex flex-wrap items-center gap-3">
          {email && <span className="type-caption text-ink-2 max-sm:hidden">{t('nav.signedInAs', { email })}</span>}
          <button className="min-h-12 rounded-pill border-2 border-ink bg-surface px-4 type-label shadow-button">{t('nav.signOut')}</button>
        </form>
      </div>
      {!market && <NavLinks links={LINKS.map(([href, key]) => [href, t(`nav.${key}`)])} label={t('meta.title')} />}
    </header>
  );
}
