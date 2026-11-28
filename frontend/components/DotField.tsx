'use client';

import { useEffect, useRef } from 'react';

// A field of small dashes that turn in a slow wave, coloured from sky blue to deep navy.
// Near the pointer the dashes swirl around it, lengthen and shift toward mint. The pointer position is smoothed,
// so the field follows the cursor with a little drag. Stays still for visitors who ask for reduced motion.
const STOPS: [number, number, number][] = [
  [62, 199, 255],
  [20, 54, 214],
  [11, 26, 74],
];
const MINT: [number, number, number] = [110, 240, 200];
const REACH = 210;

const colourAt = (t: number): [number, number, number] => {
  const p = Math.min(0.999, Math.max(0, t)) * (STOPS.length - 1);
  const i = Math.floor(p);
  const f = p - i;
  const a = STOPS[i];
  const b = STOPS[i + 1];
  return [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * f) as [number, number, number];
};

export default function DotField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let cols = 0;
    let rows = 0;
    let step = 22;
    let frame = 0;
    // Where the pointer is aiming for, and where the smoothed point currently sits. Far away means no pointer.
    const target = { x: -9999, y: -9999 };
    const point = { x: -9999, y: -9999 };

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      step = w < 600 ? 16 : 22;
      cols = Math.ceil(w / step) + 1;
      rows = Math.ceil(h / step) + 1;
    };

    const onPointer = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      target.x = e.clientX - rect.left;
      target.y = e.clientY - rect.top;
    };
    const onLeave = () => {
      target.x = -9999;
      target.y = -9999;
    };

    const draw = (time: number) => {
      point.x += (target.x - point.x) * 0.12;
      point.y += (target.y - point.y) * 0.12;
      ctx.clearRect(0, 0, w, h);
      const t = time * 0.00035;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * step;
          const y = r * step;
          const wave = Math.sin(x * 0.012 + t * 3) + Math.cos(y * 0.018 - t * 2) + Math.sin((x + y) * 0.006 + t);
          const base = wave * 0.9 + (x / w) * 0.4;
          // Influence fades from 1 at the pointer to 0 at REACH.
          const dx = x - point.x;
          const dy = y - point.y;
          const dist = Math.hypot(dx, dy);
          const infl = Math.max(0, 1 - dist / REACH) ** 2;
          // Blend the wave angle toward the tangent of a circle around the pointer, so dashes swirl around it.
          const tangent = Math.atan2(dy, dx) + Math.PI / 2;
          const vx = Math.cos(base) * (1 - infl) + Math.cos(tangent) * infl;
          const vy = Math.sin(base) * (1 - infl) + Math.sin(tangent) * infl;
          const angle = Math.atan2(vy, vx);
          const len = 5 + (Math.sin(wave + r * 0.3) + 1) * 2.2 + infl * 9;
          const hue = (x / w) * 0.6 + (y / h) * 0.3 + Math.sin(t + c * 0.1) * 0.08;
          const [cr, cg, cb] = colourAt(hue);
          const mix = infl * 0.8;
          const rgb = [cr, cg, cb].map((v, k) => Math.round(v + (MINT[k] - v) * mix));
          ctx.strokeStyle = `rgb(${rgb.join(',')})`;
          ctx.globalAlpha = Math.min(1, 0.35 + (Math.cos(wave) + 1) * 0.3 + infl * 0.4);
          ctx.lineWidth = 1.4 + infl * 0.8;
          ctx.beginPath();
          ctx.moveTo(x - (Math.cos(angle) * len) / 2, y - (Math.sin(angle) * len) / 2);
          ctx.lineTo(x + (Math.cos(angle) * len) / 2, y + (Math.sin(angle) * len) / 2);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    };

    const loop = (time: number) => {
      draw(time);
      frame = requestAnimationFrame(loop);
    };

    resize();
    window.addEventListener('resize', resize);
    if (reduce) {
      draw(0);
    } else {
      window.addEventListener('pointermove', onPointer);
      document.documentElement.addEventListener('mouseleave', onLeave);
      frame = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onPointer);
      document.documentElement.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />;
}
