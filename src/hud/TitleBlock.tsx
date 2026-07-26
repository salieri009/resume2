import { STRINGS } from '../data/strings';
import { LINKS, PROFILE } from '../data/profile';
import { DEGREE } from '../data/academic';
import { useSite } from '../building/SiteContext';

/**
 * Title block — the architect field of the sheet. Real drawings name who drew
 * them and how to reach them; this one does too, from the first painted frame
 * (no phase gate — the boot must not be identity-dead). Unlike BootLabels this
 * is real content, never aria-hidden, and sits first in reading order.
 *
 * REVISION C's hiring pass promotes it from a caption to the stamp it always
 * claimed to be.
 * Eye-tracking on the first six seconds of a scan puts eighty per cent of the
 * fixations on six items, and three of them are ours: the name, the current
 * role, and the education. All three were here — set at 0.62 rem in muted
 * grey, smaller than the leader notes floating over the model and a third the
 * size of the thesis. The largest type on the sheet was a slogan.
 *
 * So the ranking now matches what is actually read: name, specialization,
 * qualification, contact, and the résumé as a real button rather than one of
 * five equal-weight micro-controls in the corner. Nothing new is claimed —
 * every line was already on the page, and only its rank has changed.
 */
export function TitleBlock() {
  const { phase, bootDone, lang, setPrintOpen } = useSite();
  const t = STRINGS[lang];

  return (
    <header className={`site-titleblock${phase === 'boot' && !bootDone ? ' is-inking' : ''}`}>
      {/* The page's h1 is the person. It used to be the thesis, which
          only existed at the lobby — so every room in the site shipped with no
          h1 at all, and the one heading a portfolio owes a crawler and a
          screen reader was a slogan. */}
      <h1 className="site-titleblock-name">{PROFILE.name}</h1>
      <p className="site-titleblock-role">{t.roleLine}</p>
      {/* Education is one of the six, and a recruiter reads the record before
          they read a thesis about architecture. */}
      <p className="site-titleblock-degree">
        {DEGREE.award} · {DEGREE.institution}
        <br />
        GPA {DEGREE.gpa}/7.0 · WAM {DEGREE.wam} · {DEGREE.completedYear}{' '}
        {DEGREE.status.toUpperCase()}
      </p>
      <p className="site-titleblock-links">
        <a href={`mailto:${LINKS.email}`}>{LINKS.email}</a>
        <a href={LINKS.github} target="_blank" rel="noreferrer">
          GITHUB
        </a>
        <a href={LINKS.linkedin} target="_blank" rel="noreferrer">
          LINKEDIN
        </a>
      </p>
      <button
        type="button"
        className="site-btn site-titleblock-print"
        onClick={() => setPrintOpen(true)}
      >
        {t.navDownload}
      </button>
    </header>
  );
}
