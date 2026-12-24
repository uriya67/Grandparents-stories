import { useEffect, useRef } from 'react';
import type { VoiceState } from '../live/liveSession';

const POINTS = 48;
const W = 1000;
const MID = 100;
const REACH = 78;

/**
 * A sewing thread across the screen that moves only when somebody is really heard, so a still
 * thread means nobody is speaking. It never loops on its own.
 */
export function VoiceThread({ read }: { read: () => VoiceState | null }) {
  const pathRef = useRef<SVGPathElement | null>(null);
  const readRef = useRef(read);
  readRef.current = read;

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const levels = new Array<number>(POINTS).fill(0);
    let smooth = 0;
    let last = 0;
    let frame = 0;

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < 33) return;
      last = now;
      const target = readRef.current()?.level ?? 0;
      smooth += (target - smooth) * (target > smooth ? 0.5 : 0.15);
      // Reading direction: the newest sound enters on the right and travels left.
      levels.unshift(smooth);
      levels.pop();
      let d = `M${W} ${MID}`;
      for (let i = 0; i < POINTS; i++) {
        const x = W - ((i + 1) * W) / POINTS;
        const y = MID + (i % 2 ? 1 : -1) * levels[i] * REACH;
        d += ` S${x + W / POINTS / 2} ${y.toFixed(1)} ${x} ${y.toFixed(1)}`;
      }
      pathRef.current?.setAttribute('d', d);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <svg
      viewBox={`0 0 ${W} 200`}
      preserveAspectRatio="none"
      className="block h-40 w-full"
      aria-hidden="true"
      focusable="false"
    >
      <path
        ref={pathRef}
        d={`M${W} ${MID} H0`}
        fill="none"
        stroke="var(--thread)"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
