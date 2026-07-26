import { useSite } from '../building/SiteContext';

/**
 * Micro labels during the boot — CAD title block voice.
 *
 * They used to persist for the whole session (`phase === 'boot' || bootDone`,
 * and `bootDone` never goes back to false). That put a 123 x 54 px transparent
 * stamp on top of the drawing at every one of the twelve stations — measured
 * lying across the building's own columns in every room — while restating
 * SITE 009 / SALIERI / REVISION B, which the rail's brand card says as well.
 * It is a boot device. It leaves with the boot.
 */
export function BootLabels() {
  const { phase, bootDone } = useSite();

  if (phase !== 'boot' || bootDone) return null;

  return (
    <div className={`site-boot-labels${phase === 'boot' && !bootDone ? ' is-inking' : ''}`} aria-hidden="true">
      <span>SITE 009</span>
      <span>SALIERI</span>
      <span>ORTHOGRAPHIC MODE</span>
      <span>REVISION B</span>
    </div>
  );
}
