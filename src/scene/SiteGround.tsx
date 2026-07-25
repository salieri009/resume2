import { Line } from '@react-three/drei';
import { useMemo } from 'react';
import * as THREE from 'three';
import { EXCAVATION, FD, FW } from './datum';
import { usePalette } from './palette';
import { GroundWash } from './shading';

/**
 * The sheet the building stands on (bible 02 · "an infinite sheet of paper").
 * Owns the paper, its section cut, the hatched rim, the survey grid, and the
 * poured-ground wash — everything below the footprint and nothing above it.
 */

/** The sheet, whole — or cut open over the basements with a hatched rim (bible 02/03). */
export function CutGround({ open }: { open: boolean }) {
  const pal = usePalette();
  const HOLE_W = EXCAVATION.w;
  const HOLE_D = EXCAVATION.d;
  const cutShape = useMemo(() => {
    const s = new THREE.Shape();
    /* Outer CCW */
    s.moveTo(-200, -200);
    s.lineTo(200, -200);
    s.lineTo(200, 200);
    s.lineTo(-200, 200);
    s.closePath();
    /* Hole CW — opposite the outer, or the paper never opens. */
    const hole = new THREE.Path();
    hole.moveTo(-HOLE_W / 2, -HOLE_D / 2);
    hole.lineTo(-HOLE_W / 2, HOLE_D / 2);
    hole.lineTo(HOLE_W / 2, HOLE_D / 2);
    hole.lineTo(HOLE_W / 2, -HOLE_D / 2);
    hole.closePath();
    s.holes.push(hole);
    return s;
  }, [HOLE_W, HOLE_D]);
  const hatch = useMemo(() => {
    // 45° ticks around the rim — sectioned solid, per convention.
    const runs: THREE.Vector3[][] = [];
    const t = 0.28;
    const step = 0.4;
    for (let x = -HOLE_W / 2; x <= HOLE_W / 2; x += step) {
      runs.push([new THREE.Vector3(x, 0.006, -HOLE_D / 2), new THREE.Vector3(x + t, 0.006, -HOLE_D / 2 - t)]);
      runs.push([new THREE.Vector3(x, 0.006, HOLE_D / 2), new THREE.Vector3(x + t, 0.006, HOLE_D / 2 + t)]);
    }
    for (let z = -HOLE_D / 2; z <= HOLE_D / 2; z += step) {
      runs.push([new THREE.Vector3(-HOLE_W / 2, 0.006, z), new THREE.Vector3(-HOLE_W / 2 - t, 0.006, z + t)]);
      runs.push([new THREE.Vector3(HOLE_W / 2, 0.006, z), new THREE.Vector3(HOLE_W / 2 + t, 0.006, z + t)]);
    }
    return runs;
  }, [HOLE_W, HOLE_D]);

  if (!open) {
    return (
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <planeGeometry args={[400, 400]} />
        <meshBasicMaterial color={pal.paper} />
      </mesh>
    );
  }
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <shapeGeometry args={[cutShape]} />
        <meshBasicMaterial color={pal.paper} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      {hatch.map((run, i) => (
        <Line key={i} points={run} color={pal.graphite} lineWidth={0.7} />
      ))}
    </group>
  );
}

/** The survey grid — blueprint discipline, fading by design at ±10 m. */
export function GridLines() {
  const pal = usePalette();
  const lines = useMemo(() => {
    const pts: THREE.Vector3[][] = [];
    for (let i = -10; i <= 10; i++) {
      pts.push([new THREE.Vector3(i, 0.005, -10), new THREE.Vector3(i, 0.005, 10)]);
      pts.push([new THREE.Vector3(-10, 0.005, i), new THREE.Vector3(10, 0.005, i)]);
    }
    return pts;
  }, []);
  return (
    <group>
      {lines.map((p, i) => (
        <Line key={i} points={p} color={pal.grid} lineWidth={0.5} transparent opacity={0.55} />
      ))}
    </group>
  );
}

interface SiteGroundProps {
  /** The paper is cut open over the basements. */
  open: boolean;
  /** Draw the poured-ground wash (suppressed before the mass exists). */
  wash: boolean;
  /** Draw the survey grid (the roof's fog owns the field instead). */
  grid: boolean;
}

/** The whole ground condition, composed. */
export function SiteGround({ open, wash, grid }: SiteGroundProps) {
  return (
    <>
      <CutGround open={open} />
      {grid && !open && <GridLines />}
      {/* Poured ground — the footprint sits in a cast field of concrete, not on
          the bright sheet (bible 06 · brutalist grounding). Skirts past the slab
          edges; withdrawn when the basement cut opens the paper. */}
      {wash && !open && (
        <GroundWash position={[0, 0.006, 0]} width={FW + 1.8} depth={FD + 1.8} opacity={0.5} />
      )}
    </>
  );
}
