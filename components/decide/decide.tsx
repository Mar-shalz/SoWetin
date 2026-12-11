'use client';

import Image from 'next/image';
import { NO_AUTOFILL } from '@/components/ui/no-autofill';
import { CloseButton } from '@/components/ui/close-button';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CravingChips, CravingSheet, chipsOf, clampPeople, withoutChip, type ActiveCraving, type CravingReply } from '@/components/decide/craving';
import { PriceSheet } from '@/components/decide/price-sheet';
import { OutsideCard } from '@/components/decide/outside-card';
import type { OutsideRecipe } from '@/lib/ai/outside';
import { SaveButton } from '@/components/plate/save-button';
import { EMPTY_KITCHEN, kitchenForApi, lagosToday as today, saveKitchen, useKitchen, type Kitchen } from '@/components/decide/kitchen';
import { BackIcon, CaretIcon, CloseIcon, HouseIcon, LogoMark, SlidersIcon, SparkleIcon } from '@/components/ui/icons';
import tokens from '@/design/tokens.json';
import type { HouseOptions } from '@/lib/catalogue/db';
import { APP_CONFIG as C } from '@/lib/config/app.config';
import type { MealTime } from '@/lib/engine/time';
import { formatNaira } from '@/lib/i18n/money';
import type { PlateView } from '@/lib/plates/serve';

type State = 'ok' | 'tight' | 'empty' | 'none_left' | 'buy_unavailable';
type Result = { state: State; few?: boolean; staff_preview?: boolean; plates: PlateView[] };
type Filters = { meal_time: MealTime | null; plate_types: string[]; max_total_minutes: number | null; spice_max: number | null; vegetarian: boolean };
type SheetProps = Omit<React.ComponentProps<typeof PriceSheet>, 'children' | 'className'>;
// What one request may differ in from the screen's current state (a craving changes these before the state catches up).
type Over = {
  filters?: Filters;
  budget?: number;
  people?: number;
  mode?: 'cook' | 'buy';
  craving?: ActiveCraving | null;
  kitchen?: Kitchen;
  nothing?: boolean;
};
const NO_FILTERS: Filters = { meal_time: null, plate_types: [], max_total_minutes: null, spice_max: null, vegetarian: false };
const MEALS: MealTime[] = ['breakfast', 'lunch', 'dinner', 'late_night'];
const PLATE_TYPES = ['soup_swallow', 'rice_plate', 'one_pot', 'pasta_noodles', 'yam_plantain_sauce', 'breakfast_pair', 'snack', 'single'] as const;
const TIMES = [30, 45, 60];
const SLOW_MS = 3000;
const REEL_MIN = 3; // fewer real dish names than this and the spin would loop the same one
const REEL_COLS = 3;
export type ReelItem = { name: string; picture: string | null };
const NOTE_KEY = 'sw_price_note_seen';

const lagosToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: C.TIMEZONE }).format(new Date());
const daysAgo = (iso: string) => Math.max(0, Math.round((Date.parse(lagosToday()) - Date.parse(iso)) / 86_400_000));
const activeFilters = (f: Filters) => [f.meal_time, f.plate_types.length, f.max_total_minutes, f.spice_max !== null, f.vegetarian].filter(Boolean).length;

// S-001 Decide: the top bar with Filters (S-007), the one-sentence answers, the craving field (S-008), Pick for me or
// three plates (S-003), a Swap per dish (BR-37), and the price receipt (S-023).
// shortcut: native pickers and <dialog> sheets; the motion of doc 10 (Kòkò thinking, M-19) comes with the M2 polish.
export function Decide({
  greeting,
  intro,
  house: catalogueHouse,
  promo,
  reelItems = [],
}: {
  greeting: ReactNode;
  intro: boolean;
  house: HouseOptions;
  promo?: ReactNode;
  reelItems?: ReelItem[];
}) {
  const t = useTranslations();
  // Everyday names for a few house items, from copy (Victor, 10 December 2026: "Ordinary rice", not "Local rice (parboiled)").
  const house = useMemo(() => {
    const name = (i: { id: string; name: string }) => (t.has(`house.names.${i.id}`) ? { ...i, name: t(`house.names.${i.id}`) } : i);
    return { ...catalogueHouse, foodstuff: catalogueHouse.foodstuff.map(name) };
  }, [catalogueHouse, t]);
  const [budget, setBudget] = useState<number>(C.FIRST_VISIT_DEFAULT_BUDGET);
  const [people, setPeople] = useState<number>(C.PEOPLE_DEFAULT);
  const [mode, setMode] = useState<'cook' | 'buy'>('cook');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [result, setResult] = useState<Result | null>(null);
  const [deckSize, setDeckSize] = useState(1);
  const [seen, setSeen] = useState<string[]>([]);
  const [swapped, setSwapped] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    document.cookie = 'sw_typed=1; path=/; samesite=lax';
  }, []);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), C.NOTICE_MS);
    return () => clearTimeout(id);
  }, [notice]);
  const [craving, setCraving] = useState<ActiveCraving | null>(null);
  const [cravingNote, setCravingNote] = useState<'thinking' | 'offTopic' | 'fallback' | null>(null);
  // A craving the menu doesn't have: AI's recipe for it, no price (Victor, 10 December 2026).
  const [outside, setOutside] = useState<OutsideRecipe | 'loading' | null>(null);
  const [cravingRuns, setCravingRuns] = useState(0);
  const [cravingText, setCravingText] = useState('');
  const [cravingOpen, setCravingOpen] = useState(false);
  const cravingSheet = useRef<HTMLDialogElement>(null);
  // The sheet's contents mount when it opens, so the field starts from the craving in play and takes the focus.
  useEffect(() => {
    if (!cravingOpen) return;
    cravingSheet.current?.showModal();
    cravingSheet.current?.querySelector('input')?.focus(); // React's autoFocus runs before the dialog opens
  }, [cravingOpen]);
  const answer = useRef<HTMLElement>(null);
  // S-003 is its own screen: ?view=plates on the same page, so the phone's back button and ours both return to Decide.
  const params = useSearchParams();
  const pushed = useRef(false);
  const [reel, setReel] = useState<{ final: ReelItem[] | null } | null>(null);
  const skip = useRef<(() => void) | null>(null);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const sheet = useRef<HTMLDialogElement>(null);
  const houseSheet = useRef<HTMLDialogElement>(null);
  const [houseOpens, setHouseOpens] = useState(0);
  const kitchen = useKitchen();
  // Victor, 29 November 2026: in cook mode, Pick for me waits for the house list or an "I have nothing at home".
  const [nothingHome, setNothingHome] = useState(false);
  const [lifted, setLifted] = useState(false);
  const cooking = mode === 'cook';
  const inKitchen = cooking && kitchen.cooked.length + kitchen.foodstuff.length + kitchen.basic.length > 0;
  // New answers scroll into view above the sticky buttons; instantly when the phone asks for reduced motion (doc 10).
  useEffect(() => {
    if (result || failed)
      answer.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [result, failed]);

  const scene = (o: Over = {}) => {
    const { meal_time, ...rest } = o.filters ?? filters;
    const c = (o.craving === undefined ? craving : o.craving)?.c;
    const named = c && [c.boost_tags, c.avoid_tags, c.plate_types, c.include_components, c.exclude_components].some((a) => a.length);
    return {
      // A craving never limits by price, not even an amount said in it; the cards say what it costs (Victor, 11 December 2026).
      budget_ngn: o.budget ?? (c ? C.BUDGET_MAX : budget),
      people: o.people ?? people,
      mode: o.mode ?? mode,
      meal_time: c?.meal_time ?? meal_time,
      // The craving's time, spice and vegetarian go with the request only; the Filters sheet stays as the person set it.
      filters: c
        ? {
            ...rest,
            max_total_minutes: c.max_total_minutes ?? rest.max_total_minutes,
            spice_max: c.spice_max ?? rest.spice_max,
            vegetarian: rest.vegetarian || c.vegetarian,
          }
        : rest,
      craving: named
        ? {
            boost_tags: c.boost_tags,
            avoid_tags: c.avoid_tags,
            plate_types: c.plate_types,
            include_components: c.include_components,
            exclude_components: c.exclude_components,
          }
        : null,
      house: kitchenForApi(o.kitchen ?? kitchen),
    };
  };

  async function post<T>(url: string, body: object): Promise<T | null> {
    setBusy(true);
    setFailed(false);
    setNotice(null);
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error(String(res.status));
      return (await res.json()) as T;
    } catch {
      setFailed(true);
      return null;
    } finally {
      clearTimeout(timer);
      setSlow(false);
      setBusy(false);
    }
  }

  function toPlates() {
    // Read the live URL: a craving's pick runs from an older render, whose params don't know the first push yet.
    if (new URLSearchParams(window.location.search).get('view') !== 'plates') {
      window.history.pushState(null, '', '?view=plates');
      pushed.current = true;
    }
    document.querySelector('.app-frame')?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }
  function back() {
    if (pushed.current) window.history.back();
    else window.history.replaceState(null, '', window.location.pathname);
    pushed.current = false;
  }
  // A pause the person can cut short by tapping the reel (doc 10, M-04).
  const wait = (ms: number) =>
    new Promise<void>((done) => {
      const id = setTimeout(done, ms);
      skip.current = () => {
        clearTimeout(id);
        done();
      };
    });

  async function pick(size: number, o: Over = {}) {
    setDeckSize(size);
    setCravingNote(null);
    setOutside(null);
    toPlates();
    // M-04: one plate spins up from real dish names while the request runs, then lands. Lite spins shorter; Reduced fades.
    const tier = document.documentElement.dataset.motion;
    const spin = size === 1 && tier !== 'reduced' && reelItems.length >= REEL_MIN;
    const started = Date.now();
    if (spin) setReel({ final: null });
    let r = await post<Result>('/api/v1/suggestions', { ...scene(o), deck_size: size });
    // Nothing at home and the amount buys no full plate: pick anyway and say so, instead of an empty screen.
    const bare = cooking && (o.nothing ?? nothingHome) && !houseNames(o.kitchen ?? kitchen, house).length;
    const lift = bare && !!r && !r.plates.length;
    if (lift) r = await post<Result>('/api/v1/suggestions', { ...scene(o), budget_ngn: C.BUDGET_MAX, deck_size: size });
    setLifted(lift);
    if (spin) {
      const total = tier === 'lite' ? tokens.motion.duration['spin-lite'] : tokens.motion.duration.spin;
      await wait(Math.max(0, total - (Date.now() - started)));
      const final = r?.plates[0]?.slots.slice(0, REEL_COLS).map((s) => ({ name: s.component.name, picture: s.component.picture ?? null })) ?? [];
      setReel({ final });
      if (final.length) await wait(tokens.motion.stagger['reel-stop'] * (final.length - 1) + tokens.motion.duration.slow);
      setReel(null);
    }
    if (!r) return null;
    setResult(r);
    setSeen(r.plates.map((p) => p.plate_key));
    setSwapped({});
    return r;
  }

  // AI's recipe for a craving we can't serve as a plate, with no price. False when the AI has nothing.
  async function lookOutside(name: string, people: number) {
    setOutside('loading');
    const rec = await post<{ state: string; recipe?: OutsideRecipe }>('/api/v1/recipe', { text: name, people });
    setOutside(rec?.state === 'ok' && rec.recipe ? rec.recipe : null);
    return rec?.state === 'ok' && !!rec.recipe;
  }

  // "Not this": swap that one card for the next best plate nobody has seen this session.
  async function replace(i: number) {
    if (!result) return;
    const r = await post<Result>('/api/v1/suggestions', { ...scene(), deck_size: 1, exclude_plate_keys: seen });
    if (!r) return;
    if (!r.plates.length) return setNotice(t('plate.skip.none'));
    const next = r.plates[0];
    setResult({ ...result, plates: result.plates.map((p, j) => (j === i ? next : p)) });
    setSeen([...seen, next.plate_key]);
  }

  // Swap one dish (A-26): every other dish on the plate stays; dishes already offered for that slot aren't offered again.
  async function swap(i: number, slot: string) {
    if (!result) return;
    const plate = result.plates[i];
    const shown = [...(swapped[slot] ?? []), ...plate.slots.filter((s) => s.slot === slot).map((s) => s.component.id)];
    const r = await post<{ plate: PlateView | null }>('/api/v1/plates/swap', { ...scene(), plate_key: plate.plate_key, slot, shown_for_slot: shown });
    if (!r) return;
    if (!r.plate) return setNotice(t('plate.swap.none'));
    const next = r.plate;
    setResult({ ...result, plates: result.plates.map((p, j) => (j === i ? next : p)) });
    setSwapped({ ...swapped, [slot]: shown });
  }

  function applyFilters(next: Filters) {
    setFilters(next);
    sheet.current?.close();
    if (result) void pick(deckSize, { filters: next });
  }

  // S-008: read the craving, show what was understood, then the picks. AI trouble already fell back to the code reading.
  async function find(text: string) {
    setResult(null);
    toPlates();
    setCravingRuns(cravingRuns + 1);
    setCravingNote('thinking');
    const started = Date.now();
    const r = await post<CravingReply>('/api/v1/craving', { text, people, mode, meal_time: filters.meal_time });
    await wait(Math.max(0, C.CRAVING_THINKING_MIN_MS - (Date.now() - started)));
    setCravingNote(null);
    setOutside(null);
    if (!r) return;
    // What the sentence says without any craving: the next craving starts from there, and × puts it back.
    const was = craving;
    const before = {
      budget: was?.c.budget_ngn ? was.before.budget : budget,
      people: was?.c.people ? was.before.people : people,
      mode: was?.c.mode ? was.before.mode : mode,
    };
    const c = r.craving;
    if (c.intent === 'off_topic') {
      setCraving(null);
      setBudget(before.budget);
      setPeople(before.people);
      setMode(before.mode);
      setCravingNote('offTopic');
      return;
    }
    const next: ActiveCraving = { c, labels: r.labels, source: r.source, before };
    const o = {
      budget: undefined,
      people: c.people ? clampPeople(c.people) : before.people,
      mode: c.mode ?? before.mode,
    };
    setBudget(before.budget);
    setPeople(o.people);
    setMode(o.mode);
    const understood = chipsOf(next, t).length > 0;
    const found = c.have_cooked.length + c.have_ingredients.length > 0;
    setCraving(understood || found ? next : null);
    if (c.missing_dish || (!understood && !found)) {
      // A named dish we don't have, or nothing on the menu matches: look outside, and show plates only if that finds
      // nothing either.
      if (await lookOutside(c.missing_dish || text, o.people)) return;
      await pick(C.DECK_SIZE, { ...o, craving: null });
      return setCravingNote('fallback');
    }
    const got = await pick(C.DECK_SIZE, { ...o, craving: next });
    // A dish on our list that still makes no plate (no prices yet, like shawarma): show how to make it instead.
    if (got && !got.plates.length && c.include_components.length) {
      setResult(null);
      if (!(await lookOutside(r.labels[c.include_components[0]] ?? text, o.people))) setResult(got);
    }
  }

  function removeChip(id: string) {
    if (!craving) return;
    const next = { ...craving, c: withoutChip(craving.c, id) };
    const o = {
      budget: id === 'budget_ngn' ? craving.before.budget : budget,
      people: id === 'people' ? craving.before.people : people,
      mode: id === 'mode' ? craving.before.mode : mode,
    };
    setBudget(o.budget);
    setPeople(o.people);
    setMode(o.mode);
    const keep = chipsOf(next, t).length > 0 || next.c.have_cooked.length + next.c.have_ingredients.length > 0;
    setCraving(keep ? next : null);
    void pick(deckSize, { ...o, craving: keep ? next : null });
  }

  // An empty craving field means no craving: its chips, notes and picks leave the screen, and the sentence goes back.
  function clearCraving() {
    if (!craving) return;
    const { before } = craving;
    setBudget(before.budget);
    setPeople(before.people);
    setMode(before.mode);
    setCraving(null);
    setCravingNote(null);
    setResult(null);
    setCravingText('');
  }

  function withoutCraving() {
    if (!craving) return;
    const { before } = craving;
    setBudget(before.budget);
    setPeople(before.people);
    setMode(before.mode);
    setCraving(null);
    void pick(C.DECK_SIZE, { ...before, craving: null });
  }

  function cravingMode(m: 'cook' | 'buy') {
    if (!craving) return;
    const next = { ...craving, c: { ...craving.c, mode: m, clarify: null } };
    setMode(m);
    setCraving(next);
    void pick(deckSize, { mode: m, craving: next });
  }

  // BR-134: food the craving mentioned joins the house list only when the person taps it.
  function addHouse(id: string) {
    const next = addFound(kitchen, house, [id], today());
    saveKitchen(next);
    if (result) void pick(deckSize, { kitchen: next });
  }

  const peopleLabel = t('home.sentence.people', { count: people });
  const answers = {
    budget: {
      label: formatNaira(budget),
      value: String(budget),
      options: [
        ...[...new Set([...C.BUDGET_CHIPS, budget])].sort((a, b) => a - b).map((b): [string, string] => [String(b), formatNaira(b)]),
        ['other', t('home.sentence.other')] as [string, string],
      ],
      set: (v: string) => (v === 'other' ? setBudgetOpen(true) : setBudget(Number(v))),
    },
    people: {
      label: peopleLabel,
      value: String(people),
      options: Array.from({ length: C.PEOPLE_MAX - C.PEOPLE_MIN + 1 }, (_, k): [string, string] => [
        String(k + C.PEOPLE_MIN),
        t('home.sentence.people', { count: k + C.PEOPLE_MIN }),
      ]),
      set: (v: string) => setPeople(Number(v)),
    },
    mode: {
      label: t(`home.sentence.${mode}`),
      value: mode,
      options: [
        ['cook', t('home.sentence.cook')],
        ['buy', t('home.sentence.buy')],
      ] as [string, string][],
      set: (v: string) => setMode(v as 'cook' | 'buy'),
    },
  };
  // Odd entries are placeholder names: "I have {budget} for {people}..." becomes words and answer pills.
  // Punctuation right after a pill is dropped (Victor, 21 November 2026): the pills read cleaner bare.
  const sentence = (t.raw('home.sentence._') as string).split(/\{(\w+)\}/);
  const nodes = sentence.map((part, i) => {
    if (i % 2) {
      const a = answers[part as keyof typeof answers];
      return (
        <span key={i} className="inline-flex items-center">
          <span
            className="sw-ring relative inline-flex rounded-pill p-[3px] shadow-button focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-focus"
            style={{ ['--sw-ring-delay' as string]: `${-i * 700}ms` }}
          >
            <span className="relative inline-flex min-h-[42px] items-center gap-0.5 rounded-pill bg-palm-100 px-2">
              {/* Keyed by the value, so a new answer pops in (M-03). */}
              <span key={a.value} className="sw-pop">
                {a.label}
              </span>
              <CaretIcon size={16} />
              <select
                aria-label={t('home.sentence.edit', { value: a.label })}
                value={a.value}
                onChange={(e) => {
                  // Blur first: the amount sheet hands focus back on close, and iOS would reopen this picker.
                  if (e.target.value === 'other') e.target.blur();
                  a.set(e.target.value);
                }}
                className="absolute inset-0 cursor-pointer opacity-0"
              >
                {a.options.map(([v, text]) => (
                  <option key={v} value={v}>
                    {text}
                  </option>
                ))}
              </select>
            </span>
          </span>
        </span>
      );
    }
    const words = (i ? part.replace(/^[,.!?]/, '') : part).trim();
    return words && <span key={i}>{words}</span>;
  });
  const on = activeFilters(filters);
  const listed = houseNames(kitchen, house);
  // Pick for me stays inactive until the house list has something (Victor, 29 November 2026).
  const needHouse = cooking && !listed.length;
  const openHouse = () => {
    setHouseOpens(houseOpens + 1);
    houseSheet.current?.showModal();
  };
  const have = [...kitchen.cooked.map((c) => c.id), ...kitchen.foodstuff, ...kitchen.basic];
  // Back on the home screen, a craving is done with: the Craving button rests and Show me 3 ignores it (Victor, 10 December 2026).
  const view = params.get('view');
  const [seenView, setSeenView] = useState(view);
  if (seenView !== view) {
    setSeenView(view);
    if (view !== 'plates') {
      setOutside(null);
      clearCraving();
    }
  }
  const onPlates = params.get('view') === 'plates' && (busy || !!reel || !!result || failed || !!cravingNote || !!outside);
  const filtersButton = (
    <button
      type="button"
      onClick={() => sheet.current?.showModal()}
      aria-label={on ? t('home.filters.on', { count: on }) : t('home.cta.filters')}
      className="inline-flex min-h-12 items-center gap-1 rounded-pill border-2 border-ink bg-surface px-3 type-label"
    >
      <SlidersIcon size={18} />
      <span className="max-sm:sr-only">{t('home.cta.filters')}</span>
      {!!on && <span className="rounded-pill bg-ink px-2 text-cream">{on}</span>}
    </button>
  );

  return (
    <>
      {onPlates ? (
        <header className="sticky top-0 z-20 -mx-3.5 -mt-3.5 flex min-h-14 items-center justify-between gap-2 bg-cream px-3.5 py-2">
          <span className="flex min-w-0 items-center gap-2 type-title-l">
            <button
              type="button"
              onClick={back}
              aria-label={t('detail.back')}
              className="grid size-12 shrink-0 place-items-center rounded-pill border-2 border-ink bg-surface"
            >
              <BackIcon size={22} />
            </button>
          </span>
          <div className="flex items-center gap-2">
            {filtersButton}
            <button
              type="button"
              disabled={busy}
              onClick={() => pick(1)}
              className="min-h-12 rounded-pill border-2 border-ink bg-egusi px-3.5 type-label shadow-button disabled:opacity-60"
            >
              {t('home.cta.pick')}
            </button>
          </div>
        </header>
      ) : (
        <header className="sticky top-0 z-20 -mx-3.5 -mt-3.5 flex min-h-14 items-center justify-between gap-2 bg-cream px-3.5 py-2">
          <span className="flex items-center gap-2 type-title-l">
            <LogoMark size={30} />
            {C.APP_NAME}
          </span>
          <div className="flex items-center gap-2">{filtersButton}</div>
        </header>
      )}
      <FiltersSheet dialog={sheet} filters={filters} onApply={applyFilters} />
      <BudgetSheet open={budgetOpen} onClose={() => setBudgetOpen(false)} budget={budget} onUse={(n) => setBudget(n)} />

      {!onPlates && (
        <>
          <section className={`${intro ? 'sw-intro ' : ''}mt-2 flex flex-col rounded-xl border-2 border-ink bg-surface px-3.5 pb-3.5 pt-3 shadow-button`}>
            {greeting}
            <hr className="my-2 border-line" />
            {/* The amount and people pills sit in one no-wrap group, so they always share a line. */}
            <p className="flex flex-wrap items-center gap-x-1 gap-y-3.5 type-title-m">
              {nodes[0]}
              <span className="inline-flex items-center gap-x-1.5 whitespace-nowrap">{nodes.slice(1, 4)}</span>
              {nodes.slice(4)}
            </p>
          </section>

          {/* What's at home, full width. The craving moved to a button beside Show me 3 (Victor, 10 December 2026). */}
          {cooking && (
            <div className="mt-3.5">
              <Tile
                icon={<HouseIcon size={24} />}
                title={t('house.title')}
                hint={listed.length ? listed.join(', ') : t('home.house.hint')}
                on={!!listed.length}
                onOpen={openHouse}
              />
            </div>
          )}
        </>
      )}
      <dialog
        ref={houseSheet}
        aria-labelledby="house-title"
        className="mx-auto mb-0 mt-auto max-h-[85dvh] w-full max-w-app rounded-t-xl border-2 border-ink bg-surface px-3.5 pb-[calc(0.875rem+var(--kbo,0px))] pt-0 text-ink overscroll-contain backdrop:bg-overlay"
      >
        {/* Keyed per opening, so the sheet's first-look choices (basics folded or not) are made fresh each time. */}
        <HouseSheet
          key={houseOpens}
          options={house}
          kitchen={kitchen}
          onShow={() => {
            houseSheet.current?.close();
            void pick(C.DECK_SIZE);
          }}
          onNothing={() => {
            setNothingHome(true);
            houseSheet.current?.close();
            void pick(1, { nothing: true });
          }}
        />
      </dialog>
      <dialog
        ref={cravingSheet}
        aria-labelledby="craving-title"
        onClose={() => {
          setCravingOpen(false);
          if (!cravingText.trim()) clearCraving();
        }}
        className="mx-auto mb-0 mt-auto max-h-[85dvh] w-full max-w-app rounded-t-xl border-2 border-ink bg-surface px-3.5 pb-[calc(0.875rem+var(--kbo,0px))] pt-0 text-ink overscroll-contain backdrop:bg-overlay"
      >
        {cravingOpen && (
          <CravingSheet
            text={cravingText}
            setText={setCravingText}
            busy={busy}
            onFind={(text) => {
              cravingSheet.current?.close();
              void find(text);
            }}
          />
        )}
      </dialog>

      {onPlates && (
        <section ref={answer} aria-live="polite" className="sw-deal mt-2 grid scroll-mt-16 gap-3">
          {reel && createPortal(<Reel items={reelItems} final={reel.final} onSkip={() => skip.current?.()} />, document.body)}
          {cravingNote === 'thinking' ? <Thinking text={t('craving.thinking')} /> : slow && <p className="text-ink-2">{t('reveal.slow')}</p>}
          {failed && <p className="text-scotch">{t('error.generic')}</p>}
          {cravingNote === 'offTopic' && (
            <div>
              <p>{t('craving.offTopic')}</p>
              <button type="button" onClick={() => pick(1)} className="mt-2 min-h-12 rounded-pill border-2 border-ink bg-palm px-3.5 type-label">
                {t('home.cta.pick')}
              </button>
            </div>
          )}
          {cravingNote === 'fallback' && <p className="text-ink-2">{t('craving.fallback')}</p>}
          {outside === 'loading' && <Thinking text={t('craving.outside.looking')} />}
          {outside && outside !== 'loading' && !result && <OutsideCard recipe={outside} />}
          {craving && (
            <div className="flex items-center gap-1 self-start rounded-pill border-2 border-ink bg-palm-100 pl-3.5">
              <button type="button" onClick={() => setCravingOpen(true)} className="min-h-12 type-label">
                “{cravingText}”
              </button>
              <button
                type="button"
                onClick={() => {
                  clearCraving();
                  back();
                }}
                aria-label={t('craving.clear')}
                className="grid size-12 place-items-center rounded-pill"
              >
                <CloseIcon size={18} />
              </button>
            </div>
          )}
          {craving && (
            <CravingChips key={cravingRuns} active={craving} cooking={cooking} have={have} onRemove={removeChip} onMode={cravingMode} onAddHouse={addHouse} />
          )}
          {result && !reel && cooking && nothingHome && !listed.length && (
            <p className="type-caption text-ink-2">
              {t('home.house.nothing.note')}
              {lifted && ` ${t('home.house.nothing.lifted')}`}
            </p>
          )}
          {result && !reel && result.few && !lifted && !craving && (
            <p className="type-caption text-amber">{t('deck.few', { budget: formatNaira(budget), people: peopleLabel })}</p>
          )}
          {result && !reel && (
            <Results
              result={result}
              budget={budget}
              people={people}
              peopleLabel={peopleLabel}
              inKitchen={inKitchen}
              onNotThis={replace}
              onSwap={swap}
              busy={busy}
              craving={!!craving}
              onWithout={withoutCraving}
              onChange={back}
            />
          )}
        </section>
      )}
      {/* "Nothing else fits" shows as a toast above the bottom buttons, so it is seen right where Swap or Not this was tapped. */}
      <p
        role="status"
        className={`pointer-events-none fixed inset-x-3.5 bottom-[calc(8.5rem+max(env(safe-area-inset-bottom),0.5rem))] z-30 mx-auto w-fit max-w-app rounded-md bg-ink px-3.5 py-2.5 text-center type-label text-cream shadow-button ${notice ? '' : 'sr-only'}`}
      >
        {notice}
      </p>
      {!onPlates && promo && <div className="mt-3.5">{promo}</div>}

      {/* On the plates screen this keeps the bottom bar at the bottom while a short answer loads (Victor, 11 December 2026). */}
      {onPlates && <div aria-hidden className="mt-auto" />}
      {/* Bottom offset is the nav's real height (tabs, top padding, safe area), so nothing hides under it. */}
      {/* The plates screen has no bottom bar: Pick for me sits at the top (Victor, 10 December 2026). */}
      {!onPlates && (
        <div className="sticky bottom-[calc(4.125rem+max(env(safe-area-inset-bottom),0.5rem))] -mx-3.5 mt-auto bg-cream px-3.5 pb-1 pt-3.5 shadow-sheet">
          {!onPlates && needHouse && <p className="mb-1.5 text-center type-caption text-ink-2">{t('home.house.first')}</p>}
          {!onPlates && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setCravingOpen(true)}
                className={`flex min-h-12 min-w-0 flex-1 basis-0 items-center justify-center gap-1.5 rounded-pill border-2 border-ink px-3.5 type-title-m shadow-button ${craving ? 'bg-ugu-100' : 'bg-surface'}`}
              >
                <SparkleIcon size={18} />
                {t('home.craving.button')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => (needHouse ? openHouse() : pick(C.DECK_SIZE))}
                className={`flex min-h-12 min-w-0 flex-1 basis-0 items-center justify-center rounded-pill border-2 type-title-m border-ink bg-palm shadow-button disabled:opacity-60`}
              >
                {t('home.cta.show3')}
              </button>
            </div>
          )}
        </div>
      )}
    </>
  );
}

// S-007: meal time, plate type, time, spice and vegetarian (doc 02). Edits stay in the sheet until Apply.
// shortcut: no region chips, avoid list or live plate count yet; they come with profiles and a count endpoint.
function FiltersSheet({ dialog, filters, onApply }: { dialog: React.RefObject<HTMLDialogElement | null>; filters: Filters; onApply: (f: Filters) => void }) {
  const t = useTranslations('filters');
  const t2 = useTranslations();
  const [draft, setDraft] = useState<Filters>(filters);
  const chip = (active: boolean) => `min-h-12 rounded-pill border-2 px-3.5 type-label ${active ? 'border-ink bg-palm-100' : 'border-ink-3 bg-surface'}`;
  const option = (label: string, active: boolean, set: () => void) => (
    <button key={label} type="button" aria-pressed={active} onClick={set} className={chip(active)}>
      {label}
    </button>
  );
  const group = (title: string, body: ReactNode) => (
    <fieldset className="mt-3.5">
      <legend className="type-label">{title}</legend>
      <div className="mt-2 flex flex-wrap gap-2">{body}</div>
    </fieldset>
  );
  return (
    <dialog
      ref={dialog}
      aria-labelledby="filters-title"
      onClose={() => setDraft(filters)}
      className="mx-auto mb-0 mt-auto max-h-[85dvh] w-full max-w-app rounded-t-xl border-2 border-ink bg-surface px-3.5 pb-[calc(0.875rem+var(--kbo,0px))] pt-0 text-ink overscroll-contain backdrop:bg-overlay"
    >
      <div className="sticky top-0 z-10 -mx-3.5 flex items-center justify-between gap-3 border-b border-ink-3 bg-surface px-3.5 py-2.5">
        <h2 id="filters-title" className="type-title-l">
          {t('title')}
        </h2>
        <CloseButton label={t('close')} />
      </div>
      {group(t('mealTitle'), [
        option(t('mealNow'), !draft.meal_time, () => setDraft({ ...draft, meal_time: null })),
        ...MEALS.map((m) => option(t(`meals.${m}`), draft.meal_time === m, () => setDraft({ ...draft, meal_time: m }))),
      ])}
      {group(
        t('typeTitle'),
        PLATE_TYPES.map((k) =>
          option(t(`types.${k}`), draft.plate_types.includes(k), () =>
            setDraft({ ...draft, plate_types: draft.plate_types.includes(k) ? draft.plate_types.filter((x) => x !== k) : [...draft.plate_types, k] }),
          ),
        ),
      )}
      {group(t('timeTitle'), [
        option(t('any'), draft.max_total_minutes === null, () => setDraft({ ...draft, max_total_minutes: null })),
        ...TIMES.map((m) => option(t2('plate.why.time', { minutes: m }), draft.max_total_minutes === m, () => setDraft({ ...draft, max_total_minutes: m }))),
      ])}
      {group(t('spiceTitle'), [
        option(t('any'), draft.spice_max === null, () => setDraft({ ...draft, spice_max: null })),
        ...([0, 1, 2, 3] as const).map((s) => option(t(`spice.${s}`), draft.spice_max === s, () => setDraft({ ...draft, spice_max: s }))),
      ])}
      <label className="mt-3.5 flex min-h-12 items-center gap-3 type-label">
        <input type="checkbox" checked={draft.vegetarian} onChange={(e) => setDraft({ ...draft, vegetarian: e.target.checked })} className="size-6" />
        {t('vegetarian')}
      </label>
      <div className="mt-3.5 flex gap-3">
        <button type="button" onClick={() => setDraft(NO_FILTERS)} className="min-h-12 flex-1 rounded-pill border-2 border-ink bg-surface type-label">
          {t('reset')}
        </button>
        <button type="button" onClick={() => onApply(draft)} className="min-h-12 flex-1 rounded-pill border-2 border-ink bg-palm type-label">
          {t('apply')}
        </button>
      </div>
    </dialog>
  );
}

function Results({
  result,
  budget,
  people,
  peopleLabel,
  inKitchen,
  onNotThis,
  onSwap,
  busy,
  craving,
  onWithout,
  onChange,
}: {
  result: Result;
  budget: number;
  people: number;
  peopleLabel: string;
  inKitchen: boolean;
  onNotThis: (i: number) => void;
  onSwap: (i: number, slot: string) => void;
  busy: boolean;
  craving: boolean;
  onWithout: () => void;
  onChange: () => void;
}) {
  const t = useTranslations();
  if (result.state === 'buy_unavailable') return <p>{t('deck.buyLater')}</p>;
  if (!result.plates.length && craving && result.state === 'empty')
    return (
      <div>
        <p>{t('craving.none._')}</p>
        <button type="button" onClick={onWithout} className="mt-2 min-h-12 rounded-pill border-2 border-ink bg-palm px-3.5 type-label">
          {t('craving.none.cta')}
        </button>
      </div>
    );
  if (!result.plates.length) return <p>{t(result.state === 'none_left' ? 'plate.skip.none' : 'deck.empty')}</p>;
  return (
    <>
      {result.staff_preview && <p className="rounded-md bg-amber-100 p-3 type-caption">{t('deck.staffPreview')}</p>}
      {result.state === 'tight' ? (
        <div>
          <h1 className="type-title-l">{t('deck.tight.title', { budget: formatNaira(budget), people: peopleLabel })}</h1>
          <p className="text-ink-2">{t('deck.tight.subtitle')}</p>
        </div>
      ) : (
        <div>
          <h1 className="type-title-l">{t(result.plates.length > 1 ? 'plate.title.deck' : 'plate.title.single')}</h1>
          {/* A craving isn't picked by the amount, so the amount line stays off (Victor, 11 December 2026). */}
          {!craving && (
            <p className="mt-0.5 type-caption text-ink-2">
              {t('plate.basis._', { budget: formatNaira(budget), people: peopleLabel })}
              {inKitchen && ` · ${t('plate.basis.house')}`} ·{' '}
              <button
                type="button"
                onClick={onChange}
                className="relative type-caption underline after:absolute after:-inset-x-2 after:-inset-y-3.5 after:content-['']"
              >
                {t('plate.basis.change')}
              </button>
            </p>
          )}
        </div>
      )}
      {(() => {
        const cards = result.plates.map((p, i) => (
          <PlateCard
            key={p.plate_key}
            plate={p}
            budget={budget}
            people={people}
            peopleLabel={peopleLabel}
            tight={result.state === 'tight'}
            first={i === 0}
            onNotThis={() => onNotThis(i)}
            onSwap={(slot) => onSwap(i, slot)}
            busy={busy}
          />
        ));
        return cards.length > 1 ? <Deck titles={result.plates.map((p) => p.title)}>{cards}</Deck> : cards;
      })()}
    </>
  );
}

// Show me 3: numbered tabs name all three plates up front, and the cards sit side by side with the next one peeking in,
// so it is clear there are three without scrolling down (Victor, 22 November 2026). Tap a tab or swipe.
function Deck({ titles, children }: { titles: string[]; children: ReactNode[] }) {
  const t = useTranslations('plate.deck');
  const rail = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const go = (i: number) => {
    const card = rail.current?.children[i] as HTMLElement | undefined;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    rail.current?.scrollTo({ left: (card?.offsetLeft ?? 0) - (rail.current.firstElementChild as HTMLElement).offsetLeft, behavior: still ? 'auto' : 'smooth' });
  };
  const onScroll = () => {
    const r = rail.current;
    if (!r) return;
    const step = (r.firstElementChild as HTMLElement).offsetWidth;
    setAt(Math.min(titles.length - 1, Math.round(r.scrollLeft / step)));
  };
  return (
    <div className="grid gap-3">
      <div role="tablist" aria-label={t('label', { total: titles.length })} className="grid grid-cols-3 gap-2">
        {titles.map((title, i) => (
          <button
            key={title + i}
            type="button"
            role="tab"
            aria-selected={i === at}
            aria-label={t('of', { n: i + 1, total: titles.length, title })}
            onClick={() => go(i)}
            className={`flex min-h-14 items-center gap-1.5 rounded-md border-2 px-2 py-1.5 text-left ${i === at ? 'border-ink bg-egusi shadow-button' : 'border-ink-3 bg-surface'}`}
          >
            <span className={`grid size-6 shrink-0 place-items-center rounded-pill type-label ${i === at ? 'bg-ink text-cream' : 'border-2 border-ink-3'}`}>
              {i + 1}
            </span>
            <span className="line-clamp-2 type-caption">{title}</span>
          </button>
        ))}
      </div>
      <p className="type-caption text-ink-2">{t('hint')}</p>
      <div
        ref={rail}
        onScroll={onScroll}
        className="-mx-3.5 flex snap-x snap-mandatory items-start gap-3 overflow-x-auto overscroll-x-contain px-3.5 scroll-px-3.5 [scrollbar-width:none]"
      >
        {children.map((card, i) => (
          <div key={i} role="tabpanel" aria-label={t('of', { n: i + 1, total: titles.length, title: titles[i] })} className="w-[86%] shrink-0 snap-start">
            {card}
          </div>
        ))}
      </div>
    </div>
  );
}

function PlateCard({
  plate: p,
  budget,
  people,
  peopleLabel,
  tight,
  first,
  onNotThis,
  onSwap,
  busy,
}: {
  plate: PlateView;
  budget: number;
  people: number;
  peopleLabel: string;
  tight: boolean;
  first: boolean;
  onNotThis: () => void;
  onSwap: (slot: string) => void;
  busy: boolean;
}) {
  const t = useTranslations();
  const price = p.price;
  const meta =
    price.freshness === 'fresh'
      ? t('plate.price.meta.fresh', {
          area: t('areas.lagos'),
          relative: new Intl.RelativeTimeFormat('en-NG', { numeric: 'auto' }).format(-daysAgo(price.checked_on), 'day'),
        })
      : price.freshness === 'ageing'
        ? t('plate.price.meta.ageing', {
            area: t('areas.lagos'),
            date: new Intl.DateTimeFormat('en-NG', { day: 'numeric', month: 'short' }).format(new Date(price.checked_on)),
          })
        : t('plate.price.estimate');
  const spare = budget - price.high_ngn;
  const picture = p.slots.find((s) => s.component.picture)?.component.picture;
  const sheetProps: SheetProps = { low: price.low_ngn, high: price.high_ngn, people: peopleLabel, count: price.source_count, receipt: price.receipt };
  return (
    <article className="rounded-lg border-2 border-ink bg-surface p-3.5">
      {picture && (
        <div className="relative mb-3">
          <Image
            src={picture}
            alt={p.title}
            width={640}
            height={480}
            sizes="(max-width: 480px) 100vw, 480px"
            className="aspect-[4/3] w-full rounded-md object-cover"
          />
          <div className="absolute right-2 top-2">
            <SaveButton icon plateKey={p.plate_key} title={p.title} people={people} />
          </div>
        </div>
      )}
      <div className="flex items-start justify-between gap-3">
        <h3 className="type-title-m">{p.title}</h3>
        {!picture && <SaveButton icon plateKey={p.plate_key} title={p.title} people={people} />}
      </div>
      <p className="mt-2 type-price-m">{t('plate.price.range', { low: formatNaira(price.low_ngn), high: formatNaira(price.high_ngn) })}</p>
      <p className="type-caption text-ink-2">{t('plate.price.today')}</p>
      {price.pot ? (
        <p className="mt-1">
          {t('plate.price.pot', {
            component: price.pot.component,
            servings: price.pot.servings,
            more: price.pot.more_meals,
            perPlate: formatNaira(price.per_plate_ngn),
          })}
        </p>
      ) : (
        price.show_use_line && <p className="mt-1">{t('plate.price.uses', { amount: formatNaira(price.plate_use_ngn) })}</p>
      )}
      <p className={`mt-2 type-caption ${price.freshness === 'stale' ? 'text-amber' : 'text-ink-2'}`}>
        <PriceSheet {...sheetProps} className="min-h-12">
          {meta}
        </PriceSheet>{' '}
        · {t('plate.why.time', { minutes: p.total_minutes })}
      </p>
      {first && C.PRICE_FIRST_NOTE_ENABLED && <FirstPriceNote sheet={sheetProps} />}
      {tight ? (
        <p className="mt-1 type-label text-amber">{t('deck.tight.gap', { amount: formatNaira(price.gap_ngn) })}</p>
      ) : price.stretch ? (
        <p className="mt-1 type-label text-amber">{t('plate.badge.over')}</p>
      ) : (
        spare >= 0 && <p className="mt-1 type-label text-ugu">{t('plate.why.fits', { budget: formatNaira(budget), spare: formatNaira(spare) })}</p>
      )}
      {!!p.uses_house.length && (
        <p className="mt-1 type-label text-ugu">
          {p.uses_cooked ? t('plate.why.house.cooked', { component: p.uses_house[0] }) : t('plate.why.house.items', { items: p.uses_house.join(', ') })} ·{' '}
          {t('plate.why.house.buy', { amount: formatNaira(Math.round((price.low_ngn + price.high_ngn) / 2 / C.PRICE_ROUNDING_NGN) * C.PRICE_ROUNDING_NGN) })}
        </p>
      )}
      <ul className="mt-3 grid gap-2">
        {p.slots.map((s) => (
          <li key={`${s.slot}-${s.component.id}`} className="flex items-center justify-between gap-3 border-t border-line pt-2">
            <span>{s.component.name}</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => onSwap(s.slot)}
              aria-label={t('plate.swap.label', { component: s.component.name })}
              className="min-h-12 shrink-0 rounded-pill border-2 border-ink bg-surface px-3.5 type-label disabled:opacity-60"
            >
              {t('plate.swap._')}
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3.5 flex gap-3">
        <button
          type="button"
          disabled={busy}
          onClick={onNotThis}
          className="min-h-12 flex-1 rounded-pill border-2 border-ink bg-surface px-3.5 type-label disabled:opacity-60"
        >
          {t('plate.cta.notThis')}
        </button>
        <Link
          href={`/plate/${encodeURIComponent(p.plate_key)}?people=${people}`}
          className="flex min-h-12 flex-1 items-center justify-center rounded-pill border-2 border-ink bg-palm px-3.5 type-label"
        >
          {t('plate.cta.go')}
        </Link>
      </div>
    </article>
  );
}

// The first price a device ever sees gets one quiet note (doc 02, S-003; doc 11, section 6). It never blocks a tap.
function FirstPriceNote({ sheet }: { sheet: SheetProps }) {
  const t = useTranslations('prices.firstNote');
  // Cards only appear after a tap, never in the server render, so reading localStorage here can't break hydration.
  const [show, setShow] = useState(() => {
    try {
      return !localStorage.getItem(NOTE_KEY);
    } catch {
      return false;
    }
  });
  if (!show) return null;
  const done = () => {
    setShow(false);
    try {
      localStorage.setItem(NOTE_KEY, '1');
    } catch {
      // Private browsing: the note simply shows again next time.
    }
  };
  return (
    <div className="mt-2 rounded-md bg-sunken p-3 type-caption">
      <p>{t('body')}</p>
      <div className="mt-2 flex gap-3.5">
        <button type="button" onClick={done} className="min-h-12 type-label underline">
          {t('ok')}
        </button>
        <PriceSheet {...sheet} className="min-h-12 type-label">
          {t('more')}
        </PriceSheet>
      </div>
    </div>
  );
}

const houseNames = (k: Kitchen, o: HouseOptions) => {
  const name = (list: { id: string; name: string }[], id: string) => list.find((x) => x.id === id)?.name ?? id;
  return [
    ...k.cooked.map((c) => name(o.cooked, c.id)),
    ...k.foodstuff.map((id) => name(o.foodstuff, id)),
    ...k.basic.map((id) => name(o.basic, id)),
    ...k.custom,
  ];
};
// Food the parser found, put into the right house group. Cooked food counts from today.
function addFound(k: Kitchen, o: HouseOptions, ids: string[], now: string): Kitchen {
  const next: Kitchen = { ...k, cooked: [...k.cooked], foodstuff: [...k.foodstuff], basic: [...k.basic] };
  for (const id of ids) {
    if (o.cooked.some((h) => h.id === id)) {
      if (!next.cooked.some((c) => c.id === id)) next.cooked.push({ id, at: now });
    } else if (o.basic.some((h) => h.id === id)) {
      if (!next.basic.includes(id)) next.basic.push(id);
    } else if (o.foodstuff.some((h) => h.id === id) && !next.foodstuff.includes(id)) next.foodstuff.push(id);
  }
  return next;
}
const FOODSTUFF_SHOWN = 10;

// S-024 What's in the house? Every tap saves at once, on this phone. Cooked food carries its day ("today", "from Sunday").
// shortcut: no "Other soup or stew" search and no live preview yet; typed items aren't reported to admin (needs profiles).
function HouseSheet({ options, kitchen, onShow, onNothing }: { options: HouseOptions; kitchen: Kitchen; onShow: () => void; onNothing: () => void }) {
  const t = useTranslations('house');
  const [allFood, setAllFood] = useState(false);
  // Basics collapse once some are chosen, decided when the sheet opens so it never folds away mid-tap.
  const [basicsOpen] = useState(!kitchen.basic.length);
  const any = kitchen.cooked.length + kitchen.foodstuff.length + kitchen.basic.length + kitchen.custom.length > 0;
  const now = today();
  const chip = (active: boolean) => `min-h-12 rounded-pill border-2 px-3.5 type-label ${active ? 'border-ink bg-palm-100' : 'border-ink-3 bg-surface'}`;
  const toggle = (group: 'foodstuff' | 'basic', id: string) =>
    saveKitchen({ ...kitchen, [group]: kitchen[group].includes(id) ? kitchen[group].filter((x) => x !== id) : [...kitchen[group], id] });
  const toggleCooked = (id: string) =>
    saveKitchen({
      ...kitchen,
      cooked: kitchen.cooked.some((c) => c.id === id) ? kitchen.cooked.filter((c) => c.id !== id) : [...kitchen.cooked, { id, at: now }],
    });
  const age = (at: string) =>
    at === now ? t('cooked.age.today') : t('cooked.age.from', { day: new Intl.DateTimeFormat('en-NG', { weekday: 'long' }).format(new Date(at)) });
  const items = (list: { id: string; name: string }[], group: 'foodstuff' | 'basic') =>
    list.map((i) => (
      <button
        key={i.id}
        type="button"
        aria-pressed={kitchen[group].includes(i.id)}
        onClick={() => toggle(group, i.id)}
        className={chip(kitchen[group].includes(i.id))}
      >
        {i.name}
      </button>
    ));
  return (
    <>
      <div className="sticky top-0 z-10 -mx-3.5 flex items-center justify-between gap-3 border-b border-ink-3 bg-surface px-3.5 py-2.5">
        <h2 id="house-title" className="type-title-l">
          {t('title')}
        </h2>
        <CloseButton label={t('close')} />
      </div>
      <p className="text-ink-2">{t('subtitle')}</p>
      {/* Every section folds and opens like Kitchen basics (Victor, 11 December 2026). */}
      <details open className="mt-3.5 rounded-lg border-2 border-ink-3 bg-cream p-3">
        <summary className="min-h-12 cursor-pointer content-center type-title-m">{t('group.foodstuff')}</summary>
        <div className="mt-2 flex flex-wrap gap-2">
          {items(allFood ? options.foodstuff : options.foodstuff.slice(0, FOODSTUFF_SHOWN), 'foodstuff')}
          {!allFood && options.foodstuff.length > FOODSTUFF_SHOWN && (
            <button type="button" onClick={() => setAllFood(true)} className="min-h-12 px-3 type-label underline">
              {t('more')}
            </button>
          )}
        </div>
      </details>
      {!!options.cooked.length && (
        <details open className="mt-3.5 rounded-lg border-2 border-ink-3 bg-cream p-3">
          <summary className="min-h-12 cursor-pointer content-center type-title-m">{t('group.cooked')}</summary>
          <div className="mt-2 flex flex-wrap gap-2">
            {options.cooked.map((c) => {
              const have = kitchen.cooked.find((k) => k.id === c.id);
              return (
                <button key={c.id} type="button" aria-pressed={!!have} onClick={() => toggleCooked(c.id)} className={chip(!!have)}>
                  {c.name}
                  {have && <span className="text-ink-2"> · {age(have.at)}</span>}
                </button>
              );
            })}
          </div>
        </details>
      )}
      <details open={basicsOpen} className="mt-3.5 rounded-lg border-2 border-ink-3 bg-cream p-3">
        <summary className="min-h-12 cursor-pointer content-center type-title-m">
          {kitchen.basic.length ? t('basic.collapsed', { count: kitchen.basic.length }) : t('group.basic')}
        </summary>
        <div className="mt-2 flex flex-wrap gap-2">{items(options.basic, 'basic')}</div>
      </details>
      <HouseText options={options} kitchen={kitchen} />
      <div className="mt-3.5 grid gap-2">
        {/* Nothing picked: the button rests and says why, and "I have nothing at home" sits right under it. */}
        {!any && <p className="text-center type-caption text-ink-2">{t('pickFirst')}</p>}
        <button
          type="button"
          disabled={!any}
          onClick={onShow}
          className="min-h-14 rounded-pill border-2 border-ink bg-palm type-title-m disabled:border-ink-3 disabled:bg-sunken disabled:text-ink-3"
        >
          {t('cta')}
        </button>
        {any ? (
          <button type="button" onClick={() => saveKitchen(EMPTY_KITCHEN)} className="min-h-12 type-label underline">
            {t('clear')}
          </button>
        ) : (
          <button type="button" onClick={onNothing} className="min-h-12 rounded-pill border-2 border-ink bg-surface type-label">
            {t('nothing')}
          </button>
        )}
      </div>
    </>
  );
}

// BR-134 "Anything else?": the craving parser reads what was typed into house items, shown as chips to tap before anything
// is added. Something the catalogue doesn't know stays on the list as typed, marked "Not in picks yet", and the engine
// never sees it.
function HouseText({ options, kitchen }: { options: HouseOptions; kitchen: Kitchen }) {
  const t = useTranslations();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<{ ids: string[]; labels: Record<string, string> } | null>(null);
  const [unknown, setUnknown] = useState<string | null>(null);
  const [added, setAdded] = useState<string[]>([]);
  const have = [...kitchen.cooked.map((c) => c.id), ...kitchen.foodstuff, ...kitchen.basic];
  async function read(e: React.FormEvent) {
    e.preventDefault();
    const v = text.trim();
    if (!v || busy) return;
    setBusy(true);
    setUnknown(null);
    try {
      const res = await fetch('/api/v1/craving', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: v, house: true }),
      });
      const r = res.ok ? ((await res.json()) as CravingReply) : null;
      const ids = r ? [...r.craving.have_cooked, ...r.craving.have_ingredients] : [];
      if (r && ids.length) setFound({ ids, labels: r.labels });
      else {
        const item = v.slice(0, C.HOUSE_CUSTOM_MAX_CHARS);
        saveKitchen({ ...kitchen, custom: [...new Set([...kitchen.custom, item])].slice(0, C.HOUSE_CUSTOM_MAX_ITEMS) });
        setUnknown(item);
      }
      setText('');
    } catch {
      setUnknown(null);
    } finally {
      setBusy(false);
    }
  }
  const chip = 'inline-flex min-h-12 items-center gap-2 rounded-pill border-2 px-3.5 type-label';
  const left = found?.ids.filter((id) => !have.includes(id)) ?? [];
  return (
    <div className="mt-3.5">
      <form onSubmit={read}>
        <label htmlFor="house-text" className="type-label">
          {t('house.text.label')}
        </label>
        <div className="mt-2 flex gap-2">
          <input
            {...NO_AUTOFILL}
            id="house-text"
            value={text}
            maxLength={C.CRAVING_MAX_CHARS}
            onChange={(e) => setText(e.target.value)}
            placeholder={t('house.text.placeholder')}
            className="min-h-12 min-w-0 flex-1 rounded-md border border-ink-3 bg-sunken px-3 type-input"
          />
          <button
            disabled={!text.trim() || busy}
            className="min-h-12 shrink-0 rounded-pill border-2 border-ink bg-palm px-3.5 type-label disabled:border-ink-3 disabled:bg-sunken disabled:text-ink-3"
          >
            {t('craving.find')}
          </button>
        </div>
      </form>
      <div aria-live="polite" className="mt-2 grid gap-2">
        {!!left.length && (
          <div>
            <p className="type-label">{t('house.text.found')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {left.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    saveKitchen(addFound(kitchen, options, [id], today()));
                    setAdded([...added, id]);
                  }}
                  className={`${chip} border-ink-3 bg-surface`}
                >
                  + {found?.labels[id] ?? id}
                </button>
              ))}
            </div>
          </div>
        )}
        {!!added.length && <p className="type-caption text-ugu">{t('house.text.added', { items: added.map((id) => found?.labels[id] ?? id).join(', ') })}</p>}
        {unknown && (
          <p className="type-caption text-ink-2">
            {t('house.text.unknown', { word: unknown })} {t('house.text.kept')}
          </p>
        )}
      </div>
      {!!kitchen.custom.length && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {kitchen.custom.map((item) => (
            <li key={item}>
              <span className={`${chip} border-ink-3 bg-surface pr-1`}>
                {item}
                <span className="type-caption text-ink-2">{t('house.custom.tag')}</span>
                <button
                  type="button"
                  onClick={() => saveKitchen({ ...kitchen, custom: kitchen.custom.filter((x) => x !== item) })}
                  aria-label={t('craving.chip.remove', { chip: item })}
                  className="grid size-10 place-items-center rounded-pill"
                >
                  ×
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// One of the two optional ways in on Decide: an icon, a name, a hint or what's chosen, and × to clear where it applies.
function Tile({
  icon,
  title,
  hint,
  on,
  wide,
  onOpen,
  onClear,
  clearLabel,
}: {
  icon: ReactNode;
  title: string;
  hint: string;
  on: boolean;
  wide?: boolean;
  onOpen: () => void;
  onClear?: () => void;
  clearLabel?: string;
}) {
  return (
    <div className={`relative ${wide ? 'col-span-2' : ''}`}>
      <button
        type="button"
        onClick={onOpen}
        className={`flex h-full min-h-24 w-full items-center justify-start rounded-lg border-2 border-ink p-3 text-left shadow-button ${on ? 'bg-ugu-100' : 'bg-surface'}`}
      >
        <span className="flex max-w-full items-center gap-2.5">
          <span className="grid size-11 shrink-0 place-items-center rounded-pill border-2 border-ink bg-egusi">{icon}</span>
          <span className="flex min-w-0 flex-col">
            <span className="type-title-m">{title}</span>
            <span className="line-clamp-2 type-body-m text-ink-2">{hint}</span>
          </span>
        </span>
      </button>
      {onClear && (
        <button type="button" onClick={onClear} aria-label={clearLabel} className="absolute right-1 top-1 grid size-12 place-items-center rounded-pill">
          <CloseIcon size={18} />
        </button>
      )}
    </div>
  );
}

// M-04 reveal, simplified: one window per slot spins through real dish names while the request runs, then each stops on
// the chosen dish, left to right. Tap to skip. Hidden from screen readers; the plate itself is announced (doc 10, 4).
function Reel({ items, final, onSkip }: { items: ReelItem[]; final: ReelItem[] | null; onSkip: () => void }) {
  const strip = [...items, ...items];
  const cols = final?.length || REEL_COLS;
  // A dish picture when there is one, else its name, in each window.
  const face = (it: ReelItem, dim = false) =>
    it.picture ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={`/_next/image?url=${encodeURIComponent(it.picture)}&w=384&q=75`} alt="" className="h-24 w-full object-cover" />
    ) : (
      <span className={`flex h-24 items-center justify-center px-2 text-center type-title-m ${dim ? 'text-ink-2' : ''}`}>{it.name}</span>
    );
  return (
    // Centred over the screen while it spins (Victor, 14 November 2026). Portalled to body so no animated parent offsets it.
    <div aria-hidden onClick={onSkip} className="fixed inset-0 z-30 grid place-items-center bg-overlay p-3.5">
      <div className="sw-reel grid w-full max-w-app gap-2 rounded-xl border-2 border-ink bg-surface p-3.5 shadow-button">
        {Array.from({ length: cols }, (_, i) => (
          <span key={i} className="block h-24 overflow-hidden rounded-md border-2 border-ink bg-cream">
            {final ? (
              <span className="sw-reel-stop block">{face(final[i] ?? { name: '', picture: null })}</span>
            ) : (
              <span className="sw-reel-spin block">
                {strip.map((it, j) => (
                  <span key={j} className="block h-24">
                    {face(it, true)}
                  </span>
                ))}
              </span>
            )}
          </span>
        ))}
      </div>
    </div>
  );
}

// "Other amount…" in the money pill: any amount the app allows, typed in (Victor, 10 November 2026).
function BudgetSheet({ open, onClose, budget, onUse }: { open: boolean; onClose: () => void; budget: number; onUse: (n: number) => void }) {
  const t = useTranslations();
  const dialog = useRef<HTMLDialogElement>(null);
  const [value, setValue] = useState('');
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  // Whole naira only: digits and thousand commas, no kobo (Victor, 14 November 2026).
  const n = /^[0-9][0-9,]*$/.test(value.trim()) ? Number(value.replace(/,/g, '')) : NaN;
  const ok = n >= C.BUDGET_MIN && n <= C.BUDGET_MAX;
  return (
    <dialog
      ref={dialog}
      aria-labelledby="budget-title"
      onClose={() => {
        setValue('');
        onClose();
      }}
      className="mx-auto mb-0 mt-auto w-full max-w-app rounded-t-xl border-2 border-ink bg-surface px-3.5 pb-3.5 pt-0 text-ink overscroll-contain backdrop:bg-overlay"
    >
      <div className="sticky top-0 z-10 -mx-3.5 flex items-center justify-between gap-3 border-b border-ink-3 bg-surface px-3.5 py-2.5">
        <h2 id="budget-title" className="type-title-l">
          {t('home.budget.title')}
        </h2>
        <CloseButton label={t('house.close')} />
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!ok) return;
          onUse(n);
          dialog.current?.close();
        }}
        className="mt-3.5 grid gap-3"
      >
        <label htmlFor="budget-amount" className="type-label">
          {t('home.budget.label')}
        </label>
        <input
          {...NO_AUTOFILL}
          id="budget-amount"
          inputMode="numeric"
          autoComplete="off"
          value={value}
          placeholder={formatNaira(budget)}
          onChange={(e) => setValue(e.target.value)}
          aria-describedby="budget-range"
          className="min-h-14 rounded-md border-2 border-ink bg-sunken px-3.5 type-title-m"
        />
        <p id="budget-range" className="type-caption text-ink-2">
          {t('home.budget.range', { min: formatNaira(C.BUDGET_MIN), max: formatNaira(C.BUDGET_MAX) })}
        </p>
        <button disabled={!ok} className="min-h-14 rounded-pill border-2 border-ink bg-palm shadow-button type-title-m disabled:opacity-60">
          {t('home.budget.use')}
        </button>
      </form>
    </dialog>
  );
}

// A craving being read, or a recipe being found: big enough to see, with a ring that turns while it waits.
function Thinking({ text }: { text: string }) {
  return (
    <div role="status" className="sw-ring relative rounded-xl p-[3px] shadow-button">
      <div className="flex min-h-28 items-center gap-3.5 rounded-[calc(var(--radius-xl)-3px)] bg-surface px-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-pill border-2 border-ink bg-egusi">
          <span className="grid motion-safe:animate-spin [animation-duration:2.4s]">
            <SparkleIcon size={22} />
          </span>
        </span>
        <p className="type-title-l">{text}</p>
      </div>
    </div>
  );
}
