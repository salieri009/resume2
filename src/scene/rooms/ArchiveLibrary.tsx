import { useEffect, useMemo, useRef, useState } from 'react';
import { useThree } from '@react-three/fiber';
import gsap from 'gsap';
import * as THREE from 'three';
import { CREDENTIALS } from '../../data/credentials';
import { LINKS } from '../../data/profile';
import { floorY } from '../datum';
import { EASE_SITE } from '../motion';
import { usePalette } from '../palette';
import { CaptionPlate, InkEdges, SoftPatch } from '../primitives';
import { labelTexture, sealTexture, writingPatchTexture } from '../textures';

/**
 * L4 · The Archive & The Library (bible 04/L4-ARCHIVE-LIBRARY, concept dims).
 * A plan chest of flat files — four sealed drawers that open a hand's width,
 * one at a time — and, one pan west, the smallest habitable room: a single
 * desk, a patch of light, and the door to 350+ essays.
 *
 * It takes no `focus`. There used to be one, declared in the type and read
 * nowhere — a leftover from when archive and library were two camera stations.
 * Under the stops model they are two stops of one floor looking at one scene
 * (`scene/stops.ts`), so which of them you are reading is a fact about where
 * the camera is standing, not about what is built. A prop that told the scene
 * something the scene has no use for is exactly the drift this pass removes.
 */
export function ArchiveLibrary({ reducedMotion }: { reducedMotion: boolean }) {
  const pal = usePalette();
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [deskHover, setDeskHover] = useState(false);
  const drawerRefs = useRef<(THREE.Group | null)[]>([]);
  const invalidate = useThree((s) => s.invalidate);

  // One at a time: each front eases to its open/closed depth (0.4 s, the ease).
  useEffect(() => {
    const tweens = drawerRefs.current.map((g, i) => {
      if (!g) return null;
      const target = openIdx === i ? 0.25 : 0;
      if (reducedMotion) {
        g.position.z = -0.32 + target;
        invalidate();
        return null;
      }
      return gsap.to(g.position, {
        z: -0.32 + target,
        duration: 0.4,
        ease: EASE_SITE,
        onUpdate: invalidate,
      });
    });
    return () => {
      tweens.forEach((t) => t?.kill());
    };
  }, [openIdx, reducedMotion, invalidate]);

  const seals = CREDENTIALS.map((c) => c.seal.replace('\n', ' '));
  // Circular embossed seals (bible 10 · first engravings) — English always,
  // regenerated per print, disposed on unmount.
  const sealMaps = useMemo(
    () => seals.map((s) => sealTexture(s, { paper: pal.resin, ink: pal.graphite })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pal.resin, pal.graphite],
  );
  // The document, flat in its tray (bible 10): issuer and title engraved —
  // the full letter is read in the panel, as archives are read at the desk.
  const docMaps = useMemo(
    () =>
      CREDENTIALS.map((c) =>
        labelTexture([c.issuer, c.title], { paper: pal.resin, ink: pal.graphite }, { w: 512, h: 128, size: 20 }),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pal.resin, pal.graphite],
  );
  // Desk writing-patch — faint ruled lines under the light (bible 10 · L4)
  const writingPatch = useMemo(() => writingPatchTexture(pal.graphite), [pal.graphite]);
  useEffect(
    () => () => {
      sealMaps.forEach((t) => t.dispose());
      docMaps.forEach((t) => t.dispose());
      writingPatch.dispose();
    },
    [sealMaps, docMaps, writingPatch],
  );
  /**
   * Spread sealed drawers across the chest; blanks fill the lower row.
   *
   * Both the pitch and the front width come from the count, because neither can
   * be fixed independently of it: the span was hard-coded at ±1.05 while the
   * front stayed 520 mm, so six credentials landed on 420 mm centres and every
   * drawer interpenetrated its neighbours by 100 mm — six drawers drawn as
   * five. Six 520 mm fronts simply do not fit a 2.6 m chest; a chest of drawers
   * that gains a drawer gains narrower drawers, which is what a real one does.
   */
  const CHEST_W = 2.6;
  const DRAWER_GAP = 0.06;
  const pitch = (CHEST_W - 0.2) / Math.max(1, seals.length);
  const frontW = Math.min(0.52, pitch - DRAWER_GAP);
  const halfSpan = (pitch * Math.max(0, seals.length - 1)) / 2;
  const cols =
    seals.length <= 1
      ? [0]
      : seals.map((_, i) => -halfSpan + (2 * halfSpan * i) / (seals.length - 1));
  const blankCols = [-0.87, -0.29, 0.29, 0.87];

  return (
    /* Seated on L4's plate. The chapter is authored floor-local already — plan
       chest and desk both bottom out at local y = 0.04 — so it needs no lift. */
    <group position={[0, floorY('L4'), 0]}>
      {/* The plan chest */}
      <mesh position={[0.4, 0.64, -0.6]}>
        <boxGeometry args={[2.6, 1.2, 0.5]} />
        <meshStandardMaterial color={pal.resin} roughness={0.72} />
        <InkEdges />
      </mesh>

      {/* Sealed drawers — service order, left to right */}
      {seals.map((seal, i) => {
        const hover = hoverIdx === i;
        return (
          <group
            key={`${seal}-${i}`}
            ref={(el) => {
              drawerRefs.current[i] = el;
            }}
            position={[0.4 + cols[i], 0.94, -0.32]}
          >
            <mesh
              onPointerOver={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'crosshair';
                setHoverIdx(i);
              }}
              onPointerOut={() => {
                document.body.style.cursor = '';
                setHoverIdx((p) => (p === i ? null : p));
              }}
              onClick={(e) => {
                e.stopPropagation();
                setOpenIdx((p) => (p === i ? null : i));
              }}
            >
              <boxGeometry args={[frontW, 0.24, 0.05]} />
              <meshStandardMaterial
                color={hover || openIdx === i ? pal.signal : pal.resin}
                roughness={0.7}
              />
              <InkEdges />
            </mesh>
            {/* Pull */}
            <mesh position={[0, -0.06, 0.035]}>
              <boxGeometry args={[0.14, 0.02, 0.02]} />
              <meshStandardMaterial color={pal.alum} roughness={0.4} metalness={0.1} />
            </mesh>
            {/* The embossed seal — engraved, English, always (bible 10) */}
            <mesh position={[0, 0.03, 0.027]}>
              <circleGeometry args={[0.085, 40]} />
              <meshStandardMaterial map={sealMaps[i] ?? null} roughness={0.75} toneMapped={false} />
            </mesh>
            {/* The tray and its document — flat, sliding out with the front */}
            <mesh position={[0, -0.1, -0.12]}>
              <boxGeometry args={[0.48, 0.015, 0.22]} />
              <meshStandardMaterial color={pal.resin} roughness={0.72} />
              <InkEdges />
            </mesh>
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.091, -0.12]}>
              <planeGeometry args={[0.44, 0.11]} />
              <meshStandardMaterial map={docMaps[i] ?? null} roughness={0.78} toneMapped={false} />
            </mesh>
          </group>
        );
      })}
      {/* Blank fronts — the registry's future tense */}
      {blankCols.map((x) => (
        <mesh key={`blank${x}`} position={[0.4 + x, 0.36, -0.32]}>
          <boxGeometry args={[0.52, 0.24, 0.05]} />
          <meshStandardMaterial color={pal.resin} roughness={0.72} />
        </mesh>
      ))}

      {/* The library — one desk, one light, one door */}
      <group position={[-1.7, 0, 0.7]}>
        <mesh
          position={[0, 0.3, 0]}
          onPointerOver={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'crosshair';
            setDeskHover(true);
          }}
          onPointerOut={() => {
            document.body.style.cursor = '';
            setDeskHover(false);
          }}
          onClick={(e) => {
            e.stopPropagation();
            window.open(LINKS.blog, '_blank', 'noopener');
          }}
        >
          <boxGeometry args={[0.9, 0.5, 0.55]} />
          <meshStandardMaterial color={deskHover ? pal.signal : pal.resin} roughness={0.72} />
          <InkEdges />
        </mesh>
        {/* Writing-patch engraving — habit under the light, not floating copy */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.552, 0.02]}>
          <planeGeometry args={[0.62, 0.36]} />
          <meshBasicMaterial map={writingPatch} transparent depthWrite={false} />
        </mesh>
        <SoftPatch position={[0, 0.56, 0]} width={1.1} depth={0.8} opacity={0.35} />
        <CaptionPlate position={[-0.3, 0.75, 0.35]} lines={['350+ ESSAYS · KO · EN · JA']} note={deskHover} />
      </group>
    </group>
  );
}
