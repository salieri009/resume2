import { useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import * as THREE from 'three';
import { FD, FW } from './datum';
import { InkEdges } from './ink';
import { usePalette } from './palette';
import { BlobShadow } from './shading';

/**
 * The structural shell — slab, wall, column (bible 02's first three words of
 * the five-word structural language). Curtain and plinth live elsewhere:
 * the curtain in `Facade.tsx`, the plinth in `primitives.tsx`.
 */

export interface ShellProps {
  /** 0 = footprint line only, 1 = full extrude. */
  extrude: number;
  /** Wall head height at the current extrusion. */
  wallH: number;
  /** Mass opacity — isolate and the exit's wireframe register. */
  opacity: number;
  /** True while the shell is thinned toward line (a room holds the frame). */
  fade: boolean;
  /** The lobby slab is cut away so the opened poché reads from above. */
  basementOpen: boolean;
}

export function Shell({ extrude, wallH, opacity, fade, basementOpen }: ShellProps) {
  const pal = usePalette();
  if (extrude <= 0.02) return null;
  return (
    <>
      {/* Slabs — ground plate omitted when the basement cut is open so the
          chamber reads through the hatch; mid plate also opens so it cannot
          re-lid the poché from above (bible 03/04 cut-reveal). */}
      {!basementOpen && (
        <mesh position={[0, 0.05, 0]}>
          <boxGeometry args={[FW, 0.1, FD]} />
          <meshStandardMaterial
            color={pal.concrete}
            roughness={0.85}
            transparent
            opacity={opacity}
            depthWrite={!fade}
          />
          <InkEdges />
        </mesh>
      )}
      {basementOpen && <SlabCutRim fade={fade} opacity={opacity} />}
      {!basementOpen && (
        <mesh position={[0, wallH * 0.55, 0]}>
          <boxGeometry args={[FW * 0.98, 0.08, FD * 0.98]} />
          <meshStandardMaterial
            color={pal.resin}
            roughness={0.7}
            transparent
            opacity={opacity}
            depthWrite={!fade}
          />
          <InkEdges />
        </mesh>
      )}
      <mesh position={[0, wallH, 0]}>
        <boxGeometry args={[FW, 0.12, FD]} />
        <meshStandardMaterial
          color={pal.concrete}
          roughness={0.8}
          transparent
          opacity={opacity}
          depthWrite={!fade}
        />
        <InkEdges />
      </mesh>

      {/* Walls */}
      <Wall x={0} z={-FD / 2} w={FW} h={wallH} d={0.12} opacity={opacity} fade={fade} />
      <Wall x={0} z={FD / 2} w={FW} h={wallH} d={0.12} opacity={opacity} fade={fade} />
      <Wall x={-FW / 2} z={0} w={0.12} h={wallH} d={FD} opacity={opacity} fade={fade} />
      <Wall x={FW / 2} z={0} w={0.12} h={wallH} d={FD} opacity={opacity} fade={fade} />

      {/* Columns */}
      {[
        [-FW / 2 + 0.4, FD / 2 - 0.4],
        [FW / 2 - 0.4, FD / 2 - 0.4],
        [-FW / 2 + 0.4, -FD / 2 + 0.4],
        [FW / 2 - 0.4, -FD / 2 + 0.4],
      ].map(([cx, cz], i) => (
        <group key={i}>
          <mesh position={[cx, wallH / 2, cz]}>
            <boxGeometry args={[0.22, wallH, 0.22]} />
            <meshStandardMaterial
              color={pal.alum}
              roughness={0.45}
              metalness={0.1}
              transparent
              opacity={opacity}
              depthWrite={!fade}
            />
            <InkEdges />
          </mesh>
          {/* Column diagonals on the lobby floor (bible 06 shadow catalogue) */}
          {!fade && <BlobShadow position={[cx, 0.03, cz]} width={0.62} depth={0.62} opacity={0.34} />}
        </group>
      ))}
    </>
  );
}

export function Wall({
  x,
  z,
  w,
  h,
  d,
  opacity = 1,
  fade = false,
}: {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  opacity?: number;
  fade?: boolean;
}) {
  const pal = usePalette();
  return (
    <mesh position={[x, h / 2, z]}>
      <boxGeometry args={[w, h, d]} />
      <meshStandardMaterial
        color={pal.concrete}
        roughness={0.88}
        transparent
        opacity={opacity}
        depthWrite={!fade}
      />
      <InkEdges />
    </mesh>
  );
}

/** Lobby slab with a rectangular opening — the cut that lets B1/B2 read
 *  through grade while leaving a sleeved rim (bible 04 · B1 ceiling). */
export function SlabCutRim({ fade, opacity }: { fade: boolean; opacity: number }) {
  const pal = usePalette();
  /* Hole spans the full chamber so risers are not clipped by the rim. */
  const HOLE_W = 7.2;
  const HOLE_D = 5.6;
  const shape = useMemo(() => {
    const s = new THREE.Shape();
    /* Outer CCW */
    s.moveTo(-FW / 2, -FD / 2);
    s.lineTo(FW / 2, -FD / 2);
    s.lineTo(FW / 2, FD / 2);
    s.lineTo(-FW / 2, FD / 2);
    s.closePath();
    /* Hole must be opposite winding (CW) or ShapeGeometry draws a solid lid. */
    const hole = new THREE.Path();
    hole.moveTo(-HOLE_W / 2, -HOLE_D / 2);
    hole.lineTo(-HOLE_W / 2, HOLE_D / 2);
    hole.lineTo(HOLE_W / 2, HOLE_D / 2);
    hole.lineTo(HOLE_W / 2, -HOLE_D / 2);
    hole.closePath();
    s.holes.push(hole);
    return s;
  }, []);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
      <shapeGeometry args={[shape]} />
      <meshStandardMaterial
        color={pal.concrete}
        roughness={0.85}
        transparent
        opacity={opacity}
        depthWrite={!fade}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

/**
 * Isolate (bible 05): a sibling mass thinned toward line — its mesh fills fade
 * to a whisper while the drawn edge ink holds, "a change of line weight and
 * opacity, not of position." Fades only its own material instances (fresh per
 * mount) and drops raycasting so a thinned neighbour never answers.
 */
export function ThinnedMass({ children }: { children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  useLayoutEffect(() => {
    const g = ref.current;
    if (!g) return;
    g.traverse((o) => {
      o.raycast = () => {};
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return; // edges/lines are LineSegments — leave them holding
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      mats.forEach((m) => {
        const mm = m as THREE.Material & { opacity: number };
        mm.transparent = true;
        mm.opacity = 0.08;
        mm.depthWrite = false;
      });
    });
  });
  return <group ref={ref}>{children}</group>;
}
