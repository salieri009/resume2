import { Line } from '@react-three/drei';
import { useMemo, useRef, type ComponentType } from 'react';
import * as THREE from 'three';
import { SHIPPED_ROOMS, type RoomId } from '../building/program';
import { anchorPosition, LAB_ANCHORS, LAB_ORDER } from './anchors';
import { Annotation } from './Annotation';
import { FD, FW, ROOF_FOG } from './datum';
import { Facade } from './Facade';
import { EdgeInkContext, partialPolyline } from './ink';
import { usePalette } from './palette';
import { Shell, ThinnedMass } from './Shell';
import { SiteGround } from './SiteGround';
import { ArchiveLibrary } from './rooms/ArchiveLibrary';
import { CoreRisers } from './rooms/CoreRisers';
import { CrowdObservatory } from './rooms/CrowdObservatory';
import { EphemeralPavilion } from './rooms/EphemeralPavilion';
import { FarmGreenhouse } from './rooms/FarmGreenhouse';
import { GundamHouse } from './rooms/GundamHouse';
import { IoTBayWarehouse } from './rooms/IoTBayWarehouse';
import { RoofPlate } from './rooms/RoofPlate';
import { ServerRoom } from './rooms/ServerRoom';
import { TimelineHall } from './rooms/TimelineHall';
import type { RoomBlockProps } from './rooms/types';

/**
 * The composition root of SITE 009 — it decides *what is present*, and the
 * modules it composes decide what each of those things looks like:
 * ground (`SiteGround`), structure (`Shell`), the speaking faces (`Facade`),
 * and the exhibits (`rooms/`). Elevations come from `datum.ts`; no elevation
 * is ever restated here.
 */

/** Re-exported so existing importers keep one entry point into the scene. */
export { SiteLights } from './SiteLights';
export { BootController, TeardownController } from './Construction';

const LAB_BLOCKS: Partial<Record<RoomId, ComponentType<RoomBlockProps>>> = {
  crowd: CrowdObservatory,
  iotbay: IoTBayWarehouse,
  farm: FarmGreenhouse,
  gundam: GundamHouse,
  ephemeral: EphemeralPavilion,
};

interface BuildingMassProps {
  /** 0 = footprint line only, 1 = full extrude */
  extrude: number;
  /** 0–1 CAD ink progress for footprint */
  ink?: number;
  /** Show exhibits (false during boot). */
  showLabs: boolean;
  /** The room whose station the visitor occupies, if phase is 'room'. */
  enteredRoom: RoomId | null;
  hoveredRoom: RoomId | null;
  onRoomHover?: (room: RoomId, h: boolean) => void;
  onRoomClick?: (room: RoomId) => void;
  reducedMotion?: boolean;
  /** Lateral-pan stop for rooms that read in stops (timeline hall). */
  subStop?: number;
  onSubStop?: (i: number) => void;
  /** Exit undraw: shell fill 1→~0 (solid → wireframe). */
  teardownFill?: number;
  /** Exit undraw: edges graphite→blueprint (the blueprint register). */
  teardownBlueprint?: number;
}

export function BuildingMass({
  extrude,
  ink = 1,
  showLabs,
  enteredRoom,
  hoveredRoom,
  onRoomHover,
  onRoomClick,
  reducedMotion = false,
  subStop = 0,
  onSubStop,
  teardownFill = 1,
  teardownBlueprint = 0,
}: BuildingMassProps) {
  const pal = usePalette();
  const group = useRef<THREE.Group>(null);
  const wallH = 0.15 + extrude * 3.4;
  // Isolate (bible 05): at a room's own station the selected exhibit holds
  // full presence while the rest of the building thins toward line. The roof
  // is the exception — its exhibit stands ON the solid building (bible R).
  // Keep shell thin enough to read timeline / lab interiors (opaque HUD plates
  // are CSS — do not compensate by keeping the 3D mass near-opaque).
  const shellFade = enteredRoom !== null && enteredRoom !== 'roof';
  // B1/B2: paper hatch alone is not enough — the lobby slab still plugs the
  // opened poché. Cut it away with the sheet (bible 03/04 cut-reveal).
  const basementOpen = enteredRoom === 'core' || enteredRoom === 'server';
  // Fill carries the exit's wireframe register: as teardownFill → 0 the mass
  // dissolves and only its edge ink survives (bible 03 · line surviving mass).
  const shellOpacity = (shellFade ? 0.14 : 1) * teardownFill;
  // Edge ink shifts to blueprint for the exit's blueprint register (null = rest).
  const edgeInk = useMemo(
    () =>
      teardownBlueprint > 0
        ? '#' + new THREE.Color(pal.graphite).lerp(new THREE.Color(pal.blueprint), teardownBlueprint).getHexString()
        : null,
    [teardownBlueprint, pal.graphite, pal.blueprint],
  );
  const footprintPts = useMemo(() => {
    const full = [
      new THREE.Vector3(-FW / 2, 0.02, -FD / 2),
      new THREE.Vector3(FW / 2, 0.02, -FD / 2),
      new THREE.Vector3(FW / 2, 0.02, FD / 2),
      new THREE.Vector3(-FW / 2, 0.02, FD / 2),
      new THREE.Vector3(-FW / 2, 0.02, -FD / 2),
    ];
    return partialPolyline(full, ink);
  }, [ink]);

  return (
    <EdgeInkContext.Provider value={edgeInk}>
      <group ref={group}>
        {/* Roof station: merged light — with nothing left to shade, the void
            becomes fog by running out of references (bible 06/R · white air). */}
        {enteredRoom === 'roof' && <fog attach="fog" args={[pal.paper, ROOF_FOG.near, ROOF_FOG.far]} />}

        {/* At the roof the fog owns the field: no grid at that height (bible R). */}
        <SiteGround open={basementOpen} wash={extrude > 0.02} grid={enteredRoom !== 'roof'} />

        {enteredRoom === 'timeline' && (
          <TimelineHall
            reducedMotion={reducedMotion}
            subStop={subStop}
            onSelectStage={(i) => onSubStop?.(i)}
          />
        )}
        {enteredRoom === 'core' && <CoreRisers reducedMotion={reducedMotion} />}
        {enteredRoom === 'server' && <ServerRoom />}
        {(enteredRoom === 'archive' || enteredRoom === 'library') && (
          <ArchiveLibrary focus={enteredRoom} reducedMotion={reducedMotion} />
        )}
        {enteredRoom === 'roof' && <RoofPlate />}

        {/* The section's datum register — floor codes against the plate lines,
            drawn only when the whole tower is in frame. Beside a lab bench a
            floor code is noise, so the default is to draw nothing. */}
        <Annotation towerInView={enteredRoom === null && extrude > 0.85} />

        {/* Footprint ink */}
        <Line points={footprintPts} color={pal.graphite} lineWidth={1.5} />

        <Shell
          extrude={extrude}
          wallH={wallH}
          opacity={shellOpacity}
          fade={shellFade}
          basementOpen={basementOpen}
        />
        <Facade
          extrude={extrude}
          wallH={wallH}
          opacity={shellOpacity}
          fade={shellFade}
          paperPrint={pal.print === 'paper'}
        />

        {showLabs &&
          extrude > 0.85 &&
          LAB_ORDER.filter((id) => SHIPPED_ROOMS.includes(id)).map((id) => {
            const anchor = LAB_ANCHORS[id];
            const Block = LAB_BLOCKS[id];
            if (!anchor || !Block) return null;
            const entered = enteredRoom === id;
            // Isolate (bible 05): entering a lab thins its siblings toward line —
            // the mass fades but the edge ink holds — rather than removing them.
            // Non-lab stations (timeline, basements, roof) still clear the labs.
            const enteringLab = enteredRoom !== null && enteredRoom in LAB_BLOCKS;
            if (enteredRoom !== null && !entered && !enteringLab) return null;
            const isolated = enteringLab && !entered;
            const hover = hoveredRoom === id && !isolated;
            const at = anchorPosition(anchor);
            return (
              <group key={id} position={at}>
                {isolated ? (
                  <ThinnedMass>
                    <Block hover={false} entered={false} reducedMotion={reducedMotion} />
                  </ThinnedMass>
                ) : (
                  <Block
                    hover={hover}
                    entered={entered}
                    reducedMotion={reducedMotion}
                    onHover={(h) => onRoomHover?.(id, h)}
                    onClick={() => onRoomClick?.(id)}
                  />
                )}
                {/* Leader line only in-scene — the ROOM label lives in screen-space
                    `.site-anno` so the Html plate never occludes the massing. */}
                {hover && !entered && (
                  <Line
                    points={[
                      new THREE.Vector3(anchor.note[0] - 0.3, 0.05, anchor.note[2]),
                      new THREE.Vector3(anchor.note[0] - 0.3, anchor.note[1], anchor.note[2]),
                      new THREE.Vector3(anchor.note[0], anchor.note[1], anchor.note[2]),
                    ]}
                    color={pal.graphite}
                    lineWidth={0.75}
                  />
                )}
              </group>
            );
          })}
      </group>
    </EdgeInkContext.Provider>
  );
}
