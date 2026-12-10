'use client';

import { useEffect } from 'react';
import tokens from '@/design/tokens.json';

// Some phones shrink the page when the keyboard opens, which lifts the bottom bar above the keyboard.
// This sets --kb to the lost height so the bar is pushed back down and the keyboard covers it.
// Where the page does not shrink (iOS, or overlays-content), the height never changes and --kb stays 0. Renders nothing.
const KEYBOARD_MIN_PX = 120;
// Cream under the overlay token (ink at 48%), worked out once from the tokens.
const mix = (a: string, b: number[], k: number) => '#' + [1, 3, 5].map((i, j) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + b[j] * k).toString(16).padStart(2, '0')).join('');
const [r, g, b, k] = tokens.color.overlay.$value.match(/[\d.]+/g)!.map(Number);
const SCRIM = mix(tokens.color.cream.$value, [r, g, b], k);

export function KeyboardGuard() {
  useEffect(() => {
    const root = document.documentElement;
    let base = window.innerHeight;
    const update = () => {
      const lost = base - window.innerHeight;
      if (lost > KEYBOARD_MIN_PX && document.activeElement instanceof HTMLInputElement) root.style.setProperty('--kb', `${lost}px`);
      else {
        root.style.setProperty('--kb', '0px');
        if (!(document.activeElement instanceof HTMLInputElement)) base = window.innerHeight; // rotation or toolbar changes
      }
    };
    // Where the keyboard overlays the page (iOS), --kbo is its height, so a bottom sheet can sit on top of it.
    const vv = window.visualViewport;
    const overlay = () => vv && root.style.setProperty('--kbo', `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`);
    // While a dialog is open, the status bar takes the scrim colour too (Victor, 10 December 2026).
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    const cream = meta?.content;
    // Browsers that ignore theme-color paint the status bar from the page background, so that darkens too.
    const tint = () => {
      const open = !!document.querySelector('dialog[open]');
      if (meta && cream) meta.content = open ? SCRIM : cream;
      root.style.backgroundColor = open ? SCRIM : '';
      document.body.style.backgroundColor = open ? SCRIM : '';
    };
    const watch = new MutationObserver(tint);
    watch.observe(document.body, { subtree: true, attributeFilter: ['open'] });
    window.addEventListener('resize', update);
    vv?.addEventListener('resize', overlay);
    vv?.addEventListener('scroll', overlay);
    return () => {
      window.removeEventListener('resize', update);
      vv?.removeEventListener('resize', overlay);
      vv?.removeEventListener('scroll', overlay);
      watch.disconnect();
    };
  }, []);
  return null;
}
