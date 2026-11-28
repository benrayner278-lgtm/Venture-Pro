'use client';

import { useEffect, useRef } from 'react';

// A field of small dashes that turn in a slow wave, coloured from sky blue to deep navy.
// Drawn on a canvas behind the hero text. Stays still for visitors who ask for reduced motion.
const STOPS: [number, number, number][] = [
  [62, 199, 255],
  [20, 54, 214],
  [11, 26, 74],
];

const colourAt = (t: number) => {
  const p = Math.min(0.999, Math.max(0, t)) * (STOPS.length - 1);
  const i = Math.floor(p);
  const f = p - i;
  const a = STOPS[i];
  const b = STOPS[i + 1];
  return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * f)).join(',')})`;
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

    const draw = (time: number) => {
      ctx.clearRect(0, 0, w, h);
      const t = time * 0.00035;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = c * step;
          const y = r * step;
          const wave = Math.sin(x * 0.012 + t * 3) + Math.cos(y * 0.018 - t * 2) + Math.sin((x + y) * 0.006 + t);
          const angle = wave * 0.9 + (x / w) * 0.4;
          const hue = (x / w) * 0.6 + (y / h) * 0.3 + Math.sin(t + c * 0.1) * 0.08;
          const len = 5 + (Math.sin(wave + r * 0.3) + 1) * 2.2;
          ctx.strokeStyle = colourAt(hue);
          ctx.globalAlpha = 0.35 + (Math.cos(wave) + 1) * 0.3;
          ctx.lineWidth = 1.4;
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
    if (reduce) draw(0);
    else frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" />;
}
