import { useEffect, useRef, useState } from 'react';
import { FLOORS, tagOf } from '../building/program';
import { useSite } from '../building/SiteContext';
import { STRINGS } from '../data/strings';

/**
 * Travel, said out loud.
 *
 * The whole site navigates without a page load: the rail, the model, and the
 * hash all swap the main content in place. For a sighted visitor the camera
 * move *is* the feedback — it is the site's best idea. For anyone not watching
 * it, nothing happened at all: no title change, no announcement, and focus left
 * on a rail button (or dropped to `<body>` when the route came from the hash),
 * so the next Tab restarts from the top of the document.
 *
 * This is the parallel channel for that move. It names the station the way the
 * drawing set names it — floor, then room tag — into a polite live region, and
 * it is the only place in the chrome allowed to speak.
 *
 * It deliberately does NOT move focus on every route change. Stealing focus on
 * arrival is the usual over-correction: it fights the visitor's own Tab, and it
 * makes the model's click-to-enter feel like a trap. Focus is moved only when a
 * station brings up a reading panel, and only to that panel's own heading,
 * which is where a visitor who just asked for a room actually wants to be.
 */
export function StationAnnouncer() {
  const { floor, room, phase, lang } = useSite();
  const t = STRINGS[lang];
  const [message, setMessage] = useState('');
  const first = useRef(true);

  useEffect(() => {
    // The first paint is an arrival, not a move — announcing it would talk over
    // the page's own heading as the visitor is still meeting it.
    if (first.current) {
      first.current = false;
      return;
    }
    if (phase === 'boot') return;
    /* The exit was the one station this never spoke. A visitor who is not
       watching the model pressed END OF SET and heard nothing at all: no
       announcement, no title change, and the only control left on the sheet
       behind a dialog they were never told had opened. It is a station like
       any other and it gets named like one. */
    if (phase === 'end') {
      setMessage('END OF SET');
      return;
    }
    const label = FLOORS.find((f) => f.id === floor)?.label ?? floor;
    setMessage(room === 'lobby' ? `${floor} · ${label}` : `${floor} · ${label} · ${tagOf(room)}`);
  }, [floor, room, phase]);

  useEffect(() => {
    // The document title is the other half of the same channel: it is what a
    // screen reader reads on a browser Back, and what a bookmark keeps — so it
    // follows `documentElement.lang`, which SiteContext has already set. The
    // sheet number and END OF SET stay English: they are stamps (bible 07), and
    // a stamp travels between offices unchanged.
    document.title =
      phase === 'end'
        ? `END OF SET — ${t.siteTitle}`
        : phase === 'room' && room !== 'lobby'
          ? `${tagOf(room)} — ${t.siteTitle}`
          : t.siteTitle;
  }, [room, phase, t.siteTitle]);

  return (
    <p className="site-sr-only" role="status" aria-live="polite">
      {message}
    </p>
  );
}
