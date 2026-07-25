import { Line } from '@react-three/drei';
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { LINKS } from '../../data/profile';
import { clearH, floorY } from '../datum';
import { usePalette } from '../palette';
import { CaptionPlate, InkEdges, SoftPatch } from '../primitives';
import { labelTexture } from '../textures';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * B2 is authored FLOOR-LOCAL: y = 0 is the cellar floor and the chapter hangs
 * off `floorY('B2')`. Nothing here restates an elevation — the chamber's height
 * is the storey's, read from the datum. B2 sits three metres under B1 and both
 * are now visible at once through the permanently opened excavation, which is
 * why the light had to stay honest (see the shading note below).
 */
const CLEAR = clearH('B2'); // floor → underside of B1's slab
/** The room's own concrete finish, a hair proud of the structural slab. */
const FINISH = 0.004;
/** Cabinets stand on the floor: 1.1 m tall, so their mid-height is 0.55. */
const Y_CABINET = 0.55;
const CABINET_H = 1.1;

/**
 * B2 · The Server Room (bible 04/B2-SERVER, concept sheet dims).
 * The building's lowest floor and shortest sentence: four cabinets, one
 * answering door to the repository, and — where other sites hang the
 * heatmap — a bare rectangle of slightly lighter concrete, uncaptioned.
 */
export function ServerRoom() {
  const pal = usePalette();
  const [doorHover, setDoorHover] = useState(false);
  const dim = useMemo(
    () => '#' + new THREE.Color(pal.concrete).multiplyScalar(0.45).getHexString(),
    [pal.concrete],
  );
  const dimmer = useMemo(
    () => '#' + new THREE.Color(pal.concrete).multiplyScalar(0.35).getHexString(),
    [pal.concrete],
  );
  const patch = useMemo(
    () => '#' + new THREE.Color(pal.concrete).multiplyScalar(0.55).getHexString(),
    [pal.concrete],
  );
  // The stencil belongs on the door (bible 10); the floating chip now only
  // answers attention as the leader note.
  const stencilMap = useMemo(
    () =>
      labelTexture(
        ['SYS · SALIERI009', 'GITHUB.COM/SALIERI009'],
        { paper: pal.alum, ink: pal.graphite },
        { w: 512, h: 128, size: 30 },
      ),
    [pal.alum, pal.graphite],
  );
  useEffect(() => () => stencilMap.dispose(), [stencilMap]);

  return (
    <group position={[0, floorY('B2'), 0]}>
      {/* The deepest chamber — twice-diminished light (bible 06). B1 borrows a
          wash through the cut; B2 borrows it once more removed, so every value
          here stays a step under the core's: floor 0.45 against 0.55, walls
          0.35 against 0.40, and the patch 0.14 against 0.28. With the two
          basements now read in one section, that gradient is the only thing
          telling the visitor which one is deeper — it is not decoration. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, FINISH, -0.5]}>
        <planeGeometry args={[6.5, 5]} />
        <meshStandardMaterial color={dim} roughness={0.95} />
      </mesh>
      <mesh position={[0, CLEAR / 2, -2.9]}>
        <boxGeometry args={[6.5, CLEAR + 0.1, 0.1]} />
        <meshStandardMaterial color={dimmer} roughness={0.95} />
      </mesh>
      <mesh position={[-3.2, CLEAR / 2, -0.5]} rotation={[0, Math.PI / 2, 0]}>
        <boxGeometry args={[4.8, CLEAR + 0.1, 0.1]} />
        <meshStandardMaterial color={dimmer} roughness={0.95} />
      </mesh>
      <SoftPatch position={[0.8, FINISH + 0.01, 0.2]} width={3.2} depth={2.4} opacity={0.14} />

      {/* The aisle — four cabinets, three of them the past tense */}
      {[-1.5, -0.5, 0.5, 1.5].map((x, i) => {
        const named = i === 1;
        return (
          <group key={x}>
            <mesh
              position={[x, Y_CABINET, -1.9]}
              onPointerOver={
                named
                  ? (e) => {
                      e.stopPropagation();
                      document.body.style.cursor = 'crosshair';
                      setDoorHover(true);
                    }
                  : undefined
              }
              onPointerOut={
                named
                  ? () => {
                      document.body.style.cursor = '';
                      setDoorHover(false);
                    }
                  : undefined
              }
              onClick={
                named
                  ? (e) => {
                      e.stopPropagation();
                      window.open(LINKS.github, '_blank', 'noopener');
                    }
                  : undefined
              }
            >
              <boxGeometry args={[0.5, CABINET_H, 0.35]} />
              <meshStandardMaterial color={pal.alum} roughness={0.5} metalness={0.1} />
              <InkEdges />
            </mesh>
            {named && (
              <>
                {/* The one door in the cellar — the deepest blue the site
                    allows. Drawn floor to cabinet head, its sill a whisker
                    proud of the finish so the slab cannot swallow the line. */}
                <Line
                  points={[
                    v(x - 0.25, FINISH + 0.002, -1.72),
                    v(x + 0.25, FINISH + 0.002, -1.72),
                    v(x + 0.25, CABINET_H, -1.72),
                    v(x - 0.25, CABINET_H, -1.72),
                    v(x - 0.25, FINISH + 0.002, -1.72),
                  ]}
                  color={doorHover ? pal.signal : pal.graphite}
                  lineWidth={doorHover ? 2 : 1}
                />
                {/* The stencil, engraved on the metal at reading height */}
                <mesh position={[x, 0.85, -1.719]}>
                  <planeGeometry args={[0.44, 0.11]} />
                  <meshStandardMaterial map={stencilMap} roughness={0.55} toneMapped={false} />
                </mesh>
                {doorHover && (
                  <CaptionPlate
                    position={[x - 0.25, 1.2, -1.7]}
                    lines={['SYS · SALIERI009', 'GITHUB.COM/SALIERI009']}
                    note
                  />
                )}
              </>
            )}
          </group>
        );
      })}

      {/* The bare patch — binds to nothing; that is the point */}
      <mesh position={[-3.14, 1.0, -0.2]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[1.2, 0.7]} />
        <meshStandardMaterial color={patch} roughness={0.95} />
      </mesh>
    </group>
  );
}
