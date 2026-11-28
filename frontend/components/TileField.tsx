'use client';

import { useEffect, useRef } from 'react';

// A grid of soft rounded tiles, in the same palette as the coloured windows on the landing page.
// Tiles near the pointer grow and take a colour from the palette, in rings around it: tomato closest, then butter,
// sage, sky and plum. The pointer position is smoothed, so the rings follow the cursor with a little drag.
// Stays still for visitors who ask for reduced motion.
const BASE = '#dce8f6';
const RINGS = ['#ef6b4a', '#f7d25e', '#a8d5a2', '#8fc1ef', '#6d3f78'];
const RING_WIDTH = 96;
const REACH = 460;

export default function TileField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let size = 26;
    let gap = 8;
    let cols = 0;
    let rows = 0;
    let frame = 0;
    const target = { x: -9999, y: -9999 };
    const point = { x: -9999, y: -9999 };

    const resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      size = w < 600 ? 20 : 26;
      gap = w < 600 ? 7 : 8;
      cols = Math.ceil(w / (size + gap)) + 1;
      rows = Math.ceil(h / (size + gap)) + 1;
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
      point.x += (target.x - point.x) * 0.1;
      point.y += (target.y - point.y) * 0.1;
      ctx.clearRect(0, 0, w, h);
      const t = time * 0.0009;
      const pitch = size + gap;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cx = c * pitch + size / 2;
          const cy = r * pitch + size / 2;
          const dist = Math.hypot(cx - point.x, cy - point.y);
          // A gentle idle shimmer, so the field is never fully still.
          const shimmer = 0.5 + 0.5 * Math.sin(c * 0.45 + r * 0.3 + t);
          const k = Math.max(0, 1 - dist / REACH);
          const scale = 1 + 0.45 * k * k;
          const ring = Math.floor(dist / RING_WIDTH);
          const fill = ring < RINGS.length && k > 0 ? RINGS[ring] : BASE;
          ctx.globalAlpha = ring < RINGS.length && k > 0 ? 0.72 : 0.55 + shimmer * 0.25;
          ctx.fillStyle = fill;
          const s = size * scale;
          const x = cx - s / 2;
          const y = cy - s / 2;
          const radius = 6 * scale;
          ctx.beginPath();
          if (ctx.roundRect) ctx.roundRect(x, y, s, s, radius);
          else ctx.rect(x, y, s, s);
          ctx.fill();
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
