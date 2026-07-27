import { Canvas, useThree } from '@react-three/fiber';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  firstRoomOf,
  floorOfRoom,
  labelOf,
  tagOf,
  type FloorId,
  type RoomId,
} from '../building/program';
import { STRINGS } from '../data/strings';
import { useSite } from '../building/SiteContext';
import { OrthoRig, presetForRoom, stationScale } from '../camera/OrthoRig';
import { ROOF_FOG } from './datum';
import { drawableHeight, FieldProvider, WHOLE_CANVAS, type FieldRect } from './field';
import { readingFactor, ReadingProvider, ScaleProvider } from './legibility';
import {
  BootController,
  BuildingMass,
  SHADOW_FLOOR,
  SiteLights,
  TeardownController,
} from './BuildingMass';
import { getScenePalette, PaletteProvider } from './palette';

interface SiteRootProps {
  webgl: boolean;
}

/**
 * Development-only handle on the live scene graph.
 *
 * The Revision B acceptance tests are geometric — is every column continuous,
 * is the atrium actually void, does each station's frustum contain the tower at
 * 600/720/1080 px — and this environment cannot screenshot (a hidden browser
 * pane freezes compositing). Measuring the scene graph directly is the
 * substitute for looking at it. Stripped from production builds.
 */
function SceneProbe() {
  const { scene, camera, gl, invalidate } = useThree();
  // Assigned during render, not in an effect: with `frameloop="demand"` the
  // acceptance harness may query before anything has asked for a frame, and the
  // probe has to already be there. It writes one global and touches nothing.
  if (import.meta.env.DEV) {
    (window as unknown as Record<string, unknown>).__site = { scene, camera, gl, invalidate, THREE };
  }
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    return () => {
      delete (window as unknown as Record<string, unknown>).__site;
    };
  }, []);
  return null;
}

/**
 * The shadow map's update discipline — the single biggest performance risk in
 * Revision B, and the reason it is a component rather than a line of setup.
 *
 * `gl.shadowMap.autoUpdate` defaults to true, which means every rendered frame
 * re-renders the 2048² map. With `frameloop="demand"` that would be fine if
 * frames only happened when the world changed — but `OrthoRig` calls
 * `invalidate()` on every gsap tick, so a 1.35 s station move asks for ~80
 * frames and would redraw the whole shadow map ~80 times for a change the
 * shadow map cannot even see. A directional light's shadow is in *light* space;
 * moving the camera cannot alter one texel of it.
 *
 * So `autoUpdate` is off (see `onCreated`) and the map is redrawn only when the
 * geometry that casts it actually changes. `needsUpdate` is consumed and reset
 * inside three's shadow pass, so it must be re-armed on every subsequent
 * change — which is exactly what an effect keyed on a token gives us.
 */
function ShadowSync({ token }: { token: string }) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    gl.shadowMap.needsUpdate = true;
    invalidate();
  }, [gl, invalidate, token]);
  return null;
}

function BootScene({
  reducedMotion,
  onComplete,
}: {
  reducedMotion: boolean;
  onComplete: () => void;
}) {
  const [extrude, setExtrude] = useState(reducedMotion ? 1 : 0);
  const [ink, setInk] = useState(reducedMotion ? 1 : 0);
  return (
    <BootController
      reducedMotion={reducedMotion}
      onComplete={onComplete}
      onExtrude={setExtrude}
      onInk={setInk}
    >
      {/* The boot scales the whole tower out of the sheet, so its geometry
          genuinely changes every frame for 1.8 s and the map genuinely has to
          be redrawn every frame. That one-time cost is the honest price of the
          construction gesture; it ends when the building does. */}
      <ShadowSync token={`boot:${extrude.toFixed(3)}`} />
      <BuildingMass
        extrude={extrude}
        ink={ink}
        showLabs={false}
        enteredRoom={null}
        hoveredRoom={null}
      />
    </BootController>
  );
}

/** The building is undrawn — construction reversed (bible 03). */
function TeardownScene({
  reducedMotion,
  onComplete,
}: {
  reducedMotion: boolean;
  onComplete: () => void;
}) {
  const [extrude, setExtrude] = useState(reducedMotion ? 0 : 1);
  const [ink, setInk] = useState(reducedMotion ? 0 : 1);
  const [fill, setFill] = useState(1);
  const [blueprint, setBlueprint] = useState(0);
  return (
    <TeardownController
      reducedMotion={reducedMotion}
      onComplete={onComplete}
      onExtrude={setExtrude}
      onInk={setInk}
      onFill={setFill}
      onBlueprint={setBlueprint}
    >
      {/* The undraw dissolves the mass, and while anything is still casting
          that is a geometry change per frame — the map has to keep up.
          The token used to carry `extrude` and `fill` at three decimals for
          the whole 5.1 s, which re-armed the shadow map on every tick of it.
          But `fill` crosses SHADOW_FLOOR at ~0.55 s and after that the scene
          has no casters at all: the remaining ~4.5 s were re-rendering a
          shadow map of nothing, in a file whose stated discipline is
          `autoUpdate = false`. Past the floor the token freezes. */}
      <ShadowSync
        token={
          fill >= SHADOW_FLOOR
            ? `end:${extrude.toFixed(3)}:${fill.toFixed(3)}`
            : 'end:dark'
        }
      />
      <BuildingMass
        extrude={extrude}
        ink={ink}
        showLabs={false}
        enteredRoom={null}
        hoveredRoom={null}
        teardownFill={fill}
        teardownBlueprint={blueprint}
      />
    </TeardownController>
  );
}

export function SiteRoot({ webgl }: SiteRootProps) {
  const {
    phase,
    room,
    floor,
    reducedMotion,
    finishBoot,
    goTo,
    returnLobby,
    bootDone,
    theme,
    lang,
    subStop,
    setSubStop,
    reopen,
  } = useSite();
  const [hoveredRoom, setHoveredRoom] = useState<RoomId | null>(null);
  const [hoveredFloor, setHoveredFloor] = useState<FloorId | null>(null);
  const [ended, setEnded] = useState(false);

  const onBootComplete = useCallback(() => {
    finishBoot();
  }, [finishBoot]);
  const onTeardownComplete = useCallback(() => setEnded(true), []);

  /**
   * The demolition is allowed to happen more than once.
   *
   * `ended` latched true when the teardown finished and was cleared in exactly
   * one place — the REOPEN button's own handler. Leave `#/end` any other way,
   * and browser Back is the obvious other way, and the flag stayed set: coming
   * back to the roof and pressing END OF SET again made
   * `phase === 'end' && ended` true on the very first frame, so the end card
   * covered the whole 5.1 s undraw. The building came down behind a curtain.
   *
   * The flag belongs to the phase, not to the button, so the phase clears it.
   */
  useEffect(() => {
    if (phase !== 'end') setEnded(false);
  }, [phase]);

  const preset = useMemo(
    () =>
      phase === 'end'
        ? ('boot' as const)
        : presetForRoom(room, phase === 'boot' && !bootDone ? 'boot' : phase),
    [room, phase, bootDone],
  );

  const pal = getScenePalette(theme === 'dark' ? 'dark' : 'light');
  /* Which register the scene draws itself in — see `scene/legibility.ts`.
     Taken from the station rather than a live zoom sample, so it changes when
     the visitor chooses a different drawing, not continuously through a tween.
     It does have to follow the viewport, though: every station is stated in
     metres of frame, so px-per-metre is `viewportH / fitHeight`, and at the
     roof station that runs 60 at 600 px to 108 at 1080 — straddling the
     drawing/reading threshold. Reading `window.innerHeight` without depending
     on it left the register stale until the visitor changed station. */
  const [viewportH, setViewportH] = useState(() =>
    typeof window === 'undefined' ? 900 : window.innerHeight,
  );
  useEffect(() => {
    const onResize = () => setViewportH(window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  /**
   * The drawing field, measured. `ResizeObserver` rather than a resize
   * listener, because the field moves whenever the sheet's own layout does —
   * a folded column below 1100 px, a scrollbar appearing — and none of that is
   * a window resize.
   */
  const fieldRef = useRef<HTMLDivElement>(null);
  const [field, setField] = useState<FieldRect>(WHOLE_CANVAS);
  useEffect(() => {
    const el = fieldRef.current;
    if (!el) return;
    const measure = () => {
      const host = el.parentElement;
      if (!host) return;
      const r = el.getBoundingClientRect();
      const h = host.getBoundingClientRect();
      setField({ x: r.x - h.x, y: r.y - h.y, w: r.width, h: r.height, fullW: h.width, fullH: h.height });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.parentElement) ro.observe(el.parentElement);
    return () => ro.disconnect();
  }, []);

  /* The register is a property of the *drawing*, so it scales with the field's
     height, not the window's — and with the width when the width is what is
     actually limiting the drawing (see `drawableHeight`). Reading the same
     number the camera reads is the point: a narrow field draws the building
     smaller, and a register that missed that would flip to reading scale for a
     station the visitor is seeing at drawing scale. */
  const scale = useMemo(
    () => stationScale(preset, drawableHeight(field, viewportH)),
    [preset, field, viewportH],
  );
  const reading = useMemo(() => readingFactor(scale), [scale]);
  const clear = pal.paper;
  const enteredRoom = phase === 'room' ? room : null;

  const onRoomHover = useCallback((id: RoomId, h: boolean) => {
    setHoveredRoom((prev) => (h ? id : prev === id ? null : prev));
  }, []);
  const onRoomClick = useCallback(
    (id: RoomId) => {
      goTo(floorOfRoom(id), id);
    },
    [goTo],
  );

  /**
   * The plates answer at floor level (REVISION C).
   *
   * A hovered plate outranks a hovered exhibit for the leader note only when
   * there is no exhibit under the pointer — the exhibit is the more specific
   * claim, and standing on a plate is the general one.
   */
  const onFloorHover = useCallback((id: FloorId, h: boolean) => {
    setHoveredFloor((prev) => (h ? id : prev === id ? null : prev));
  }, []);
  const onFloorClick = useCallback(
    (id: FloorId) => {
      /* Already standing there — clicking the plate under your own feet is not
         a request to re-enter the floor and lose the stop you are at. */
      if (id === floor) return;
      const first = firstRoomOf(id);
      if (!first) return;
      /* L0 is the lobby, and the lobby is a whole-tower station rather than a
         room — the same distinction the gauge's L0 button makes. */
      if (first === 'lobby') returnLobby();
      else goTo(id, first);
    },
    [floor, goTo, returnLobby],
  );

  if (!webgl) return null;

  return (
    <div className="site-canvas">
      {/* The drawing field — an empty marker the stylesheet positions and the
          camera composes against. The canvas stays full-bleed; what changes is
          that the rig finally knows the rail and the title-block column are
          there. See `scene/field.ts`. */}
      <div ref={fieldRef} className="site-field" aria-hidden="true" />
      {/* The model is the site's best idea and it is also, to a screen reader,
          an unlabelled rectangle. Every destination it offers is reachable from
          the floor rail, which is a real list of real buttons — so the honest
          markup is a decorative canvas plus a complete parallel control set,
          rather than an `aria-label` pretending a building is one image.
          Scoped to the Canvas alone: the end-of-set dialog below is a real
          control and hiding it would strand a keyboard visitor there. */}
      <Canvas
        aria-hidden="true"
        orthographic
        frameloop="demand"
        flat
        /* Percentage-closer filtering. `shadows="soft"` would be the obvious
           spelling, but three 0.185 deleted PCFSoftShadowMap: its shadow pass
           now warns "PCFSoftShadowMap has been deprecated. Using PCFShadowMap
           instead." and silently reassigns the type on the first frame
           (three.module.js ~9148). Asking for "soft" therefore buys a permanent
           console warning and the identical renderer state, so this asks for
           what it actually gets.

           Either way the shadow's softness is texel size and nothing else —
           `shadow.radius` is inert under PCF — so if it ever reads too crisp
           the lever is a wider shadow camera in `SiteLights`, never a blur
           pass. Postprocessing is banned (roadmap §4). */
        shadows="percentage"
        dpr={[1, 1.75]}
        gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
        onCreated={({ gl }) => {
          gl.setClearColor(clear, 1);
          // See `ShadowSync`. Without this the demand loop redraws a 2048² map
          // on every camera tick.
          gl.shadowMap.autoUpdate = false;
          gl.shadowMap.needsUpdate = true;
        }}
      >
        <color attach="background" args={[clear]} />
        {/* Merged light (bible 06/R · white air): with nothing left to shade,
            the void becomes fog by running out of references.

            It has to live here, as a direct child of the Canvas. R3F's `attach`
            resolves against the nearest parent *instance*, and this used to sit
            inside `BuildingMass`'s own `<group>` — so it set `group.fog`, a
            property three never reads, and the roof's whole atmosphere had
            never once rendered. `scene.fog` is the only fog there is. */}
        {enteredRoom === 'roof' && (
          <fog attach="fog" args={[clear, ROOF_FOG.near, ROOF_FOG.far]} />
        )}
        <Suspense fallback={null}>
          <PaletteProvider value={pal}>
           <ReadingProvider value={reading}>
           <ScaleProvider value={scale}>
           <FieldProvider value={field}>
            <SceneProbe />
            {/* Every geometry change the resting scene can make: the phase swap
                (boot / lobby / undraw), entering a room (which thins levels out
                of casting and opens the lobby plate over the poché), and the
                print switch, which rebuilds materials. Camera moves and hovers
                are deliberately absent — they change no caster. */}
            {/* `reading` is in the token because it crosses SHADOW_FLOOR: at a
                reading-scale station the columns and the facade's spanning
                members stop casting, and that is a geometry change the map
                cannot see any other way. */}
            <ShadowSync
              token={`${phase}:${bootDone}:${enteredRoom ?? '-'}:${pal.print}:${reading.toFixed(2)}`}
            />
            <OrthoRig preset={preset} reducedMotion={reducedMotion} subStop={subStop} />
            <SiteLights />
            {phase === 'end' ? (
              <TeardownScene reducedMotion={reducedMotion} onComplete={onTeardownComplete} />
            ) : phase === 'boot' && !bootDone ? (
              <BootScene reducedMotion={reducedMotion} onComplete={onBootComplete} />
            ) : (
              <BuildingMass
                extrude={1}
                ink={1}
                showLabs
                enteredRoom={enteredRoom}
                hoveredRoom={hoveredRoom}
                hoveredFloor={hoveredFloor}
                onFloorHover={onFloorHover}
                onFloorClick={onFloorClick}
                reducedMotion={reducedMotion}
                onRoomHover={onRoomHover}
                onRoomClick={onRoomClick}
                subStop={subStop}
                onSubStop={setSubStop}
              />
            )}
           </FieldProvider>
           </ScaleProvider>
           </ReadingProvider>
          </PaletteProvider>
        </Suspense>
      </Canvas>
      {/* Screen-space leader note — readable without covering the 3D massing. */}
      {hoveredRoom && phase !== 'boot' && phase !== 'end' && room !== hoveredRoom ? (
        <div className="site-anno" role="status">
          ROOM · {floorOfRoom(hoveredRoom)} · {tagOf(hoveredRoom)}
        </div>
      ) : /* An exhibit under the pointer outranks the plate it stands on — it
             is the more specific claim, and the plate is always also there. */
      hoveredFloor && !hoveredRoom && phase !== 'boot' && phase !== 'end' && hoveredFloor !== floor ? (
        <div className="site-anno" role="status">
          LEVEL · {hoveredFloor} · {labelOf(hoveredFloor).toUpperCase()}
        </div>
      ) : phase === 'lobby' && bootDone && !hoveredRoom && !hoveredFloor ? (
        /* Standing annotation at the lobby: the model is clickable — say so
           in the same drafting voice. Hovering a room replaces it naturally. */
        <div className="site-anno">{STRINGS[lang].lobbyHint}</div>
      ) : null}
      {/* The rolled-up drawing — the last sheet of the set */}
      {phase === 'end' && ended && (
        /* `aria-modal` and a Tab trap, both of which this was missing: it
           claimed to be a dialog, covered the sheet at z-index 20, and let Tab
           walk straight out to the skip link, the language buttons and the
           whole title block behind it. The print drawer was given the same
           treatment earlier; this one never was. Only one control here, so the
           trap is simply "Tab goes nowhere else". */
        <div className="site-end" role="dialog" aria-modal="true" aria-label="End of set">
          <p className="site-end-stamp">REVISION C · END OF SET</p>
          <button
            type="button"
            className="site-btn"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Tab') e.preventDefault();
            }}
            /* `reopen` puts the phase back to 'boot'; the effect above clears
               `ended` off the back of that. Clearing it here as well was the
               only thing keeping the second demolition from being visible. */
            onClick={reopen}
          >
            REOPEN THE SET
          </button>
        </div>
      )}
    </div>
  );
}
