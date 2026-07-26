import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { Lang } from '../../data/types';
import { useSite } from '../../building/SiteContext';
import { LINKS, PROFILE } from '../../data/profile';
import { STRINGS } from '../../data/strings';
import { floorY } from '../datum';
import { usePalette } from '../palette';
import { BlobShadow, InkEdges } from '../primitives';

function wrapPlateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  lineH: number,
  lang: Lang,
): number {
  const useCharWrap = lang === 'ko' || lang === 'ja';
  if (useCharWrap) {
    let line = '';
    for (const ch of text) {
      const next = line + ch;
      if (ctx.measureText(next).width > maxW && line) {
        ctx.fillText(line, x, y);
        y += lineH;
        line = ch.trim() ? ch : '';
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

  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxW && line) {
      ctx.fillText(line, x, y);
      y += lineH;
      line = word;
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

function stripUrl(url: string) {
  return url.replace(/^https?:\/\//, '');
}

/** Engraved identity plaque — readable at ortho roof distance (bible 04/R-ROOF). */
function useIdentityPlateMap() {
  const { lang, theme } = useSite();
  const t = STRINGS[lang];
  const pal = usePalette();

  const tex = useMemo(() => {
    /**
     * 560 × 800 — the plate's own 1.4 : 2.0 proportion exactly, and over the
     * engraving kit's "≤ 512 px on the long side" guidance on purpose. That
     * rule keeps incidental labels from bloating memory; this is the one object
     * an entire station is composed around, and at the roof station the plate
     * spans ~190 screen pixels, so every texel the type can get, it needs.
     */
    const w = 560;
    const h = 800;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = pal.resin;
    ctx.fillRect(0, 0, w, h);

    /* Higher contrast ink for camera distance — still graphite family, not neon */
    const ink = theme === 'dark' ? '#f0eee8' : '#1e2022';
    const mute = theme === 'dark' ? '#a8aaae' : '#5a5d61';
    const rule = theme === 'dark' ? '#3a3c40' : '#c4c2bc';
    const padX = 46;
    let y = 66;

    ctx.fillStyle = mute;
    ctx.font = '600 22px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText(`${PROFILE.alias} · SITE 009`, padX, y);
    y += 72;

    ctx.fillStyle = ink;
    ctx.font = '600 52px "Iowan Old Style", Palatino, Georgia, serif';
    ctx.fillText(PROFILE.name, padX, y);
    y += 56;

    ctx.fillStyle = mute;
    ctx.font = 'italic 26px "Source Serif 4", Georgia, serif';
    ctx.fillText(t.contactTitle, padX, y);
    y += 44;

    ctx.fillStyle = ink;
    ctx.font = '22px "Source Serif 4", Georgia, serif';
    const maxW = w - padX * 2;
    const lineH = 31;
    y = wrapPlateText(ctx, t.contactSub, padX, y, maxW, lineH, lang);
    y += 22;

    ctx.strokeStyle = rule;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(w - padX, y);
    ctx.stroke();
    y += 50;

    /* Door schedule — label column + address aligned. Fine print by intent: a
       dedication plaque's addresses are read standing at it, and the visitor's
       working copy of them is the roof panel's four buttons. */
    const doors: [string, string][] = [
      ['MAIL', LINKS.email],
      ['GITHUB', stripUrl(LINKS.github)],
      ['LINKEDIN', stripUrl(LINKS.linkedin)],
      ['LIBRARY', stripUrl(LINKS.blog)],
    ];
    for (const [label, addr] of doors) {
      ctx.fillStyle = mute;
      ctx.font = '600 18px "IBM Plex Mono", ui-monospace, monospace';
      ctx.fillText(label, padX, y);
      ctx.fillStyle = ink;
      ctx.font = '18px "IBM Plex Mono", ui-monospace, monospace';
      ctx.fillText(addr, padX + 132, y);
      y += 42;
    }

    y = h - 58;
    ctx.fillStyle = mute;
    ctx.font = '600 17px "IBM Plex Mono", ui-monospace, monospace';
    ctx.fillText('REVISION C · END OF SET', padX, y);

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    map.needsUpdate = true;
    return map;
  }, [lang, theme, pal.resin, t.contactTitle, t.contactSub]);

  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

/**
 * Door proportions, per the concept sheet: "1.4 × 2.0 m on 40 mm posts"
 * (`docs/concept/R-ROOF.md`). It was built at 1.05 × 1.45 — 48 % of the
 * specified area — which, with the lantern standing a metre proud in front of
 * it, is why the roof's only object could not be read.
 */
const PLATE_W = 1.4;
const PLATE_H = 2.0;
/** "Two short posts." Short against a 2 m plate, and clear of the rooflight. */
const POST_H = 0.35;

/**
 * R · The Roof (bible 04/R-ROOF, concept sheet dims).
 * White air and one object: the identity plate on two short posts —
 * dedication plaque with engraved call sign, name, invitation, doors,
 * and the set's closing stamp. Interactive twins live in RoofPanel.
 */
export function RoofPlate() {
  const pal = usePalette();
  const plateMap = useIdentityPlateMap();

  return (
    /* Standing on the roof deck. The two posts foot at local y = 0, so the
       plate rides the deck surface with a 2 mm shim against coplanar faces. */
    <group position={[0, floorY('R') + 0.002, 0]}>
      <BlobShadow position={[0, 0.012, 0.2]} width={1.7} depth={0.7} opacity={0.12} rise={POST_H} />
      {[-0.55, 0.55].map((x) => (
        <mesh key={x} position={[x, POST_H / 2, 0]}>
          <boxGeometry args={[0.04, POST_H, 0.04]} />
          <meshStandardMaterial color={pal.alum} roughness={0.45} metalness={0.1} />
          <InkEdges role="exhibit" />
        </mesh>
      ))}
      <mesh position={[0, POST_H + PLATE_H / 2, 0]}>
        <boxGeometry args={[PLATE_W, PLATE_H, 0.06]} />
        <meshStandardMaterial color={pal.resin} roughness={0.72} />
        <InkEdges role="exhibit" />
      </mesh>
      <mesh position={[0, POST_H + PLATE_H / 2, 0.032]}>
        <planeGeometry args={[PLATE_W - 0.09, PLATE_H - 0.12]} />
        <meshStandardMaterial
          map={plateMap}
          color="#ffffff"
          roughness={0.78}
          metalness={0}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}
