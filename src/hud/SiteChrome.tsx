import type { Lang, Theme } from '../data/types';
import { useSite } from '../building/SiteContext';

/**
 * Language and print, and nothing else.
 *
 * The `RÉSUMÉ` stamp used to sit here too, a few dozen pixels from the real
 * résumé button in the title block — two controls, one `setPrintOpen(true)`,
 * inside the same `.site-block-stamp`. REVISION C's title-block pass wrote that
 * the résumé was "now a real button rather than one of five equal-weight
 * micro-controls in the corner" and then left the micro-control where it was.
 * Bible 07 names four HUD fixtures and adds "nothing else may join"; two doors
 * to one room is the one thing a drawing sheet cannot be, which is undecided.
 */
export function SiteChrome() {
  const { lang, setLang, theme, setTheme } = useSite();

  return (
    <div className="site-chrome">
      <div className="site-chrome-langs" role="group" aria-label="Language">
        {(['en', 'ko', 'ja'] as Lang[]).map((l) => (
          <button
            key={l}
            type="button"
            className={lang === l ? 'is-active' : ''}
            aria-pressed={lang === l}
            onClick={() => setLang(l)}
          >
            {l.toUpperCase()}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="site-chrome-theme"
        onClick={() => setTheme((theme === 'light' ? 'dark' : 'light') as Theme)}
        aria-label="Toggle theme"
      >
        {theme === 'light' ? 'INK' : 'PAPER'}
      </button>
    </div>
  );
}
