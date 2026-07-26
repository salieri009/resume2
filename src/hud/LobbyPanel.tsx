import { STRINGS } from '../data/strings';
import { useSite } from '../building/SiteContext';
import { parseHash } from '../building/program';

/**
 * Lobby thesis wall — cover-sheet hierarchy only:
 * kicker → title → one thesis line → role stamp → CTA pair.
 * Long copy lives in details; outbound links live on the roof / rail.
 */
export function LobbyPanel() {
  const { phase, room, floor, lang, prefer2d } = useSite();
  const t = STRINGS[lang];

  /* PlanFallback is the cover sheet on compact / 2D — avoid stacked duplicate thesis. */
  if (prefer2d) return null;
  /* Hard refresh / late boot callbacks must not leave this plate up in a room. */
  if (phase !== 'lobby' || room !== 'lobby' || floor !== 'L0') return null;
  /* Hash is authoritative during goTo races — never show thesis over #/L1/…. */
  const addr = parseHash(typeof window !== 'undefined' ? window.location.hash : '#/L0');
  /* A hash that is not an address (the skip link's `#site-main`) says nothing
     about where the visitor is, so it cannot be a reason to hide the plate. */
  if (addr && addr.room !== 'lobby') return null;

  return (
    <div className="site-lobby" data-plate="lobby-thesis">
      {/* The kicker said SITE 009 · SALIERI · REVISION B, which the rail's
          brand card says 150 px below it and the boot stamp said 600 px above
          it — the same four facts, three times, on one screen. */}
      <h2 className="site-lobby-title">The Architecture of Software</h2>
      <p className="site-lobby-sub">Software is not written. It is constructed.</p>
      {/* Degree, record, and the two calls to action have moved (REVISION D).
          The qualification is a top-six fixation in the first six seconds, so
          it belongs in the stamp with the name rather than four plates away;
          the "enter laboratories" button pointed at one project out of five
          and is answered better by the work index listing all of them; and the
          résumé is now a real button in the stamp instead of the third of two
          equally-weighted CTAs. What is left here is what this plate was
          always for — the thesis, and the long copy behind a disclosure. */}
      <details className="site-lobby-more">
        <summary>{t.readMore}</summary>
        <p className="site-lobby-about">{t.tagline}</p>
        <p className="site-lobby-about">{t.aboutStory}</p>
        <p className="site-lobby-name">{t.majorLine}</p>
      </details>
    </div>
  );
}
