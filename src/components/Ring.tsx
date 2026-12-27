"use client";

import { useEffect, useRef, useState } from "react";
import type { KeyRing } from "@/scene/keyring";
import type { STORY } from "@/scene/poses";
import { ASSETS } from "@/config/assets";

type Props = { poses: typeof STORY; className: string; onReady?: (ring: KeyRing) => void; loose?: number };

/** The key ring on a canvas. It rests while it is off screen or the tab is hidden, and is one still picture for reduced motion. */
export function Ring({ poses, className, onReady, loose }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const ready = useRef(onReady);
  const [flat, setFlat] = useState(false);
  useEffect(() => {
    ready.current = onReady;
  });

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let ring: KeyRing | null = null;
    let gone = false;
    let seen = true;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const update = () => (ring && seen && !document.hidden ? ring.play() : ring?.pause());
    const watch = new IntersectionObserver(([e]) => ((seen = e.isIntersecting), update()));
    const size = new ResizeObserver(() => ring?.resize());
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const b = el.getBoundingClientRect();
      ring?.point(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2);
    };
    const leave = () => ring?.leave();
    import("@/scene/keyring")
      .then(({ KeyRing: Make }) => {
        if (gone) return;
        ring = new Make({ canvas: el, still, poses, loose });
        size.observe(el);
        watch.observe(el);
        window.addEventListener("pointermove", move, { passive: true });
        document.documentElement.addEventListener("pointerleave", leave);
        document.addEventListener("visibilitychange", update);
        el.dataset.ready = "1";
        ready.current?.(ring);
        update();
      })
      // No WebGL: the still picture takes its place.
      .catch(() => !gone && setFlat(true));
    return () => {
      gone = true;
      watch.disconnect();
      size.disconnect();
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
      document.removeEventListener("visibilitychange", update);
      ring?.dispose();
    };
  }, [poses, loose]);

  // eslint-disable-next-line @next/next/no-img-element
  if (flat) return <img src={ASSETS.still} alt="" className={`${className} ring-flat`} />;
  return <canvas ref={canvas} className={className} aria-hidden="true" />;
}
