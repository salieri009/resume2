import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { isWebGLAvailable } from '../lib/webgl';
import { SiteProvider, useSite } from '../building/SiteContext';
import { BootLabels } from '../hud/BootLabels';
import { FloorRail } from '../hud/FloorRail';
import { SpecPanel } from '../hud/SpecPanel';
import { LobbyPanel } from '../hud/LobbyPanel';
import { TimelinePanel } from '../hud/panels/TimelinePanel';
import { CorePanel } from '../hud/panels/CorePanel';
import { ServerPanel } from '../hud/panels/ServerPanel';
import { ArchivePanel } from '../hud/panels/ArchivePanel';
import { RoofPanel } from '../hud/panels/RoofPanel';
import { PlanFallback } from '../hud/PlanFallback';
import { SiteChrome } from '../hud/SiteChrome';
import { StationAnnouncer } from '../hud/StationAnnouncer';
import { TitleBlock } from '../hud/TitleBlock';
import { WorkIndex } from '../hud/WorkIndex';
import { STRINGS } from '../data/strings';
import '../styles/siteline.css';

// The entire WebGL experience (three, R3F, drei, gsap, every room) loads only
// when the 3D path actually renders — the plan fallback (mobile / no-WebGL)
// never downloads it. The print set loads only when the DOC drawer opens.
const SiteRoot = lazy(() => import('../scene/SiteRoot').then((m) => ({ default: m.SiteRoot })));
const PrintSet = lazy(() => import('../components/PrintSet').then((m) => ({ default: m.PrintSet })));
const ResumeSheets = lazy(() =>
  import('../components/resume/ResumeSheets').then((m) => ({ default: m.ResumeSheets })),
);

/* ?sheets renders the print documents on screen for inspection. `?sheets` =
   the full A-000–A-600 drawing set, `?sheets=r` = the two-page conventional
   résumé (per-language format). Read once; this is a page mode, not state.
   Separate lazy chunks: printing from the site never downloads the A-set,
   and the A-set inspection never downloads the résumé. */
const SHEETS_PARAM =
  typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('sheets') : null;

function SheetsStandalone() {
  const { lang } = useSite();
  return (
    <div className="site-sheets-standalone">
      <Suspense fallback={null}>
        {SHEETS_PARAM === 'r' ? (
          <ResumeSheets lang={lang} preview standalone />
        ) : (
          <PrintSet lang={lang} preview standalone />
        )}
      </Suspense>
    </div>
  );
}

function PrintDrawer() {
  const { printOpen, setPrintOpen, lang } = useSite();
  const t = STRINGS[lang];
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  /* Remember who opened it, so closing returns the visitor to the control they
     pressed rather than to the top of the document.
     Recorded continuously while the drawer is shut, not read when it opens:
     React applies `autoFocus` during commit, so by the time an effect runs
     `document.activeElement` is already the button *inside* the drawer, and
     restoring to it would be a no-op. This also covers the drawer opening from
     `beforeprint`, where there is no opener at all. */
  useEffect(() => {
    const remember = (e: FocusEvent) => {
      const el = e.target as HTMLElement;
      /* Anything inside the drawer is not what opened it. This guard is the
         whole trick: React applies `autoFocus` during the DOM-mutation phase
         but tears passive effects down afterwards, so a listener gated on
         `printOpen` is still attached when the drawer's own button takes focus
         — and would record that button as the opener, which then unmounts and
         leaves nothing to restore to. Filtering by position is immune to the
         ordering; gating on state is not. */
      if (el.closest?.('.site-print-drawer')) return;
      opener.current = el;
    };
    document.addEventListener('focusin', remember);
    return () => document.removeEventListener('focusin', remember);
  }, []);

  useEffect(() => {
    if (!printOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPrintOpen(false);
        return;
      }
      /* A dialog that does not hold Tab is a dialog only for the mouse: focus
         walks out behind the sheet, onto controls the visitor cannot see. */
      if (e.key !== 'Tab' || !panel.current) return;
      const stops = panel.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (!stops.length) return;
      const first = stops[0];
      const last = stops[stops.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [printOpen, setPrintOpen]);

  /* Restore on the close itself, not in the trap's cleanup. Effect cleanup runs
     before React removes the drawer's DOM, and removing the focused element
     resets `activeElement` to <body> — landing on top of any restore done
     there. Watching the transition instead means the DOM is already settled. */
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !printOpen) {
      const back = opener.current;
      if (back && document.body.contains(back)) back.focus();
    }
    wasOpen.current = printOpen;
  }, [printOpen]);

  useEffect(() => {
    const onBefore = () => setPrintOpen(true);
    window.addEventListener('beforeprint', onBefore);
    return () => window.removeEventListener('beforeprint', onBefore);
  }, [setPrintOpen]);

  if (!printOpen) return null;

  return (
    <div
      ref={panel}
      className="site-print-drawer"
      role="dialog"
      aria-modal="true"
      aria-label={t.resumeDocLabel}
    >
      <div className="site-print-drawer-bar">
        <div className="site-print-drawer-stamp">
          <span className="site-print-drawer-site">{t.resumeDocLabel}</span>
          <span className="site-print-drawer-doc">{t.resumeDocPages}</span>
        </div>
        <div className="site-print-drawer-actions">
          <button type="button" className="site-btn" autoFocus onClick={() => window.print()}>
            {t.navDownload}
          </button>
          <button type="button" className="site-btn site-btn-ghost" onClick={() => setPrintOpen(false)}>
            {t.closeDoc}
          </button>
        </div>
      </div>
      <div className="site-print-drawer-body">
        <Suspense fallback={null}>
          <ResumeSheets lang={lang} preview />
        </Suspense>
      </div>
    </div>
  );
}

/**
 * Move focus to the station you just arrived at.
 *
 * Measured: activating a work sheet or closing a spec panel left
 * `document.activeElement === document.body`, because the control that was
 * pressed unmounts with the plate it belonged to. `StationAnnouncer` still
 * announces the arrival politely, so a screen-reader user is told where they
 * are — but a keyboard user loses their place and re-tabs from the skip link.
 * WCAG 2.4.3.
 *
 * Done centrally rather than in each of the seven panels: the panels differ in
 * everything except that each opens with a heading, so the heading is the hook.
 * Never on the first paint — moving focus on load is its own defect — only on
 * an address the visitor navigated to.
 */
function FocusOnStation() {
  const { phase, room, subStop } = useSite();
  const settled = useRef(false);

  useEffect(() => {
    /* Not while the set is still being drawn. The gate cannot simply be "skip
       the first run" either: a cold load runs boot → room, so the second run
       *is* the arrival, and focusing there steals focus on page load and puts
       a ring around the heading of a page nobody has touched yet. The first
       settled station is arrival; everything after it is navigation. */
    if (phase === 'boot') return;
    if (!settled.current) {
      settled.current = true;
      return;
    }
    /* After the commit that swapped the plate, not during it. */
    const id = requestAnimationFrame(() => {
      const head = document.querySelector<HTMLElement>(
        '.site-spec-title, .site-lobby-title, .site-work-head',
      );
      if (!head) return;
      head.tabIndex = -1;
      head.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(id);
  }, [phase, room, subStop]);

  return null;
}

function SitelineShell() {
  const { prefer2d, wideSheet, reducedMotion, phase, bootDone, finishBoot, returnLobby, printOpen } =
    useSite();
  const [webgl] = useState(() => isWebGLAvailable());

  const usePlan = !webgl || prefer2d;
  /* The keynote column is part of the sheet's geometry, not of its content.
     Gating it on the phase was measured sliding the drawing 176 px sideways
     about a second after the lobby settled — the column appeared, the field
     narrowed, and the camera re-composed against it. Correct, and visibly a
     jump. The column is reserved whenever the sheet is wide; what comes and
     goes is what is printed in it. */
  const keynotes = !usePlan && wideSheet;

  useEffect(() => {
    // Plan mode skips the WebGL boot scene; reduced-motion starts with
    // bootDone already true so SiteRoot never mounts BootScene either.
    // Either way phase must leave 'boot' or the lobby thesis never mounts
    // and the rail stays hidden.
    if (phase === 'boot' && (usePlan || bootDone || reducedMotion)) {
      finishBoot();
    }
  }, [usePlan, phase, bootDone, reducedMotion, finishBoot]);

  useEffect(() => {
    // Escape returns to the lobby from any room (the print drawer owns Escape
    // while it is open, so defer to it). Keyboard parity for the floor rail.
    if (phase !== 'room' || printOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') returnLobby();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, printOpen, returnLobby]);

  return (
    /* `data-sheet` is the whole switch between the two layouts. In `drawn` the
       viewport is one drawing sheet: a field on the left holding the model, a
       title-block column on the right holding every piece of chrome. In `plan`
       the sheet does not apply — `PlanFallback` is already a sheet of its own —
       so `.site-block` collapses to `display: contents` and the chrome keeps
       the free-floating positions it has always had. */
    <div className="site-app" data-sheet={usePlan ? 'plan' : 'drawn'} data-keynotes={keynotes ? 'on' : 'off'}>
      <a className="site-skip" href="#site-main">
        Skip to content
      </a>

      <StationAnnouncer />
      <FocusOnStation />

      {/* The title block. Identity, controls, gauge and panel used to be four
          overlays floating at four corners of the model; on a drawing they are
          one column at the sheet's edge, and the camera composes against what
          is left (see `.site-field` and `camera/OrthoRig`). Kept ahead of the
          scene in reading order — the recruiter's who / how-to-reach first. */}
      <div className="site-block">
        <div className="site-block-stamp">
          <SiteChrome />
          {!usePlan && <TitleBlock />}
          {/* Rides with the stamp so the other four sheets are reachable from
              any scroll position in any project — see `WorkIndex`. */}
          {!usePlan && <WorkIndex variant="tabs" />}
        </div>
        {/* Work before wayfinding (REVISION C · the hiring pass). The gauge sat directly
            under the stamp, which put "L2 · Laboratories" where a recruiter's
            vertical scan expects the work itself. An index of sheets belongs at
            the bottom of a title block anyway, which is where it now sits. */}
        <main id="site-main" className="site-main">
          {/* A folded sheet has no third column, so the index comes inside the
              title block rather than beside the drawing. One instance either
              way — see `wideSheet` in `SiteContext`. */}
          {!usePlan && !wideSheet && <WorkIndex variant="index" />}
          <LobbyPanel />
          {/* The reading panels belong to the drawn sheet. `PlanFallback` is a
              whole sheet of its own and renders the same rooms itself, and
              `.site-main` sits at z-index 4 against the plan's 1 — so opening a
              room in plan mode stacked the spec panel *on top of* the plan
              sheet that had just described it. `LobbyPanel` already gates
              itself; these six never did.
              Gated here rather than in each panel because the honest condition
              is `usePlan` (`!webgl || prefer2d`), and only this component knows
              whether WebGL exists — `prefer2d` alone would miss a desktop with
              no WebGL, which is the case that needs the fallback most. */}
          {!usePlan && (
            <>
              <SpecPanel />
              <TimelinePanel />
              <CorePanel />
              <ServerPanel />
              <ArchivePanel />
              <RoofPanel />
            </>
          )}
        </main>
        {!usePlan && <FloorRail />}
      </div>

      {/* The keynote column. Beside the drawing rather than under the title
          block, because that is where a sheet puts its index and because the
          field was measured 77-85% empty while the title-block column
          overflowed by up to 482 px. The camera composes against `.site-field`
          (see `camera/OrthoRig`), so taking a column off the field's left edge
          re-centres the drawing with no camera work at all. */}
      {keynotes && (
        <aside className="site-keynotes">
          <WorkIndex variant="index" />
        </aside>
      )}

      {!usePlan && (
        <Suspense fallback={null}>
          <SiteRoot webgl={webgl} />
        </Suspense>
      )}
      {usePlan && (
        <PlanFallback reason={!webgl ? 'webgl' : reducedMotion ? 'reduced' : 'mobile'} />
      )}

      <BootLabels />
      <PrintDrawer />
    </div>
  );
}

export default function SitelineApp() {
  return (
    <SiteProvider>{SHEETS_PARAM !== null ? <SheetsStandalone /> : <SitelineShell />}</SiteProvider>
  );
}
