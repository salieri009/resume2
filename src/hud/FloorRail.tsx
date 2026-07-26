import type { CSSProperties } from 'react';
import { FLOORS, SHIPPED_ROOMS, type FloorId, type RoomId } from '../building/program';
import { useSite } from '../building/SiteContext';
import { GRADE_FRACTION, levelBand } from '../scene/datum';
import { stopsOf } from '../scene/stops';

/**
 * The section gauge (REVISION C).
 *
 * Bible 03 calls this "the building's section as an index". It was eight rows
 * of equal height — a drawing that lied about the one fact it claimed to
 * index — so the double-height lobby read the same as the crown, and the two
 * basements were merely *listed* below grade rather than drawn below it.
 *
 * Now every level occupies its true share of the section (`levelBand`), the
 * grade line is drawn where ±0.000 actually falls, and the exhibits on the
 * floor you are standing on appear as ticks along it: how many there are, and
 * which one you are at. Two key plans, one set of numbers — the register in
 * the 3D (`scene/Annotation`) and this gauge now draw the same section, where
 * before one was proportional and the other was not.
 *
 * It stays a `<nav>` of real buttons in section order, so bible 08's "fully
 * traversable by keyboard, in section order" is unchanged: the gauge is a way
 * of drawing the list, not a replacement for it.
 */
export function FloorRail() {
  const { floor, room, subStop, phase, goTo, returnLobby, setSubStop } = useSite();

  if (phase === 'boot' || phase === 'end') return null;

  const activeStops = stopsOf(floor);
  /* Which stop is lit. The hall's four stages are states of one room so the
     index is the address's own; everywhere else a stop *is* a room. */
  const activeIndex =
    floor === 'L1' ? subStop : Math.max(0, activeStops.findIndex((s) => s.room === room));
  const activeTag = FLOORS.find((f) => f.id === floor)?.rooms.find(
    (r) => r.id === activeStops[activeIndex]?.room,
  )?.tag;

  return (
    <nav className="site-rail" aria-label="Building section">
      {/* The brand card used to restate the thesis at display size, directly
          under the plate that already states it — two of the same sentence,
          about 60 px apart, in a column that had none to spare. What it is
          actually *for* is the way back to the lobby, so that is all it says
          now. The thesis keeps its one plate. */}
      <button type="button" className="site-rail-brand" onClick={returnLobby}>
        <span className="site-rail-code">SITE 009 · REV C · ORTHO</span>
      </button>
      {/* Gauge and note are one plate in two parts, the way a drawing's key
          and its note are — hence the wrapper, which owns the shared edge. */}
      <div className="site-rail-key">
      <ol
        className="site-rail-gauge"
        style={{ '--grade': GRADE_FRACTION } as CSSProperties}
      >
        {FLOORS.map((f) => {
          const band = levelBand(f.id);
          const active = f.id === floor;
          const shipped = f.rooms.some((r) => SHIPPED_ROOMS.includes(r.id));
          const stops = active ? activeStops : [];
          return (
            <li
              key={f.id}
              className={`site-rail-level${active ? ' is-active' : ''}`}
              style={{ '--top': band.top, '--h': band.height } as CSSProperties}
            >
              <button
                type="button"
                disabled={!shipped && f.id !== 'L0'}
                onClick={() => {
                  if (f.id === 'L0') returnLobby();
                  else {
                    const first = f.rooms.find((r) => SHIPPED_ROOMS.includes(r.id));
                    if (first) goTo(f.id as FloorId, first.id as RoomId);
                  }
                }}
                aria-current={active ? 'true' : undefined}
              >
                <span className="site-rail-id">{f.id}</span>
                <span className="site-rail-label">{f.label}</span>
              </button>
              {stops.length > 1 && (
                <ol className="site-rail-stops">
                  {stops.map((s, i) => {
                    const tag =
                      f.rooms.find((r) => r.id === s.room)?.tag ?? `${s.room} ${i + 1}`;
                    /* The hall's stages share a room, so they need their own
                       names — otherwise four ticks all read "CUT · HALL". */
                    const name = f.id === 'L1' ? `${tag} · ${i + 1}` : tag;
                    return (
                      <li key={`${s.room}-${i}`}>
                        <button
                          type="button"
                          className={i === activeIndex ? 'is-stop-active' : ''}
                          aria-current={i === activeIndex ? 'true' : undefined}
                          aria-label={name}
                          title={name}
                          disabled={!SHIPPED_ROOMS.includes(s.room)}
                          onClick={() => {
                            /* A different exhibit is a move; a different stage
                               of the same one is a lateral pan. */
                            if (s.room === room) setSubStop(i);
                            else goTo(f.id, s.room);
                          }}
                        />
                      </li>
                    );
                  })}
                </ol>
              )}
            </li>
          );
        })}
        <span className="site-rail-grade" aria-hidden="true">
          ±0.000
        </span>
      </ol>
      {/* The ticks are marks, not labels — this is the note that says which
          detail the marks are pointing at. */}
      {activeTag && <p className="site-rail-stop-note">{activeTag}</p>}
      </div>
    </nav>
  );
}
