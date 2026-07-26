import { floorOfRoom, tagOf, type RoomId } from '../building/program';
import { useSite } from '../building/SiteContext';
import { getLocalizedProject, PROJECT_ORDER } from '../data/projects';

/**
 * The drawing index (REVISION D).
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
 * the shipped state — sat two clicks deep behind an unlabelled rectangle. The
 * building was legible and the *work* was not.
 *
 * So the sheets are listed. Code, title, stack, shipped state, one row each,
 * and the row is the door. It costs the drawing nothing: the tags (`A-101 ·
 * CROWD`) were already the room register, so this is the set finally printing
 * its own index rather than a new idiom bolted on.
 */
export function WorkIndex() {
  const { phase, room, lang, prefer2d, goTo } = useSite();

  /* `PlanFallback` is the whole sheet on compact / 2D and lists the work
     itself — two indices of one set would be a duplicated control. */
  if (prefer2d) return null;
  /* The lobby is the cover sheet. Inside a room the panel is the drawing and
     the gauge is the index; a second index there would be noise. */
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
