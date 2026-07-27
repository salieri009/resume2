import { useThree } from '@react-three/fiber';
import gsap from 'gsap';
import { useEffect, useRef, type ReactNode } from 'react';
import { DUR, EASE_INK, EASE_SITE } from './motion';

/**
 * Construction and its reverse — the boot and the exit (bible 03/05).
 * These own no geometry; they drive the scalars the shell reads.
 */

export interface ConstructionProps {
  reducedMotion: boolean;
  onComplete: () => void;
  onExtrude: (v: number) => void;
  onInk: (v: number) => void;
  /** Teardown only: shell fill (wireframe register). */
  onFill?: (v: number) => void;
  /** Teardown only: edge blueprint tint (blueprint register). */
  onBlueprint?: (v: number) => void;
  children: ReactNode;
}

/** Drives ink-on → extrude progress for the boot sequence (durations: bible 03/05). */
export function BootController({
  reducedMotion,
  onComplete,
  onExtrude,
  onInk,
  children,
}: ConstructionProps) {
  const done = useRef(false);
  const invalidate = useThree((s) => s.invalidate);
  const onCompleteRef = useRef(onComplete);
  const onExtrudeRef = useRef(onExtrude);
  const onInkRef = useRef(onInk);
  onCompleteRef.current = onComplete;
  onExtrudeRef.current = onExtrude;
  onInkRef.current = onInk;

  useEffect(() => {
    if (done.current) return;
    if (reducedMotion) {
      done.current = true;
      onInkRef.current(1);
      onExtrudeRef.current(1);
      onCompleteRef.current();
      invalidate();
      return;
    }
    const state = { ink: 0, extrude: 0 };
    const tl = gsap.timeline({
      onComplete: () => {
        if (!done.current) {
          done.current = true;
          onCompleteRef.current();
        }
      },
    });
    tl.to(state, {
      ink: 1,
      duration: DUR.ink,
      ease: EASE_INK,
      onUpdate: () => {
        onInkRef.current(state.ink);
        invalidate();
      },
    })
      .to(state, {
        extrude: 1,
        duration: DUR.extrude,
        ease: EASE_SITE,
        onUpdate: () => {
          onExtrudeRef.current(state.extrude);
          invalidate();
        },
      })
      .to({}, { duration: DUR.bootHold });
    return () => {
      tl.kill();
    };
    // Callbacks via refs so StrictMode / invalidate churn cannot restart boot
    // and fire a late finishBoot after the visitor has already left the lobby.
  }, [reducedMotion, invalidate]);

  return <>{children}</>;
}

/** The exit (bible 03/constitution): construction reversed in five registers —
    solid → wireframe (the fill dissolves, edges hold) → blueprint (the edges
    take the checker's pen) → single line (the mass sinks to the footprint) →
    void (the line un-draws). The stamps go last (handled above the canvas). */
export function TeardownController({
  reducedMotion,
  onComplete,
  onExtrude,
  onInk,
  onFill,
  onBlueprint,
  children,
}: ConstructionProps) {
  const done = useRef(false);
  const invalidate = useThree((s) => s.invalidate);
  /* The same ref indirection the boot uses, and for the same reason stated
     there: with the callbacks listed as dependencies, any one of them changing
     identity kills the timeline and replays the demolition from the top. They
     are all stable today — four `useState` setters and a `useCallback([])` —
     so this is hardening rather than repair, but the boot is hardened and the
     exit was not, and the exit is the longer sequence of the two. */
  const cb = useRef({ onComplete, onExtrude, onInk, onFill, onBlueprint });
  cb.current = { onComplete, onExtrude, onInk, onFill, onBlueprint };

  useEffect(() => {
    const { onComplete, onExtrude, onInk, onFill, onBlueprint } = {
      onComplete: (...a: Parameters<typeof cb.current.onComplete>) => cb.current.onComplete(...a),
      onExtrude: (v: number) => cb.current.onExtrude(v),
      onInk: (v: number) => cb.current.onInk(v),
      onFill: (v: number) => cb.current.onFill?.(v),
      onBlueprint: (v: number) => cb.current.onBlueprint?.(v),
    };
    if (reducedMotion) {
      /* Reduced motion means "jump to the final pose", not "skip three of the
         five registers". This resolved fill and blueprint nowhere, so the shell
         collapsed solid instead of dissolving to a blueprint skeleton — the
         exit's whole argument (solid → wireframe → blueprint → line → void)
         reduced to two states. It also never latched `done`, so a second effect
         run could fire `onComplete` twice. */
      if (done.current) return;
      done.current = true;
      onFill(0.06);
      onBlueprint(1);
      onExtrude(0);
      onInk(0);
      onComplete();
      invalidate();
      return;
    }
    const state = { fill: 1, blueprint: 0, extrude: 1, ink: 1 };
    const tl = gsap.timeline({
      onComplete: () => {
        if (!done.current) {
          done.current = true;
          onComplete();
        }
      },
    });
    tl.to(state, {
      // solid → wireframe: the fill fades, the edge ink survives the mass
      fill: 0.06,
      duration: 0.9,
      ease: EASE_SITE,
      onUpdate: () => {
        onFill(state.fill);
        invalidate();
      },
    })
      .to(state, {
        // wireframe → blueprint: the surviving edges take the checker's pen
        blueprint: 1,
        duration: 0.6,
        ease: EASE_SITE,
        onUpdate: () => {
          onBlueprint(state.blueprint);
          invalidate();
        },
      })
      .to(state, {
        // blueprint → single line: the mass sinks to the footprint
        extrude: 0,
        duration: 2.0,
        ease: EASE_SITE,
        onUpdate: () => {
          onExtrude(state.extrude);
          invalidate();
        },
      })
      .to(state, {
        // single line → void: the footprint un-draws
        ink: 0,
        duration: 1.2,
        ease: EASE_INK,
        onUpdate: () => {
          onInk(state.ink);
          invalidate();
        },
      })
      .to({}, { duration: 0.4 });
    return () => {
      tl.kill();
    };
    // Callbacks via refs (above) so a churned identity cannot restart the
    // demolition halfway through it.
  }, [reducedMotion, invalidate]);

  return <>{children}</>;
}
