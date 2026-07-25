import { FD, FW } from './datum';
import { InkEdges } from './ink';
import { usePalette } from './palette';
import { BlobShadow, SoftPatch } from './shading';
import { ThesisInscription } from './ThesisInscription';

/**
 * The building's two speaking faces (bible 02 · Curtain, and the thesis wall).
 * South surrenders more than half its length to glass — the one invitation;
 * north carries the thesis on its inner side. Everything here is what the
 * shell *shows*, as opposed to what holds it up.
 */

export interface FacadeProps {
  extrude: number;
  wallH: number;
  opacity: number;
  fade: boolean;
  /** Sun patches belong to the PAPER print only. */
  paperPrint: boolean;
}

export function Facade({ extrude, wallH, opacity, fade, paperPrint }: FacadeProps) {
  const pal = usePalette();
  if (extrude <= 0.02) return null;
  return (
    <>
      {/* Glass curtain (lobby front — 55% width, 70% height per bible L0) */}
      <mesh position={[0, wallH * 0.45, FD / 2 - 0.02]}>
        <boxGeometry args={[FW * 0.55, wallH * 0.7, 0.04]} />
        <meshStandardMaterial
          color={pal.glass}
          transparent
          opacity={fade ? 0.08 : 0.35}
          roughness={0.15}
          metalness={0.1}
          depthWrite={false}
        />
      </mesh>

      {/* Thesis wall — rear, standing proud with a shadow gap */}
      <mesh position={[0, wallH * 0.5, -FD / 2 + 0.08]}>
        <boxGeometry args={[FW * 0.7, wallH * 0.55, 0.06]} />
        <meshStandardMaterial
          color={pal.resin}
          roughness={0.75}
          transparent
          opacity={opacity}
          depthWrite={!fade}
        />
        <InkEdges />
      </mesh>
      {/* The wall's own weight cast at its foot — no longer standing on nothing */}
      {!fade && (
        <BlobShadow position={[0, 0.03, -FD / 2 + 0.22]} width={FW * 0.62} depth={0.5} opacity={0.32} />
      )}
      {/* The fixed inscription, engraved on the resin (bible L0) — the reading
          text lives on the wall, not floating on white in the HUD. */}
      {extrude > 0.85 && !fade && (
        <ThesisInscription
          position={[0, wallH * 0.5, -FD / 2 + 0.115]}
          width={FW * 0.66}
          height={wallH * 0.5}
        />
      )}

      {/* Light patch — the curtain's admitted sun on the lobby slab (bible L0).
          A drawn patch of sun belongs to the PAPER print only. */}
      {extrude > 0.85 && !fade && paperPrint && (
        <SoftPatch position={[0, 0.105, 1.6]} width={3.2} depth={2.2} opacity={0.3} />
      )}
    </>
  );
}
