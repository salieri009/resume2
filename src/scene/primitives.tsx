import { Html, Line } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import * as THREE from 'three';
import { InkEdges, partialPolyline } from './ink';
import { EASE_INK } from './motion';
import { usePalette } from './palette';

/**
 * Exhibition apparatus (bible 02 · "Apparatus, Not Furniture") — the objects
 * that carry evidence rather than structure: plinths, flow traces, captions,
 * instanced blanks.
 *
 * The drawn layer moved to `ink.tsx` and the authored shadow catalogue to
 * `shading.tsx`; both are re-exported here so the room chapters keep one
 * import. Structure and light have separate owners now, and separate files.
 */
export { EdgeInkContext, InkEdges, INK_WEIGHT, partialPolyline, type InkRole } from './ink';
export { BlobShadow, GroundWash, SoftPatch } from './shading';

interface PlinthProps {
  /** Plan size in meters. */
  width: number;
  depth: number;
  /** Slab thickness (default 0.08 — the model-maker's mounting board). */
  thickness?: number;
  hover: boolean;
  onHover?: (h: boolean) => void;
  onClick?: () => void;
  children?: ReactNode;
}

/**
 * Exhibit plinth (bible 02): resin slab, sharp-arrised, its perimeter drawn
 * as the boundary line — medium graphite at rest, heavy signal under attention.
 * Owns the room's hover plumbing (crosshair cursor, boundary switch).
 */
export function Plinth({
  width,
  depth,
  thickness = 0.08,
  hover,
  onHover,
  onClick,
  children,
}: PlinthProps) {
  const pal = usePalette();
  const y = thickness / 2 + 0.001;
  const boundary = useMemo(() => {
    const hw = width / 2;
    const hd = depth / 2;
    return [
      new THREE.Vector3(-hw, y, -hd),
      new THREE.Vector3(hw, y, -hd),
      new THREE.Vector3(hw, y, hd),
      new THREE.Vector3(-hw, y, hd),
      new THREE.Vector3(-hw, y, -hd),
    ];
  }, [width, depth, y]);

  return (
    <group
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'crosshair';
        onHover?.(true);
      }}
      onPointerOut={() => {
        document.body.style.cursor = '';
        onHover?.(false);
      }}
    >
      <mesh>
        <boxGeometry args={[width, thickness, depth]} />
        <meshStandardMaterial color={pal.resin} roughness={0.75} />
        <InkEdges role="exhibit" />
      </mesh>
      <Line points={boundary} color={hover ? pal.signal : pal.graphite} lineWidth={hover ? 2 : 1.5} />
      {children}
    </group>
  );
}

interface FlowTraceProps {
  /** All conduit runs, rendered as graphite hairlines at rest (includes off-path runs). */
  restRuns: THREE.Vector3[][];
  /** The signal route, in diagram order. Traced in blue while active. */
  path: THREE.Vector3[];
  active: boolean;
  reducedMotion: boolean;
  /** Fraction [0..1] along the path where the current holds one readable beat. */
  heldBeatAt?: number;
  /** Trace duration in seconds (default 1.0). */
  duration?: number;
}

/**
 * The room's dialect (bible 08): graphite wiring at rest; under attention the
 * signal current draws itself along the path in diagram order and dies
 * instantly when attention leaves. Reduced motion renders the completed trace.
 */
export function FlowTrace({
  restRuns,
  path,
  active,
  reducedMotion,
  heldBeatAt,
  duration = 1.0,
}: FlowTraceProps) {
  const pal = usePalette();
  const [progress, setProgress] = useState(0);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    if (!active) {
      setProgress(0);
      invalidate();
      return;
    }
    if (reducedMotion) {
      setProgress(1);
      invalidate();
      return;
    }
    const state = { p: 0 };
    const tl = gsap.timeline();
    const update = () => {
      setProgress(state.p);
      invalidate();
    };
    if (heldBeatAt !== undefined && heldBeatAt > 0 && heldBeatAt < 1) {
      tl.to(state, { p: heldBeatAt, duration: duration * heldBeatAt, ease: EASE_INK, onUpdate: update })
        .to({}, { duration: 0.25 })
        .to(state, {
          p: 1,
          duration: duration * (1 - heldBeatAt),
          ease: EASE_INK,
          onUpdate: update,
        });
    } else {
      tl.to(state, { p: 1, duration, ease: EASE_INK, onUpdate: update });
    }
    return () => {
      tl.kill();
    };
  }, [active, reducedMotion, heldBeatAt, duration, invalidate]);

  const traced = useMemo(() => partialPolyline(path, progress), [path, progress]);

  return (
    <group>
      {restRuns.map((run, i) => (
        <Line key={i} points={run} color={pal.graphite} lineWidth={1} />
      ))}
      {active && progress > 0.001 && <Line points={traced} color={pal.signal} lineWidth={2.5} />}
    </group>
  );
}

interface CaptionPlateProps {
  position: [number, number, number];
  /** Lines of drafting-mono text (interpunct grammar, uppercase). */
  lines: string[];
  /** Leader-note register: signal-edged annotation naming what the eye is on. */
  note?: boolean;
  /** Allow wrapping for dense stations (B1 risers) instead of nowrap bleed. */
  wrap?: boolean;
  /**
   * Anchor the plate above the 3D point (opens upward). Defaults on for notes
   * so basement hover cards do not fall off the bottom of the viewport.
   */
  above?: boolean;
}

const VIEW_PAD = 10;

/** Micro caption in space (bible 07): drafting mono, graphite, screen-crisp. */
export function CaptionPlate({
  position,
  lines,
  note = false,
  wrap = false,
  above,
}: CaptionPlateProps) {
  const lift = above ?? (note || wrap);
  const plateRef = useRef<HTMLDivElement>(null);
  const cls = [
    'site-caption',
    note ? 'site-caption--note' : '',
    wrap ? 'site-caption--wrap' : '',
    lift ? 'site-caption--above' : '',
  ]
    .filter(Boolean)
    .join(' ');

  /**
   * Keep the DOM plate inside the viewport after drei projects its anchor.
   *
   * Only while the camera is actually moving. The clamp needs
   * `getBoundingClientRect`, which forces a synchronous layout, and this ran
   * every rendered frame per plate — the timeline hall mounts seven, and a
   * 1.35 s station move asks for ~80 frames, so entering that room cost around
   * 560 forced layouts to recompute a number that only changes when the plate
   * moves on screen. The plate is world-anchored, so it moves when and only
   * when the camera does, and bible 05 makes a resting camera perfectly still:
   * at rest this now costs nothing. One settling frame after the move ends
   * catches the final pose.
   */
  const lastCam = useRef('');
  useFrame(({ camera }) => {
    const el = plateRef.current;
    if (!el) return;
    const p = camera.position;
    const key = `${p.x.toFixed(3)},${p.y.toFixed(3)},${p.z.toFixed(3)},${camera.zoom.toFixed(2)}`;
    if (key === lastCam.current) return;
    lastCam.current = key;
    el.style.setProperty('--cap-dx', '0px');
    el.style.setProperty('--cap-dy', '0px');
    const r = el.getBoundingClientRect();
    let dx = 0;
    let dy = 0;
    if (r.bottom > window.innerHeight - VIEW_PAD) {
      dy -= r.bottom - (window.innerHeight - VIEW_PAD);
    }
    if (r.top + dy < VIEW_PAD) {
      dy += VIEW_PAD - (r.top + dy);
    }
    if (r.right > window.innerWidth - VIEW_PAD) {
      dx -= r.right - (window.innerWidth - VIEW_PAD);
    }
    if (r.left + dx < VIEW_PAD) {
      dx += VIEW_PAD - (r.left + dx);
    }
    el.style.setProperty('--cap-dx', `${dx}px`);
    el.style.setProperty('--cap-dy', `${dy}px`);
  });

  return (
    <Html
      position={position}
      zIndexRange={[2, 0]}
      className="site-caption-wrap"
      wrapperClass="site-caption-html"
      style={{ pointerEvents: 'none' }}
      /* Billboard: without sprite, basement camera angles skew the plate into a tall strip */
      sprite
    >
      <div ref={plateRef} className={cls}>
        {lines.map((l) => (
          <span key={l}>{l}</span>
        ))}
      </div>
    </Html>
  );
}

interface InstancedBlanksProps {
  /** Grid of identical pre-cast pieces — instancing depicted by instancing. */
  count: number;
  cols: number;
  size: number;
  spacing: number;
  position: [number, number, number];
  color: string;
}

/** Rows of identical blanks (farm seedling tray, pavilion object pool). */
export function InstancedBlanks({ count, cols, size, spacing, position, color }: InstancedBlanksProps) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const rows = Math.ceil(count / cols);
    for (let i = 0; i < count; i++) {
      const cx = (i % cols) - (cols - 1) / 2;
      const cz = Math.floor(i / cols) - (rows - 1) / 2;
      m.setPosition(cx * spacing, 0, cz * spacing);
      mesh.setMatrixAt(i, m);
    }
    mesh.instanceMatrix.needsUpdate = true;
    invalidate();
  }, [count, cols, spacing, invalidate]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, count]} position={position}>
      <boxGeometry args={[size, size, size]} />
      <meshStandardMaterial color={color} roughness={0.55} metalness={0.1} />
    </instancedMesh>
  );
}
