import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Lang, Theme } from '../data/types';
import { INK, PAPER } from '../scene/palette';
import {
  END_HASH,
  FLOORS,
  parseHash,
  toHash,
  type FloorId,
  type RoomId,
  SHIPPED_ROOMS,
} from './program';

export type Phase = 'boot' | 'lobby' | 'room' | 'end';

interface SiteState {
  phase: Phase;
  floor: FloorId;
  room: RoomId;
  lang: Lang;
  theme: Theme;
  reducedMotion: boolean;
  prefer2d: boolean;
  /** Above the fold width the sheet has three columns and a keynote edge. */
  wideSheet: boolean;
  printOpen: boolean;
  bootDone: boolean;
  /** Sub-station stop inside a room with a lateral pan (timeline hall, archive). */
  subStop: number;
  setSubStop: (i: number) => void;
  setLang: (lang: Lang) => void;
  setTheme: (theme: Theme) => void;
  setPrintOpen: (open: boolean) => void;
  finishBoot: () => void;
  goTo: (floor: FloorId, room: RoomId) => void;
  returnLobby: () => void;
  /** The roof's farewell — the building is undrawn (bible 03). */
  endSite: () => void;
  /** Reopen the set: run the boot again from the empty sheet. */
  reopen: () => void;
}

const SiteCtx = createContext<SiteState | null>(null);

const LANG_KEY = 'sal-lang';
const THEME_KEY = 'sal-theme';

function initialLang(): Lang {
  // ?lang= wins over everything — the ?sheets routes have no language
  // switcher, so this is the only way to inspect a specific print language.
  const q = new URLSearchParams(window.location.search).get('lang');
  if (q === 'en' || q === 'ko' || q === 'ja') return q;
  try {
    const stored = localStorage.getItem(LANG_KEY);
    if (stored === 'en' || stored === 'ko' || stored === 'ja') return stored;
  } catch {
    /* private */
  }
  const nav = (navigator.language || '').toLowerCase();
  if (nav.startsWith('ko')) return 'ko';
  if (nav.startsWith('ja')) return 'ja';
  return 'en';
}

function initialTheme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

function initialReduced(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * The three widths at which the sheet changes what it is, in one place.
 *
 * The fold and the keynote column used to be the same number, spelled twice —
 * `min-width: 1101px` here and `max-width: 1100px` in the stylesheet, agreeing
 * exactly and by hand. The failure mode if they ever disagreed by a pixel was
 * silent and total: React renders `<aside class="site-keynotes">` *and* skips
 * the in-block copy of the index, while CSS sets `.site-keynotes { display:
 * none }` — so the sheet index disappears with no fallback, which is the one
 * plate REVISION C exists to show.
 *
 * They are also two different questions, and answering both with 1100 cost the
 * drawing. Measured across the band:
 *
 *     1100 px, folded   field 1067 × 471   →  15.7 px/m   (the tower is 251 px)
 *     1000 px, column   field  631 × 768   →  25.6 px/m
 *     1101 px, keynotes field  459 × 767   →  25.6 px/m
 *
 * A 24 m tower on an 8 × 6 footprint is about 1 : 2.7 in projection: it wants
 * height, and the fold spends the sheet's height on a title-block band while
 * handing the drawing a landscape hole it fills to a quarter of the width. The
 * fold now happens where the *column* actually stops fitting rather than where
 * the third column starts, which gives the 901–1100 band a drawing 63% larger
 * at the cost of a title block that scrolls — and since REVISION C the column
 * is one scroll region with the stamp pinned, so scrolling is what it does.
 */
export const PLAN_MAX = 767;
export const FOLD_MAX = 900;
export const KEYNOTE_MIN = 1101;

function initialPrefer2d(): boolean {
  return window.matchMedia(`(max-width: ${PLAN_MAX}px)`).matches;
}

/**
 * Whether the sheet has an edge to spare for the keynote column.
 *
 * A media query rather than CSS alone because the sheet index has to *move*
 * between two parents, not just restyle: beside the drawing when there is a
 * third column, inside the title block when the sheet folds. Rendering it in
 * both and hiding one would put five duplicate controls in the document and a
 * duplicate id in the markup — the duplication this pass exists to remove.
 */
function initialWideSheet(): boolean {
  return window.matchMedia(`(min-width: ${KEYNOTE_MIN}px)`).matches;
}

export function SiteProvider({ children }: { children: ReactNode }) {
  /* An unrecognised hash is not an address; a cold load through one starts at
     the lobby like any other arrival. */
  const bootLoc = parseHash(window.location.hash) ?? { floor: 'L0' as FloorId, room: 'lobby' as RoomId, stop: 0 };
  const [phase, setPhase] = useState<Phase>('boot');
  const [floor, setFloor] = useState<FloorId>(bootLoc.floor);
  const [room, setRoom] = useState<RoomId>(bootLoc.room);
  const [lang, setLangState] = useState<Lang>(initialLang);
  const [theme, setThemeState] = useState<Theme>(initialTheme);
  const [reducedMotion] = useState(initialReduced);
  const [prefer2d, setPrefer2d] = useState(initialPrefer2d);
  const [wideSheet, setWideSheet] = useState(initialWideSheet);
  const [printOpen, setPrintOpen] = useState(false);
  const [bootDone, setBootDone] = useState(reducedMotion);
  const [subStop, setSubStop] = useState(0);
  /** Guards late/duplicate boot completion from resetting lobby after goTo. */
  const bootSettledRef = useRef(false);
  /** Latest phase for finishBoot — avoids settling to lobby after L0→room nav. */
  const phaseRef = useRef(phase);
  phaseRef.current = phase;
  const roomRef = useRef(room);
  roomRef.current = room;
  const floorRef = useRef(floor);
  floorRef.current = floor;

  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${PLAN_MAX}px)`);
    const onChange = () => setPrefer2d(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia(`(min-width: ${KEYNOTE_MIN}px)`);
    const onChange = () => setWideSheet(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.experience = 'siteline';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'light' ? PAPER : INK);
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
    try {
      localStorage.setItem(LANG_KEY, lang);
    } catch {
      /* private */
    }
  }, [lang]);

  /**
   * Write the address.
   *
   * `push` for a move the visitor asked for, `replace` for a correction the
   * site makes on their behalf (settling out of boot, healing a stale
   * bookmark). Until Revision C there was no `pushState` anywhere in the
   * source: thirteen stations shared one history entry, and Back left the site
   * entirely rather than retracing it. Bible 08 is explicit — "the back gesture
   * is honored: leaving retraces, floor by floor".
   */
  const syncHash = useCallback((f: FloorId, r: RoomId, stop = 0, push = false) => {
    const next = toHash(f, r, stop);
    if (window.location.hash === next) return;
    if (push) window.history.pushState(null, '', next);
    else window.history.replaceState(null, '', next);
  }, []);

  /** Apply an address to state without writing one back — the Back path. */
  const applyAddress = useCallback(
    (loc: { floor: FloorId; room: RoomId; stop: number }) => {
      setFloor(loc.floor);
      setRoom(loc.room);
      roomRef.current = loc.room;
      setSubStop(loc.stop);
      if (loc.room !== 'lobby' && SHIPPED_ROOMS.includes(loc.room)) {
        phaseRef.current = 'room';
        setPhase('room');
      } else {
        phaseRef.current = 'lobby';
        setPhase('lobby');
        setRoom('lobby');
        roomRef.current = 'lobby';
        setFloor('L0');
      }
    },
    [],
  );

  useEffect(() => {
    const onAddress = () => {
      if (window.location.hash === END_HASH) {
        phaseRef.current = 'end';
        setPhase('end');
        setSubStop(0);
        return;
      }
      const loc = parseHash(window.location.hash);
      /* Not one of our addresses — the skip link's `#site-main`, or anything
         else a page anchor writes. Leave the visitor where they are. */
      if (!loc) return;
      if (loc.room === 'lobby' && !bootDone) return;
      applyAddress(loc);
    };
    /* Both, and for different reasons: `popstate` is Back and Forward through
       the entries `pushState` now creates, `hashchange` is the visitor editing
       the address bar or following a real anchor. */
    window.addEventListener('popstate', onAddress);
    window.addEventListener('hashchange', onAddress);
    return () => {
      window.removeEventListener('popstate', onAddress);
      window.removeEventListener('hashchange', onAddress);
    };
  }, [bootDone, applyAddress]);

  const setLang = useCallback((l: Lang) => setLangState(l), []);
  /**
   * Written here rather than in the effect above, because the stored value has
   * to mean "the visitor chose this print" and not merely "this is the print
   * they were shown". The boot script now falls back to `prefers-color-scheme`,
   * and persisting that on mount would have frozen the first visit's system
   * setting forever — the OS preference consulted exactly once, then overridden
   * by a preference the visitor never expressed.
   */
  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    try {
      localStorage.setItem(THEME_KEY, t);
    } catch {
      /* private */
    }
  }, []);

  const finishBoot = useCallback(() => {
    setBootDone(true);
    // Late GSAP / StrictMode / plan-fallback completions must not yank the
    // visitor back to the lobby thesis after they already left via goTo
    // (repro: hard refresh on #/L0 then navigate to #/L1/timeline).
    // Bail only when the visitor has actually advanced past boot — a deep
    // load (#/L2/crowd) legitimately starts with room ≠ lobby while phase
    // is still 'boot', and finishBoot must carry them into that room
    // (repro: hard refresh on #/L1/timeline stayed stuck at the boot
    // station with no rail and an opaque shell).
    if (bootSettledRef.current) return;
    if (phaseRef.current === 'room' || phaseRef.current === 'end') {
      bootSettledRef.current = true;
      return;
    }
    bootSettledRef.current = true;

    const loc = parseHash(window.location.hash);
    if (loc && loc.room !== 'lobby' && SHIPPED_ROOMS.includes(loc.room)) {
      setFloor(loc.floor);
      setRoom(loc.room);
      setSubStop(loc.stop);
      roomRef.current = loc.room;
      phaseRef.current = 'room';
      setPhase('room');
      /* Settling out of boot is the site correcting itself, not the visitor
         moving — it replaces the entry rather than stacking one. */
      syncHash(loc.floor, loc.room, loc.stop);
      return;
    }
    phaseRef.current = 'lobby';
    setPhase('lobby');
    setFloor('L0');
    setRoom('lobby');
    roomRef.current = 'lobby';
    syncHash('L0', 'lobby');
  }, [syncHash]);

  const goTo = useCallback(
    (f: FloorId, r: RoomId) => {
      const floorDef = FLOORS.find((x) => x.id === f);
      const entry = floorDef?.rooms.find((x) => x.id === r);
      if (!entry) return;
      if (!SHIPPED_ROOMS.includes(r) && r !== 'lobby') return;
      // Navigation means boot is over — block any pending finishBoot reset.
      // Mark settled + write hash BEFORE React state so a late finishBoot
      // that slipped past the ref still honors #/L1/timeline via parseHash.
      const nextPhase: Phase = r === 'lobby' ? 'lobby' : 'room';
      bootSettledRef.current = true;
      phaseRef.current = nextPhase;
      roomRef.current = r;
      setBootDone(true);
      /* The visitor asked for this one, so it earns a history entry. */
      syncHash(f, r, 0, true);
      setFloor(f);
      setRoom(r);
      setSubStop(0);
      setPhase(nextPhase);
    },
    [syncHash],
  );

  /**
   * The exit. It used to change the view and leave the address alone, so the
   * URL still read `#/R/roof` while the building was undrawing, a reload landed
   * back in the roof, and the only way out was a button rendered inside the
   * 3D — which does not exist in plan mode, where the control that starts this
   * therefore did nothing visible at all. Bible 05 forbids an unmatched exit.
   */
  const endSite = useCallback(() => {
    phaseRef.current = 'end';
    setPhase('end');
    setSubStop(0);
    if (window.location.hash !== END_HASH) {
      window.history.pushState(null, '', END_HASH);
    }
  }, []);

  const reopen = useCallback(() => {
    bootSettledRef.current = false;
    phaseRef.current = 'boot';
    roomRef.current = 'lobby';
    setBootDone(false);
    setPhase('boot');
    setFloor('L0');
    setRoom('lobby');
    setSubStop(0);
    syncHash('L0', 'lobby');
  }, [syncHash]);

  const returnLobby = useCallback(() => {
    bootSettledRef.current = true;
    phaseRef.current = 'lobby';
    roomRef.current = 'lobby';
    setBootDone(true);
    setPhase('lobby');
    setFloor('L0');
    setRoom('lobby');
    setSubStop(0);
    syncHash('L0', 'lobby');
  }, [syncHash]);

  /**
   * A stop is part of the address. It was not: a hall stage lived only in React
   * state, so it could not be linked, could not be shared, and a reload put the
   * visitor back at stage one. Moving between stops on one floor is a lateral
   * pan, and it earns its own history entry for the same reason a floor does.
   */
  const goToStop = useCallback(
    (i: number) => {
      setSubStop(i);
      syncHash(floorRef.current, roomRef.current, i, true);
    },
    [syncHash],
  );

  const value = useMemo<SiteState>(
    () => ({
      phase,
      floor,
      room,
      lang,
      theme,
      reducedMotion,
      prefer2d,
      wideSheet,
      printOpen,
      bootDone,
      subStop,
      setSubStop: goToStop,
      setLang,
      setTheme,
      setPrintOpen,
      finishBoot,
      goTo,
      returnLobby,
      endSite,
      reopen,
    }),
    [
      phase,
      floor,
      room,
      lang,
      theme,
      reducedMotion,
      prefer2d,
      wideSheet,
      printOpen,
      bootDone,
      subStop,
      goToStop,
      setLang,
      setTheme,
      finishBoot,
      goTo,
      returnLobby,
      endSite,
      reopen,
    ],
  );

  return <SiteCtx.Provider value={value}>{children}</SiteCtx.Provider>;
}

export function useSite(): SiteState {
  const ctx = useContext(SiteCtx);
  if (!ctx) throw new Error('useSite outside SiteProvider');
  return ctx;
}
