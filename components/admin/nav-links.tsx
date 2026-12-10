'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

// The section pills; the one you are in is filled, so you always know where you are.
export function NavLinks({ links, label }: { links: (readonly [string, string])[]; label: string }) {
  const path = usePathname();
  const on = (href: string) => (href === '/admin' ? path === '/admin' || path.startsWith('/admin/dishes') : path.startsWith(href));
  return (
    <nav aria-label={label} className="-mx-1 mt-3 flex gap-2 overflow-x-auto px-1 pb-1">
      {links.map(([href, text]) => (
        <Link
          key={href}
          href={href}
          aria-current={on(href) ? 'page' : undefined}
          className={`inline-flex min-h-12 shrink-0 items-center rounded-pill border-2 px-4 type-label ${on(href) ? 'border-ink bg-egusi shadow-button' : 'border-transparent hover:border-ink-3'}`}
        >
          {text}
        </Link>
      ))}
    </nav>
  );
}
