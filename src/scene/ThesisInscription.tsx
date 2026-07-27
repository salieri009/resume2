import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useSite } from '../building/SiteContext';
import { PROFILE } from '../data/profile';
import { STRINGS } from '../data/strings';
import type { Lang } from '../data/types';
import { usePalette } from './palette';

/**
 * The reading voice's serif, with the companions bible 07 promises hangul and
 * kanji. The carved lines localize now, and a stack that ends at `serif` hands
 * CJK to whatever the OS keeps for the generic family — which is not a quiet
 * humanist face on any platform, and on a 44 px engraving that shows.
 */
const DISPLAY = '"Iowan Old Style", Palatino, "Noto Serif KR", "Noto Serif JP", Georgia, serif';
const BODY = '"Source Serif 4", "Noto Serif KR", "Noto Serif JP", Georgia, serif';

/** Char-wrap for CJK, word-wrap otherwise (mirrors the roof plate). */
function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  lineH: number,
  lang: Lang,
): number {
  const units = lang === 'ko' || lang === 'ja' ? [...text] : text.split(' ');
  const join = lang === 'ko' || lang === 'ja' ? '' : ' ';
  let line = '';
  for (const u of units) {
    const next = line ? `${line}${join}${u}` : u;
    if (ctx.measureText(next).width > maxW && line) {
      ctx.fillText(line, x, y);
      y += lineH;
      line = u.trim() ? u : '';
    } else {
      line = next;
    }
  }
  if (line) {
    ctx.fillText(line, x, y);
    y += lineH;
  }
  return y;
}

/**
 * The thesis wall's engraving (bible 04/L0 · concept L0 Plate 3): the fixed
 * inscription baked onto the resin so it reads as carved into the building —
 * "on the resin's tone, not floating on white." Same CanvasTexture technique
 * as the roof identity plate; regenerated on language / print change.
 */
function useThesisMap(ghost = false): THREE.CanvasTexture {
  const { lang } = useSite();
  const t = STRINGS[lang];
  const pal = usePalette();

  const tex = useMemo(() => {
    const w = 760;
    const h = 260;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    // The ghost carries lettering on a transparent ground, so it can be laid
    // over whatever stands in front of the wall without also laying a rectangle
    // of resin over it.
    if (!ghost) {
      ctx.fillStyle = pal.resin;
      ctx.fillRect(0, 0, w, h);
    }

    const ink = ghost ? pal.graphite : pal.ink;
    const mute = ghost ? pal.graphite : pal.mute;
    const padX = 48;
    let y = 50;

    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillStyle = mute;
    ctx.font = '600 19px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(`SITE 009 · ${PROFILE.alias} · ENTRANCE`, padX, y);
    y += 54;

    const maxW = w - padX * 2;

    ctx.fillStyle = ink;
    ctx.font = `600 44px ${DISPLAY}`;
    /* Wrapped rather than drawn flat, now that the line is a translation: the
       English title measures 616 px of the 664 available and any tenant longer
       than it used to run off the resin instead of onto a second course. */
    y = wrapText(ctx, t.siteTitle, padX, y, maxW, 42, lang);

    ctx.font = `italic 23px ${BODY}`;
    y = wrapText(ctx, t.doctrine, padX, y, maxW, 44, lang);

    ctx.fillStyle = mute;
    ctx.font = `19px ${BODY}`;
    y = wrapText(ctx, t.tagline, padX, y, maxW, 26, lang);
    y += 22;

    ctx.fillStyle = ink;
    ctx.font = '600 15px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(PROFILE.name.toUpperCase(), padX, y);

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    map.needsUpdate = true;
    return map;
  }, [
    ghost,
    lang,
    pal.graphite,
    pal.ink,
    pal.mute,
    pal.resin,
    t.doctrine,
    t.siteTitle,
    t.tagline,
  ]);

  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

interface ThesisInscriptionProps {
  position: [number, number, number];
  width: number;
  height: number;
}

/**
 * The engraved plane, mounted just proud of the thesis wall's front face — and
 * behind it a second, ghosted copy that ignores depth entirely.
 *
 * Revision B put a colonnade in front of this wall: three columns on the
 * z = −2.6 bay line stand 100–300 mm off the inscription and chop the sentence
 * into three panels. Architecturally that is simply what a section with a
 * colonnade produces, and moving the wall inboard would contradict bible 02
 * ("the north face carries the thesis wall on its inner side"). So the drawing
 * answers it the way drawings have always answered it: what passes in front of
 * the thing being read is not allowed to erase it. The hidden-line register —
 * the same convention as a dashed edge behind a mass — carries the lettering
 * across the columns at a whisper, and the reader loses no words to structure.
 *
 * The ghost is ink on a transparent ground, so in the clear spans it only
 * deepens letters that are already there; it is legible only where something
 * would otherwise have swallowed them.
 */
export function ThesisInscription({ position, width, height }: ThesisInscriptionProps) {
  const map = useThesisMap();
  const ghostMap = useThesisMap(true);
  return (
    <group position={position}>
      <mesh>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial map={map} color="#ffffff" roughness={0.78} metalness={0} toneMapped={false} />
      </mesh>
      {/* A whisper — enough to keep the sentence continuous past a column, not
          enough to compete with the engraving it is standing in for. The wall
          is only ever read from the lobby, which is a drawing-scale station, so
          this does not take the reading register: there is no closer station
          for it to switch at, and a branch nothing reaches is not a feature. */}
      <mesh renderOrder={4}>
        <planeGeometry args={[width, height]} />
        <meshBasicMaterial
          map={ghostMap}
          transparent
          opacity={0.42}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}
