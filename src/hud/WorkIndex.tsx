import { floorOfRoom, tagOf, type RoomId } from '../building/program';
import { useSite } from '../building/SiteContext';
import { getLocalizedProject, PROJECT_ORDER } from '../data/projects';

/**
 * The drawing index (REVISION C).
 *
 * A drawing set opens with a list of its sheets. This site did not have one,
 * and the omission was not a drafting oversight — it was the single largest
 * hole in the site as a piece of hiring material.
 *
 * What the research says a recruiter does: six to seven seconds on the first
 * scan, an F-pattern that sweeps the top then runs down the left, a decision
 * about whether to keep going inside five, and three questions they need
 * answered within thirty — what did you build, why, and what happened. Eighty
 * per cent of that first scan lands on six items, and the ones this site owns
 * are the name, the specialization, and the education.
 *
 * Against that, the lobby offered: a grey model, and a gauge whose most
 * specific row read "L2 · Laboratories". Every project — the stack, the role,
 * the shipped state — sat two clicks deep behind an unlabelled rectangle.
 *
 * The first pass listed the sheets and made the row the door. The second fixed
 * what that missed: the index unmounted the moment a project opened, which is
 * exactly when a reader wants the *next* one. Measured, the only remaining
 * route to a sibling project was the gauge, sitting 1948 px down an 857 px
 * scroll container, and an 8 x 8 px unlabelled tick when you got there. So the
 * index has a second form — a strip of sheet numbers that rides in the sticky
 * stamp — and every project stays one click from every other.
 */
export function WorkIndex({ variant = 'index' }: { variant?: 'index' | 'tabs' }) {
  const { phase, room, lang, prefer2d, goTo } = useSite();

  /* `PlanFallback` is the whole sheet on compact / 2D and lists the work
     itself — two indices of one set would be a duplicated control. */
  if (prefer2d) return null;

  const inProject = phase === 'room' && (PROJECT_ORDER as string[]).includes(room);

  /* The strip belongs to a project station; the full index belongs to the
     lobby, which is the cover sheet. Neither appears where the other does. */
  if (variant === 'tabs') {
    if (!inProject) return null;
    return (
      <nav className="site-sheets" aria-label="Other sheets">
        <ol>
          {PROJECT_ORDER.map((key) => {
            const p = getLocalizedProject(key, lang);
            const here = key === room;
            return (
              <li key={key}>
                <button
                  type="button"
                  className={here ? 'is-here' : ''}
                  aria-current={here ? 'true' : undefined}
                  /* The code alone is the visible mark, so the accessible name
                     has to carry what it is a sheet *of*. */
                  aria-label={`${tagOf(key as RoomId)} — ${p.title}`}
                  title={p.title}
                  onClick={() => !here && goTo(floorOfRoom(key as RoomId), key as RoomId)}
                >
                  {tagOf(key as RoomId).split('·')[0].trim()}
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
    );
  }

  if (phase !== 'lobby' || room !== 'lobby') return null;

  return (
    <section className="site-work" aria-labelledby="site-work-head">
      <h2 className="site-work-head" id="site-work-head">
        SELECTED WORK · {PROJECT_ORDER.length} SHEETS
      </h2>
      <ol className="site-work-list">
        {PROJECT_ORDER.map((key) => {
          const p = getLocalizedProject(key, lang);
          return (
            <li key={key}>
              <button type="button" onClick={() => goTo(floorOfRoom(key as RoomId), key as RoomId)}>
                <span className="site-work-line">
                  <span className="site-work-code">{tagOf(key as RoomId)}</span>
                  {/* The shipped state, which is the answer to "what happened"
                      and the thing a repository link cannot say. */}
                  {p.manifest?.badge && <span className="site-work-badge">{p.manifest.badge}</span>}
                </span>
                <span className="site-work-title">{p.title}</span>
                {/* Four, not eight. The stack is a scan target, not a list. */}
                <span className="site-work-stack">{p.stack.slice(0, 4).join(' · ')}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
